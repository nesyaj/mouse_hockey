![Mouse Hockey](docs/assets/mouse-hockey-banner-v4.png)
# Mouse Hockey

A top-down arcade hockey game in which miniature mice compete, with complete seriousness, inside a human household.

**Current milestone:** Round 5 (story match API) on branch `round-5-story-match`. Round 4 (3v3 team hockey) was playtested and approved as the Mouse Hockey Engine V1 gameplay baseline. Round 5 lets a future story chapter start a match with chosen settings, pause and resume it, and read the winner and final score; see [docs/story-match-api.md](docs/story-match-api.md). There is no story content or story UI yet.

## Requirements

- Node.js 20.19+ or 22.12+ (check with `node -v`). Install the LTS from https://nodejs.org if needed.
- A desktop browser (Chrome, Safari, Firefox, or Edge) and a mouse or trackpad.

## Run locally

```bash
cd ~/Desktop/mouse_hockey
npm install        # first time, and after pulling dependency changes
npm run dev
```

Open the `Local:` address Vite prints (usually http://localhost:5173). Add `?debug` to the URL to start with the debug overlay on.

## Other commands

| Command | Purpose |
|---|---|
| `npm test` | Run automated tests once |
| `npm run test:watch` | Re-run tests on save |
| `npm run typecheck` | TypeScript type check |
| `npm run build` | Production build to `dist/` (static files, GitHub Pages compatible) |
| `npm run preview` | Serve the production build locally |

The production build must be served (for example with `npm run preview`). Opening `dist/index.html` from Finder will not work because browsers block module scripts on `file://`.

## Controls

| Input | Action |
|---|---|
| W A S D | Skate (momentum-based). You attack toward the top of the screen. |
| Mouse movement | Aim and face. Your mouse turns to face the cursor whichever way it is skating. |
| Left click | Shoot |
| E | With the puck: pass toward where you aim (2v2, 3v3). Without the puck: tail-hook steal (1v1, 2v2, 3v3). |
| Right click or Space (Ctrl+click on a Mac trackpad) | Tail-hook steal (1v1, 2v2, 3v3) |
| Q | Switch to your next mouse when your team does not have the puck (2v2, 3v3) |

The puck is collected automatically when you skate over a loose puck. The aim line shows where the puck will actually go, including any momentum you add by skating.

Scoreboard (top-left): **Free Practice** / **Shootout** / **1v1** / **2v2** / **3v3** mode buttons, **Goalie** difficulty (Easy, Normal, Hard; applies to every goalie), **Rival** difficulty (1v1, 2v2, 3v3), and **Reset** (Practice) or **Restart** (Shootout, 1v1, 2v2, 3v3).

## Game modes

- **Free Practice.** No clock. Goals send the puck back to center ice while you keep skating. If the goalie covers the puck he sweeps it back out. Reset puts everything back.
- **1v1.** You (Beach House Mice, attacking up) against an AI Rival (Rugged Rival Mice, attacking down), one goalie per team. First to 5 wins (tunable; optional time limit with sudden death). The match opens with a race to the center dot; after each goal, the team that was scored on restarts with the puck. A goalie who covers the puck clears it to a corner.
  - **Stealing.** Standing close to the puck carrier never takes the puck. Press right-click (or Space) to spin and sweep your tail: if the *puck* is within reach during the spin, you hook it. A miss costs you a short cooldown and some speed. Keep the puck on the far side of your body to shield it.
  - **Fresh possession** (pulsing white ring) cannot be stolen for a moment, and whoever just lost the puck cannot grab it straight back.
  - **Shot blocks.** A hard shot that hits the defender bounces off instead of being caught.
  - **Body checks** are built but off by default (Panel > Contact and stealing > Body checks on).
- **2v2.** You and an AI teammate (Beach House Mice, attacking up) against two AI Rivals, one goalie per team. Same match rules as 1v1 (first to 5, optional clock, conceding team restarts with the puck, goalie corner clears).
  - **Who you control.** The mouse with the white arrow and solid teal ring. Your teammate has a dashed teal ring.
  - **Passing.** Aim toward a teammate and press **E** while carrying. The pass goes to the closest teammate within 60° of where you aim, a little ahead if they are moving. If nobody is in that direction, E does nothing (a small red X shows "no target"). It is a real puck: Rivals in the lane can intercept it, and a bad pass hits the boards. While you carry, a dashed "E" ring marks the teammate E would pass to right now.
  - **E without the puck** is the tail-hook steal (same as right-click or Space).
  - **Switching.** When a teammate gets the puck (from your pass, a loose puck, or a steal), you take control of them automatically. When your team does not have the puck, press **Q** to switch to your other mouse. Q does nothing while your team has the puck.
  - **Your AI teammate** trails you as a passing option when you carry, covers the space in front of your net when you chase the puck, and chases the puck itself when it is clearly closer. It plays at Normal skill; the Rival menu sets only the Rivals.
- **3v3.** Three skaters and a goalie per team, same match rules. You control one mouse; your two AI teammates take complementary jobs that change with play:
  - **With the puck:** one becomes a wide outlet for a pass, the other hangs back in the middle as the safety (the first one back if you lose the puck).
  - **Without it:** whoever is best placed chases; one teammate marks the most dangerous Rival without the puck; the other holds the front of your net.
  - **Q** cycles through your three mice in order (only when your team does not have the puck). Passing and E work as in 2v2.
- **Shootout.** One attempt at a time. A short "get ready" pause, then the clock runs (default 10 s, tunable). Rebounds are live. The attempt ends on a goal, a goalie cover, a miss (your shot comes back out past center ice), or time. The next attempt starts automatically. Tracks goals per attempt, shots, saves, goalie save percentage, and streaks.

## Live tuning panel

Top right ("Physics tuning", click to expand). Changes apply immediately and **save automatically in this browser**.

- **Saved configurations:** load *Playtested v1* (default) or *Original defaults*, export or apply settings as text, or forget the browser-saved settings.
- **Folders:** Skating, Puck, Shooting, Possession, Goalie, Shootout, Camera, Visuals, Contact and stealing, Rival AI, Match (1v1, 2v2), Passing (2v2, 3v3), Team AI (2v2, 3v3). Hover any slider for a description.
- **Tools:** Debug overlay (collision shapes, goalie zones and targets, what each goalie currently "sees", tail-hook reach, velocities, camera, and each AI skater's role, behavior, scores, and pass evaluation). In 2v2 and 3v3 each mouse shows its role on the ice, with a dotted line to the spot its AI is heading for.

Every parameter is documented in [docs/configuration.md](docs/configuration.md).

## Project layout

```
docs/            design documents (01 to 04), decisions, playtest log, configuration
src/config/      tuning (named configurations, difficulty presets), rink and goal geometry, import/export, storage
src/core/        fixed-step loop, simulation step, game state, commands, events, human control routing, vector math
src/entities/    skater, puck, goalie data
src/physics/     skating, puck, boards, net colliders, possession and release, passing, skater contact and stealing
src/ai/          goalie, skater AI, team roles
src/modes/       Free Practice, Shootout, and match rules (1v1, 2v2, 3v3)
src/input/       keyboard and pointer to commands
src/rendering/   camera, scene, mice and goalie, Ghost Mouse, effects, trail, debug overlay
src/ui/          scoreboard, referee commentary, tuning panel
src/content/     Ghost Mouse lines and team names (edit freely)
src/story/       story-facing match API: start a configured match, pause/resume, read the result
tests/           Vitest tests
```

Rule of thumb: `core/`, `physics/`, `ai/`, and `modes/` never touch the DOM or the camera; `rendering/` and `ui/` never change gameplay.

## Editing the Ghost Mouse

All of his lines are in [src/content/ghostMouseLines.ts](src/content/ghostMouseLines.ts), grouped by situation (goal, save, post, miss, and so on). Edit the text; keep each line short enough to read mid-play.

## Known limitations

- No sound.
- Placeholder artwork drawn in code; the creative asset workstream will replace it.
- Team AI, 3v3 roles, and passing have been tuned only in headless AI-vs-AI matches and with a scripted stand-in player. They need human playtesting.
- The body turns to the cursor quickly, but the stick (and a carried puck) still swings at the playtested 4 rad/s, so the puck can trail your facing for up to about 0.8 s on a full turn. Raise Panel > Possession > Stick swing speed if that feels wrong.
- In 3v3 headless runs, Easy Rivals score rarely, and about one in five AI passes is picked off. Both are first candidates for a balancing pass.
- The friendly goalie is unchanged from Round 2 by design. Team play reduces breakaways but does not make the goalie better.
- In a pile-up of three or more mice, collisions are resolved pair by pair, so the exact bounce can depend slightly on roster order (momentum is still conserved).
- The 1v1 Rival does not route around the net for a puck pinned behind it (the 2v2 AI routes one way in; the 3v3 AI routes both ways in and out). Rare, but it can stall a 1v1 until the goalie or player moves the puck.
- The camera leans 120 u toward the top. When defending your own (bottom) net you see less ice behind you. Lower Camera > Attack bias if that bothers you.
- Body checks are off by default and have had the least tuning.
- Goalies are not pushed by skaters (unchanged from Round 1).
- Settings auto-save per browser; a different browser or private window starts from Playtested v1.
- A click a moment before pickup is ignored (no input buffer).
- Keyboard and mouse only.
- The background is drawn at a fixed resolution and can look slightly soft if you zoom the camera in a long way on a Retina screen.

## Documentation

- [01 Creative Direction](docs/01-creative-direction.md)
- [02 Gameplay and Mechanics](docs/02-gameplay-mechanics.md)
- [03 Technical Architecture](docs/03-technical-architecture.md)
- [04 Development Roadmap](docs/04-development-roadmap.md)
- [Decision register](docs/decisions.md)
- [Playtest log](docs/playtest-log.md)
- [Round 2 plan](docs/round-2-plan.md)
- [Round 3 plan and status](docs/round-3-plan.md)
- [Round 3 completion report and playtest instructions](docs/round-3-report.md)
- [Round 4 plan and status](docs/round-4-plan.md)
- [Round 4 completion report and playtest instructions](docs/round-4-report.md)
- [Story match API (Round 5)](docs/story-match-api.md)
- [Configuration reference](docs/configuration.md)
- Consultant interviews (supplementary): `docs/archive/consultant-drafts/`
