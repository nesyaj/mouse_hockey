# Round 2 Plan: Competitive 1v1

Status: **Approved and implemented** (all eight decisions as recommended). Checkpoints 2A to 2D were completed in a single pass without intermediate playtests, at Jaysen's direction. See the decision register (D-024 to D-031, G-025 to G-037) and the Round 2 playtest questions in `playtest-log.md`.
Branch: `round-2-1v1`

---

## 1. Repository and Baseline Verification

| Check | Result |
|---|---|
| Current branch | `round-2-1v1`, working tree clean |
| Branch origin | `round-2-1v1`, `main`, and `origin/main` all point to `42243be` ("Complete Round 1: playable Mouse Hockey shootout"). Branch starts exactly at the Round 1 baseline. |
| Remote | `origin` = github.com/nesyaj/mouse_hockey. Nothing pushed or merged. |
| Lock files | None present in `.git` (D-023 issue not currently active). |
| Tests | **87 / 87 pass** (11 files) |
| Typecheck | Pass |
| Production build | Pass (92 kB JS, 30 kB gzipped) |

Note on how this was verified: the `node_modules` folder on your Mac contains macOS native binaries (Vite 8 / Rolldown), which cannot run in my Linux sandbox. I ran tests, typecheck, and build in a clean temporary copy of the committed code with a fresh `npm ci`. Your local install is untouched and unaffected.

Small housekeeping item: `README.md` and `docs/playtest-log.md` still say Round 1 is "awaiting playtest." I will update both in Checkpoint 2A.

---

## 2. What Has To Change Architecturally

The Round 1 code is in good shape for this. The simulation is already DOM-free, command-driven, event-driven, and camera-independent. Skaters are already an array with a `team` field. The main work is that **goal and goalie are singular and hard-coded to the top end**.

### 2.1 Single-goal assumptions found

| Location | Assumption |
|---|---|
| `core/state.ts` | `GameState.goal` and `GameState.goalie` are single objects. `startPositions` places one skater. `resetPositions` rebuilds a one-skater state. |
| `physics/colliders.ts` | `buildGoal` always builds the top goal. |
| `physics/puck.ts` | `isInGoal` checks `pos.y <= lineY` (top-facing only). `stepPuck` takes one goalie. |
| `ai/goalie.ts` | Zone, angle-cutting, intercept (`vel.y >= -1`), and behind-the-net logic all assume the goal opens downward (+y). |
| `physics/possession.ts` | Takes one goalie. Loose-puck pickup goes to the **first skater in the array**, which would always favor the player in a tie. |
| `core/simulation.ts` | One goalie update, one cover check, `goalieClearPuck` always sweeps toward +y. Skaters do not collide with each other. |
| `core/events.ts` | `goal`, `save`, and `cover` do not say which goal, goalie, or team. |
| `modes/mode.ts`, `main.ts` | `filterCommand` handles one command; the main loop only builds `{ player: cmd }`. |
| `rendering/*` | One net, one goalie (always Rugged Rival look), crease only at the top, Ghost Mouse placed near the top goal. |
| `config/tuning.ts` | Difficulty presets only cover the goalie. |

### 2.2 Proposed changes

