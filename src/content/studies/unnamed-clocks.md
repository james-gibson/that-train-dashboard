---
title: Unnamed clocks
description: A tick is several clocks, the economy prices one of them, and the harness has to own the rest. Stage: analysis.
order: 7
updated: 2026-11-29
stage: analysis
---

# Unnamed clocks

**Question.** What is a tick — and which of the engine's quantities are counted in which clock?

This page began as the economy half of the [RNG comprehension tests](/studies/rng-comprehension/) and outgrew
them: the census there needed to know which draws belonged to which clock, and answering that turned into a
page of its own. Every claim below is read from OpenTTD 16.0 at `d48d693d7f`; **none of it is a run.** Where a
number is mechanical — an odds ratio, a period length, a countdown — the source is cited and the arithmetic is
shown, so a reader can check it without executing anything.

The census is where the counts live: the five draw classes, their measured rates and the chunk arguments are
on [that page](/studies/rng-comprehension/). This one is about the clocks those counts
are measured in, and about the economic surface a simulation like this does not have.

## The count lives on three clocks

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
## The fourth clock: the fleet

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
## Three numbers, one of them repeated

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
## Cargo is production plus decay, and the decay is the signal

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
## Who got the on-time delivery?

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
## A NewGRF can turn the clock off, and the geometry collapses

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
## One price, and a lottery of route multipliers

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
GameScript can *read* a price (`GSEconomy::GetPrice`) and cannot set one — and there is **no cargo-delivered
event**: the twenty-six GameScript event types cover vehicles, companies, subsidies, industries, towns,
disasters and story pages, and not one of them is a trade. (There is a *monitor*, which is better than an
event for a ledger — see below.) So observing the economy means polling, not subscribing.

Which settles where a regional economy has to live. The engine moves the cargo; the proxy prices it. That
makes the price surface the third thing the proxy owns, after plans and the clock — and it reframes
"politics" as an intervention on prices rather than on ratings: a subsidy you can buy, a tariff you can set,
a corridor you can make expensive. None of that is a patch to OpenTTD. All of it is a ledger beside it.
## The contract primitive is already there, and it is scriptable

Last round's summary was too harsh. The engine does have a route contract, and it is not only a lottery:

```cpp
struct Subsidy {
    CargoType cargo_type;   // which cargo
    Source src, dst;        // which pair of participants
    CompanyID awarded;      // who holds it
    uint16_t remaining;     // months left
};
```

