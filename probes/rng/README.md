# The P2 harness

Everything behind the two scored arms on
[the RNG study](https://james-gibson.github.io/that-train-dashboard/studies/rng-comprehension/).
One engine build, two arms, no second machine.

## What it is

`arm.sh <name> [scenario|none]` starts a dedicated server on `127.0.0.1`, attaches a null-video
spectator client so the `Random()` logging gate is open, and runs the world for `TARGET_DAYS` game
days, framed in game dates rather than wall clock. It keeps the server's `random-out.log` — the
`-DRANDOM_DEBUG` trace — and prints the draw count by call site and by owner.

```
TARGET_DAYS=135 ./arm.sh p2-135-s42 none
```

## The build

OpenTTD 16.0 at `d48d693d7f` (the pin the study cites), with:

```sh
cmake -S . -B build -G Ninja \
  -DCMAKE_BUILD_TYPE=RelWithDebInfo \
  -DCMAKE_CXX_FLAGS="-DRANDOM_DEBUG" \
  -DCMAKE_EXE_LINKER_FLAGS="-framework OpenGL"
ninja -C build openttd
```

- `RANDOM_DEBUG` is not a CMake option; it is a compile definition. It also switches on the
  per-frame, double-word network sync, and makes the build advertise itself to a network peer as
  `dbg_seed-<rev>`.
- On macOS, CMake may find X11's `libGL` instead of the OpenGL framework and fail the link on `CGL*`
  symbols; the linker flag above is the fix. Nothing else changes.
- `0001-probe-gamespeed.patch` adds one console command (`gamespeed`) copied from Railhead's engine
  patch 0001. It changes pacing only. The control is in the study: a 20-day arm at 100% and the same
  arm at 1000% produce byte-identical draw lines over their common prefix.

A dedicated server still needs a base graphics set on disk. Put `opengfx-8.0.tar` in
`build/baseset/`.

## The traps, in the order they bite

1. **No client, no trace.** `Random()` writes a line only when `_networking` is true and a game client
   is attached (or, on a server, client socket 0 is live). A server driven through the admin port
   alone records nothing, for reasons that have nothing to do with the generator. Hence the
   null-video spectator: `-v null:ticks=2000000000 -n 127.0.0.1:39799#255`, and the client's
   `network.client_name` must be set or `NetworkValidateOurClientName` silently refuses to connect.
2. **`-v null:ticks=` is a 32-bit value.** `20000000000` overflows, falls back to 1000 frames, and the
   client exits before it can join.
3. **The personal directory follows the config file.** Two processes sharing one directory truncate
   each other's `save/autosave/random-out.log`. Give the server and the client separate directories.
4. **A townless scenario will not start.** `afterload.cpp` refuses any normal-mode world with no
   town. The emptiest playable map is one town: `custom_town_number = 1`, industry density
   funded-only, `tree_placer = 0`. Note that `tree_placer` is `None=0, Original=1, Improved=2` — the
   default is 2, which is *not* none, and `difficulty.number_towns = 0` means "very low" (five towns),
   not zero.
5. **A scenario saved from the empty editor carries zeroed difficulty settings.** Measured:
   `subsidy_duration` reads 0 against a stock default of 1, so that world is quieter than any real
   game until the setting is put back. The arm sets it before it counts.
6. **`gamespeed 0` outruns the client.** At unlimited speed the server outpaces a null client until
   the client is dropped and the gate closes mid-arm. 1000% is fast enough and keeps up.

## Recorded arms

| Arm | Towns | Days | Draws | Monthly subsidy | Industry daily | Log sha256 |
| --- | --- | --- | --- | --- | --- | --- |
| `p2-135-s42` | 1 | 136 | 4,948 | 4 | 0 | `9fab3d43…` |
| `p2-810-s42` | 1 | 811 | 17,730 | 26 | 1 (day 496) | `738adda3…` |
| `p2-135-2towns` | 2 | 136 | 3,743 | 4 | 0 | `a0236038…` |
| `p2-810-2towns` | 2 | 811 | 29,872 | 26 | 1 (day 496) | `36aa4fdb…` |

All four from generation seed 42, 64×64, no trees or industries, disasters off, subsidies at the stock
duration. The two-town arms use `server-2towns.cfg`; everything else is identical, which is the point:
the monthly and industry draws are unchanged, and only the content-driven searches move.

The trace records five fields per draw — economy date, date fraction, frame counter, `_current_company`
(an *owner*, so `10` is `OWNER_NONE`, not a company) and the call site. It costs about 2,700 bytes a
game day on this map, which is the number that prices "just log the draws".