1. **Teams.** A small `TeamConfig` (`id`, look, which goal it defends). Two teams: Beach House (player, defends bottom, attacks up) and Rugged Rival (AI, defends top, attacks down). The player still attacks upward (G-022 stays settled).
2. **Arrays instead of singles.** `GameState.goals: GoalGeometry[]` and `GameState.goalies: Goalie[]`. Each goal gets an `end: 'top' | 'bottom'` and a `defendingTeam`. Each goalie gets a `goalIndex`.
3. **Goalie reuse by coordinate transform (no duplicate AI).** The goalie AI keeps working in its existing "top goal" frame. For the bottom goalie, the puck sighting is mirrored into that frame, the unchanged AI runs, and the resulting position is mirrored back. Every line of `ai/goalie.ts` and its 11 tests stay valid. Same idea for `buildGoal` and `isInGoal` (one function with an `end` parameter).
4. **Rink layouts per mode.** Each mode declares which goals, goalies, and skaters exist and where they start. Free Practice and Shootout keep **exactly** today's layout (one top goal, one goalie, one skater), so their behavior cannot change. The 1v1 mode uses two of everything.
5. **Controllers.** A `Controller` interface that returns a `PlayerCommand` each step. `HumanController` wraps the existing `InputController`; `SkaterAI` is a second implementation. The simulation receives a command map and cannot tell them apart. This is what guarantees the AI follows the same rules as the player.
6. **Commands.** Add one optional field: `PlayerCommand.steal?: boolean` (edge-triggered like `shoot`). Optional so existing callers and tests need no change.
7. **Skater-to-skater collisions.** A separate pass after all skaters move: equal-mass circle collision with tunable restitution. Done as a pair pass (not by treating other skaters as fixed obstacles), so the result does not depend on array order.
8. **Fair pickup.** When several skaters can pick up a loose puck in the same step, the **nearest** wins.
9. **Events carry identity.** `goal` gets `goalIndex` and `scoringTeam`; `save` and `cover` get the goalie id; new `steal`, `stealMiss`, `check`, `possessionChange` events.
10. **Rendering and HUD.** Draw all goals and goalies by team look, bottom crease, two-team scoreboard. Camera code does not change (it already follows the player only, and physics never reads camera values).
11. **Tuning.** New groups (`contact`, `ai`, `match`) added to the existing metadata system. Storage already merges saved settings onto current defaults and import already ignores unknown groups with a warning, so persistence, presets, and exports keep working without a storage version bump.

### 2.3 Protecting the 87 existing tests

About 50 test lines reference `state.goal` or `state.goalie`. Plan: keep `goal` and `goalie` as read-through aliases to the first goal and goalie during Round 2, so the **existing test files run unmodified** as a regression gate. I will also add a recorded "golden run" test before the refactor: a scripted Free Practice and Shootout sequence whose positions and events must match exactly after the refactor.

---

## 3. Recommended Defensive Interaction Model

Three clearly separate interactions. No randomness in any of them.

### 3.1 Passive collision (always on, no possession effect)

- Skaters bump off each other with tunable restitution (equal mass).
- A bump **never** changes possession by itself. This is the direct answer to "proximity alone should not transfer possession."
- Purpose: bodies feel solid, the defender can physically get in the way, and the carrier can lean into contact.

### 3.2 Tail-hook steal (the intentional action, one button)

This is the mouse-specific mechanic, kept simple enough to read at a glance.

