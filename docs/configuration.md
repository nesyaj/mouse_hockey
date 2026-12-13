# Configurable Parameters

All gameplay tuning lives in `src/config/tuning.ts`. The live panel edits these values while the game runs. Hover any slider for its description. The tables below are generated from that file's metadata.

**Units.** `u` is a world unit. The rink is 600 u wide and 1400 u long; a mouse is about 28 u across, the puck 12 u, the goal mouth 84 u.

**Two kinds of friction.** "1/s" values are proportional: each second, speed is multiplied by about `e^(-value)`. "u/s²" values are constant decelerations.

**Named configurations.** *Playtested v1* (Jaysen and Sam's Checkpoint 1 settings) is the default. *Original defaults* (Checkpoint 1 starting values) can be restored at any time. Goalie, shootout, camera, all Round 2 (contact, AI, match), and all Round 3 and Round 4 (passing, team) settings are the same in both.

## Skating

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `skating.acceleration` | 790 u/s² | 900 u/s² | 100 to 3000 | How quickly the mouse builds speed while a direction key is held. |
| `skating.maxSpeed` | 330 u/s | 330 u/s | 80 to 800 | Top skating speed. Applies equally in all directions, including diagonals. |
| `skating.friction` | 0.7 1/s | 0.9 1/s | 0 to 5 | How fast the mouse coasts to a stop. Lower means longer glides. |
| `skating.turnRate` | 13.7 rad/s | 5 rad/s | 0 to 20 | How quickly momentum carves toward a new direction without losing speed. |
| `skating.brakeAccel` | 2090 u/s² | 1100 u/s² | 0 to 4000 | Extra stopping power when steering against current motion. |
| `skating.boardRestitution` | 1 | 0.25 | 0 to 1 | How much a mouse bounces off the boards. 0 = thud, 1 = fully elastic. |

## Puck

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `puck.friction` | 0.97 1/s | 0.45 1/s | 0 to 3 | Proportional slowdown. Lower means the puck glides farther. |
| `puck.stopDeceleration` | 92 u/s² | 25 u/s² | 0 to 300 | Constant slowdown that brings a slow puck to a full stop instead of creeping forever. |
| `puck.boardRestitution` | 0.55 | 0.75 | 0 to 1 | Share of speed kept (into/away from the boards) on a rebound. |
| `puck.boardGrip` | 0.67 | 0.92 | 0.5 to 1 | Share of speed kept along the boards on a rebound. 1 = frictionless boards. |

## Shooting

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `shooting.shotSpeed` | 1510 u/s | 950 u/s | 200 to 2500 | Puck speed at release. |
| `shooting.momentumInheritance` | 0.55 | 0 | 0 to 1 | Share of the skater's velocity added to a shot. The aim line shows the resulting direction. |

## Possession

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `possession.pickupRadius` | 37 u | 24 u | 5 to 80 | How close (center to center) a skater must be to collect a loose puck. |
| `possession.releaseCooldown` | 0.5 s | 0.35 s | 0 to 2 | After shooting or being poke-checked, the skater cannot collect the puck for this long. |
| `possession.carryDistance` | 28 u | 20 u | 10 to 40 | Distance from mouse center to the carried puck. |
| `possession.stickSwingSpeed` | 4 rad/s | 14 rad/s | 1 to 40 | How fast the stick (and carried puck) swings around to follow the cursor. |

## Goalie

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `goalie.speed` | 240 u/s | 240 u/s | 50 to 600 | Top speed of the goalie. Part of the difficulty preset. |
| `goalie.acceleration` | 1800 u/s² | 1800 u/s² | 200 to 6000 | How quickly the goalie gets moving or changes direction. Part of the difficulty preset. |
| `goalie.reactionDelay` | 0.14 s | 0.14 s | 0 to 0.6 | The goalie sees the puck this far in the past. Part of the difficulty preset. |
| `goalie.trackingSensitivity` | 7 1/s | 7 1/s | 0.5 to 25 | How eagerly the goalie re-positions as the puck moves. Part of the difficulty preset. |
| `goalie.challenge` | 0.22 | 0.22 | 0 to 0.6 | How far the goalie comes out to cut the angle, as a share of the distance to the puck. Part of the difficulty preset. |
| `goalie.zoneDepth` | 85 u | 85 u | 20 to 200 | How far out from the goal line the triangular zone reaches (the apex). |
| `goalie.zoneHalfWidth` | 50 u | 50 u | 20 to 120 | Half the width of the zone along the goal line. Posts are 42 u from center. |
| `goalie.radius` | 17 u | 17 u | 8 to 35 | Size of the goalie body for saves and collisions. |
| `goalie.restitution` | 0.35 | 0.35 | 0 to 1 | How lively rebounds off the goalie are. |
| `goalie.knockSpeed` | 240 u/s | 240 u/s | 0 to 800 | Speed a carried puck pops away at when it touches the goalie. |
| `goalie.coverTime` | 0.6 s | 0.6 s | 0.1 to 3 | How long a slow puck must sit against the goalie before he covers it. |

## Shootout

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `shootout.attemptDuration` | 10 s | 10 s | 3 to 30 | Time limit for each shootout attempt. To be set through playtesting. |
| `shootout.resultPause` | 1.8 s | 1.8 s | 0.5 to 5 | How long the result is shown before the next attempt starts. |

## Camera

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `camera.viewHeight` | 700 u | 700 u | 400 to 1700 | World units visible top to bottom. The rink is 1400 u long, so 700 shows half. Lower zooms in. |
| `camera.followSharpness` | 4 1/s | 4 1/s | 0.5 to 20 | How quickly the camera catches up with the player. Lower is smoother and lazier. |
| `camera.lookAhead` | 0.3 s | 0.3 s | 0 to 1 | The camera leads the player by this much of their velocity. |
| `camera.attackBias` | 120 u | 120 u | 0 to 300 | Shifts the view toward the attacking end so more ice is visible ahead of the player. |

## Visuals

| Setting | Playtested v1 (default) | Original | Range | What it does |
|---|---|---|---|---|
| `visuals.trailDuration` | 1.01 s | 0.45 s | 0 to 2 | How long the cheese-scent trail lingers. Cosmetic only. |
| `visuals.trailMinSpeed` | 45 u/s | 120 u/s | 0 to 600 | The trail only appears when the loose puck is faster than this. Cosmetic only. |

## Goalie difficulty presets

| Preset | Speed | Acceleration | Reaction delay | Tracking sensitivity | Angle challenge |
|---|---|---|---|---|---|
| Easy | 170 u/s | 1200 u/s² | 0.22 s | 4 1/s | 0.12 |
| Normal | 240 u/s | 1800 u/s² | 0.14 s | 7 1/s | 0.22 |
| Hard | 320 u/s | 2600 u/s² | 0.08 s | 11 1/s | 0.3 |


The difficulty menu on the scoreboard applies a preset. Changing any of those five goalie sliders by hand shows "Custom". Both goalies in 1v1 use the same goalie settings, so neither side has the better goalie.

## Contact and stealing (1v1, 2v2)

| Setting | Default | Range | What it does |
|---|---|---|---|
| `contact.skaterRestitution` | 0.5 | 0 to 1 | How much two mice bounce off each other. Bumps alone never change possession. |
| `contact.catchMaxSpeed` | 700 u/s | 100 to 2500 | An opponent's loose puck faster than this bounces off a skater (shot block) instead of being picked up. |
| `contact.shotBlockRestitution` | 0.3 | 0 to 1 | How lively a puck comes off a blocking skater. |
| `contact.stealRange` | 36 u | 10 to 80 | During a spin, the puck must come within this distance of the spinning mouse to be hooked. |
| `contact.stealDuration` | 0.25 s | 0.05 to 1 | How long the tail-hook spin lasts (the window in which it can hook the puck). |
| `contact.stealCooldown` | 0.8 s | 0.1 to 3 | Time from the start of one spin until the next is allowed. Stops spamming. |
| `contact.stealMoveFactor` | 0.45 | 0 to 1 | Share of normal acceleration while spinning. Lower = bigger commitment. |
| `contact.stealTapSpeed` | 120 u/s | 0 to 400 | Speed the hooked puck is tapped toward the stealer. |
| `contact.possessionProtect` | 0.35 s | 0 to 2 | A skater who just gained the puck cannot be stolen from or checked for this long. |
| `contact.recoveryDelay` | 0.6 s | 0 to 2 | A skater who just lost the puck to a steal or check cannot pick it up again for this long. |
| `contact.checkEnabled` | 0 | 0 to 1 | Speed-gated body checks. Off by default for the first 1v1 playtest. |
| `contact.checkMinSpeed` | 260 u/s | 50 to 600 | Checker's speed toward the carrier needed to knock the puck loose. Below this it is just a bump. |
| `contact.checkStrength` | 220 u/s | 0 to 800 | Extra push given to a checked carrier. |
| `contact.checkCooldown` | 1 s | 0 to 3 | Time before the same skater can land another check. |

## Rival AI (1v1, 2v2)

| Setting | Default | Range | What it does |
|---|---|---|---|
| `ai.reactionTime` | 0.18 s | 0 to 0.6 | The AI sees the puck and the player this far in the past. Part of the difficulty preset. |
| `ai.decisionInterval` | 0.1 s | 0.02 to 0.5 | How often the AI reconsiders what it is doing. |
| `ai.aimError` | 0.06 rad | 0 to 0.4 | Largest random aim offset on a shot. Part of the difficulty preset. |
| `ai.decisionNoise` | 0.08 | 0 to 0.5 | Random jitter added to behavior scores, so it sometimes picks a worse option. Part of the difficulty preset. |
| `ai.aggression` | 0.55 | 0 to 1 | How eagerly the AI challenges for the puck instead of holding a defensive gap. Part of the difficulty preset. |
| `ai.shootThreshold` | 0.4 | 0.05 to 1 | Minimum shot quality (0 to 1) before the AI shoots. Lower shoots sooner and from worse spots. Part of the difficulty preset. |
| `ai.maxShotDistance` | 460 u | 150 to 900 | Beyond this distance from the net the AI rates a shot as worthless. |

## Match (1v1, 2v2)

| Setting | Default | Range | What it does |
|---|---|---|---|
| `match.goalTarget` | 5 | 1 to 15 | First team to this many goals wins. |
| `match.timeLimit` | 0 s | 0 to 900 | Optional match clock. If the score is tied when it runs out, next goal wins. |
| `match.readyPause` | 1 s | 0 to 3 | Input is frozen this long at the start and after each goal. |
| `match.goalPause` | 2 s | 0.5 to 5 | How long the puck sits in the net before the restart. |
| `match.coverClearDelay` | 0.6 s | 0.1 to 3 | How long a goalie holds a covered puck before clearing it to a corner. |

## Opponent difficulty presets (1v1, 2v2)

| Preset | reactionTime | aimError | decisionNoise | aggression | shootThreshold |
|---|---|---|---|---|---|
| Easy | 0.3 | 0.12 | 0.15 | 0.3 | 0.5 |
| Normal | 0.18 | 0.06 | 0.08 | 0.55 | 0.4 |
| Hard | 0.1 | 0.03 | 0.04 | 0.8 | 0.32 |

The **Rival** menu (shown in 1v1 and 2v2) applies an opponent preset. In 2v2 it sets both rival skaters; your AI teammate always plays at the Normal preset (approved Round 3 Decision 3) and ignores the five preset sliders. Presets only change how the AI thinks (reaction, aim, noise, aggression, shot selection), never physics: the AI skates and shoots under exactly the player's settings. Changing any of those five AI sliders by hand shows "Custom".

**Tuning notes.**

- Stealing feels too easy: lower `contact.stealRange`, raise `contact.stealCooldown`, or lower `contact.stealMoveFactor` (bigger commitment).
- Possession changes hands too fast: raise `contact.possessionProtect` and `contact.recoveryDelay`.
- AI shoots from bad spots: raise `ai.shootThreshold`. AI holds the puck too long: lower it.
- AI too sharp: raise `ai.reactionTime` and `ai.aimError`. Too passive: raise `ai.aggression`.

## Passing (2v2, 3v3)

| Setting | Default | Range | What it does |
|---|---|---|---|
| `passing.passSpeed` | 600 u/s | 200 to 1500 | Puck speed of a pass. Keep it below Catchable puck speed (700) so opponents in the lane intercept it instead of deflecting it. |
| `passing.maxLeadTime` | 0.35 s | 0 to 1 | Passes aim where a moving teammate will be, up to this far ahead. 0 = aim at the teammate's current spot. |
| `passing.aiPassBias` | 0.1 | -0.5 to 0.5 | Added to the value of a pass when an AI carrier compares passing with carrying or shooting. Higher passes more. |
| `passing.aiLaneClearance` | 40 u | 0 to 120 | How far opponents must be from the pass path (beyond what they can reach in time) for the AI to call the lane open. |
| `passing.aimConeDegrees` | 60° | 10 to 120 | Round 4. Your pass (E) goes to the closest teammate within this many degrees either side of where you aim. Nobody inside: no pass. |
| `passing.maxRange` | 520 u | 150 to 900 | Round 4. Teammates farther than this are never targeted by your pass. |

Pass speed is the puck's actual speed. The release is solved so the passer's own momentum does not bend the pass or push it over the shot-block threshold. Passes use the same release path, post-release cooldown, and pickup rules as shots.

## Team AI (2v2, 3v3)

| Setting | Default | Range | What it does |
|---|---|---|---|
| `team.supportDepth` | 120 u | 0 to 250 | How far behind the puck carrier the support skater trails. Higher = safer against breakaways, fewer forward passing options. |
| `team.supportWidth` | 150 u | 60 to 260 | Sideways spacing between the support skater and the carrier. |
| `team.roleCommitment` | 0.4 s | 0 to 2 | A teammate must be the better puck chaser for this long before roles swap. Stops flip-flopping. |
| `team.roleMargin` | 40 u | 0 to 200 | How much closer to the puck a teammate must be before taking over the chase (in 3v3, also how much deeper a teammate must be to take over cover). |
| `team.minSpacing` | 110 u | 40 to 250 | Round 4 (3v3). AI teammates nudge their spots apart to stay at least this far from each other. |
| `team.coverDepth` | 260 u | 100 to 450 | Round 4 (3v3). When attacking, how far behind the carrier the cover skater hangs back as the safety (never past the attacking blue line). |

**Tuning notes.**

- AI passes get picked off too often: raise `passing.aiLaneClearance`. Your passes arrive behind a moving teammate: raise `passing.maxLeadTime`; they arrive ahead of a teammate who stops: lower it.
- AI passes too much or too little: adjust `passing.aiPassBias`.
- Breakaways against after a missed shot: raise `team.supportDepth`.
- Teammates swapping who chases too often: raise `team.roleCommitment` or `team.roleMargin`. Too slow to react: lower them.
- Your passes feel too picky (E does nothing when you expect a pass): widen `passing.aimConeDegrees`. Passes go to the "wrong" teammate: narrow it.
- 3v3 teammates bunch up: raise `team.minSpacing`. Breakaways against after a turnover: raise `team.coverDepth` (safety hangs farther back).

## Fixed values (not in the panel)

| Value | Where | Default |
|---|---|---|
| Rink width, length, corner radius | `src/config/rink.ts` | 600, 1400, 150 u |
| Goal line distance from end boards | `src/config/rink.ts` | 77 u |
| Blue line distance from center | `src/config/rink.ts` | 175 u |
| Goal width, depth, post radius | `src/config/rink.ts` | 84, 34, 4 u |
| Post / net bounce, net grip | `src/config/rink.ts` | 0.7 / 0.15, 0.6 |
| Skater bounce off net and goalie | `src/config/rink.ts` | 0.2 |
| Simulation rate | `src/config/rink.ts` | 120 Hz |
| Skater radius / puck radius | `src/entities/` | 14 u / 6 u |
| Save threshold (closing speed) | `src/physics/puck.ts` | 200 u/s |
| Goalie AI internals (intercept speed, cover reach, arrive gain, minimum depth) | `src/ai/goalie.ts` | see constants at top of file |
| Cover rules (contact slack, max puck speed), practice clear speed | `src/core/simulation.ts` | 6 u, 60 u/s, 420 u/s |
| Shootout ready pause | `src/modes/shootout.ts` | 0.9 s |
| Practice goal pause, practice clear delay | `src/modes/freePractice.ts` | 1.2 s, 0.6 s |
| Skater bump event threshold, check puck nudge | `src/physics/contact.ts` | 60 u/s, 120 u/s |
| AI internals (commitment bonus, recover time, defense gap and depth, shooting depth, pressure radius, steering gain) | `src/ai/skater.ts` | see constants at top of file |
| 1v1 start and restart spots | `src/core/state.ts` | skaters 126 u from center; restart carrier 329 u into its own half, scorer 60 u from center |
| 2v2 slots (`team2Slots`) | `src/core/state.ts` | faceoff (0, 126) and (-110, 301); conceding (0, 329) with puck and (120, 420); scoring (0, 60) and (-120, 168). Home values shown; rivals are the mirror (y flipped). |
| Team AI internals (pass min/max distance, minimum carry before passing, cover extra depth, support board margin) | `src/ai/skater.ts` | 70 / 520 u, 0.35 s (0.12 s under pressure), 70 u, 45 u |
| Role look-ahead (seconds of puck motion used to pick the chaser) | `src/ai/team.ts` | 0.3 s |
| 3v3 slots (`team3Slots`) | `src/core/state.ts` | faceoff (0, 126), (-150, 231), (110, 329); conceding (0, 329) with puck, (-150, 378), (150, 441); scoring (0, 60), (-140, 154), (140, 203). Home values; rivals are the mirror. |
| 3v3 AI spots (slot depth range, marker gap, safety minimum distance from own goal line) | `src/ai/skater.ts` | 70 to 170 u, 45 u, 200 u |
| Body facing (turn time constant, max turn rate, cursor dead zone) | `src/rendering/mouseSprite.ts` | 0.05 s, 25 rad/s, 6 u. Presentation only. |

## Saving and sharing settings

- **Auto-save.** Every change is saved in this browser (local storage) and restored next time. "Forget browser-saved settings" returns to Playtested v1 and clears the save. Different browsers and private windows keep separate settings.
- **Export.** Panel > Saved configurations > **Show / export current settings** > **Copy to clipboard**. Paste into `docs/playtest-log.md` or a message.
- **Apply.** **Apply saved settings**, paste, **Apply**. Missing settings keep their current values; out-of-range values are clamped; unknown settings are ignored. All are reported.
- **Load a named configuration.** Pick one from the Configuration menu, then **Load selected configuration**.

To make a configuration the new default, copy its values into `PLAYTESTED_V1` (or a new named entry in `NAMED_CONFIGS`) in `src/config/tuning.ts`.
