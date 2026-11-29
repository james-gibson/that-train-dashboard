---
title: One log, many times
description: Hold the world and the command log fixed and vary only what a player is allowed to know — the measurement contested corridors is missing. Stage: design.
order: 6
updated: 2026-11-29
stage: design
---

# One log, many times

**Question.** With the world, the rules and the command log held fixed, how much of the outcome is the
player — and how much is what the player was allowed to know?

## The position between two programmes

Two programmes sit either side of this one, and neither is a position.

**The emergent one.** Microcontrôland runs 120 small neural networks across seven boards for months and
lets elections, revolts and a lexicon fall out of their decisions. Its facts are emergent and its
observation is disciplined — preregistered before analysis, archived with checksums. Its limits are
structural: one country, unpublished firmware, and no replication, which its own programme says out loud
("the 120 citizens of one country are not 120 independent experiments").

**The coded one.** OpenTTD as this team has been running it: rules you can read, a pinned engine, exact
replay, a thousand worlds for the price of a thousand seeds. Its limits are the mirror image — there is no
learner in it, and its politics is a timer. The census found the subsidy generator drawing once a month
whatever the world contains, and `CompanyCheckBankrupt` turns a change of power into a ten-month countdown
that announces itself at month four.

The middle is not a compromise between them; it is the one design neither can build. **Coded rules, learned
players, multiplicative time.** The rules stay OpenTTD's — they are the part that can be read and
reproduced. The players are models, which is what Railhead's harness exists to run. And the time is a
command log, which is the part both programmes treat as an afterthought and which this study makes the
independent variable.

## The mechanism: a client is (world, log, window)