That is a **cargo plus a source plus a destination plus a holder plus a duration** — a forward contract in
everything but the name. And `GSSubsidy::Create(cargo, from_type, from_id, to_type, to_id)` is marked `@api -ai`,
so a **GameScript can mint one at will** for any cargo and any pair of participants
([`script_subsidy.hpp:67`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_subsidy.hpp#L67)).
The monthly `RandomRange(16)` is the *default* generator, not the only one.

What it still cannot express is what makes a market a market, and the list is short and explicit:

| a contract needs | the engine has |
| --- | --- |
| cargo, source, destination | yes, exactly |
| holder | yes, the first company to satisfy it |
| duration | yes, in months |
| **quantity** | no — a subsidy is a rate, not a volume |
| **price** | no — the multiplier is one of four global values (1.5×, 2×, 3×, 4×) |
| **deadline per delivery** | no — only an expiry date for the whole contract |
| **penalty for failure** | no — expiring costs nothing |
| **acceptance** | no — it is offered, not negotiated |

So the "spot contract for containers" — a volume of a cargo, delivered to a named place, by a named time, at a
price, with a penalty — is **four fields away from what a GameScript can already create**. A harness puts the
quantity, price and deadline in its own ledger, mints the route with `GSSubsidy::Create`, reads the delivery by
sampling station and vehicle cargo (there is no delivery event), and settles the difference itself.

Which is the cleanest statement of the division yet: **the engine renders the route, the script states the
terms, the ledger prices them.** The politics stops being a metaphor at the moment a GameScript can mint a
contract against a corridor that does not exist yet.

## The engine pays as it goes, and settles once

The observation is exact, and it is better than "a delivery is terminal": the engine **defers** every leg's
payment to the terminal hop. `MoveToAction::Transfer` calls `payment->PayTransfer(...)` and the returned share
is added to the packet with `AddFeederShare`
([`cargopacket.cpp:530-536`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/cargopacket.cpp#L530-L536)),
and the field's own comment says what it is: "value of feeder pickup **to be paid for on delivery** of cargo"
([`cargopacket.h:45`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/cargopacket.h#L45)).

So a multi-leg journey has **one settlement event at the end**, and the packet carries the debt to that event.
Which means the sentence is literally the engine's accounting model: a leg is not paid when it is run, it is
paid when the cargo is delivered, and the contract — the chain of legs plus the final destination — is the rest
of the transit.

Three numbers travel with the packet and are all that a settlement needs:

- `count` — how much,
- `periods_in_transit` — how old, accumulated across every leg and every vehicle (the ageing period rule),
- `feeder_share` — what the earlier legs are owed, accumulated and paid at the end.

That is a settlement triple, and it is complete for a per-leg contract: the final delivery pays
`full price − feeder_share`, and the shares are distributed from it. The engine already does the hard part.

**The audit is the gap, not the accounting.** None of the three is exposed to a script: there is still no
delivery event, `GSCargo`/`GSStation` expose counts and ratings rather than ages and shares, and a proxy sees
company income only as a monthly figure. So the ledger can *price* a contract it minted and the engine will
*settle* it correctly — but the ledger cannot independently verify the settlement without sampling, and its
sample has a tick of ambiguity on which hop a delivery belonged to.

Which puts the whole design in one line: **the engine settles, the script states, the ledger audits.** The
first is free, the second is four fields, and the third is a sampler.

## The sampler is already in the API, and it is not a memory reader

There is no console command that reads memory. `dump_info` dumps NewGRF type lists (`roadtypes`, `railtypes`,
`cargotypes`) and `dumpsmf` writes a MIDI file; those are the only registrations outside `console_cmds.cpp`. The
admin port can only run console commands, so "query an object if you know where it lives" is not reachable from
there — and on a build with no symbols and ASLR it would be a patch and a fragile one, not a feature.

What is reachable is better, and it is already in the API: **`GSCargoMonitor`**.

- `GetTownDeliveryAmount(company, cargo, town, keep_monitoring)`
- `GetIndustryDeliveryAmount(company, cargo, industry, keep_monitoring)`
- and the two pickup counterparts
  ([`script_cargomonitor.hpp:53-88`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_cargomonitor.hpp#L53-L88)).

Each returns the amount delivered since the last call for that key and resets unless `keep_monitoring` is true.
So a GameScript polling once a day gets **amounts delivered, per company, per cargo, per destination** — a
daily settlement feed with no sampling ambiguity, because the monitor accumulates rather than the reader
guessing.

And the way out of the game is the same pattern Railhead already uses: `GSAdmin::Send(table)` serialises a
Squirrel table to JSON and posts it as `ServerGameScript` to every admin client
([`script_admin.cpp:117-136`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/script/api/script_admin.cpp#L117-L136)),
with `AdminGameScript` as the reverse channel. So the ledger's input is a JSON line per day, not a memory scan.

**Which moves the audit gap, and shrinks it.** A contract's *terms* are all auditable: volume and destination
by the monitor, and the deadline by polling daily and seeing which day the amount crossed the target. What is
still opaque is the *settlement* — the cargo's age and the feeder share it carried — because neither is in the
script API. So "was the coal delivered on time" is answerable, and "was it delivered young, and who was owed
what along the way" is not.

That is the right shape for a fix, too: an API addition (`GSVehicle::GetCargoAge`, a feeder-share getter) is
upstreamable, stable and cheap, where a memory reader is none of those. The gap is a missing getter, not a
missing address.

### Per-tile truth has three routes, and one of them is a file

The practical instance of this gap is the rail-network analyser in the same family of repositories: a GameScript
that walks every tile, batches a thousand at a time, probes the four neighbours with `GSRail.IsRailTile` to
build an adjacency record, and posts the batch to the admin port as JSON. It works, and it demonstrates the
constraint precisely — **adjacency has to be inferred from four probes per tile because no getter returns the
track layout or the signal state.**

So there are three ways to get per-tile truth, and they are not equivalent:

| route | gets | cost |
| --- | --- | --- |
| GameScript getters | terrain, tile type, heights, owner, and adjacency by probing | complete only where a getter exists; signals, trackdirs and block membership are absent |
| probing and inference | adjacency, approximately | four API calls per tile, and no way to see a signal at all |
| **parsing a savegame** | **everything the world stores** — the map array is saved as `MAPS`/`MAPT`, and a rail tile's `m`-bytes carry its signals | one reader, no patch, exact and deterministic |

The third is the one this study already needs for P4, for the corpus and for the chunk arguments, so it should
be built once and reused: a savegame is a per-tile structure with no sampling in it. A script scanner is the
right tool for *live* questions, and a save reader is the right tool for *exact* ones.

### A graph is maintained, not scanned

The savegame route has an obvious ceiling and it is worth stating: a 4096² map is 16.7 million tiles, so a full
parse is tens of megabytes and seconds of work — fine at 64², wrong as a per-query path. Scanning is the
**bootstrap**, not the loop.

The engine already has the pattern for the loop, and it uses it on the same problem. Water regions are a derived
graph over the whole map: each region is computed lazily when a path needs it, and `InvalidateWaterRegion(tile)`
marks it dirty whenever a tile changes — landscaping, water works, an object built — including the adjacent
region when the change is on an edge
([`water_regions.cpp:317-340`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/pathfinder/water_regions.cpp#L317-L340)).
So the cost is O(1) per changed tile and O(region) to rebuild, never O(map).

A rail block graph wants exactly that shape, with its two halves separated because they change at different
rates:

| part | changes when | cost |
| --- | --- | --- |
| **structure** — blocks, nodes, edges | a *command* touches track, a signal, a station or a depot | O(blocks touched), invalidated from the command log |
| **occupancy** — which train is in which block | every tick | O(trains), which is the vehicle count, not the tile count |
| **bootstrap** | once, or to audit | O(tiles) — the one place a full scan belongs |

Which is the answer to the scaling objection and to E1 at the same time: the graph is cheap *because* it is
maintained as a delta. The command log is the invalidation feed — a build or remove names its tile — and the
vehicle list is the occupancy feed. Neither is a map scan, and the savegame's job shrinks to the bootstrap,
plus the occasional checksum that proves the maintained graph still matches the map.

## A single clock is a well-balanced system, and not a game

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
## The checkerboard is a protocol, and the engine enforces only space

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
## The toll as a premium: the engine supplies the tail, the proxy supplies the price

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
## Planes crash per tick of braking, not per landing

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
## Revenue has a floor; cost has no ceiling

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

## The optimal haul, and whether a map can settle it

Railhead posits that some moves win and asks the player to connect the dots. One of those dots is
answerable with arithmetic: for a single vehicle carrying one cargo, is there a best distance?

**The model.** Cargo ages one period per 185 ticks while aboard, so a train at a constant `S` km/h covers
`v = 3S/2048` tiles per tick and a haul of `D` tiles costs `periods = D/(185·v)` periods. Income is
`D × TF(periods) × pieces × payment / 2^21`, and `TF` is piecewise: flat at 255 up to the cargo's first
transit threshold, then −1 per period, then −2, then a reciprocal tail to a floor of 31. The thresholds are
per cargo and straight out of the table:

| cargo | `transit_periods[0]` | `[1]` | flat for |
| --- | --- | --- | --- |
| passengers | 0 | 24 | no time at all |
| coal | 7 | 255 | about 17 game days |
| mail | 20 | 90 | about 50 game days |

Differentiating the falling branch and ignoring cost:

```
d(income)/dD = p·pieces·(255 + td₁ − 2D/(185v))  = 0   →   D* = 92.5·v·(255 + td₁)
```

**And since `D* ∝ v`, the answer depends entirely on how big the map is and how fast the vehicle is.** At
100 km/h `v = 0.146` tiles per tick, so passengers turn over at 3,456 tiles — which is *inside* a 4096² map
whose diagonal is 5,793 tiles and whose corner-to-corner is 8,192. On a normal map the clock barely binds; on a
massive one it is the whole story, and the difference between the two regimes is whether `D*` is larger or
smaller than the distance you actually run.

The size of the effect is worth a table, because "the payment is reduced" undersells it. Below is the fraction
of the maximum time factor that survives a haul at each of two distances, from the formula above with the cargo
thresholds from the table:

| speed | `v` | passengers @5.8k | coal @5.8k | mail @5.8k | passengers @8.2k | coal @8.2k |
| --- | --- | --- | --- | --- | --- | --- |
| 60 km/h | 0.088 | **0.8%** | 2.5% | 1.0% | 0.5% | 1.3% |
| 100 km/h | 0.146 | 1.8% | 18.9% | 3.7% | 1.0% | 3.8% |
| 160 km/h | 0.234 | 7.6% | 50.4% | 46.2% | 2.4% | 28.7% |
| 250 km/h | 0.366 | 42.4% | 69.2% | 74.3% | 14.6% | 55.3% |
| 320 km/h | 0.469 | 57.0% | 76.5% | 81.6% | 35.3% | 65.7% |

Two things fall out that no amount of route design can argue with. **Slow freight does not cross a massive
map**: a 60 km/h train delivering at the far diagonal keeps 0.8–2.5% of the maximum payment, whatever it
carries. And **cargo type sets the economic diameter**: the distance at which the floor is reached is 3,360
tiles for passengers, 4,797 for mail and 6,260 for coal at 100 km/h — so the same map is generous for coal and
absurd for passengers. That is `transit_periods[1]` doing its work: 24 periods for passengers against 255 for
coal.

Including running cost `c` per tile subtracts `92.5·v·c/(p·pieces)` from `D*`, and acceleration shifts the
short end, but on a massive map neither can rescue a slow haul: the clock has already taken 98% of the payment
before the cost term is asked.

**So where does the practical optimum come from?** Acceleration. A vehicle that must reach speed spends the
first part of every trip below it, so the *effective* speed falls as `D` falls, and the periods per tile rise
disproportionately for short hauls. That is the mechanism the game actually balances on, and it is invisible in
the constant-speed model above — the same reason the previous section's parabola can be solved on paper and the
game cannot.

**Cars, then trains.** Adding a wagon adds capacity `Δq` and running cost `Δc` per tile, and usually lowers
`v` (the slowest vehicle caps the consist, and weight caps acceleration). So the marginal rule is exact:

> add a wagon while `Δq · TF · p / 2^21 > Δc` on the *tiles you actually run*, where `TF` already carries the
> ageing penalty of the slower consist.

Which also means the two questions are coupled: more cars lower the fixed cost per piece — capital is spread
over more cargo — so the optimal distance lengthens as the train grows. A long, heavy consist is the right
answer to a long haul, and that is a theorem rather than a preference.

Trains are a different equation and a different optimum: the number of trains is set by *demand*, not
distance. `N* = (cargo produced per day × round-trip days) / (capacity per train × load factor)`, and every
train beyond that only adds capital and congestion. So the three questions have three shapes: distance is a
marginal-cost crossover, cars are a marginal-capacity rule, trains are a throughput ratio.

**The notation already exists, and borrowing it sharpens three things.** The rail-network analyser's design
spec defines the same objects with public names: **nodes** are block boundaries (signal, junction, station,
depot, waypoint), **edges** are blocks, `occupancy(e)` counts the trains whose current block is `e`,
`utilisation(e) = occupancy(e)/capacity(e)` with `bottlenecks` above a 0.8 threshold, and the simulation's
per-block advance is `min(speed, headway)`.

That is worth adopting rather than restating, and it changes three results:

- **There are two distances, and only one of them pays.** The price uses `dist` = `min(Manhattan displacement,
  Manhattan source→destination)` — a route that wanders is paid the straight-line distance and not a tile more
  ([`cargopacket.h:243-245`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/cargopacket.h#L243-L245)).
  The clock uses `D_route` = `Σ edge.length` along the path, which is what the analyser computes. So the graph
  is not a revenue instrument at all: **payment is geometry, profit is geometry × speed**, and a longer route
  at the same endpoints is paid the same and arrives later, which is a double penalty.
- **Which is the network bet, stated exactly.** Everything the analyser measures — block length, signal
  spacing, bridges, bottlenecks — moves `D_route` and per-block throughput while `dist` stays fixed, so a
  better network earns more on identical cargo by keeping the time factor near its 255 ceiling. The whole
  design space lives between that ceiling and the floor of 1: the same tonne, the same geometry, and a factor
  of 255 between a network that works and one that crawls.
- **And the detour has a price per tile, which makes redundancy a number.** One ageing period is `185·v` tiles
  of route, and each period above the cargo's flat zone costs `1/255` of the maximum payment. So the marginal
  cost of one extra tile of route is `1/(185·v·255)`:

  | speed | tiles per period | payment lost per extra tile | 1,000-tile detour |
  | --- | --- | --- | --- |
  | 60 km/h | 16.3 | 0.024% | 24% |
  | 100 km/h | 27.1 | 0.0145% | 14.5% |
  | 160 km/h | 43.4 | 0.0090% | 9.0% |
  | 320 km/h | 86.8 | 0.0045% | 4.5% |

  Two consequences. A bridge is worth *more* to slow freight than to fast — redundancy is insurance against a
  percentage loss that falls as speed rises, so a freight network wants loops where a fast passenger network
  can live without them. And the analyser's `circuitRank` (`E − V + P`, the corrected form of the sketch's
  `E − V + 2P`) is a **revenue** metric, not only a structural one: it counts the independent detours the
  network can absorb without paying that table's price.
- **A bridge is an income risk, not only a throughput risk.** A block with no alternative routes detours the
  cargo rather than stopping it, which lengthens `D_route` while `dist` stays put — so the penalty lands on the
  time factor, quietly, and shows up as a smaller payment rather than as a queue. The analyser's structural
  bottlenecks are therefore priced, not just counted.
- **The fleet bound is a minimum over edges, not a demand figure.** `min(speed, headway)` per block means the
  route's throughput is capped by its worst block, so `N ≤ round-trip × min_e throughput_e` sits underneath
  the demand term. The three questions become: distance is a cost crossover, cars are a marginal capacity, and
  trains are the *minimum* of demand and bottleneck.
- **`bottlenecks` predicts where the decay draws appear.** A block over 0.8 utilisation is where cargo queues,
  and a queue that overflows is exactly a `Truncate` draw. So the static metric *predicts* and the trace
  *observes*, and a disagreement between them is a finding about one of the two instruments. That is a free
  cross-check between the analyser and the census, and it needs no new measurement to run.

**What a clean-room map would settle.** One flat map, one cargo, one vehicle class, no towns, no terrain, and
three sweeps:

1. **distance** — hold the train fixed, vary `D`, measure income, running cost and `periods`. The prediction
   is that income per tile is flat inside `td₁` and then falls by exactly `2p/(185v)` per tile, and that the
   observed optimum sits where cost and acceleration put it, not at 3,400 tiles.
2. **cars** — hold `D` fixed, vary the consist, measure capacity, speed and cost. The prediction is a maximum
   where the marginal capacity revenue crosses the marginal cost, and that the optimum moves outward as cars
   are added.
3. **trains** — hold `D` and the consist fixed, vary the fleet, measure throughput and queueing. The
   prediction is that revenue saturates at the station's production rate and everything past saturation is
   cost.

All three are cheap: the harness already runs a world for N days and the payment formula is deterministic. What
they need is the one thing nothing on this page has — a stock that produces cargo on a map nobody built by
hand.

## Status

Nothing here is a run. Every number is read from the pin and cited, so the page is a *checkout analysis* rather
than a measurement — which is a weaker kind of claim than the census can make, and stronger than a design
note, because the arithmetic is falsifiable by reading.

The consequence for the harness is the list, not the numbers: a run needs the rate settings beside the map and
the seed, a regional price surface if it wants a market, a premium if it wants insurance, and a clock of its own
if it wants more than one speed. Those four things are all outside the engine, and all of them are stated here
before anything is built on them.
