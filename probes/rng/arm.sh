#!/usr/bin/env bash
# One census arm, framed in *game days* rather than wall clock.
#
#   TARGET_DAYS=135 ./arm2.sh <name> [scenario|none]
#
# The server is paused before the client attaches, so no draw happens outside the
# census window. After the client joins the arm reads the date, unpauses, runs at
# `gamespeed 0` until the date passes start + TARGET_DAYS, pauses again and reads
# the date. Overshoot is possible and is reported: the count is scored against the
# dates actually covered, not against the requested window.
set -uo pipefail

T="$(cd "$(dirname "$0")/.." && pwd)"
B="${B:-$T/build-gs}"
NAME="${1:?usage: arm2.sh <name> [scenario|none]}"
SCENARIO="${2:-$T/ed1/save/nullmap.sav}"
DAYS="${TARGET_DAYS:-135}"
PORT="${PORT:-39798}"
OUT="$T/runs/$NAME"
# Each process gets its own directory: OpenTTD puts the personal dir (and the
# RANDOM_DEBUG trace) beside the config file, so sharing one directory has the
# two processes truncating each other's trace.
SRV="$OUT/server"
CLI="$OUT/client"
SHOME="$OUT/server-home"
CHOME="$OUT/client-home"

rm -rf "$OUT"
mkdir -p "$SHOME" "$CHOME" "$SRV" "$CLI"
cp "$T/run/server.cfg" "$SRV/server.cfg"
cp "$T/run/client.cfg" "$CLI/client.cfg"
mkfifo "$OUT/.stdin"
if [ "$SCENARIO" = "none" ]; then SGAME=(); else SGAME=(-g "$SCENARIO"); fi

HOME="$SHOME" "$B/openttd" -D "127.0.0.1:$PORT" -c "$SRV/server.cfg" -X -x -Q -G "${SEED:-42}" \
	${SGAME[@]+"${SGAME[@]}"} <"$OUT/.stdin" >"$OUT/server.out" 2>&1 &
SPID=$!
exec 3>"$OUT/.stdin"

last_date() { sed -n 's/^Date: \(.*\)$/\1/p' "$OUT/server.out" | tail -1; }

for _ in $(seq 1 120); do
	[ -s "$OUT/server.out" ] && grep -q "Network revision name" "$OUT/server.out" && break
	sleep 0.5
done
sleep 2
echo pause >&3

# A scenario saved from the empty editor carries zeroed difficulty settings
# (subsidy_duration = 0). Put back what a stock new game has; disasters off as P2 says.
echo "setting difficulty.subsidy_duration 1" >&3
echo "setting difficulty.disasters 0" >&3
echo "setting difficulty.subsidy_duration" >&3
echo "setting difficulty.number_towns" >&3
echo "setting game_creation.tree_placer" >&3
echo "gamespeed ${SPEED:-1000}" >&3
sleep 1

HOME="$CHOME" "$B/openttd" -v null:ticks=2000000000 -s null -m null \
	-n "127.0.0.1:$PORT#255" -c "$CLI/client.cfg" -X -x -Q \
	>"$OUT/client.out" 2>&1 &
CPID=$!

for _ in $(seq 1 120); do
	grep -q "joined as" "$OUT/server.out" && break
	sleep 0.5
done
grep -q "joined as" "$OUT/server.out" || { echo "arm=$NAME FAILED: no join"; kill $CPID $SPID 2>/dev/null; exit 1; }

echo getdate >&3
sleep 0.5
START_DATE=$(last_date)
STOP_DATE=$(python3 -c "
import datetime,sys
d=datetime.date.fromisoformat('$START_DATE')
print(d + datetime.timedelta(days=$DAYS))
")
echo unpause >&3

WALL0=$(date +%s)
for _ in $(seq 1 100000); do
	echo getdate >&3
	sleep 0.25
	D=$(last_date)
	if [ -n "$D" ] && { [ "$D" \> "$STOP_DATE" ] || [ "$D" = "$STOP_DATE" ]; }; then break; fi
done
WALL1=$(date +%s)

echo pause >&3
sleep 0.5
echo getdate >&3
sleep 0.5
END_DATE=$(last_date)
echo quit >&3
sleep 3
kill "$CPID" 2>/dev/null
wait "$SPID" 2>/dev/null
exec 3>&-

TRACE="$(find "$SHOME" "$SRV" -name random-out.log 2>/dev/null | head -1)"
[ -n "$TRACE" ] && cp "$TRACE" "$OUT/random-out.log"

echo "arm=$NAME start=$START_DATE stop_target=$STOP_DATE end=$END_DATE wall_s=$((WALL1-WALL0))"
if [ -f "$OUT/random-out.log" ]; then
	echo "lines=$(wc -l <"$OUT/random-out.log" | tr -d ' ') bytes=$(wc -c <"$OUT/random-out.log" | tr -d ' ')"
	echo "sites:"; awk -F'; ' '{print $5}' "$OUT/random-out.log" | sed 's|.*/src/||' | sort | uniq -c | sort -rn
	echo "owners:"; awk -F'; ' '{print $4}' "$OUT/random-out.log" | sort | uniq -c
	echo "dates:"; awk -F'; ' '{print $1}' "$OUT/random-out.log" | uniq -c
else
	echo "no trace"
fi