A native client in this engine is a command bus and a re-simulation. The server owns the map, the commands
and the tick; the joining client accepts whatever savegame it is given and executes every command at the
frame the server names, for whatever company it names
([what a native client will accept](/studies/rng-comprehension/#what-a-native-client-will-accept)). So a
client's whole experience is three things: the world it was handed, the slice of the log it was served,
and the frame it starts at.

That is enough to build several times out of one history:

- **one** sealed start state — Railhead's task save, about 10 KB at 64²;
- **one** append-only command log — Railhead's `ActionLog`, one record per call with method, arguments,
  tick and result, plus a world checksum on every wait;
- **N** clients, each served a *window*: a start frame and a log slice.

The window is the experiment. The whole log is the player who was there from the beginning; a truncated
log is a player who arrives at a moment with no history; a summarised log is a player who arrives with a
brief. The world is identical in all three, which is exactly the property the prior art argues for:
Citybound frames the same idea as inspecting a city "across many scales of time and space", with plans as
the object you undo, redo and combine — and with only the differences communicated. Here the plan is a log
and the scales are windows in local-time's sense.

**Four surfaces, and what each one reaches.** A launcher wrapping the process needs no engine patch to
get a long way, but each surface has an edge, and two of the edges matter:

| surface | reaches | does not reach |
| --- | --- | --- |
| the launcher (process, config, stdin console, savegames on disk) | lifecycle, settings, `save` / `load` / `pause`, the savegame bytes, every log and trace | anything inside a frame; there is no console verb for building |
| a GameScript | the whole world read-only, goals, story pages, news, `ScriptEventCompanyInTrouble` and the rest of the event stream | construction — the `@api game` set has no building API at all |
| an AI | construction and vehicle commands for its own company; it *is* the in-engine builder | other companies' assets, and the world outside its own view |
| a socket **in path** | proxying, dropping, delaying | editing a session it does not terminate: game and admin sockets install AEAD encryption after the join handshake (`Packet::Encrypt` / `Decrypt`, `packet.cpp:272-281`), so a modified packet fails its MAC |
| a launcher that **terminates** | everything, rewriting included — it supplies the client's key, and if it also runs the server it can authorise that key in `server_authorized_keys` | nothing. It is not in the middle; it is both ends |

So the honest division is four-way rather than three-way: the **launcher** owns time and lifecycle, a
**GameScript** observes and announces, an **AI** builds, and **savegames** carry state.

And the launcher's reach over the wire is stronger than "proxy". A proxy *in path* can only delay, because
the session is authenticated end to end. But a launcher is not in path — it is an endpoint, and it holds
the key material. The handshake is X25519 and **one-sided**: the server checks the joining party against
`server_authorized_keys` (and `rcon` and `admin` have their own lists), while the client's handler has no
such check at all — `IsAllowed` is called on the server's receive path only
([`network_crypto.cpp:360`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network_crypto.cpp#L360)).
So a client cannot tell which server it is talking to, a launcher that terminates its connection is
indistinguishable from the real one, and if the same launcher runs the server it can authorise the client's
key on that side too. Two legitimate encrypted sessions, and the launcher in between sees and rewrites
everything.

That is the same shape as the savegame finding, one level down: **the client accepts any world and any
server.** Trust here is topological — the launcher is trusted because it is both ends, not because a
certificate proves it — which is worth stating plainly in any study that claims a trace, a log or a
savegame came from a particular peer.

**Pathfinding is not server-side, and that is the load-bearing detail.** It is tempting to read this
engine as server-authoritative in the modern sense — the server moves the vehicles, the clients render a
path. It is the opposite: every peer is a full simulator. `StateGameLoop` calls `CallVehicleTicks` on the
server and on every client alike, and that function walks the whole vehicle pool and ticks each one
([`vehicle.cpp:986-1011`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/vehicle.cpp#L986-L1011));
YAPF has no network coupling at all. The server's authority is over commands and the frame counter, not
over movement, and that is exactly why the desync check exists — every client is recomputing the same
world, not receiving it.

Which matters two ways. **The census must never take a trace from a fogged client**: if a client's world is
partial, its trace is a true record of a lie, and mixing it with the authoritative trace would corrupt
both. And **"clients see only their own vehicles" is purchasable anyway** — not by making the server
authoritative, but by making the proxy the authority the client never checks. A savegame with no vehicles
in its chunk loads, because the load gate checks a town and nothing else; the client then simulates that
partial world; and the proxy, which terminates the connection and holds the keys, can send each client the
seed that matches *that client's* simulated stream. The stock server cannot — `_sync_seed_1` is one global
value per tick for everyone ([`network.cpp:1291`](https://github.com/OpenTTD/OpenTTD/blob/d48d693d7f/src/network/network.cpp#L1291)) —
but a terminating proxy rewrites it per connection.

The price is exact, and it is the reason to say so plainly: to know what seed a fogged client's stream
"should" have produced, the proxy has to run that client's world. One client with a partial view is one
more simulation, and its integrity guarantees nothing, because the client's own simulation is the decoy.

**What the proxy may own.** The tempting reading is that a proxy could own the game state itself and
let the engine fall away. It cannot, without losing the thing that makes any of this checkable: if the
proxy holds a private world model, the pin, the replay and the proof of play stop applying, and you have
rebuilt OpenTTD with less verification. The division that survives is: **the proxy owns plans and time;
the engine owns state.** A proxy is then a scheduler of `(state, log, window)` triples — it decides which
world is expanded, from which moment, with which information — and every world it hands out is one the
engine can re-derive and a reader can replay.

## The arms

All four start from one world at one tick, so the only difference between them is the information set.

- **A — fresh.** The map and no history. Decides from T.
- **B — full.** Played from tick 0. Decides from T.
- **C — briefed.** The map and a typed digest of the log up to T. Decides from T.
- **D — future.** The map and the log *past* T: the whole timeline already written. It is not a
  simulation of the world but a **projection** — one sample of what T+40 years looks like from where we
  stand, possible only because the log is a file. It is the arm this study does not have to trust, because
  the authoritative timeline will arrive and score it.

Recorded per arm: the first month of decisions after T, revenue and capital at T+12 months, and how far
each arm's command stream overlaps another's.

## The projection is scoreable, which is the whole trick

Arm D is worth its own paragraph, because it looks like the least rigorous arm and is, in fact, the only
one with a free oracle.

A fast client is not a forecast. It is an **artist's rendering of the proposal**: one sample from the
distribution of futures that share this world and this plan, computed early. The right thing to do with a
render is not to believe it, and not to ignore it — it is to **file it**. A savegame at T+40 years is about
ten kilobytes. Keep it, with the tick it was computed at, the seed, and the arm, and label it a projection
on its face.

Then keep running the world. When the authoritative timeline reaches that same T+40, the file is already on
disk and the comparison costs nothing: the divergence between the projection and the event is the price of
having asked early.

**And the asking is cheaper than it looks, because the trace and the timeline are different instruments.**
The census needs a client attached, because the logging gate needs one. A timeline does not: a server alone
at unlimited speed will run a thousand game years — 27 million ticks — in minutes at Railhead's pace, and
write one ten-kilobyte save per year, which is ten megabytes for the millennium. So the expensive part of
this study (the draws) and the cheap part (the future) are bought separately, and only the first needs the
harness.

What is left to pay for is the **fork**: an expert whose plan diverges at T needs the save at T, which the
pre-render already produced, and one run of the horizon. That is minutes, not hours, and it is the same
purchase as any arm of contested corridors.

**The ensemble should be a panel, not a sample.** Not a hundred random draws from one plan, but a set of
experts — scripted fleets, models, triage policies — each proposing a different route or plan and each
rendered once. That is a better object in three ways: the spread then measures *disagreement between plans*
rather than noise in one; each render carries a reason, because a plan is an argument; and scoring becomes
per-expert and cumulative, so a panel can be ranked over many cursors instead of one.

It also gives the whole programme its shape. This study is the rows — one history, many readers. The
experts are the columns — one moment, many proposed futures. What actually happened is the one diagonal that
gets to score every cell, and it arrives for free because the timeline keeps running.

The counter-case is the one that matters: experts drawn from the same model share its blind spots, so a
narrow spread is not confidence, it is correlation. The realised diagonal is the only correctness signal in
the grid, and it is a sample of one.

The danger is the obvious one, and it is the failure P1 exists to punish: a render is seductive because it
looks like a simulation. It carries the same shape, the same provenance fields, the same savegame — and it
has not happened. So the projection's manifest has to say so in the same field it would otherwise use for a
result: `status: projection, not observed`, and the study publishes it only next to the timeline that
falsified it.

This is also the promise Citybound made and did not keep — the city legible "across many scales of time",
plans you can preview — and the version here is smaller and better: not a future you can walk around, but a
future you can *score*.

## The golden line: seed-42, real axis, zero drift

The oracle is not shown to anyone, and the lab already has the coordinate for saying so. In 42i space an
agent starts at `seed-42` — real 42, imaginary 0, rung 0 — and the question the protocol asks is how far it
has drifted from that ground truth. Applied to a world instead of an agent, that is exactly the shape this
study needs:

- **real 42, imaginary 0** is the golden world: one seed, generated once, a null timeline with no commands.
  Nothing has happened in it and nothing will, and that is the point — it is the reference against which
  "something happened" is measured.
- **real 42, imaginary δ** is a played world: the same seed identity with additional seed material folded
  in, so the player's future is not the golden one. δ is the wobble, and it lives on the imaginary axis
  because the real part still names the same world.

The blinding rule falls out of the coordinate rather than being imposed on it: **the seed is public and the
timeline is not.** Publishing `seed-42` is publishing a coordinate, which is how the lab publishes
references. Publishing the savegames at that coordinate would be publishing the answer, and the answer is
what gets scored.

Scoring is a two-by-two, and every cell is a fork of one save:

| | golden plan (none) | the player's plan |
| --- | --- | --- |
| **seed-42** | the null timeline | plan effect |
| **seed-42 + δ** | seed effect | the run that happened |

Reading it: the top-right cell is "what the player's decisions did, with the world held still"; the
bottom-left is "what the wobble did, with no decisions"; the bottom-right is the run itself. The top-left is
the nothing case, and it is the one that makes "something happened" a measurable statement rather than a
feeling.

Two cautions. One golden world is a sample of one, so a study compares within one seed and reports across
several — the same rule as replications, moved up a level. And the wobble should be staged, not sprinkled:
identical history up to a tick, then additional seed material, so that δ is attributable. That is the
`reseed` command, which is Railhead's patch, which is the one thing the whole protocol still needs from an
engine.

## What it measures

The contested-corridors study names its digest as the open design decision — "whoever writes the brief
decides what it can see" — and stops there. This study is that sentence turned into an experiment. A
digest *is* an information set, so hold the world fixed and the digest becomes the only variable.

The verdict, fixed before any run:

- if C's decisions are indistinguishable from A's, the digest is decoration and the corridor study should
  say so;
- if C matches B, the digest carries the history and the frontier tier never needed to have played;
- if C sits between, the gap prices what a summary is worth — the number the corridor study is missing.

## The counter-case

Every arm can run and the study still fail. The world may be so legible that the information set does not
matter — the best move at T readable from the map alone — and all four arms converge; that is a finding,
and it kills the digest idea for the price of one harness. The arms may differ for the wrong reason: a
model's decisions can turn on its prompt rather than on its knowledge, so the prompt has to be held as
fixed as the world. And the log is not the world: a client served a truncated log still has the full map,
so "no history" is only true of the plan — the map remembers, and that asymmetry is worth stating in
whatever the study publishes.

The residue: a window measures what a player knew, not what it understood. Two arms that received the same
digest and acted differently differ by the player; two arms that received different digests and acted the
same differ by nothing the study can see.

## Where this sits in local-time

Nothing here invents a time model, and it should not: `local-time` already addresses exactly this shape, and
the vocabulary below is its, not this page's. The mapping, so a reader can follow one set of words:

| here | local-time |
| --- | --- |
| the sealed start state | the epoch's zero-point, `zero-status: established`, because the state is exact |
| an arm's T | a **keyframe** in that epoch |
| "fresh", "full", "briefed", "future" | one **window** each, over the same epoch (`windows.strategy: countdown_based` or `phase_based`) |
| the command log | the timeline's content, not its addressing |
| a reseeded fork that diverges | a **false start** — local-time's own term for an aborted attempt at the same moment, a retry of T=0 |
| the gap between two timelines' units | the 42i lift: tension on the imaginary axis, a `branch` verdict rather than a distance |

Two consequences worth stating rather than discovering later. **Arm D is a temporal paradox** in Rule 7's
sense — an observer shown an event before its cause — so it is flagged in its manifest, not quietly run.
And a **false start** is the honest name for a diverged fork: it is not a failed arm, it is a second
attempt at the same zero.

Enrolment is a separate step and not this page's job: a universe id (`simulation:…`), the frontmatter
contract, and a keyframe at every segment bound, which is the one thing local-time's importer refuses to
guess. Until then this study states its times in game ticks and says which pin they belong to.

## Provenance and status

- Railhead `6158e15` supplies the sealed start state, the action log, replay and `gamespeed`. Its engine is
  OpenTTD **15.3** plus three patches, not the 16.0 the RNG study pins — so a run here is a 15.3 run and
  the register has to say so.
- Nothing is run. Two arms of contested corridors are already blocked on a population of companies with
  policies and on a driver that makes them act; this study adds one more piece, a tool that serves a
  truncated log to a client, and nothing else.
- Prior art: [Citybound](https://aeplay.org/citybound) for plans as the inspectable object and for
  communicating only differences; [Microcontrôland](https://branbriere.github.io/microcontroland/) for
  preregistration and for the rule that separates a coded property from an emergent one.
