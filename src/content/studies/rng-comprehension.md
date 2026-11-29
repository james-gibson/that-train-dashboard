---
title: RNG comprehension tests
description: Six probes that test our model of OpenTTD's random generator before anything is built on it. Stage: running.
order: 4
updated: 2026-11-28
stage: running
---

# RNG comprehension tests

**Question.** Does the team's model of OpenTTD's random generator survive measurement — and which
claim fails first?

Three things the team wants rest on the same four claims: a desync check it can trust, forks it can
reason about, and a chunk boundary it can defend. The claims are cheap to state and none of them is
tested. These probes test the model before the work that depends on it.

## The model under test

| Claim | What it says | Read from |
| --- | --- | --- |
| C1 | The generator is an event counter, not a clock: draws happen at event sites, so the count is a property of world content, not of elapsed time. | [`Randomizer::Next`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/core/random_func.cpp#L41-L48), [`RunTileLoop`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/landscape.cpp#L805-L844) |
| C2 | The step is a bijection on 2⁶⁴, so any two `(state[0], state[1])` pairs imply an exact draw count and the earlier state can be recovered. | same step |
| C3 | A release build checks one 32-bit word, every `sync_freq` frames (100 by default), and only if the client reaches the check. | [`SendSync`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_server.cpp#L674-L687), [`NETWORK_SEND_DOUBLE_SEED`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_internal.h#L20-L37) |
| C4 | A draw can be attributed to a call site and to a company. Whether it is attributable to a *company* is the open measurement. | the `RANDOM_DEBUG` trace |

C1 and C2 are why a draw count can be recovered at all. C3 is the whole of the multiplayer safety
argument. C4 decides whether per-company streams are worth a patch.

## The harness

Railhead at `6158e15` gives three things free: a sealed start state whose replay recomputes a
checksum ([proof of play](https://james-gibson.github.io/le.railhead/verify/proof-of-play)), forks
that are already reseeded and budgeted, and `gamespeed 0` at 3,000–5,000 game days a second. It does
not give a draw trace. That is a `-DRANDOM_DEBUG` build, which also switches on the per-frame,
double-word sync a release build does not have — so the census probes read a different engine from
the one the players ran. The fork probe does not: reseed is Railhead's own patch.

One gate matters more than the flag. `Random()` only writes a line when `_networking` is on **and a
game client is attached** (or, on a server, client socket 0 is live), so an arm driven through the
admin port alone records an empty trace for reasons that have nothing to do with the generator. A
spectator client has to be joined before the first census or the null result lies.

Cost first: one engine build, four small scenarios, one afternoon. Nothing here needs a second
machine, and nothing here is a finding.

## The probes

**P1 — the prediction sheet.** Before any probe runs, write the verdict of each one below from the
source alone: pass or fail, and the number. Score them after the runs and publish the misses, not
the score. The environment's own move applies — abstention is an answer, and a confident wrong
answer is worth less than an admitted unknown. A census tests the engine; this tests the model of
it, and the two failures are different findings.

**P2 — the null map.** Three predictions on a 64×64 grass map with no towns, industries, trees or
vehicles, no GRF setting the ambient-sound misc bit, and disasters off. First, 10,000 ticks (about
135 game days) leave `state[0]` unchanged and the trace empty. Second, 60,000 ticks (about 810 days)
produce **at most one** draw — from the disaster timer, which reseeds its own delay before it checks
whether disasters are enabled, so the draw exists whatever the setting. Third, set a NewGRF misc bit
that enables the ambient-sound callback and the trace gains one entry per visited clear tile:
sixteen a tick at 64², 65,536 at 4096², plus tile 0 once every 256 ticks. The draw is spent before
the callback checks whether sound is on. Pass if each delta is exact; a single unexplained entry is
the finding.

**P3 — the census.** One 300-day task under `-DRANDOM_DEBUG` with a client attached, bucketed by
call site, by `_current_company`, and by whether a command ran that frame. Also record trace bytes
per game day and draws per command, because that prices the "log the draws" proposal before anyone
designs it.

Verdict rule fixed before the run: if fewer than half the draws are company-attributed, per-company
streams are cosmetic and this page says so. If more than half are, the prediction was wrong and
that is the finding.

**P4 — rewind is a counter, not a world.** From a later state pair `(a, b)`, invert the step with
`s = rotl(b + 1, 3)` and `t = rotl(a − s − 1, 7) ⊕ 0x1234567F`, and check three things: `(s, t)`
equals the earlier pair taken from the savegame's `DATE` chunk; the step count equals the number of
trace entries between the frames; and the set of call sites is non-empty. A rewind of zero steps is
a reset, not a quiet world. This is the only probe that derives a draw count from data a savegame
already holds.

**P5 — one word, one hundred frames.** Build a pair of states with equal `state[0]` and different
`state[1]`: from `(s, t)`, take `s′ = s + 1` and
`t′ = rotl(rotr(t ⊕ 0x1234567F, 7) − 1, 7) ⊕ 0x1234567F`. Run both through a release build and a
`RANDOM_DEBUG` build. Prediction: release accepts the pair and debug rejects it, because the second
word is only sent when `NETWORK_SEND_DOUBLE_SEED` is defined, and it is defined only under
`RANDOM_DEBUG`. If release accepts, "the client would notice" is a sampled claim and this page stops
making it.

**P6 — how far a reseed spreads.** Railhead reseeds every fork, so the perturbation costs nothing to
obtain. Fork one task at one tick, reseed, and run both arms 7,400 ticks (about 100 days) with no
input; record the first divergent tick, the first divergent tile and the divergent area at the end.
Repeat on four content classes: empty, one town, one industry, one train. Prediction: the empty map
never diverges; the town diverges at its first growth draw; the industry at its production draw; the
train only through a stop or a breakdown. That ordering is the content ordering of the stream, and
it is what "a fork shows a possible future" has never priced. Which generators the patch moves is a
measurement, not an assumption.

## P1 — the prediction sheet

Recorded 2026-11-28, read from `d48d693d7f` alone and before any arm ran. Scored after the runs; the
misses are what gets published, not the score.

| Probe | Predicted verdict | The number | Confidence |
| --- | --- | --- | --- |
| P2.1 | **Fails as written.** A null map is not quiet. | 4 draws in 135 days, all from the subsidy generator. | high |
| P2.2 | **Fails as written.** | 27–28 draws in 810 days: 26 subsidy, 1 industry-daily at day 497, and the disaster draw if its delay lands. | high |
| P2.3 | **Abstain.** Nothing in hand sets the ambient-sound misc bit. | Once a GRF exists: 16 draws a tick at 64², 65,536 at 4096², plus tile 0 every 256 ticks. | — |
| P3 | Under 5% of draws carry a company. | The whole tick runs as `OWNER_NONE`; only draws inside a command carry a company. | high on the sign, low on the number |
| P4 | Passes on the algebra, abstains on the count. | The inverse is exact; the trace count is exact; the chunk it names is the wrong chunk. | high |
| P5 | Release accepts, debug rejects. | One word every 100 frames against two words every frame. | high, with a harness reservation |
| P6 | The content ordering holds. | Empty never diverges; town at its first growth draw; industry at its first production draw; train only through a stop or a breakdown. | medium |

**The null map (P2).** The subsidy generator takes one draw a month, `RandomRange(16)` at
[`subsidy.cpp:455`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/subsidy.cpp#L455), and it
does not test whether there is anything to subsidise: it bails only when the duration is zero. So
135 days is four month boundaries and four draws, and 810 days is twenty-six. The industry daily loop
adds one more on a 64² map — the daily counter steps by `(1 << 12) / 31 = 132` and crosses 2¹⁶ on day
497, where `Chance16(3, 100)` draws
([`industry_cmd.cpp:3109`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/industry_cmd.cpp#L3109)).
The disaster timer adds one with probability (811 − 730) / 512 ≈ 16%, because it reseeds its delay
before it checks the setting
([`disaster_vehicle.cpp:970`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/disaster_vehicle.cpp#L970)).
Nothing in the tile loop draws without a misc bit, and the ambient arm cannot run at all: the draw
sits behind `HasGrfMiscBit(GrfMiscBit::AmbientSoundCallback)`
([`newgrf_generic.h:60`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/newgrf_generic.h#L60)),
and no GRF here sets it. When one does, the count is fixed by
`1 << (logX + logY − 8)` ([`landscape.cpp:823`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/landscape.cpp#L823)),
with tile 0 on every 256th tick — and one draw per call, because `Chance16R(1, 200)` draws before it
tests the sound setting.

**The census (P3).** `StateGameLoop` wraps the tick in `AutoRestoreBackup cur_company(_current_company,
OWNER_NONE)` with the comment "All these actions has to be done from OWNER_NONE for multiplayer
compatibility" ([`openttd.cpp:1247`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/openttd.cpp#L1247)).
The tile loop, the daily and monthly timers and the vehicle ticks all run inside it. Only a draw taken
while a command executes can carry a company. The verdict rule therefore fires on the first census and
says per-company streams are cosmetic. One caution for whoever parses the trace: the fourth column is
an *Owner*, not a company id. `10` is `OWNER_NONE`, `0f`–`12` are town, water and deity, and a parser
that treats anything below `10` as a company will report a clean 100% and be wrong.

**Rewind (P4).** The inverse is exact and composes with the trace count, because `Random()` is the only
thing that moves `_random`. Two corrections to the probe as written: the state is not in a `DATE`
chunk — it is `random_state[0]` and `random_state[1]` in the miscellaneous chunk
([`misc_sl.cpp:101`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/saveload/misc_sl.cpp#L101));
and "call sites non-empty" fails by construction on an interval that holds no month boundary, which on
the empty map is most of them. Zero steps is the expected answer for a short rewind, not a red flag.

**One word (P5).** Release compares one word every hundred frames, debug compares two every frame, and
the pair is accepted by the first and rejected by the second. The reservation is about how the probe is
run: a `RANDOM_DEBUG` build calls itself `dbg_seed-<rev>`
([`network_game_info.cpp:59`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/core/network_game_info.cpp#L59)),
so a release client refuses the revision before any seed is compared. The check has to be exercised, not
joined.

**Spread (P6).** The ordering is the content ordering of the stream, and the empty arm is the one that
matters: with nothing that draws, reseeding changes a number nobody reads and the two arms stay
identical. Timing each first divergence needs the runs.

### Which claim fails first

C1, and not where the probe looks for it. C1 says draws happen at event sites, so the count is a
property of world content rather than elapsed time. The mechanism survives: draws do happen at event
sites. The inference does not. The subsidy timer is a clock — one draw a month, on a map with as
little content as the engine will accept — so on a nearly empty world part of the count is a function
of elapsed time. C1's conclusion fails before C4 is ever measured, and that is a model failure, not an
engine one.

The empty map is also not something a stock new game will give us. `difficulty.number_towns` bottoms out
at five towns scaled by map size ([`town_cmd.cpp:2402`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/town_cmd.cpp#L2402)).
The only townless world is the editor's empty one — and the engine will not start it: `afterload.cpp`
refuses any world with no town in normal mode
([`afterload.cpp:826`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/saveload/afterload.cpp#L826)).
The refusal is symmetric: a client runs the same `SafeLoad` on the map it is handed, in the same mode
([`network_client.cpp:865`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_client.cpp#L865)),
so a launcher that supplies a townless world is answered with a savegame error and a dropped join, at the
door and before the first tick.

## P2 — the null map, scored

Two arms, one build: OpenTTD 16.0 at `d48d693d7f` with `RANDOM_DEBUG` and one added console command
(`gamespeed`, patch sha256 `3f502bc3…`), a 64×64 flat map, generation seed 42, trees off, industry
density funded-only, disasters off, subsidies at the stock duration, and a null-video spectator client
joined before the census started. Arms run at 1000% speed. A 20-day control at 100% speed produced
byte-identical draw lines over the first 126 entries, so pacing is not a variable in what follows.

| Prediction | Measured |
| --- | --- |
| P2.1 — 10,000 ticks (135 days) leave the trace empty | **4,948 draws in 136 days.** 4 from `subsidy.cpp:455`, 2,002 from one failed passenger-subsidy search, the rest from a single town's houses. |
| P2.2 — 60,000 ticks (810 days) produce at most one draw | **17,730 draws in 811 days.** 26 from `subsidy.cpp:455`, 1 from `industry_cmd.cpp:3109`, 5,005 from two failed subsidy searches, the rest from the town. |
| P2.2 — the industry daily draw lands once, at day 497 | **1, at day 496** (`0xAE010`, 496 days after the first traced day). |
| P2.2 — the disaster timer draws when its delay expires | **0**, against a 16% chance of expiring inside the window. |
| P2.3 — the ambient callback adds 16 draws a tick | **not run.** Nothing in hand sets the misc bit. |

The right-hand column is the prediction sheet's arithmetic, not the page's. The page's two arms fail;
the numbers read from the source — four monthly draws, one industry draw near day 497 — are exact.

**The null map is not a map the engine will start.** One town is the floor: `custom_town_number = 1`
with industry density funded-only and no trees, and even then the trace records about 22 draws a game
day, at 2,705 bytes a day. The "empty" world P2 describes does not exist at the pin.

**A failed search is the expensive draw.** In the months the subsidy generator decides to offer a
passenger subsidy — one month in eight — `FindSubsidyPassengerRoute` retries up to a thousand times and
each attempt draws ([`subsidy.cpp:241`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/subsidy.cpp#L241)).
On a one-town map there is no valid route, so the retry spends its whole budget: 1,001 draws in a single
month, 5,005 across the 811-day arm. That is two orders of magnitude more than the timer draw it was
meant to be, and nothing in the model predicted it.

**The company column, first reading.** Every one of the 17,730 lines carries owner `10`, `OWNER_NONE`.
There is no company in this world, so that says nothing yet about P3 — but it does show that the
ambient draws, which are nearly all of them, are attributed to nobody.

### Two towns, for comparison

Same seed, same settings, `custom_town_number = 2`. The arms were re-run to see which of those numbers
belong to the calendar and which belong to the content.

| 811 days, seed 42 | one town | two towns |
| --- | --- | --- |
| draws, all | 17,730 | 29,872 |
| monthly `subsidy.cpp:455` | 26 | 26 |
| industry daily `industry_cmd.cpp:3109` | 1 | 1 |
| house cargo `town_cmd.cpp:605` + `:566` | 5,580 | 22,493 |
| failed passenger search `subsidy.cpp:241` | 5,005 | 2,002 |
| other searches `subsidy.cpp:298` + `:364` | 0 | 950 |
| trace size | 2.19 MB | 3.70 MB |

The two draws the model called calendar events did not move by one. Everything that reads content moved,
and not monotonically: the second town made the passenger search *cheaper*, because it can now sometimes
find a route instead of spending the whole retry budget. So "draws scale with content" is also too
simple — content changes which searches converge, not only how much of them runs.

That sharpens the earlier verdict. C1's clock is real and it is content-blind: 26 monthly draws either
way, one industry draw either way, and both are exact. What fails is treating the count as one quantity.
It is at least two — timer draws that the calendar owns, and search draws that content owns — and only
the first is predictable from the model the page states.

### The admin town, and four laws instead of one

A world cannot be loaded without a town, so the null map cannot be *empty* — but it can be *declared*. One
minimal town, nothing built near it, named in the manifest as scaffolding rather than content. It is not
inert, though, and the two reasons are the useful part:

- every house tile produces cargo draws every tick (`town_cmd.cpp:566`, `:605`) — the per-content class;
- a town with no stations and no funding still draws once a month and grows in **one month in twelve**:
  `t->fund_buildings_months == 0 && CountActiveStations(t) == 0 && !Chance16(1, 12)`
  ([`town_cmd.cpp:3963`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/town_cmd.cpp#L3963)).

So the admin town costs a known amount and moves on its own now and then. What it buys is that the cost is
*exact*: the trace names the call site, so the census subtracts the scaffolding's draws and publishes the
subtraction. The honest sentence is not "the trace was empty", it is "the trace held these draws, of which
this many belonged to the declared scaffolding".

The two-town arm then splits the count into laws that can be stated separately, and the measured numbers
say which is which:

| class | scales with | one town | two towns | closed form? |
| --- | --- | --- | --- | --- |
| tile loop | **area**, every tick | — | — | yes: `2^(logX + logY − 8)` calls a tick, one draw each with the ambient bit. Unmeasured; P2.3 is blocked |
| per entity, per month | **number of entities** | 26 | 52 | yes: one growth draw per town per month, exactly doubled |
| per world, per month | nothing at all | 26 | 26 | yes: the subsidy timer and the industry daily, unchanged |
| per event or search | **content, not monotonically** | 5,005 | 2,002 | no — this is the class that has to be measured |
| per command | the company that issued it | — | — | no — needs a company; P3 and P7 both wait for it |

Three of the five are arithmetic. Only the search class and the command class need a run, and the command
class is the one the per-company question is actually about. So "can the draws be predicted" has a better
answer than yes or no: **predict per class**. A chunked map is then the easy case — 64² is the engine's
smallest map, the tile class adds linearly with area, so a 256² map is sixteen 64² units and 256 tile draws
a tick. That is the chunk boundary this study can defend, and it is division rather than measurement.

### Inert chunks, and the one-tile border

A bigger map is mostly water, and water is tempting as the free case: a 64² chunk of open sea that nothing
touches. It is free, but not because it is water — because of two accidents that have to be checked.

`TileLoop_Water` does almost nothing
([`water_cmd.cpp:1328`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/water_cmd.cpp#L1328)): if
the tile is water it calls `AmbientSoundEffect`, and if the tile is marked **non-flooding** it returns. A
water tile that still has something to flood walks its four diagonals and floods it; when nothing is left
to flood it marks itself non-flooding and goes quiet for good. The rest of the tick path — drying up, the
construction calls — draws nothing; every `Random()` in that file is in river and canal building.

So the chunk draws nothing **provided the ambient sound bit is clear**, and it draws sixteen times a tick
if it is set, exactly like grass, because the callback's assert admits water as a first-class tile
(`newgrf_generic.cpp:241`). That inverts the intuition twice: water is inert only while P2.3 remains
blocked, and the one probe that would make the tile class *measurable* would also make every chunk
non-inert.

**And inertness is not a property of a chunk.** Flooding walks diagonally, so land one tile outside can
make a water tile active; a station's catchment reaches across the line; a ship crossing the edge draws
breakdowns from its own tick. The unit that can be called inert is **a chunk plus its one-tile border**, and
the border has to be water or nothing for the claim to hold.

**What that buys, and what it does not.** The engine still *visits* every tile on the LFSR schedule — there
is no switch to skip a region — so an inert chunk saves no simulation in the running server. What it saves
is the count: if a chunk's tiles never draw, omitting them from a re-derivation leaves the draw stream
byte-identical, so the predicted cost of a map is `16 × (number of non-inert chunks)` per tick plus the
entity, world, search and command classes. That is the chunk boundary as arithmetic again — and on a
4096² map with a sea in it, most chunks are the cheap kind.

### A ship on open water draws nothing

The sharp version of the chunk question: a large all-water map, one ship crossing it. Logically only the
chunks the ship occupies need to know it exists — ships do not collide, road vehicles do not collide, and
OpenTTD has no traffic blocking at all. Only trains interact physically, through signals and crashes, and
aircraft interact through a shared airport, which is not the same as sharing a chunk.

Mechanically the obstacle was never the vehicle, it was the one shared stream: omit a ship from a client's
world and the client draws fewer values than the server, so every later draw shifts. But the per-vehicle
draws are **gated**, and the gate is a setting. The breakdown draw returns before it touches the generator
both when breakdowns are disabled and when the vehicle is stopped or crawling
([`vehicle.cpp:1326-1338`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/vehicle.cpp#L1326-L1338)).
Every other draw in the ship, road and aircraft tick paths is in a build, crash or delete path — the
`random_bits` assignment and the crash direction changes, not the ordinary tick.

So with `vehicle_breakdowns = none`, no station or depot in its orders, and no trains on the map, **a
crossing ship makes zero draws**. Its existence is invisible to the stream, a client may omit it without
drifting, and no forgery is required. That is the cheap version of a partial view — and it is free
precisely because the vehicle cannot influence anything that draws.

What turns it back on is a list, and it is short: breakdowns (one draw per vehicle per tick once enabled),
a station or depot in the orders, a crash, a loaded vehicle at a dock, or any train. Those are the
interacting classes, and they are where a chunk boundary stops being free. It is also the experiment that
would settle the chunk claim properly: one ship on a 256² sea, breakdowns off, expect the draw rate to
stay at the timer classes and not scale with the water.

### Pathfinding is draw-free, and ships already chunk

Two facts make the chunk argument cheaper than it looks, and one of them corrects a natural reading of how
orders work.

**No pathfinder touches the generator.** `grep -r "Random\|Chance16" src/pathfinder/` at the pin returns
nothing. YAPF is deterministic and draw-free, so a path may be recomputed, cached, skipped or done
somewhere else entirely without moving the stream by one step. That is the strongest kind of freedom the
census can have: everything the count depends on is in the world state, and nothing in the search.

**Ships already have a chunk graph.** A ship path is found in two levels: a high-level path over **water
regions** — 16×16-tile squares, subdivided into interconnected patches — followed by YAPF restricted to
that corridor
([`yapf_ship.cpp:214`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/pathfinder/yapf/yapf_ship.cpp#L214),
`RestrictSearch` at `:235`; region edge length 16 in `water_regions.h`). So a long sea crossing is not a
tile-by-tile A* at all: it is a corridor of patches with a lookahead, and the per-tile work is a handful of
`Trackdir` choices inside it.

Which means the engine's own locality unit for water is **16²-with-patches**, not 64². A chunk design that
aggregates to 64² blocks throws away the patch labels the pathfinder already maintains — a 64² block is
4×4 regions, and it is the regions that are connected. If the study wants a chunk boundary it can defend,
this is the one to adopt rather than invent.

**And orders do not name tiles.** An order carries a `DestinationID` — a pool index for a station, waypoint
or depot — reached through a `VehicleOrderID`, which is "the index of an order within its current vehicle"
([`order_type.h:18`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/order_type.h#L18)). The
indirection is real, and it is object-addressed rather than tile-addressed: the vehicle does not hold a
coordinate, it holds a reference to a thing that has tiles. "Go to *xy*" is therefore a different contract,
not a cheaper one — and it is the contract Railhead's commands already use (`rh air airport tile=198,412`),
which is one of the quiet reasons a model-driven run and a script fleet are not quite the same experiment.

### The count lives on three clocks

The oldest complaint about this engine is that nobody can say what a tick is, because it is several things
at once — and the pin says which, and which of them is a setting.

- **A tick** is 27 ms of real time at normal speed (`MILLISECONDS_PER_TICK = 27`) and one seventy-fourth of
  a *physics* day (`DAY_TICKS = 74`). It is the unit of motion and the unit of the generator.
- **A calendar day** is 74 ticks **by default only**. `economy.minutes_per_calendar_year` stretches it: each
  tick adds `DAY_TICKS` to `sub_date_fract` and the day only advances when the sum passes a threshold
  derived from that setting, so a longer calendar year means more than 74 ticks per day
  ([`timer_game_calendar.cpp:102-110`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/timer/timer_game_calendar.cpp#L102-L110)).
  It is the unit of every timer, and therefore of towns, subsidies and industry changes.
- **A price** is a function of *aging periods*, not ticks and not quite days:
  `GetTransportedGoodsIncome(…, transit_periods, …)`, with the periods scaled by `economy.cargo_aging_rate`
  ([`economy.cpp:955-964`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/economy.cpp#L955-L964)).
  A period is 185 ticks — two and a half days by default — and a NewGRF can set it per engine, so the unit
  the price is counted in is itself a property of the vehicle.

So the three quantities the lament names — how long a day is, what a delivery is worth, how quickly a train
bleeds speed — are counted on three different clocks, and at least two of them are settings. Change the day
length for a play style and the same journey takes fewer days, so it pays differently; change cargo aging to
compensate and the subsidy timer is still counting months you just lengthened.

Which lands directly on this study's numbers. The classes in the four-law table do not share a clock: the
tile loop is per **tick**, town growth and subsidies per **calendar month**, searches per **event**, draws
per **command**. "26 subsidy draws in 811 days" is therefore not a portable fact — it is a fact about
`minutes_per_calendar_year`, `cargo_aging_rate` and `vehicle_breakdowns` as much as about the engine. Two
runs with different play-style numbers are not comparable at the same seed and the same map, which is the
lament formalised.

The four provenance fields are not enough. A census manifest needs the rate settings beside the map and the
seed: day length, cargo aging, breakdowns, and the engine's tick constant. Our arms recorded the seed and the
map, and put `subsidy_duration` and `disasters` back to stock by hand — which is the right instinct and not
yet a rule.

### The fourth clock: the fleet

The three-clock list above was incomplete, and the missing one is the least like a setting. **Which
vehicles exist in year Y** is a function of the NewGRF set and the calendar together: every engine carries
an `intro_date` and three reliability phases counted in months
([`engine_base.h:48-56`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/engine_base.h#L48-L56)),
and even the horizon at which ageing stops is *derived* — `_year_engine_aging_stops` is the maximum of 2050
and every loaded engine's `base_intro + lifelength / 2`, across the current climate
([`engine.cpp:731-748`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/engine.cpp#L731-L748)). Add a
GRF with a late enough engine and the ageing horizon moves; change the climate and it moves again.

So the fleet schedule is a fourth clock, it is measured in calendar months, and it is not a setting — it is
an emergent property of the GRF set. Which is why the manifest needs the NewGRF list as well: the load gate
already refuses a mismatched set (`STR_NETWORK_ERROR_CLIENT_NEWGRF_MISMATCH`), so the set *is* part of the
world's identity, and a run's "available transport in 1960" cannot be reconstructed from the engine version
alone.

### Three numbers, one of them repeated

The cleanest statement of the lament: a vehicle occupies three quantities at once — the game date, its
position, and the sprite on screen — and in this engine the second and third are **the same number**. There
is no interpolation in the renderer: the only uses of the word in the source are the terrain generator and
the framerate display, and the viewport draws at `v->x_pos, v->y_pos`, the integers the physics wrote.

So the decoupling is half done. The date is already separable from motion, through
`minutes_per_calendar_year`; motion and rendering are not separable at all. "Slow motion" for the calendar
exists and is a setting; "slow motion" for vehicles would mean drawing between ticks, which the viewport
does not do — and that is the cheapest possible place to start, because rendering never touches the
generator.

Which is where owning the sync pays off. A native server paces every client from one frame counter, so all
peers advance together; a terminating proxy sends `_frame_counter_server` and `_frame_counter_max` per
connection, so one client can be run fast and another slow — at the same price as fogging, because the seed
it must send is the one matching *that* client's world, and knowing it means simulating that world. Superspeed
and slow motion are purchasable, and the purchase is a simulator per view.

### Water plus water, for N years

Stack water chunks and, with two conditions held, the count stops depending on anything but the calendar.
This is the case where the study can predict a world instead of measuring one.

On an all-water map with no vehicles, no stations, no industries, the ambient bit clear, breakdowns off, and
one **islanded** admin town — a town whose first growth attempt has nowhere to build — the draws per game
year are:

| class | draws per game year | at 64² | at 256² | at 4096² |
| --- | --- | --- | --- | --- |
| subsidy, per month | 12 | 12 | 12 | 12 |
| town growth check, per town per month | 12 | 12 | 12 | 12 |
| industry daily, from the map-size counter | `365 · 2^(logX+logY) / (31 · 65536)` | 0.7 | 12 | ≈3,000 |
| tile loop | 0, or `2^(logX+logY−8)` per tick with the ambient bit | — | — | — |
| house cargo | constant per tick once the town cannot grow | measure once | | |

Two things fall out that are worth more than the table.

**Water is free; area is not.** Adding water chunks adds no draws at all in the first two classes and none
in the tile class. But the industry daily counter is initialised as `(1 << map_size) / 31` — it is an
*area* clock, not a content one (`economy.cpp`, `StartupIndustryDailyChanges`), so the same empty sea draws
about eight times a day at 4096² and essentially never at 64², with no industry anywhere on the map. A
bigger world is not a bigger version of the same experiment; it is a different rate.

**The only leak is town growth, and it can be plugged geometrically.** The growth check fires in one month
in twelve regardless, so the *draw* is safe; the risk is the outcome, because a grown town adds houses and
houses draw cargo every tick. Put the admin town where it cannot build — a one-tile island in the sea — and
growth attempts fail while the monthly draw continues, so the count stays closed-form and the world stays
static. The scaffolding is then not merely declared, it is *inert*, which is the difference between a
subtraction and a guarantee.

Which makes the golden line richer than "we kept the saves". With these settings the draw stream for N years
is **derivable** from the map size and the calendar before anything runs, and the run is then a check rather
than a discovery. A prediction with a free falsification is the strongest object this study has produced —
and it is P1's discipline applied to a whole world instead of a probe.

### Cargo is production plus decay, and the decay is the signal

A grid that controls cargo flows changes the biggest content class in the census, and it does so in a way
worth stating precisely, because cargo turns out to be two classes wearing one name.

- **Production** is drawn per entity. A town house draws through `TownGenerateCargoBinomial` — one draw per
  cargo type per call, and the binomial is what decides the *amount*
  ([`town_cmd.cpp:566`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/town_cmd.cpp#L566)) — and an
  industry draws around its monthly production change. A grid that fixes its entities fixes this rate, so it
  is a design parameter rather than noise. It does not vanish, and it still costs trace bytes, but it does
  not confound anything: the same world draws the same amount in every arm, so it cancels in a comparison.
- **Movement draws nothing.** `src/linkgraph/` contains no `Random` and no `Chance16` at all. Distributing
  cargo along the graph is deterministic; the grid controls the graph, so the grid controls this cost
  completely — it is zero unless something decays.
- **Decay draws.** `StationCargoList::Truncate` calls `RandomRange` to choose which packets to drop
  ([`cargopacket.cpp:794`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/cargopacket.cpp#L794)),
  and it is called from `TruncateCargo` in exactly two places: cargo that has not been picked up for 255
  ticks is discarded, and cargo waiting above the station's limit is cut down (`station_cmd.cpp:3994`,
  `:4114`).

So the answer to "do the base cargo draws matter" is: **not in the comparison, and not at all in a
provisioned grid.** Identical content draws identical production, so it cancels; movement is draw-free; and
decay only happens when a queue is abandoned or over capacity.

Which makes the decay class the most useful number in the trace. **Every decay draw is a queue nobody
served.** A well-designed grid has none, and a grid that has some has just been told, by the generator
itself, where the flow failed — which is contested corridors' "corridor contested" metric, measured for free
by the instrument that was supposed to be about randomness.

### A single clock is a well-balanced system, and not a game

The price formula makes the previous section concrete, and it says exactly what "well balanced" costs.

Income is linear in distance and in a time factor: `dist × time_factor × pieces × payment`, where
`time_factor` sits at its maximum while transit is under a cargo-specific number of days, falls by one per day
for a while, then by two, then decays asymptotically to a floor
([`economy.cpp:985-1017`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/economy.cpp#L985-L1017)).
So revenue per tile is a function of **transit days and nothing else.**

Now require what the last message asked for — vehicles that never slow. Transit days become
`distance / speed`, a constant of motion, so income per delivery is `dist × (255 − k·dist)`: a downward
parabola with **one** optimum, solvable on paper, independent of route, terrain, junctions or the player. That
is what well balanced means in the engineering sense: a single solution and nothing to tune.

And it is precisely why the game does not do it. Real vehicles accumulate speed per tick, lose it on curves
and slopes and at signals, and the loss is **not linear in distance** — a short route pays disproportionately
for its acceleration. That non-linearity is where strategy lives, and it is also where the second clock
appears: motion and the calendar stop being proportional, and every later quantity inherits the gap.

Which leaves two ways to be well balanced, and they are opposites. Collapse the clocks — constant speed, one
solvable balance, no game. Or keep several clocks and **name them**, so a quantity can be stated in the unit
it is actually measured in. The original engine did neither on purpose, which is why the lament exists; a lab
that owns its sync gets to choose, and `local-time` is the vocabulary for choosing the second.

### Who got the on-time delivery?

The natural reading of "transit days" is wrong in two ways, and both are worth knowing before anyone prices
a route by hand.

**Only time aboard counts.** `periods_in_transit` is advanced by `VehicleCargoList::AgeCargo`, called from
the vehicle tick ([`vehicle.cpp:1021-1026`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/vehicle.cpp#L1021-L1026)),
and there is no equivalent on `StationCargoList` at all. So:

| the month in the question | counted? |
| --- | --- |
| a month **loading** at the platform | **no** — the cargo is still the station's |
| a day **in a depot**, cargo aboard | **yes** — the vehicle ages its cargo whether it moves or not |
| a year **crossing the map** | yes, one period per 185 ticks |
| a week **unloading** | **no**, once it is off the vehicle |
| waiting at an interchange | **no**, however long |

**And a period is not a day.** It is `Ticks::CARGO_AGING_TICKS = 185`, two and a half days, and
`PROP_*_CARGO_AGE_PERIOD` lets a NewGRF change it per engine. So two trains carrying the same cargo over the
same distance can pay differently because one of them was defined to age its cargo faster — the clock is a
*vehicle property*, which is a sentence that would be strange in any other engine and is normal here.

So the answer to "who got the on-time delivery" is: nobody, in the sense you meant. The shipment is scored on
the loaded legs only, which is why a consolidation hub is price-free — wait as long as you like at the
interchange. What the station charges instead is a different clock: the rating updates every 185 ticks, and
`time_since_pickup` saturates after 255 of those — around 637 days — at which point the cargo is truncated,
which is the draw we met above. Patience is subsidised for about two years and then the cargo is destroyed.

### A NewGRF can turn the clock off, and the geometry collapses

The aging period is a raw 16-bit word with no validation at all: `ei->cargo_age_period = buf.ReadWord()`
([`newgrf_act0_trains.cpp:286-288`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/newgrf/newgrf_act0_trains.cpp#L286-L288),
and the same three lines in the ship, road and aircraft handlers). And the vehicle tick skips ageing
entirely when the value is zero (`if (v->vcache.cached_cargo_age_period != 0)`).

So **`0` means cargo never ages**, and one and the same field spans "never" (0), "ages 74 times a game day"
(1), and "ages every 65535 ticks" (65535). A NewGRF can therefore make one class of vehicle age-free — which
is an HTTP packet with an infinite TTL, and it is one property away.

What it cannot do is wrap the counter. `VehicleCargoList::AgeCargo` stops at `UINT16_MAX` deliberately: the
age saturates rather than rolling over, which is the one guardrail in the mechanism and the reason a long
enough trip cannot become a short one.

The packet reading is close enough to be useful: a `CargoPacket` carries a header (`periods_in_transit`,
`source`, `first_station`, `next_hop`), a payload (`count`), a hop-free transport (the link graph draws
nothing), a TTL of its own at the station (`time_since_pickup` to truncation), and a drop that draws. A
network where every hop is free and only production and drop cost anything.

Which is why the clock is doing more work than it looks. Turn ageing off and the time factor is pinned at its
maximum, so income becomes `distance × 255 × pieces` — strictly increasing in distance, with no cost to
waiting. The optimal network under that rule is a star: one hub, the longest possible hops, and no reason to
localise anything. The 2.5-day period is what makes short-haul viable at all, and the per-engine override is
what lets a fleet arbitrage it — the same cargo, the same distance, a different price, because it rode a
different engine.

### One price, and a lottery of route multipliers

There is no region in the economy, and it is worth being exact about how completely absent it is, because
that absence is what a regional study would have to build.

Income is `distance × time_factor × pieces × current_payment`, and `current_payment` is a **global** figure:
one base rate per cargo type from the NewGRF, scaled by economy inflation
([`economy.cpp:792`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/economy.cpp#L792)). A tonne of
coal is worth the same per tile whichever corner of the map accepts it. Nothing in the formula knows where
the delivery happened beyond how far it travelled.

The only regional instrument in the engine is the **subsidy**, and it is a lottery rather than a price: it
multiplies the profit of one delivery by 1.5, 2, 3 or 4 depending on a difficulty setting, for one cargo
between one pair of stations, for a fixed duration, granted by the monthly `RandomRange(16)` draw
([`economy.cpp:1122-1128`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/economy.cpp#L1122-L1128)).
A route-specific multiplier is as close as this engine gets to a spot price, and it is closer to a contract
than a market.

Nor can the two obvious extensions add one. A NewGRF sets `initial_payment`, which is a global base. A
GameScript can *read* a price (`GSEconomy::GetPrice`) and cannot set one — and, sharper still, **there is no
cargo-delivered event at all**: the twenty-six GameScript event types cover vehicles, companies, subsidies,
industries, towns, disasters and story pages, and not one of them is a trade. So even *observing* the
economy means sampling station and vehicle cargo every tick and diffing it.

Which settles where a regional economy has to live. The engine moves the cargo; the proxy prices it. That
makes the price surface the third thing the proxy owns, after plans and the clock — and it reframes
"politics" as an intervention on prices rather than on ratings: a subsidy you can buy, a tariff you can set,
a corridor you can make expensive. None of that is a patch to OpenTTD. All of it is a ledger beside it.

### The checkerboard is a protocol, and the engine enforces only space

Alternate the cells, alternate the slots, and every vehicle knows from the tick alone whether it is allowed
in a square: `tick mod 2` gives the colour, so the rule needs no coordinator, only a shared clock. That is
the one thing the shared tick is genuinely good for, and it is worth stating because everything else in this
study treats the shared clock as a liability.

The engine will not enforce it, in either half. **Space it can do**: rail signals of every kind, and one-way
road tiles through `DisallowedRoadDirections`
([`road_type.h:85`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/road_type.h#L85)). **Time it can
express**: `Order::wait_time` is literally "how long in ticks to wait at the destination"
([`order_base.h:53`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/order_base.h#L53)), and
`Commands::SetTimetableStart` anchors a schedule to a tick. So a cooperating vehicle can be *told* to hold
through its forbidden interval.

What it cannot do is price. YAPF's cost function is geometric — slopes, curves, signals, track types — and
contains no money term anywhere; the pathfinder is as price-blind as it is draw-free. So a toll cannot steer
a native path. The checkerboard is therefore enforced **economically**: the proxy prices the wrong-colour
square in the wrong slot, and the agent's score does the avoiding. Which means the price surface has to be
visible to the agent before it decides, and the toll map becomes part of the brief — the same digest that
`one-log-many-times` is built around.

And the scheme instruments itself. A vehicle that is priced out of a block does not queue in it, and a queue
that does not form does not draw: `StationCargoList::Truncate` fires only when cargo is stuck. So the toll's
success is a fall in decay draws. A congestion toll with a free, exact meter is an unusually good deal.

### The toll as a premium: the engine supplies the tail, the proxy supplies the price

Read the checkerboard as insurance rather than as a congestion charge and the roles separate cleanly, which
is probably why the three tiers of contested corridors keep reappearing in it: YAPF is the driver on a shift,
signals are the software deciding who goes, and the price is the actuary's table.

The engine supplies the tail of that distribution and nothing else:

- **the hazard exists**: trains collide with trains of the *same* company when their positions overlap, and
  are excluded in depots, at different owners, and at any height difference over five pixels
  ([`train_cmd.cpp:3290-3326`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/train_cmd.cpp#L3290-L3326)).
  Signals normally make that impossible, so a hazard is something a company *builds* — an unsignalled
  section, a crossing — which is exactly the "block that must not be entered";
- **the loss is real but indirect**: the consist is destroyed, which is its capital value gone, and station
  ratings are modified. There is no fine;
- **it is observable at the instant**: `ScriptEventVehicleCrashed` is raised for both the AI and the game
  script ([`train_cmd.cpp:3256-3257`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/train_cmd.cpp#L3256-L3257)),
  so a proxy can book the claim the moment it happens;
- **ruin is a countdown**: a company past its loan limit starts `months_of_bankruptcy`, is announced at month
  four, and is deleted at month ten.

So the premium is the one thing the engine does not have, and it is the one thing an actuary needs. Which
means the loss distribution has to be *earned before it can be priced*: P(crash | skip) is a statistic, and
statistics come from the forks. The insurance model is downstream of the ensemble, not parallel to it — the
panel produces the table, the table sets the toll, the toll shapes the driving, and a crash either pays or
banks the ruin.

### Planes crash per tick of braking, not per landing

The postulate is right and the mechanism is exactly the one described. `MaybeCrashAirplane` is called from
the aircraft controller only when the brake flag is set **and** the aircraft is still faster than taxi speed
([`aircraft_cmd.cpp:1017-1019`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/aircraft_cmd.cpp#L1017-L1019))
— that is, on every tick of the landing roll. Holding in the pattern rolls nothing; braking over the runway
rolls the dice once per tick, so the exposure is the length of the roll.

The odds are worth knowing, because they are not small once multiplied by the roll:

```cpp
prob = (0x4000 << _settings_game.vehicle.plane_crashes) / 1500;   // else the setting is 0 and it returns
if (GB(Random(), 0, 22) > prob) return;
```

against a 22-bit draw, so: setting `0` never crashes, `1` is about 1 in 384,000 per tick, and the default `2`
is about 1 in 192,000 per tick. A twenty-tick roll at the default is roughly 1 in 9,600 landings. And the
short-strip branch ignores the setting entirely: a fast jet landing on a short strip uses `prob = 3276`,
about **1 in 1,280 per tick** — a twenty-tick roll is 1 in 64. That one combination is the whole reason
airports have a length, and it is the only crash path the difficulty setting cannot soften.

A crash is also worse than a lost aircraft: `MaybeCrashAirplane` sets every goods rating at the station to
`1` and truncates the station's cargo before the plane even falls.

### Revenue has a floor; cost has no ceiling

Take the hundred-year passenger train. The payment does not go negative and it does not go to zero: the time
factor bottoms out at `1` against a maximum of `255`, so a century-late delivery still pays about a
four-thousandth of a prompt one, on the same distance, with the same passengers.

What kills the company is the other clock. Running costs accrue **daily** — `RunVehicleCalendarDayProc` walks
the vehicle pool once per calendar day and charges upkeep
([`vehicle.cpp:939-948`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/vehicle.cpp#L939-L948)) — so a
hundred-year trip is 36,500 days of cost against a payment that has already floored. Bankruptcy is then the
ten-month countdown, and the score is net worth, so it dies twice over.

The asymmetry is the balance statement worth keeping: **revenue is bounded below, cost is not bounded above.**
Lateness is not punished by a fine, it is priced at a floor while the meter keeps running — which is why
"deliver it eventually" is almost always wrong, and why the cost clock, not the price clock, is the one that
decides whether a route is viable.

## Can a script override the draws?

A question the C4 claim turns on, and the answer is in the source rather than in a run: **no.** Three
doors, all shut, plus the patch the fork probe already needs.

**An in-game script has its own generator.** GameScripts and AIs draw from
`ScriptObject::random_states[owner]` — one 64-bit `Randomizer` per owner, "game script uses
`OWNER_DEITY`"
([`script_object.hpp:354`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_object.hpp#L354)).
`ScriptBase::Rand`, `RandRange` and `Chance` all read that stream
([`script_base.cpp:18-36`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_base.cpp#L18-L36)).
The only contact the script subsystem has with `_random` is initialisation, and it takes a **copy** —
`Randomizer random = _random;` — with the header saying so: "`_random` does not get changed"
([`script_object.cpp:346`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_object.cpp#L346)).
There is no `SetRandomSeed` in the script API at all. A GameScript cannot override the world's draws,
cannot consume them, and cannot even nudge them.

**An admin-port script can only speak two mutations.** The admin protocol offers
`AdminRemoteConsoleCommand` and `AdminGameScript`, a JSON string handed to the running GameScript
([`tcp_admin.h:26-28`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/core/tcp_admin.h#L26-L28)).
The first runs console commands, and no stock console command writes `_random`: `newgame <seed>`
regenerates a world instead of substituting numbers into the running one, and
`game_creation.generation_seed` only applies to the next generation. An `autoexec.scr` has the same
command set and the same answer.

**A patched server can, and that is what P6 is for.** Railhead's patch adds `reseed <seed>`, which calls
`_random.SetSeed` behind `ConHookServerOrNoNetwork`. It is the only route, it is engine-level rather
than script-level, and it is only safe where nothing is checking: with a client attached, a divergent
reseed is caught at the next sync frame, which is exactly the check P5 exists to price.

The consequence for the study is not a footnote. The engine **already has per-company streams** — for
scripts. `random_states` is indexed by owner across all nineteen owner slots, and the world stream is
kept shared on purpose, because that shared stream is what the desync check compares. So C4's question
has a sharper answer than the census can give it: a draw is attributable to a company precisely when it
came from that company's script stream, where attribution is exact by construction, and unattributable
when it came from `_random`, where it is unattributable by design and not by accident of logging.

That also bounds P4. A savegame carries the world pair in the miscellaneous chunk **and** up to nineteen
more pairs in `SRND` ([`randomizer_sl.cpp:19-45`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/saveload/randomizer_sl.cpp#L19-L45)).
Rewinding `_random` is exact for the world and silent about every script, and a reader that says
otherwise is overclaiming.

## Can the draws be predicted from the seed?

Values yes, counts no — and "look synced" is a third question with a different answer.

**Values are a counter, and the count is the only unknown.** The step is invertible: the inverse P4
states recovers the previous pair exactly on a million random pairs, and a hundred thousand steps
forward and back returns the seed (`probes/rng/stepcheck/`). So from a known state and a known number
of draws, every value the generator will produce is computable offline. There is **no jump-ahead**: the
`+1` in each half carries, so the map is not linear over GF(2) and there is no exponentiation shortcut —
draw *n* costs *n* steps. That is cheap in practice: ten years of a one-town map is about 80,000 draws,
milliseconds in C++. The obstacle is not the arithmetic, it is that nobody can tell you the count
without simulating the frames.

**Counts are the P2 result, restated.** One town draws about 22 times a game day, two draw about 36, and
a failed subsidy search is 1,001 draws in a single month. The draw count between two frames is a
property of the world, so `f^n` needs an *n* that only simulation produces.

**"Mock enough to look synced" does not need prediction at all.** The client compares its own
`_random.state[0]` — and, in a debug build, `state[1]` — against the seeds the server sent, at the frame
the server named ([`network_client.cpp:229-240`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_client.cpp#L229-L240)).
The protocol never fixes the client's state to the server's, and the client does not re-seed itself at
the check. So a client that assigns `state = the seed it just received` before comparing passes every
check forever while computing nothing.

Which means the desync check establishes "you computed the same thing" — for a client that reports what
it computed. It is an accident detector: floating point, threading, uninitialised memory, a load order
that differs. It is not evidence that work happened. C3's phrase "and only if the client reaches the
check" is the half of this the page already had; the missing half is that the value checked is the
client's own report. The claim worth trusting is smaller than "the client would notice": it is that a
client which *does* compute and disagrees is caught within `sync_freq` frames.

**The useful version of the idea is replay, not prediction.** `Random()` is already out of line in a
`RANDOM_DEBUG` build, so it can be made to return a recorded sequence instead of stepping the state.
Two arms could then share one stream, and any divergence would be content rather than luck — which is
exactly the device P6 wants. The catch is the count again: one global replay drifts as soon as an arm
draws a different number of times, so holding randomness constant needs the stream keyed by call site.
That is a per-site stream, which is the per-company-stream proposal one level finer — and it is the
same trade the engine already refused to make for the world stream.

## A savegame is a position, not a history

The join path takes a savegame and asks one question: does it load? `ReceiveServerMapDone` hands the
downloaded bytes to `SafeLoad`, and on success it sends `MapOk` and the client is in the game
([`network_client.cpp:847-880`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_client.cpp#L847-L880)).
Nothing compares the file's generator state — or its world — with the server's. Acceptance is nearly
unconditional, and the first disagreement the client will ever hear about is the next sync comparison.

Nearly, not quite: the load has three gates. The savegame version must be loadable, the NewGRF set must
match or the load fails with `STR_NETWORK_ERROR_CLIENT_NEWGRF_MISMATCH`
([`afterload.cpp:714`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/saveload/afterload.cpp#L714)),
and the world must contain a town
([`afterload.cpp:826`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/saveload/afterload.cpp#L826)).
The third is the only *content* invariant in the set, and it is odd company for the other two: a map with
no town cannot be loaded in normal mode at all, while a map whose last town disappeared at runtime would
never be checked again, because nothing re-tests it. It is a door policy left over from the scenario
loader, not a law about the world.

The window that buys is set by the build, not by the protocol. A release build sends one 32-bit word
every `sync_freq` frames — 100 by default, and `sync_freq` goes down to `0`, which makes the condition
always true and the check every frame
([`network_server.cpp:1741-1748`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_server.cpp#L1741-L1748)).
A `RANDOM_DEBUG` build already checks both words every frame. So a client can be running a foreign world
for up to a hundred frames, or for none.

And "if it syncs, it syncs" is the right way to say it, because a savegame holds a position rather than a
history. `random_state[0]` and `random_state[1]` are eight bytes of counter; `SRND` adds nineteen more
pairs for the scripts; nothing in the file says which calls produced them. A world that required a
thousand bribes and a world that required none differ by a thousand steps and are, in the file, two
positions. Inverting between two saves recovers the *count* and nothing else — which is exactly C2, made
operational, and why P4 is worth having.

So the three artefacts answer three different questions and none substitutes for another:

| artefact | what it holds | what it can answer |
| --- | --- | --- |
| savegame | state, including the stream position | where the world is, and how many draws separate two of them |
| action log | the decisions and their ticks | what was chosen, and therefore the plan |
| `RANDOM_DEBUG` trace | consumption, per draw | who drew, at which call site, at which tick |

Which is also the corpus rule for the other study: a save is a position, so a corpus of saves without the
log is a set of positions, not a set of histories.

## The politics reading

The three "political" channels are three different kinds of draw, and the distinction is the whole
argument:

- **Subsidies** are calendar draws — 26 in 811 days, content-blind, owned by nobody. They belong to P2's
  timer class.
- **A bribe** is a command-time `Chance16(1, 14)`, so it is one of the few draws that carries a company
  (`town_cmd.cpp:3673`), and its failure is punitive: six months unwanted and the rating cut down. It is a
  draw with a name attached to it.
- **Shares** do not exist in this version — `BuyCompany` settles a bankrupt rival and there is no equity
  market to trade in.

So a policy layer over politics is a policy over the smallest draw class in the census: one draw per
bribe attempt against roughly twenty-two ambient draws a game day. That is either the argument for
building per-company streams for that class in particular, or the argument that the class is too small to
carry the idea. It is a measurement, and it needs a company, which is the same prerequisite P3 and P7
already share.

## What a native client will accept

The question the last four sections reduce to, and it has an exact answer in the protocol rather than in
a policy. A stock client is a **command bus plus a re-simulation**. The server's authority is over three
things — the map, the command stream, and the tick — and over nothing else.

| the server decides | how it reaches the client | what the client checks |
| --- | --- | --- |
| the world | a savegame, `ServerMap*` | that it parses. Nothing else. |
| what happens | `ServerCommand`: company, frame, command, arguments | that it can execute it at that frame. No ownership test, no result comparison. |
| when | `ServerFrame`: the frame counters | nothing |
| the draws | **not sent** | one 32-bit word of position, every `sync_freq` frames |

Two lines of code carry most of that. `NetworkExecuteLocalCommandQueue` sets `_current_company =
cp->company` and dispatches, for a company the client may not own
([`network_command.cpp:276`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_command.cpp#L276));
`CommandPacket` carries no result field at all
([`network_internal.h:92-101`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_internal.h#L92-L101)),
so the client never reports what its execution produced. A server can run a whole economy with no player
in it and every native client will follow, as long as the frames line up.

**Which makes the answer to "how close can we get" unusually good.** If the map, the command stream and
the code agree, the draws agree — that is C1 and C2, and it is not something the harness has to engineer.
The synchronisation is *consequent*. The thing worth precalculating is therefore the **plan**: a start
state plus a command stream. Not the draws. Draws cannot be usefully precalculated, because the count is
content, and precalculating them would be both redundant and fragile — a recorded sequence desynchronises
the moment one arm consumes one draw more than another.

At 64² a fork state is about 10 KB: the empty scenario save is 9,840 bytes and a live one-town netsave is
12 KB. A thousand forks is a hundred megabytes of state and no new engine. That is what "precalculate some
things and let the rest fall out" costs on this map — and it is what makes Railhead's fork-and-reseed
cheap rather than clever: there is only one coordinate to move.

**The edge is a hard one, and it is not drift.** A client whose frame does not match the command's frame
does not disagree quietly; `NetworkExecuteLocalCommandQueue` calls `FatalError("Trying to execute a packet
in the past!")` and the client is gone (`network_command.cpp:272`). That is the same class of failure the
`gamespeed 0` arm hit when the server outran the null client and the gate closed mid-run. So the envelope
is: any plan, at any pace, provided every peer reaches each named frame in order. The specification the
harness needs is a pace bound, not a draw bound.

**And the measurement that would settle it** is one arm: a native client, a server issuing commands for a
company, and a count of how many commands it accepts before the first divergence. That is P7's test with a
company on the other end, and it is still waiting on the same driver.

## P7 — common random numbers, one tick at a time

**Postulate, from review, not yet run.** If every peer agrees on the world stream's position at the start
of each tick — *assigns* it, rather than comparing it — then two simulations that agree on a start
become comparable: the first tick whose draws differ is the tick the worlds parted at, and each tick is
an experiment with a shared random start.

This is common random numbers, moved from run granularity to tick granularity. The engine already ships
the machinery: a `RANDOM_DEBUG` build defines `ENABLE_NETWORK_SYNC_EVERY_FRAME`, so the seeds are already
sent every frame. What changes is the verb.

**What it buys**, in order of value:

- a divergence localiser — the first differing set of draws names the tick, which is most of the residue
  this study says no probe removes;
- per-tick pairing — two arms that differ in one decision are scored against the same random start for
  that tick and every tick after it, so accumulated luck drops out of the comparison;
- a cleaner fork — a reseeded arm re-agreed at a tick boundary is the same experiment with one variable.

**What it costs: the diagnostic.** A peer that assigns the server's seeds cannot report a divergence,
because the divergence is erased before anyone can read it, and the accident class a desync check exists
for — float, threading, uninitialised memory — is swallowed at the same moment. Check and assign are
different modes and the engine needs both: comparison for production, assignment for experiments.
`sync_freq` already bottoms out at `0`, which is "every frame", so the check side is available today.

**What it does not buy.** Agreement is necessary, not sufficient. Two runs also need the same world, the
same command stream and the same code. And the agreement covers one stream of three families: `_random`
is synced and saved; `_interactive_random` touches no game state and is neither saved nor compared
([`random_func.hpp:43`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/core/random_func.hpp#L43));
and the nineteen per-owner script randomizers are saved in `SRND` and **never compared**. The last group
does affect the world, so a script that draws differently moves the world without tripping the check
until it happens to consume `_random` too.

**The test, when a company exists.** Same seed, same world: arm A untouched, arm B one command at a known
tick. Under assignment the per-tick draw digests must match up to that tick and differ from it. That is
the same command driver P3 is waiting on, which makes it the cheapest next probe in the set.

## The counter-case

Every probe can pass and the study still fail. If P3 confirms the prediction, the model is right and
the reason for a per-company split is gone — the value of the study is that it kills the idea for
the price of one build. The census also describes the engine we built, not the game we play: the
flag is ours, and a number taken on our build is not a fact about OpenTTD until the patch is pinned
and diffed the way Railhead is.

The residue no probe here removes: none of them can say which tile diverged. Rewind counts draws,
the trace names a call site, and a checkpoint diff names a tile. Three instruments, three answers,
and no probe substitutes one for another.

## Provenance and status

- OpenTTD 16.0 at `d48d693d7f`, plus one patch: a `gamespeed` console command lifted from Railhead's
  engine patch 0001, sha256 `3f502bc3…`, pacing only. The build is `-DRANDOM_DEBUG`.
- Map: 64×64 flat, generation seed 42, no trees, industries funded-only, one town, disasters off,
  subsidies at the stock duration. The arm starts a new game from those settings rather than loading a
  scenario, because the engine refuses a scenario with no town.
- Railhead `6158e15` is not the engine any of this ran on: its build script clones tag **15.3**, so a
  Railhead world is a 15.3 world and P6 will be a 15.3 measurement even though the page's pin says 16.0.
- Two arms recorded, with their traces and manifests in `probes/rng/runs/`: 136 days (sha256
  `9fab3d43…`), 811 days (sha256 `738adda3…`). P3, P4, P5, P6 and
  P2's ambient arm have not run. The four fields above are filled for P2 only.
