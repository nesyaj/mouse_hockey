Mouse Hockey

04 — Development Roadmap and Acceptance Criteria

Development Philosophy

Develop Mouse Hockey incrementally.

Each milestone should result in a playable or testable product. Jaysen and Sam will evaluate the experience, provide feedback, and authorize further development.

Do not automatically proceed to the next milestone.

Roadmap

Round	Product	Primary Objective
1	Shootout	Skating, shooting, puck physics, goalie behavior
2	1v1	Defensive interactions and puck stealing
3	2v2	Passing and teammate intelligence
4	3v3	Full-team coordination
5	Polish	Presentation and production quality

⸻

Round 1 — Shootout

This is the immediate implementation priority.

Scope

Create a playable browser-based shootout featuring:

* One human-controlled mouse skater.
* One AI-controlled mouse goalie.
* One puck.
* One goal.
* A bounded miniature household rink.
* Basic scoring and reset behavior.
* WASD movement.
* Cursor-based aiming.
* Left-click shooting.
* Automatic puck possession.
* Momentum-based skating.
* Puck collisions and rebounds.
* Configurable goalie behavior.
* A directional aiming indicator.
* A subtle puck trail.
* An early representation of the Ghost Mouse referee.

Placeholder artwork is acceptable.

Acceptance Criteria

Movement

* WASD produces responsive, momentum-based skating.
* Skaters accelerate and decelerate smoothly.
* Direction changes feel controllable.
* Movement resembles skating rather than walking.
* Skaters cannot escape rink boundaries.

Shooting and Possession

* The puck attaches when the skater enters its pickup range.
* The puck remains attached until released or reset.
* Left-click releases the puck toward the cursor.
* The player can move and aim independently.
* Shooting does not result in immediate unintended puck recapture.
* Puck speed and rebounds feel satisfying.

Goalie

* The goalie operates autonomously.
* The goalie remains within its triangular defensive zone.
* Its positioning responds to puck location.
* It can successfully save shots.
* The player can score through effective aiming and positioning.
* Goalie difficulty can be adjusted.

Gameplay Loop

* Goals are detected correctly.
* The score updates.
* The player can continue playing after a goal.
* The game can be restarted.
* The prototype runs locally in a browser.

Presentation

* Characters and objects are visually distinguishable.
* The player can identify the puck and aiming direction.
* The environment communicates a miniature household setting.
* The Ghost Mouse referee has an initial presence.
* The puck trail does not obstruct gameplay.

Technical Quality

* Core systems are separated appropriately.
* Physics settings are centralized.
* Relevant automated tests pass.
* The README contains accurate startup instructions.
* Known limitations are documented.

Playtest Questions

Jaysen and Sam should evaluate:

1. Does skating feel enjoyable?
2. Does movement feel responsive without losing momentum?
3. Is aiming intuitive?
4. Is shooting satisfying?
5. Does automatic possession work naturally?
6. Are puck rebounds predictable?
7. Does the goalie feel alive and beatable?
8. Does the prototype communicate Mouse Hockey’s personality?
9. Would we voluntarily play another round?

The subjective quality of these answers determines whether development should proceed.

Round 1 Exclusions

Do not implement:

* Opposing skaters.
* Teammate AI.
* Passing coordination.
* Tail-hook stealing.
* Full matches.
* Multiplayer.
* Campaigns.
* Tournaments.
* Elaborate artwork.
* Interactive household hazards.

⸻

Round 2 — 1v1 Hockey

Objective

Introduce direct competition between skaters and establish defensive gameplay.

Planned Features

* One skater per team.
* One AI-controlled goalie per team.
* Opposing skater AI.
* Body collisions.
* Puck contests.
* Puck stealing.
* Basic offensive and defensive positioning.
* Competitive scoring.

Prototype body checking and potentially tail-hook stealing.

Acceptance Criteria

* Both teams can acquire possession and score.
* Defensive interactions are understandable.
* Stealing feels fair and responsive.
* Opponents provide meaningful competition.
* Collisions do not destabilize existing physics.
* The shootout remains functional.

⸻

Round 3 — 2v2 Hockey

Objective

Introduce teammate intelligence, passing, and coordinated positioning.

Planned Features

* Two skaters per team.
* One AI goalie per team.
* Six total mice.
* Passing.
* Possession-based player switching.
* Teammate positioning.
* Offensive and defensive support.
* Basic coordination.

Resolve defensive player-switching behavior before implementing this milestone.

Acceptance Criteria

* Teammates create meaningful passing opportunities.
* Player switching is intuitive.
* AI-controlled skaters maintain reasonable spacing.
* Teammates support the puck carrier.
* Defensive agents cover relevant threats.
* Agents do not repeatedly cluster around the puck.
* Team behavior creates a meaningful improvement over 1v1.

⸻

Round 4 — 3v3 Hockey

Objective

Deliver the intended full-team hockey experience.

Planned Features

* Three skaters per team.
* One AI goalie per team.
* Eight total mice.
* More sophisticated coordinated positioning.
* Offensive and defensive transitions.
* Expanded team strategies.
* Complete match structure.

Acceptance Criteria

* All eight mice operate correctly.
* Team coordination adapts to the larger team size.
* Offensive spacing remains effective.
* Defensive coverage feels natural.
* Passing and switching remain intuitive.
* Matches feel competitive rather than chaotic.
* Browser performance remains acceptable.
* Earlier game modes remain functional.

⸻

Round 5 — Presentation and Polish

Objective

Transform the validated gameplay into a cohesive Mouse Hockey experience.

Planned Features

* Refined mouse artwork.
* Skating and character animations.
* Detailed household arenas.
* Team identities.
* Ghost Mouse referee dialogue.
* Improved menus and scoreboard.
* Sound effects and music.
* Environmental storytelling.
* Visual effects.
* Browser deployment.

Creative elements should be introduced throughout development, with this milestone dedicated to their refinement.

Acceptance Criteria

* The game has a consistent creative identity.
* The interface is intuitive.
* Artwork and sound enhance gameplay.
* Household environments feel immersive.
* Characters express recognizable personalities.
* Performance remains acceptable.
* Players can access a stable browser build.

⸻

Development Workflow

For each milestone:

1. Review the authoritative project documents.
2. Identify assumptions and unresolved requirements.
3. Prepare a concise implementation plan.
4. Implement only the authorized milestone.
5. Run automated tests.
6. Perform available functional checks.
7. Document completed work and known limitations.
8. Provide instructions for local playtesting.
9. Receive feedback from Jaysen and Sam.
10. Obtain approval before advancing.

GitHub Workflow

Use GitHub to preserve:

* Source code.
* Design documents.
* Technical decisions.
* Milestone history.
* Playtesting feedback.
* Known issues.

Maintain small, understandable development increments and avoid unrelated changes.

Immediate Assignment

Begin with Round 1 only.

Produce a lightweight, locally playable shootout prototype that establishes the fundamental skating and puck-handling experience.

The objective is not to complete Mouse Hockey tonight. The objective is to establish a foundation that makes us want to continue building Mouse Hockey.