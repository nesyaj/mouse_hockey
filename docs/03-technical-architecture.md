Mouse Hockey

03 — Technical Architecture

Technical Objective

Develop Mouse Hockey as a lightweight, maintainable, browser-based game that can run locally and eventually be published online.

The architecture should support incremental development from a single-skater shootout to full team hockey.

Recommended Technology Stack

Proposed starting stack:

* HTML5 Canvas.
* TypeScript.
* Vite for local development and production builds.
* HTML and CSS for surrounding interface elements.
* Git and GitHub for version control.

A lightweight alternative may be proposed if it offers meaningful technical advantages.

No backend, database, authentication system, or networking infrastructure is required initially.

Prefer minimal dependencies.

Architectural Principles

* Separation of concerns.
* Reusable gameplay systems.
* Configurable physics.
* Predictable simulation.
* Extensible entity architecture.
* Separation between simulation and rendering.
* Minimal coupling between game modes.
* Incremental implementation.
* Testable core systems.

Do not build complicated future systems merely because they appear in the roadmap.

Proposed Repository Structure

mouse-hockey/
├── README.md
├── package.json
├── index.html
├── docs/
│   ├── 01-creative-direction.md
│   ├── 02-gameplay-mechanics.md
│   ├── 03-technical-architecture.md
│   ├── 04-development-roadmap.md
│   ├── decisions.md
│   └── playtest-log.md
├── public/
│   └── assets/
├── src/
│   ├── main.ts
│   ├── config/
│   ├── core/
│   ├── entities/
│   ├── physics/
│   ├── input/
│   ├── ai/
│   ├── modes/
│   ├── rendering/
│   └── ui/
└── tests/

This is a recommended organizational structure, not a mandatory file-by-file specification.

Core Systems

Simulation

Responsible for:

* Game state.
* Simulation updates.
* Entity positions and velocities.
* Possession state.
* Collision resolution.
* Goals and resets.

Use a fixed-timestep simulation where practical to keep physics consistent across different rendering frame rates.

Input

Responsible for:

* Keyboard movement.
* Cursor positioning.
* Shooting input.
* Future player-switching actions.

Translate user inputs into gameplay commands rather than directly modifying unrelated systems.

Account for browser canvas scaling when translating cursor position into game-world coordinates.

Entities

Initial entity types:

* Skater.
* Puck.
* Goalie.
* Goal.
* Rink boundary.

Future entity types may include additional skaters, environmental objects, and referees.

The Ghost Mouse referee may initially exist as a presentation component rather than a physical simulation entity.

Physics

Responsible for:

* Acceleration.
* Friction.
* Momentum.
* Speed limits.
* Collisions.
* Puck rebounds.
* Possession and release behavior.

Use simple, appropriate collision geometry initially.

Prevent high-speed pucks from incorrectly passing through goals, boards, or goalies.

Artificial Intelligence

Initial AI requirements are limited to goalie positioning and reactions.

Future AI should support multiple team sizes and separate offensive, defensive, and possession-related behaviors.

Avoid hardcoding assumptions about the number of skaters.

Do not introduce machine learning or complex optimization frameworks before simpler positioning strategies have been evaluated.

Rendering

Rendering should visualize simulation state without becoming responsible for gameplay rules.

Responsibilities include:

* Character rendering.
* Rink rendering.
* Puck visualization.
* Aiming indicators.
* Particle and trail effects.
* Scoreboard.
* Animations.

Placeholder assets are acceptable.

Game Modes

Maintain reusable simulation components with mode-specific configuration.

Planned modes:

* Shootout.
* 1v1 hockey.
* 2v2 hockey.
* 3v3 hockey.

Modes should share physics and entity systems rather than duplicate their implementations.

Centralized Configuration

Provide a clearly documented configuration system containing adjustable values for:

* Skater acceleration and maximum speed.
* Skating friction.
* Turning responsiveness.
* Puck friction.
* Shot velocity.
* Board restitution.
* Possession pickup radius.
* Post-release pickup restrictions.
* Goalie movement speed.
* Goalie reaction delay.
* Rink dimensions.
* Goal dimensions.
* Visual trail duration.

Avoid scattering unexplained numerical constants throughout the codebase.

Testing

Automated tests should cover appropriate deterministic gameplay logic, including:

* Skater movement.
* Velocity limits.
* Puck pickup.
* Possession retention.
* Shot release.
* Board collisions.
* Goal detection.
* Goalie movement constraints.
* Game resets.

Manual playtesting remains essential for evaluating subjective gameplay feel.

Include a lightweight debugging option where practical for inspecting velocities, collision boundaries, possession, and goalie positioning.

GitHub and Deployment

Maintain the project in a dedicated GitHub repository.

The README should document:

* Project overview.
* Local installation.
* Local development commands.
* Production build commands.
* Controls.
* Current milestone.
* Known limitations.

Ensure the architecture remains compatible with static hosting such as GitHub Pages.

Deployment is not required before the initial local prototype is validated.

Multiplayer

Multiplayer is a potential future feature but is explicitly outside the initial scope.

Maintain a reasonable separation between input, simulation, and rendering that would support future development.

Do not implement networking, synchronization, servers, or multiplayer infrastructure now.

Technical Decision Authority

Claude may recommend alternative technical implementations.

However, significant deviations from the agreed creative direction, gameplay requirements, or development scope should be presented for approval before implementation.

Document architectural assumptions and important decisions.