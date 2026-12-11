# Mouse Hockey

A top-down arcade hockey game in which miniature mice compete, with complete seriousness, inside a human household.

**Current milestone:** Round 1 (Shootout) complete, awaiting playtest. Free Practice and Structured Shootout against an AI goalie, with the Ghost Mouse referee watching.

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

The puck is collected automatically when you skate over it. The aim line shows where the puck will actually go, including any momentum you add by skating.

Scoreboard (top-left): **Free Practice** / **Shootout** mode buttons, **Goalie** difficulty (Easy, Normal, Hard), and **Reset** (Practice) or **Restart** (Shootout).

## Game modes

- **Free Practice.** No clock. Goals send the puck back to center ice while you keep skating. If the goalie covers the puck he sweeps it back out. Reset puts everything back.
- **Shootout.** One attempt at a time. A short "get ready" pause, then the clock runs (default 10 s, tunable). Rebounds are live. The attempt ends on a goal, a goalie cover, a miss (your shot comes back out past center ice), or time. The next attempt starts automatically. Tracks goals per attempt, shots, saves, goalie save percentage, and streaks.

## Live tuning panel

Top right ("Physics tuning", click to expand). Changes apply immediately and **save automatically in this browser**.

- **Saved configurations:** load *Playtested v1* (default) or *Original defaults*, export or apply settings as text, or forget the browser-saved settings.
- **Folders:** Skating, Puck, Shooting, Possession, Goalie, Shootout, Camera, Visuals. Hover any slider for a description.
- **Tools:** Debug overlay (collision shapes, goalie zone and target, what the goalie currently "sees", velocities, camera).

Every parameter is documented in [docs/configuration.md](docs/configuration.md).

## Project layout

```
docs/            design documents (01 to 04), decisions, playtest log, configuration
src/config/      tuning (named configurations, difficulty presets), rink and goal geometry, import/export, storage
src/core/        fixed-step loop, simulation step, game state, commands, events, vector math
src/entities/    skater, puck, goalie data
src/physics/     skating, puck, boards, net colliders, possession and release
src/ai/          goalie
src/modes/       Free Practice and Shootout rules
src/input/       keyboard and pointer to commands
src/rendering/   camera, scene, mice and goalie, Ghost Mouse, effects, trail, debug overlay
src/ui/          scoreboard, referee commentary, tuning panel
src/content/     Ghost Mouse lines (edit freely)
tests/           Vitest tests
```

Rule of thumb: `core/`, `physics/`, `ai/`, and `modes/` never touch the DOM or the camera; `rendering/` and `ui/` never change gameplay.

## Editing the Ghost Mouse

All of his lines are in [src/content/ghostMouseLines.ts](src/content/ghostMouseLines.ts), grouped by situation (goal, save, post, miss, and so on). Edit the text; keep each line short enough to read mid-play.

## Known limitations

- No sound.
- Placeholder artwork drawn in code; the creative asset workstream will replace it.
- One goal and one goalie. No opposing skaters, stealing, or passing (later rounds).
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
- [Configuration reference](docs/configuration.md)
- Consultant interviews (supplementary): `docs/archive/consultant-drafts/`