- **Input:** one button (recommended: right mouse button; see Decision 1).
- **What happens:** the mouse does a quick spin (about 0.25 s). During the spin its tail sweeps a circle of radius `stealRange` around the mouse.
- **Success rule:** if the **puck** (not the carrier's body) is inside that circle at any moment during the spin, the puck is hooked loose and tapped toward the stealer. It then goes through normal automatic pickup. One possession path for everything.
- **Miss:** the stealer pays a cost: `stealCooldown` before the next attempt and a short skating slowdown during the spin. This makes spamming a bad idea and rewards timing.
- **Why it is fair and skill-based:** the carrier's puck sits on the stick blade, which follows the cursor. A carrier who keeps the puck on the far side of their body (shielding) is safe; a carrier who dangles it toward the defender is not. Both sides have something to do, and the outcome is fully predictable from what is on screen.

### 3.3 Body check (speed-gated contact)

- If a non-carrier hits the carrier with closing speed above `checkMinSpeed`, the puck is knocked loose (the same mechanism the goalie already uses, G-001), and the carrier is pushed by `checkStrength`.
- Below the threshold it is just a passive collision.
- No extra button. You earn a check by building speed and lining it up.
- Risk: it can make AI play feel like ramming. Recommendation is to build it, but ship it **off by default** for the first playtest so steal can be judged on its own (Decision 2).

### 3.4 Anti-oscillation timers

| Timer | Applies to | Default (starting point) | Purpose |
|---|---|---|---|
| `possessionProtect` | New carrier, after any change of possession | 0.35 s | Can't be stolen or checked immediately. Stops ping-pong. |
| `recoveryDelay` | Skater who just lost the puck | 0.6 s | Can't pick it straight back up (reuses `pickupCooldown`). |
| `stealCooldown` | Stealer, after any attempt | 0.8 s | Prevents spam. |

These three together put a hard upper bound on possession changes per second, which is directly testable.

### 3.5 Visual feedback (placeholder level)

Spin animation with tail arc, a small "hook" spark on success, a puff on a miss, a brief flash ring on the protected new carrier, impact squash on checks. All renderer-only (D-012).

---

## 4. Recommended Opponent AI Architecture

**Utility-based behavior selection with commitment, on a fixed decision tick.** It is as interpretable as a state machine (one behavior is active at a time and shown in the debug overlay with its score), and it scales to Round 3 because adding teammates means adding considerations, not rewiring transitions.

### 4.1 Structure

```
Perception  ->  Decision (utility scores)  ->  Behavior  ->  Steering  ->  PlayerCommand
(delayed)       (every reactionTime)          (one active)    (move/aim)    (same as human)
```

1. **Perception.** Reads a delayed snapshot of the puck and opponent (same memory approach as the goalie, `ai.reactionTime` seconds old).
2. **Decision.** Every decision tick, each behavior scores 0 to 1 from simple factors. The current behavior gets a commitment bonus so the AI does not dither.
3. **Behaviors (six):**

| Behavior | Main factors |
|---|---|
| Chase loose puck | Puck loose, distance to puck vs opponent's distance |
| Attack (carry) | Has puck; moves toward a shooting spot chosen by angle and distance |
| Shoot | Has puck; shot quality above `ai.shootThreshold` |
| Defend (gap control) | Opponent has puck; position on the line between carrier and own goal |
| Challenge | Opponent has puck, close, puck exposed; attempts tail-hook |
| Recover | Just lost the puck; retreat toward defensive position briefly |

4. **Shot quality** = distance factor x angle factor x open-net factor. Open net is computed from where the goalie stands relative to the posts from the shooter's view; the AI aims at the larger gap, a margin inside the post.
5. **Steering** turns a target point into a `move` vector using the same skating physics (it has to carve and stop like the player).

### 4.2 Imperfection (all bounded and configurable)

- `reactionTime`: perception delay and decision tick.
- `aimError`: bounded angle offset on shots.
- `decisionNoise`: small bounded jitter on utility scores.
- `aggression`: shifts weight between Challenge and Defend.
- Randomness uses the existing seeded generator (`core/random.ts`), so any AI run is reproducible in tests.

### 4.3 Difficulty

Opponent presets (Easy / Normal / Hard) set only the `ai` values, mirroring how the goalie presets work. Both goalies share the same goalie settings so neither side has a better goalie (Decision 7).

### 4.4 Explicitly not doing

No machine learning, no search or optimization, no teammate logic, no passing.

---

## 5. Unresolved Gameplay Decisions

These change what I build. Each has a recommendation; all values remain tunable afterward.

| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | **Steal input** | Right mouse button / Space / Shift | Right mouse button, with Space as an alternate. Right-click is already captured (context menu is blocked), keeps hands where they are. Trackpad two-finger click works. |
| 2 | **Body checking in Round 2** | Build and enable / build but off by default / skip | Build it, off by default for first playtest, then decide. |
| 3 | **Fast shots hitting a skater** | Auto-pickup at any speed (today's rule) / deflect above a speed | Deflect. With today's rule a defender standing in the lane would instantly catch a 1500 u/s shot. Recommend: loose pucks above `catchMaxSpeed` bounce off skater bodies (a shot block); slower pucks are picked up as now. |
| 4 | **Restart after a goal** | Center race (both skaters equidistant) / conceding team starts with the puck in its own zone | Match start = center race. After a goal = conceding team starts with the puck. Avoids a reaction-time race that favors the AI and reduces runaway scores. |
| 5 | **Goalie covers the puck in 1v1** | Goalie clears to a corner after a short hold (like Free Practice) / whistle and restart | Clear to the corner away from the nearest attacker. No faceoff system needed. |
| 6 | **Own goalie and carried puck** | Any goalie knocks a carried puck loose (today's G-001) / only the opposing goalie does | Only the opposing goalie. Otherwise skating behind your own net loses the puck to your own goalie. |
| 7 | **Difficulty controls** | One selector for everything / separate opponent and goalie selectors | Separate. Opponent selector is new; goalie selector stays and applies equally to both goalies. |
| 8 | **Match format and tie-break** | First to N goals / timed / both | Default first to 5 goals, with an optional time limit (off by default). If the time limit is on and the score is tied, sudden-death next goal. |

Not reopening: vertical rink, player attacks up, camera, controls for skating and shooting, art direction, team identities, goalie zone model.

---

## 6. Phased Implementation Plan

Each checkpoint ends with all tests passing, typecheck and build passing, a short report, and suggested commit commands for you to run (per D-023, I do not run git writes). Nothing is merged or pushed.

### Checkpoint 2A: Competitive Foundation

**2A.1 Refactor with zero behavior change**
- Record golden-run tests for Free Practice and Shootout first.
- Goals and goalies become arrays; goal frame transform; `end`-aware `buildGoal` / `isInGoal`; events carry ids; layouts per mode; controller interface.
- Gate: all 87 original tests pass unmodified, golden runs match exactly.

**2A.2 Two-goal 1v1 layout**
- Bottom goal and Beach House goalie; skater-to-skater collision pass; nearest-skater pickup; fast-puck deflection (if Decision 3 approved); team scoring; post-goal resets; opposing-goalie-only knock-loose (if Decision 6 approved).
- Minimal 1v1 mode with a placeholder opponent (scripted: skates a loop carrying the puck, or chases it). This doubles later as a **sparring mode** for practicing steals.
- Rendering for both ends, simple two-team score display.

**New tests**
- Bottom goalie mirrors top goalie exactly for mirrored puck positions.
- Goal detection and scoring attribution at both ends.
- Collision: momentum conserved, result independent of skater order, no overlap or tunneling at max speed, no NaN.
- Identical commands produce mirrored trajectories for skaters on either team (same physics).
- Pickup tie goes to nearest skater.
- Simulation produces identical results with and without the camera running.

**Stop for playtest:** do two-goal play, collisions, and resets feel right?

### Checkpoint 2B: Defensive Mechanics

- Tail-hook steal, three anti-oscillation timers, body check (off by default), visual feedback, new `contact` tuning group with documentation.
- Sparring opponent available so steals can be judged without full AI.

**New tests**
- Steal succeeds when the puck is within range during the spin and fails when it is not (deterministic geometry cases).
- Shielding: same positions, puck on far side, steal fails.
- Protection window blocks immediate re-steal; recovery delay blocks immediate re-pickup; cooldown blocks spam.
- Oscillation bound: two skaters overlapping and spamming steal for 10 s produce no more than the theoretical maximum possession changes.
- Check fires above threshold, never below; passive bumps never change possession.

**Stop for playtest:** does stealing feel intentional and fair? Decide on body checking.

### Checkpoint 2C: Opponent Intelligence

- Perception, utility decision layer, six behaviors, steering, shot selection, bounded errors, difficulty presets, `ai` tuning group, debug overlay showing active behavior and scores.

**New tests**
- Structural: AI only outputs `PlayerCommand`s (cannot touch state).
- Scenarios: retrieves a loose puck; scores on an empty net within N seconds; positions between carrier and own goal when defending; attempts steals only when in range; transitions back to defense after losing the puck.
- Seeded determinism: same seed, same match.
- Headless soak: AI vs AI for several simulated minutes per difficulty. Assert both teams score, no stuck states, no NaN, possession change rate bounded. Report goals per minute and possession share by difficulty as tuning evidence.

**Stop for playtest:** is the opponent competitive but beatable at each difficulty?

### Checkpoint 2D: Complete 1v1 Experience

- Match flow: start, ready pause, scoring, match end screen, restart. Scoring target and optional clock (per Decision 8).
- Scoreboard: both teams, clock or target, match status.
- Ghost Mouse lines: steal, failed steal, check, opponent goal, goal conceded, comeback, match point, match won or lost.
- Opponent difficulty control in the HUD; mode buttons for Free Practice, Shootout, 1v1.
- Docs: decisions register, configuration reference, README, playtest log template with 1v1 questions.

**New tests**
- Match ends at target; tie-break works with time limit; restart resets score and positions.
- Switching between all three modes preserves each mode's behavior (golden runs still match).
- Referee picks the right lines for new events.

**Stop for final Round 2 playtest** against the acceptance criteria in the handoff.

---

## 7. Risks and Watch Items

- **AI feel is the biggest unknown.** The soak metrics help, but only playtesting can say whether it is fun. Planning for at least one tuning pass after 2C.
- **Pucks near bodies.** Deflection, carried pucks overlapping a defender's body, and pucks pinned between two skaters against the boards are the likely edge cases. Each gets a dedicated test.
- **Camera attack bias.** The camera leans 120 u toward the top. When the player is defending at the bottom, they may see less of their own zone. Probably fine since the camera clamps to the rink, but worth checking in the 2A playtest. A fix would be a renderer-only tweak, not a simulation change.
- **Tuning panel size.** Three new folders. Will keep them collapsed by default.
