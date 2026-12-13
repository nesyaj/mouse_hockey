# Technical and Gameplay Decision Register

Authoritative order: the four numbered design documents, then the decisions below. Consultant drafts in `docs/archive/` are supplementary creative context only.

Status key: **Approved** (by Jaysen and Sam), **Implemented** (approved and built), **Assumption** (Claude's working choice, open to review), **Pending** (awaiting input).

## Architecture

| ID | Decision | Status | Notes |
|---|---|---|---|
| D-001 | TypeScript + Vite + HTML5 Canvas 2D, HTML/CSS overlays | Implemented | No game engine, no physics library. |
| D-002 | Vitest for automated tests | Implemented | Simulation code has no DOM dependency, so tests run in Node. |
| D-003 | lil-gui for live tuning | Implemented | Only runtime dependency. |
| D-004 | Command-based input (`PlayerCommand { move, aim, shoot }`) | Implemented | Modes filter commands (shootout freezes input between attempts). |
| D-005 | Fixed 120 Hz simulation, render interpolation, 0.25 s catch-up cap | Implemented | `src/core/loop.ts`. |
| D-006 | Event-driven presentation | Implemented | `SimEvent` (physics) and `ModeEvent` (rules). Renderer, scoreboard, and Ghost Mouse only listen. |
| D-007 | Centralized tuning with metadata | Implemented | `src/config/tuning.ts` drives slider ranges, labels, import validation, and storage. |
| D-008 | Procedurally drawn placeholder mice | Implemented | `src/rendering/mouseSprite.ts`. Replaceable by the creative asset workstream. |
| D-009 | World units independent of pixels | Implemented | Rink 600 x 1400 u (vertical), corner radius 150 u. |
| D-010 | Boards use exact rounded-rectangle containment | Implemented | Nothing can tunnel through the boards. |
| D-011 | Puck substeps (max half a puck radius per substep) | Implemented | Posts, net, goalie, and goal line are checked every substep. |
| D-012 | Animation and effects live in the renderer only | Implemented | Skate marks, ice spray, squash, confetti never affect gameplay. |
| D-013 | Cheese-scent trail is renderer-only | Implemented | |
| D-014 | Three coordinate spaces: world, camera, screen | Implemented | `src/rendering/camera.ts`. Physics never sees camera values (tested). |
| D-015 | Cursor converted to world space each simulation step using the transform of the frame on screen | Implemented | Aim stays under a still cursor while the camera glides (tested). |
| D-016 | Camera smoothing is exponential and frame-rate independent | Implemented | Same feel at 60 and 120 Hz (tested). |
| D-017 | Background cached once at 2 device pixels per world unit | Implemented | Slight softness if zoomed in past about 1.4x on Retina. |
| D-018 | Net and posts are capsule colliders; an invisible goal-mouth barrier blocks skaters and carried pucks | Implemented | `src/physics/colliders.ts`. |
| D-019 | A carried puck is swept from the skater's center to the stick blade, colliding on the way | Implemented | Stops pokes through the net and carrying the puck over the goal line. |
| D-020 | Goalie is kinematic (not pushed by skaters) and deterministic | Implemented | Imperfection comes from reaction delay, speed limits, and smoothed tracking, not randomness. |
| D-021 | Game modes are thin rule layers over one shared simulation | Implemented | `src/modes/`. |
| D-022 | Tuning persists in browser local storage (`mouse-hockey.tuning.v1`) | Implemented | Approved at Checkpoint 2. Saves merge onto current defaults, so new settings appear automatically. |
| D-023 | Known Git limitation: commits from Claude's environment leave lock files it cannot delete | Documented | Claude does not run git writes; commit commands are provided in each report. |
| D-024 | Goals and goalies are arrays; `state.goal` / `state.goalie` remain as shorthands for the top goal and goalie | Implemented | Round 2. Index 0 is always the top goal. Lets every Round 1 test run unmodified. |
| D-025 | Rink layouts per mode (`single`, `versus`) | Implemented | Round 2. Free Practice and Shootout keep the exact Round 1 layout. 2v2/3v3 will be new layouts. |
| D-026 | Bottom-goal goalie reuses the top-goal AI by mirroring inputs and outputs across center ice | Implemented | Round 2. Exact sign flip; tested to match the top goalie bit for bit. No duplicated AI. |
| D-027 | `Controller` interface: human input and AI both produce `PlayerCommand`s | Implemented | Round 2. The simulation cannot tell them apart, which guarantees identical rules. |
| D-028 | Golden-run regression tests recorded on the Round 1 baseline (42243be) | Implemented | Round 2. `tests/golden.test.ts`; scripted Free Practice and Shootout must reproduce exactly. |
| D-029 | Skater collisions are a symmetric pairwise pass after movement (equal mass) | Implemented | Round 2. Order-independent, momentum-conserving (tested). |
| D-030 | Opponent AI: utility-scored behaviors with commitment, delayed perception, seeded randomness | Implemented | Round 2. `src/ai/skater.ts`. No ML or search. Reproducible from a seed. |
| D-031 | Added `resolveJsonModule` to `tsconfig.json` | Implemented | Round 2. So the golden fixture loads as JSON without adding `@types/node`. No new dependencies. |
| D-032 | 1v1 golden-run regression test recorded on the Round 2 baseline (316ae77) | Implemented | Round 3. `tests/goldenVersus.test.ts`: a scripted human against the seeded Rival through full match rules (120 s, ends 0-5). Must reproduce exactly. |
| D-033 | Layout `team2` (2v2) with stable ids `home-1`, `home-2`, `away-1`, `away-2`; mirrored slot table for faceoff and restarts | Implemented | Round 3. `single` and `versus` unchanged (ids `player` / `rival`). |
| D-034 | Control ownership is separate from entity identity: `GameState.controlledId` plus `core/control.ts` | Implemented | Round 3. Simulation never reads it. `runStep` builds exactly one command per skater per step (human for the controlled skater, AI for the rest). Always `player` in 1v1 and single-skater modes. |
| D-035 | Passing reuses `releasePuck`; release solved so the puck's resulting velocity is `passSpeed` toward the lead point | Implemented | Round 3. `physics/passing.ts`. Lead capped by `passing.maxLeadTime`. Passes do not arm `liveShotId` (no saves on passes). `release` event carries `kind: 'shot' \| 'pass'`. |
| D-036 | Puck remembers its last release kind and releaser until the next pickup | Implemented | Round 3. Possession emits `passComplete` and `interception`. |
| D-037 | Team roles via one `TeamCoordinator` per team (carrier, support, pursuer, cover) with commitment and margin | Implemented | Round 3. `ai/team.ts`. Includes the human's skater in assignment; works for any roster size. |
| D-038 | `SkaterAI` extended, not replaced: team behaviors (support, cover, pass decision) only run with a coordinator | Implemented | Round 3. 1v1 runs the Round 2 logic exactly (D-032 golden passes). AI watches (`observe`) while the human drives its skater and re-decides on hand-back. |
| D-039 | `Match` serves both 1v1 and 2v2 (`new Match(seed, { layout })`) | Implemented | Round 3. One rules engine. Mode ids `match` (1v1) and `team` (2v2). |
| D-040 | Pairwise skater collisions in a pile-up of three or more mice are resolved sequentially | Documented | Round 3 clarification of D-029: exact order independence holds per pair; in multi-body pile-ups roster order changes details slightly. Momentum is still conserved (tested). |
| D-041 | The 1v1 golden recording is keyed by a fingerprint of the machine's Math results | Implemented | Round 3, after the first Mac run failed. The 1v1 match is chaotic: a 1-ulp difference in `Math.atan2` diverges it within about 2 s (sin, cos, exp within 10 to 22 s), and engines on different platforms may round these differently. The exact check runs when a recording exists for the current fingerprint; otherwise the test skips with instructions. Recordings must come from the Round 2 code (316ae77). The Round 1 golden is unaffected (it survives the same noise). |
| D-042 | Layout `team3` (3v3) with ids `home-1..3`, `away-1..3`; team ids and slot tables generalized (`teamIds`, `teamSlots`) | Implemented | Round 4. `team2` ids, slots, and restarts unchanged. |
| D-043 | 2v2 golden-run test recorded on the Round 3 baseline (e4ea759), keyed by Math fingerprint | Implemented | Round 4. `tests/goldenTeam2.test.ts`, seeded all-AI 2v2, 90 s. Fingerprint helper moved to `tests/goldenUtil.ts` (shared with the 1v1 golden). |
| D-044 | Skater body facing is presentation-only and follows the aim, not velocity | Implemented | Round 4. `updateSkaterAnim`, `facingTarget`, `turnToward` in `rendering/mouseSprite.ts`. Physics body is a circle, so facing cannot change collisions or shots. Goalies keep the old animation. |
| D-045 | Context-sensitive E: input sends one `action` edge; `runStep` resolves it after the switching rules (`resolveAction`) | Implemented | Round 4. Carrying: directional pass or nothing. Not carrying: steal request. Dropped on a switch step. |
| D-046 | Directional pass target is one shared pure helper (`directionalPassTarget`), used by the router and the renderer highlight | Implemented | Round 4. So the highlighted mouse is the one E passes to. |
| D-047 | `TeamCoordinator` gives distinct off-puck roles for teams of 3+ and treats our own pass in flight as possession (receiver = primary) | Implemented | Round 4. `puck.passTargetId` records the intended receiver. Two-skater teams unchanged (D-043 golden). |
| D-048 | `SkaterAI` 3v3 behaviors `safety` and `mark` appended to the behavior list; spacing nudge; two-way net routing for 3+ teams | Implemented | Round 4. Appending keeps earlier modes' random sequence identical. |
| D-049 | Round 5 scope (set by Jaysen): a story-facing match API on top of the approved Round 4 Engine V1 baseline. Presentation and polish move to a later round | Implemented | `src/story/matchSession.ts`: `startMatch(state, settings)`, `pause()`, `resume()`, `step()`, `result()`, `onEnd()`. No DOM. Not yet called by the browser game. |
| D-050 | `Match` accepts per-match `goalTarget`, `timeLimit`, and `rival` overrides and exposes `result()` (winner, playerWon, score, layout, decidedBy, elapsed) | Implemented | Round 5. Overrides never touch the saved tuning; leaving them out behaves exactly as before (all golden runs unchanged). Rival override uses the existing per-skater AI skill hook. |

## Gameplay

| ID | Decision | Status | Notes |
|---|---|---|---|
| G-001 | Goalie knocks a carried puck loose on contact; goalie and net are solid | Implemented | Knocked-loose skater gets the post-release cooldown. |
| G-002 | Two modes: Free Practice and Structured Shootout | Implemented | |
| G-003 | Checkpoint 1 stop after Step 3 | Done | |
| G-004 | Shot direction aims at the cursor; momentum inheritance adds skater velocity | Implemented | Playtested value 0.55. The aim line shows the true release direction including inheritance. |
| G-005 | Stick swings toward the cursor at a limited speed | Implemented | Playtested 4 rad/s. |
| G-006 | Skating: carve within 90 degrees, hockey stop beyond | Implemented | |
| G-007 | Pickup uses center-to-center distance | Assumption | |
| G-008 | Clicks are not buffered | Assumption | |
| G-009 | Skater board bounce | Implemented | Playtested value 1.0 (fully elastic). Net and goalie contact stay soft (0.2). |
| G-010 | Player team Beach House Mice; goalie team Rugged Rival Mice | Approved | |
| G-011 | Mode, reset, and difficulty are on-screen controls, not new keys | Assumption | |
| G-012 | Playtested v1 is the default; original defaults kept as a named configuration | Approved | |
| G-013 | Goal is 84 u wide (about 3 mice), wider than true scale | Assumption | Mice are proportionally larger than human players; a true-scale net (42 u) was barely wider than the goalie. |
| G-014 | Goal counts when the whole puck crosses the line between the posts; once scored, the net holds the puck | Implemented | |
| G-015 | Goalie zone: base along the goal line (half width 50 u), apex 85 u out | Assumption | Tunable. Posts are 42 u from center. |
| G-016 | Goalie intents: intercept fast shots at the net, cover slow pucks near the crease, otherwise cut the angle | Implemented | |
| G-017 | Difficulty presets set speed, acceleration, reaction delay, tracking sensitivity, and angle challenge | Implemented | Measured scoring on standing corner shots: Easy 60%, Normal 40%, Hard 27%. Shots straight at the goalie: 0%. |
| G-018 | Shootout attempt ends on goal, goalie cover (save), miss (a shot comes back out past center ice), or time | Assumption | "Miss" rule is new; see the report. |
| G-019 | Attempt duration default 10 s | Pending | Tunable; to be set through playtesting as requested. |
| G-020 | Shootout freezes input for 0.9 s at the start of each attempt | Assumption | |
| G-021 | Free Practice: a goal returns only the puck to center ice; a covered puck is swept back out by the goalie | Assumption | Keeps practice flowing without a manual reset. |
| G-022 | Vertical rink, attack toward the top; one goal at the top end only | Implemented | |
| G-023 | Camera shows 700 u top to bottom (half the rink), shifted 120 u toward the attacking end | Implemented | Tunable. |
| G-024 | Ghost Mouse appears as a corner portrait with speech bubble, plus a floating figure by the boards | Implemented | Presentation only; never interferes. Lines in `src/content/ghostMouseLines.ts`. |
| G-025 | Defensive model: passive bumps (never change possession), tail-hook steal (intentional), speed-gated body check | Approved, implemented | Round 2. No randomness in any of them. |
| G-026 | Tail-hook steal: spin hooks the puck if the puck (not the body) is within reach during the spin | Approved, implemented | Defaults: reach 36 u, spin 0.25 s, cooldown 0.8 s, 45% acceleration while spinning. Shielding the puck defeats it. |
| G-027 | Anti-oscillation timers: possession protection 0.35 s, recovery delay 0.6 s, steal cooldown 0.8 s | Approved, implemented | Possession changes per second have a hard ceiling (tested). |
| G-028 | Steal input: right mouse button, Space as alternate (Ctrl+click also works on Mac trackpads) | Approved (Decision 1), implemented | |
| G-029 | Body checks built but off by default | Approved (Decision 2), implemented | `contact.checkEnabled`. Decide after the first 1v1 playtest. |
| G-030 | Opposing loose pucks faster than 700 u/s bounce off skaters (shot block) instead of being caught | Approved (Decision 3), implemented | Teammates and the shooter are unaffected, so Free Practice is unchanged. |
| G-031 | Match start: center faceoff race; after a goal, the conceding team restarts with the puck in its own zone | Approved (Decision 4), implemented | |
| G-032 | 1v1 goalie cover: hold 0.6 s, then clear to the corner away from the nearest attacker | Approved (Decision 5), implemented | |
| G-033 | Only the opposing goalie knocks a carried puck loose | Approved (Decision 6), implemented | Revises G-001 for two-goalie play. Free Practice unchanged. |
| G-034 | Separate difficulty menus: Goalie (applies to both goalies) and Rival (opponent AI) | Approved (Decision 7), implemented | |
| G-035 | Match format: first to 5; optional time limit (off by default); tie at time = sudden death | Approved (Decision 8), implemented | |
| G-036 | Nearest skater wins a contested loose puck (ties keep the old order) | Implemented | Round 2. Identical to Round 1 with one skater. |
| G-037 | Fresh possession shows a pulsing white ring; spins show the tail-sweep and reach circle | Assumption | Placeholder feedback; renderer only. |
| G-038 | 2v2: two skaters and an AI goalie per team; exactly one human-controlled skater | Approved, implemented | Round 3. Free Practice, Shootout, and 1v1 unchanged. |
| G-039 | Pass on **E**, auto-targeted at the teammate with bounded lead | Approved (Round 3 Decision 1), implemented | Cursor stays for shooting. |
| G-040 | Default pass speed 600 u/s, below the 700 u/s shot-block threshold | Approved (Decision 2), implemented | Opponents in the lane catch (intercept) passes rather than deflect them. |
| G-041 | AI teammate plays at the Normal preset; Rival difficulty sets only the rivals | Approved (Decision 3), implemented | |
| G-042 | Switching: automatic to a friendly skater who gains the puck; **Q** switches manually when no friendly skater has the puck; Q works while your own pass is in flight; queued shoot/pass/steal are dropped on any switch | Approved (Decision 4), implemented | No automatic "nearest to puck" switching. |
| G-043 | 2v2 exact pickup ties: the team that did not last touch wins; otherwise alternate | Approved (Decision 5), implemented | 1v1 and single modes keep G-036 (array order on exact ties). |
| G-044 | Shoot and pass on the same step: the shot wins | Approved (Decision 6), implemented | One release per step. |
| G-045 | AI support skater trails the carrier (`team.supportDepth` 120 u) | Assumption | Main lever against breakaways after a missed shot. Tune by playtest. |
| G-046 | AI skaters route around a net to reach a puck behind it (2v2 only) | Assumption | Fixes a stall found in headless soak (puck pinned between net and end boards). The 1v1 Rival keeps Round 2 steering, so the same stall is theoretically possible there. |
| G-047 | 2v2 scoreboard: Shots, Passes (completed/attempted), Takeaways (steals + interceptions), Possession | Assumption | 3v3 uses the same scoreboard. |
| G-048 | 3v3 mode: three skaters and an AI goalie per team, eight mice; same match rules as 1v1 and 2v2 | Approved, implemented | Round 4. |
| G-049 | Cursor-facing 360° orientation for every skater (human faces the cursor, AI faces its commanded aim); smooth, very responsive, never instant | Approved (handoff 4.1), implemented | Approved cross-mode presentation change: applies in all modes. Time constant 0.05 s, cap 25 rad/s. |
| G-050 | Stick and carried puck keep swinging at 4 rad/s (G-005) while the body turns fast | Approved (Round 4 Decision 1) | Revisit after playtest via `possession.stickSwingSpeed`. |
| G-051 | E with the puck: directional pass; E without: tail-hook steal; right-click and Space still steal | Approved (handoff 4.2, Decisions 2 and 3), implemented | Applies to 2v2 and 3v3 (revises G-039's "always the only teammate"). 1v1: E steals (approved convenience). Practice and Shootout: E does nothing new. |
| G-052 | Directional pass: closest teammate within ±60° of the aim and 520 u; exact ties to the smaller angle, then roster order; nobody eligible = no pass and a "no target" mark | Approved (Decision 5), implemented | Target highlighted with the dashed "E" ring before you press. |
| G-053 | Q cycles the three friendly skaters in roster order while the team lacks the puck (including during a pass in flight) | Approved, implemented | Unchanged Round 3 rule, now with three. |
| G-054 | 3v3 roles. Attack: carrier, support (wide outlet), cover (central safety, `team.coverDepth` behind, never past the attacking blue line). Defense: pursuer, support (marks the most dangerous opponent without the puck), cover (holds the slot). Cover = deeper off-puck skater; reassigned at once on a turnover | Approved (handoff 4.3), implemented | |
| G-055 | 3v3 slots as in the Round 4 plan | Approved (Decision 6), implemented | |
| G-056 | No possession tuning changes in Round 4 | Assumption (within Decision 4) | Soak showed 3v3 turnovers come mostly from AI passes and shots, not steals or bumps. Defaults unchanged, so the Decision 4 pinning was not needed. |
| G-057 | Body checks stay off by default; not bound to E; not tuned | Approved (deferred) | |
