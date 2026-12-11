# Mouse Hockey

A top-down arcade hockey game in which miniature mice compete, with complete seriousness, inside a human household.

**Current milestone:** Round 2 (Competitive 1v1) implemented on branch `round-2-1v1`, awaiting playtest. Round 1 (Free Practice and Shootout) was playtested and approved. Round 2 adds a full 1v1 match against an AI Rival skater, with a goalie in each net, tail-hook stealing, and the Ghost Mouse referee calling it.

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
| Mouse movement | Aim |
| Left click | Shoot |
| Right click or Space (Ctrl+click on a Mac trackpad) | Tail-hook steal (1v1) |

The puck is collected automatically when you skate over a loose puck. The aim line shows where the puck will actually go, including any momentum you add by skating.

Scoreboard (top-left): **Free Practice** / **Shootout** / **1v1** mode buttons, **Goalie** difficulty (Easy, Normal, Hard; applies to every goalie), **Rival** difficulty (1v1 only), and **Reset** (Practice) or **Restart** (Shootout, 1v1).

## Game modes

- **Free Practice.** No clock. Goals send the puck back to center ice while you keep skating. If the goalie covers the puck he sweeps it back out. Reset puts everything back.
- **1v1.** You (Beach House Mice, attacking up) against an AI Rival (Rugged Rival Mice, attacking down), one goalie per team. First to 5 wins (tunable; optional time limit with sudden death). The match opens with a race to the center dot; after each goal, the team that was scored on restarts with the puck. A goalie who covers the puck clears it to a corner.
  - **Stealing.** Standing close to the puck carrier never takes the puck. Press right-click (or Space) to spin and sweep your tail: if the *puck* is within reach during the spin, you hook it. A miss costs you a short cooldown and some speed. Keep the puck on the far side of your body to shield it.
  - **Fresh possession** (pulsing white ring) cannot be stolen for a moment, and whoever just lost the puck cannot grab it straight back.
  - **Shot blocks.** A hard shot that hits the defender bounces off instead of being caught.
  - **Body checks** are built but off by default (Panel > Contact and stealing > Body checks on).
- **Shootout.** One attempt at a time. A short "get ready" pause, then the clock runs (default 10 s, tunable). Rebounds are live. The attempt ends on a goal, a goalie cover, a miss (your shot comes back out past center ice), or time. The next attempt starts automatically. Tracks goals per attempt, shots, saves, goalie save percentage, and streaks.

## Live tuning panel

Top right ("Physics tuning", click to expand). Changes apply immediately and **save automatically in this browser**.

- **Saved configurations:** load *Playtested v1* (default) or *Original defaults*, export or apply settings as text, or forget the browser-saved settings.
- **Folders:** Skating, Puck, Shooting, Possession, Goalie, Shootout, Camera, Visuals, Contact and stealing (1v1), Opponent AI (1v1), 1v1 match. Hover any slider for a description.
- **Tools:** Debug overlay (collision shapes, goalie zones and targets, what each goalie currently "sees", tail-hook reach, velocities, camera, and the Rival AI's current behavior and scores).

Every parameter is documented in [docs/configuration.md](docs/configuration.md).

## Project layout

```
docs/            design documents (01 to 04), decisions, playtest log, configuration
src/config/      tuning (named configurations, difficulty presets), rink and goal geometry, import/export, storage
src/core/        fixed-step loop, simulation step, game state, commands, events, vector math
src/entities/    skater, puck, goalie data
src/physics/     skating, puck, boards, net colliders, possession and release, skater contact and stealing
src/ai/          goalie, opposing skater
src/modes/       Free Practice, Shootout, and 1v1 match rules
src/input/       keyboard and pointer to commands
src/rendering/   camera, scene, mice and goalie, Ghost Mouse, effects, trail, debug overlay
src/ui/          scoreboard, referee commentary, tuning panel
src/content/     Ghost Mouse lines and team names (edit freely)
tests/           Vitest tests
```

Rule of thumb: `core/`, `physics/`, `ai/`, and `modes/` never touch the DOM or the camera; `rendering/` and `ui/` never change gameplay.

## Editing the Ghost Mouse

All of his lines are in [src/content/ghostMouseLines.ts](src/content/ghostMouseLines.ts), grouped by situation (goal, save, post, miss, and so on). Edit the text; keep each line short enough to read mid-play.

## Known limitations

- No sound.
- Placeholder artwork drawn in code; the creative asset workstream will replace it.
- 1v1 only. No teammates, passing, or 2v2/3v3 (Round 3 and later).
- The Rival AI has been tuned only in headless AI-vs-AI matches. Its difficulty presets need human playtesting.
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
- [Configuration reference](docs/configuration.md)
- Consultant interviews (supplementary): `docs/archive/consultant-drafts/`
