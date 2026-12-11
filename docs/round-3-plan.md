# Round 3 Plan: 2v2 Team Hockey

Status: **Approved and implemented** (all six decisions as recommended). Checkpoints 3A to 3D were completed in a single pass without intermediate playtests, at Jaysen's direction. Awaiting the Round 3 playtest. See the decision register (D-032 to D-040, G-038 to G-047) and the Round 3 questions in `playtest-log.md`.

Branch: `round-3-2v2`, from `main` at `6c3a9a1` (the PR #1 merge of Round 2; its tree is identical to `316ae77`).

## Implementation notes (differences from the plan below)

| Item | Plan | Built | Why |
|---|---|---|---|
| `team.supportDepth` default | 90 u | 120 u | Headless runs showed fewer rushes against at deeper values with similar scoring. Still tunable. |
| Pressured AI carrier | Pass only on decision ticks | Under pressure it checks for a pass every step and waits 0.12 s before a pressured snap shot | Otherwise a pressured carrier always shot before it ever looked for the open teammate. |
| Puck behind the net | Not planned | 2v2 AI routes around the net to reach it (G-046) | Headless soak found a 4-minute stall: puck pinned between net and end boards, AI pressing into the net. 1v1 Rival left unchanged to preserve its behavior. |
| Four-skater collisions | "Order-independent" | Momentum conserved in any order; exact result can differ slightly by roster order in 3+ mouse pile-ups (D-040) | Sequential pair resolution. Documented and tested rather than rewritten. |
| AI pass aim error | Bounded noise | No extra aim error; mistakes come from deciding on the delayed (reaction-time) view of opponents and from decision noise | The pass command auto-aims for everyone (human and AI alike), so adding AI-only aim error would break "same command, same mechanics." |

---

## Original plan (as approved)

---

## 1. Repository and Baseline Verification

| Check | Result |
|---|---|
| Current branch | `round-2-1v1` at `316ae77`, working tree clean, up to date with `origin/round-2-1v1` |
| Local `main` / `origin/main` refs | Both still at `42243be` (Round 1). These local refs are stale. |
| Live remote (`git ls-remote`, read-only) | `main` is now at **`6c3a9a1`**, which is not in the local clone. PR #1 head = `316ae77`. This strongly suggests PR #1 was merged, but I cannot confirm ancestry without fetching (a Git write, so I did not run it). |
| Lock files (D-023) | None present |
| Node | v22.23.5 in my sandbox (project requires 20.19+ or 22.12+) |
| Tests | **142 / 142 pass** (16 files), matching the expected Round 2 count |
| Typecheck | Pass |
| Production build | Pass (120 kB JS, 39 kB gzipped) |

How this was verified: your `node_modules` holds macOS binaries, so I ran tests, typecheck, and build in an isolated Linux copy of the committed code with a fresh `npm ci`. Your Mac install was not touched.

### Commands for Jaysen (run before implementation)

```bash
cd ~/Desktop/mouse_hockey
git fetch origin
git log --oneline -3 origin/main
git merge-base --is-ancestor 316ae77 origin/main && echo "Round 2 is in main" || echo "Round 2 NOT in main"
```

If it prints "Round 2 is in main":

```bash
git switch main
git pull --ff-only origin main
git switch -c round-3-2v2
npm install
npm test          # expect 142 passing
```

If it prints "NOT in main", merge PR #1 on GitHub first, then run the block above.

---

## 2. Architecture Constraints Found

The Round 2 foundation (entity arrays, goalie mirroring, `Controller` interface, layouts, shared release path, centralized tuning) carries most of the load. The blockers are all "one skater per team" and "the human is entity `player`" assumptions.

| Location | Assumption that breaks in 2v2 |
|---|---|
| `core/state.ts` | `Layout` is `single \| versus`. `restartWithPossession` puts every skater of a team at the same spot (overlap in 2v2) and gives the puck to the first one found. |
| `main.ts` | Builds the human command for the fixed `PLAYER_ID`; AI controllers come from the mode. No notion of "which skater the human controls." |
| `input/input.ts` | No pass or switch keys. |
| `core/commands.ts` | No `pass` field. |
| `core/simulation.ts` | Release path only handles shots (`kind: 'shot'`). |
| `physics/possession.ts` | Exact pickup ties go to array order (home skaters listed first). Pass releases would set `liveShotId`, so a goalie touching a pass would be logged as a "save." |
| `ai/skater.ts` | Perceives only the nearest opponent; no teammate awareness, no roles, no passing. Six behaviors are scored independently per skater. |
| `modes/match.ts` | Hard-wired to `versus`, one `SkaterAI(RIVAL_ID)`, title "1v1". Counts every `release` as a shot. `nearestAttackerPos` is fine. |
| `rendering/renderer.ts`, `ui/hud.ts`, `ui/referee.ts` | Camera, aim line, "you" ring, banners, and Ghost Mouse lines all key off `PLAYER_ID`. Debug overlay shows one AI. |

---

## 3. Recommended Solutions

### 3.1 Roster and layouts

- New layout `team2` alongside `single` and `versus`. `single` and `versus` stay byte-for-byte identical (same ids `player` / `rival`, same start spots).
- 2v2 skater ids: `home-1`, `home-2`, `away-1`, `away-2`. `home-1` is the designated starting skater for the human.
- Positions come from a small per-layout slot table, mirrored across center ice (y sign flip, same convention as D-026), so restarts are symmetric and never overlap:

| Situation | Home slots (attacking up) | Away slots (mirror) |
|---|---|---|
| Opening faceoff | Center `(0, +126)`, partner `(-110, +300)` | `(0, -126)`, `(110, -300)` |
| After a goal, conceding team | Carrier `(0, ±329)` with puck, partner `(±120, ±420)` | |
| After a goal, scoring team | `(0, ±60)`, `(∓120, ±160)` | |

  (Exact numbers will be expressed as fractions of rink size, like Round 2.)
- `restartWithPossession` gains a slot-based path for `team2`; the `versus` path stays as is.

### 3.2 Control ownership (separate from entity identity)

- New DOM-free module `core/control.ts` with a `ControlState { team, controlledId }` and one pure function `updateControl(state, control, events, switchPressed)`.
- `GameState` gets one optional field, `controlledId`, that presentation and team AI read. The simulation never reads it, so physics stays control-agnostic.
- Per step in `main.ts`: build the human command for `controlledId`; ask the mode's AI for **every other skater**; the mode filters both identically; step; then `updateControl`. Exactly one command per skater per step, by construction (tested).
- In `single` and `versus`, `controlledId` is always `player`, so those modes cannot change.

### 3.3 Switching rules (the proposed default, with two small clarifications)

| Situation | Behavior |
|---|---|
| Friendly skater picks up the puck (pass, loose puck, steal, restart) | Control moves to that skater on the next step. |
| Pass or shot in flight | Control stays put until a friendly skater actually gains possession. |
| Opponent has puck, or puck loose | Selection stays stable. **Q** switches to the other friendly skater. |
| Friendly possession and Q pressed | Ignored (the human always controls the carrier). |
| Goal, restart, mode change | Friendly carrier if there is one, else `home-1`. |

Clarifications: (1) Q is allowed while your own pass is in flight, so you can choose to defend with the passer; the receiver still takes over on pickup. (2) On any switch, queued shoot/pass/steal/switch edges are cleared, the new skater keeps its position, velocity, and cooldowns, and the released skater's AI resumes on its next decision tick.

I considered and do **not** recommend automatic "nearest to the puck" switching on defense: in 2v2 the two distances are often close, so it would flip control repeatedly. Q is next to WASD and works one-handed with E.

### 3.4 Passing

- Command field `pass?: boolean`, edge-triggered on **E**, same queue-and-consume pattern as shoot and steal.
- Deterministic precedence: if shoot and pass arrive on the same step, **shoot wins** and the pass is discarded. Only one release per step (a second release is impossible anyway because the carrier is cleared by the first).
- Direction: aim at the teammate's position plus a bounded lead (`teammate velocity x min(travel time, maxLeadTime)`). The release direction is solved so the **resulting** puck velocity (after momentum inheritance) points at that lead point. Otherwise skating while passing would bend passes by up to about 15 degrees.
- Uses `releasePuck` unchanged, with `passing.passSpeed`. The puck travels, bounces, and is collected by the ordinary pickup rule. No assisted catching.
- Default pass speed **600 u/s**, below the 700 u/s shot-block threshold (G-030). Opponents standing in the lane therefore **catch** the pass (an interception) rather than deflecting it, which is the readable outcome. Teammates catch at any speed (already true).
- Release event becomes `kind: 'shot' | 'pass'` with `targetId` on passes. The puck remembers its last release kind and team, so possession can emit `passComplete` and `interception` events for stats and commentary.
- Passes do not arm `liveShotId`: a goalie touching a pass is not a save, and shot stats count only `kind: 'shot'`.
- AI uses the identical `pass` command. No AI-only capability.

### 3.5 Pickup tie rule

Exact distance ties are rare but realistic in mirrored AI-vs-AI restarts. For `team2` only: on an exact tie, the skater whose team did **not** last touch the puck wins; if still tied (no last touch), a deterministic alternating flag decides. `single` and `versus` keep the documented array-order rule, so golden runs stay exact.

### 3.6 Team AI (extends `SkaterAI`, does not replace it)

**Team context.** A small `ai/team.ts` runs once per team per decision tick and assigns roles. It works for any roster size so Round 4 adds roles rather than rewiring.

| Team situation | Roles |
|---|---|
| We have the puck | Carrier, then Support for everyone else |
| Opponent has it, or loose | Pursuer = lowest time-to-puck; everyone else = Cover |

- Commitment: a role only changes if another teammate is better by a margin (`team.roleMargin`) for longer than `team.roleCommitment` seconds, or possession changes. Prevents frame-by-frame flipping.
- The human's skater is included in assignment but never commanded. Example: if the human is already chasing the loose puck, the AI teammate takes Cover instead of also chasing.

**New behaviors.**

- **Support:** a spot beside and slightly behind the carrier (a "trailer" in the high slot), wide enough to open a lane, pushed away from the nearest opponent. `team.supportDepth` controls how far behind; this is the main lever against breakaways, because the support skater is the first one back after a missed shot.
- **Cover:** a gap point between the puck and our own goal, shaded toward the opposing non-carrier to block that passing lane. Reuses `gapPoint`.
- **Pass (inside Attack):** each tick the carrier compares shoot, carry, and pass values. A pass is scored from receiver distance (within a min/max), lane clearance (each opponent's distance to the pass path versus how fast they can reach it), pressure on the carrier, and the receiver's shot quality versus the carrier's. Bounded noise and the existing reaction delay apply, so it sometimes passes into traffic or holds too long.

**Perception.** The delayed snapshot grows from "nearest opponent" to "all other skaters." The 1v1 decision math is unchanged.

**Difficulty.** Rival difficulty applies to both rival skaters. The friendly AI teammate uses the Normal preset by default (see Decision 3). Goalie difficulty applies to both goalies, as today.

**1v1 protection.** Team logic only activates when a team has more than one skater. A recorded 1v1 AI-vs-AI golden run (Section 4) must reproduce exactly.

### 3.7 Match reuse

`Match` becomes configurable: `new Match({ id, layout, title })`. It builds one `SkaterAI` per skater, returns AI commands for everyone except `controlledId`, and keeps its rules engine (first to 5, optional clock, sudden death, conceding-team restart, corner clears) unchanged. New `ModeId` `team`. Stats: shots counted from `kind: 'shot'` only, plus passes (completed / attempted) and interceptions.

### 3.8 Presentation

- HUD: **2v2** button; scoreboard stats Shots, Passes, Steals, Possession.
- Active mouse: existing teal ring plus a small chevron above it; friendly AI teammate gets a lighter teal ring; rivals keep red.
- Camera and aim line follow `controlledId`, using the existing exponential smoothing so switches glide rather than snap.
- Passing feedback: brief dashed line from passer toward the lead point, and a small "received" pop or "intercepted" puff. Renderer only.
- Control hints line: `E pass, Q switch` shown in 2v2 only.
- A few new Ghost Mouse lines (good pass, interception, give-and-go). Existing banner and line checks change from `PLAYER_ID` to "home team" or `controlledId`.
- Debug overlay: role and behavior labels over every AI skater, candidate pass lanes with scores.

### 3.9 Tuning

Two new folders, collapsed by default. Storage already merges new groups onto defaults and import ignores unknown groups, so no storage version bump.

| Setting | Default | Purpose |
|---|---|---|
| `passing.passSpeed` | 600 | Pass release speed |
| `passing.maxLeadTime` | 0.35 s | Cap on lead assistance for moving receivers |
| `passing.aiPassBias` | 0.1 | How readily AI passes instead of carrying |
| `passing.aiLaneClearance` | 40 u | Minimum opponent distance from the lane for AI to call it open |
| `team.supportDepth` | 90 u | How far behind the carrier the support skater trails |
| `team.supportWidth` | 150 u | Lateral spacing from the carrier |
| `team.roleCommitment` | 0.4 s | Minimum time before roles can swap |
| `team.roleMargin` | 40 u | How much better another skater must be to take over pursuit |

---

## 4. Test Strategy

**Before any refactor (3A gate):** record a 1v1 golden run (scripted human + seeded AI, several simulated minutes) on the current Round 2 code, alongside the existing Round 1 golden run. Both must reproduce exactly after every checkpoint.

**New deterministic tests:**

- Layout: six mice present; four skaters with unique ids; mirrored and non-overlapping slots for faceoff and both restart cases.
- Control: every transition in the table above; exactly one human command per step; no skater ever receives both human and AI commands; Q ignored during friendly possession; selection after goals and mode changes; cooldowns and velocity preserved across a switch.
- Passing: release direction with and without carrier momentum; lead cap; teammate receives under normal pickup; opponent in lane intercepts; missed pass hits boards and stays live; shoot+pass precedence; pass is not a save; stats separate passes from shots.
- Contact: four-skater collisions conserve momentum and are order-independent; no persistent overlaps; same-team bumps never change possession; teammates never block their own pass.
- Pickup ties: neutral rule in `team2`; legacy order in `versus` and `single`.
- Team AI: one pursuer per team on a loose puck; roles swap on possession change; no role flip-flop within the commitment window; support stays within spacing bounds; cover stands between puck and goal; AI passes when the lane is open and the receiver has a better shot; AI does not pass through a blocked lane.
- Match: 2v2 runs to five, clock and sudden death, restarts, corner clears.
- Regression: all 142 existing tests, both golden runs, all four modes switchable.

**Seeded headless 2v2 soak** (all four skaters AI, each difficulty, several seeds): report pass attempts and completions, interceptions, turnovers, goals, mean teammate spacing, share of time with both teammates near the puck (swarming), "breakaways" (missed shot followed by an opponent shot with no defender between), and stalls (no possession change and slow puck for several seconds). These are tuning evidence, not a substitute for playtesting.

**Visual check:** I can run the production build headlessly in my sandbox if a browser is available there; if not, I will say so plainly in the completion report.

---

## 5. Decisions Needed Before Coding

| # | Decision | Recommendation |
|---|---|---|
| 1 | Pass aiming: E auto-targets the teammate (with lead) / cursor-aimed pass | **Auto-target.** Keeps the cursor for shooting; with one teammate there is no ambiguity. Cursor passes can come in Round 4 if wanted. |
| 2 | Pass speed relative to the 700 u/s shot-block threshold | **600 u/s (below).** Interceptions become clean catches; teammates are unaffected. |
| 3 | AI teammate skill | **Fixed Normal preset; Rival difficulty affects only rivals.** If the teammate followed Rival difficulty, raising difficulty would also improve your help, muting the setting. A third HUD selector is possible but adds UI. |
| 4 | Switching scheme and keys | **As proposed (Q manual on defense, automatic on friendly possession)**, with the two clarifications in 3.3. |
| 5 | Exact pickup ties in 2v2 | **Neutral rule (Section 3.5) in 2v2 only**; legacy modes unchanged and documented. |
| 6 | Shoot and pass on the same step | **Shoot wins.** |

Not reopening: controls for skating, shooting, and stealing; body checks off by default; goalie AI and physics; camera model; match format; team identities.

---

## 6. Single-Pass Checkpoints

Each ends with tests, typecheck, and build passing before moving on. No Git writes by me (D-023).

- **3A Team foundations:** 1v1 golden run recorded; `team2` layout and slots; control module and command routing in `main.ts`; configurable `Match`; 2v2 HUD button; renderer and HUD keyed off `controlledId`; multi-entity tests.
- **3B Passing and switching:** `pass` command, solved release direction, pass events and stats, neutral tie rule, Q/E input, switch rules, active-player marker, pass feedback.
- **3C Team intelligence:** perception of all skaters, role assignment with commitment, Support and Cover, AI pass decisions, teammate difficulty, debug overlay, headless soak and tuning pass.
- **3D Complete playable 2v2:** Ghost Mouse lines, hints, all-mode verification, docs (README, decisions, configuration, playtest log with Round 2 feedback and Round 3 questions, this plan's status), playtest instructions, one consolidated report, suggested Git commands.

---

## 7. Risks and Watch Items

- **AI feel is still the biggest unknown.** Role commitment and support depth need human playtesting.
- **The breakaway problem may only partly improve.** Support trailing and Cover reduce exposure, but the friendly goalie is unchanged by design. Remaining issues will be logged for Round 4/5 rather than hidden with goalie buffs.
- **Camera attack bias (120 u toward the top)** shows less of your own zone. Defense matters more in 2v2. If it hurts, the fix is renderer-only.
- **Crowding near the boards** with four skaters plus a goalie. Covered by the overlap and stall tests.
- **HUD space** for six mice and new stats on small windows.
