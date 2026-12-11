Mouse Hockey

02 — Gameplay and Mechanics

Core Gameplay Philosophy

Mouse Hockey should be easy to learn, difficult to master, and satisfying to replay.

Prioritize:

1. Skating feel.
2. Puck physics.
3. Shooting.
4. Defensive interactions.
5. Team coordination.

Gameplay should emphasize skill, momentum, positioning, and decision-making rather than arbitrary power-ups or randomness.

Ultimate Match Configuration

The intended full game consists of:

* Three skaters per team.
* One AI-controlled goalie per team.
* Six total skaters.
* Two total goalies.
* Eight mice on the ice.

This supersedes earlier consultant proposals involving two skaters and one goalie per team.

Goalies are always non-playable.

Player Controls

Approved initial controls:

Input	Action
W	Skate upward
A	Skate left
S	Skate downward
D	Skate right
Mouse movement	Aim
Left mouse click	Shoot or release puck toward cursor

Movement and aiming are independent.

The player must be able to skate in one direction while aiming and shooting in another.

A directional aiming indicator should communicate the intended puck trajectory.

Avoid introducing unnecessary controls during the shootout prototype.

Skating Physics

Mice wear ice skates and should glide accordingly.

Movement should incorporate:

* Acceleration.
* Momentum.
* Low friction.
* Gradual deceleration.
* Directional changes.
* Controlled sliding.
* A configurable maximum skating speed.

Movement should be responsive without feeling instantaneous.

Mouse-specific body animations should distinguish the characters from human hockey players.

Diagonal movement should not unintentionally increase maximum skating speed.

Puck Possession

Puck possession is automatic.

When an eligible skater approaches a loose puck within a configurable pickup radius, the puck attaches to that skater’s stick.

Possession is maintained until:

* The skater shoots.
* The skater passes.
* An opponent successfully steals the puck.
* A goal or gameplay reset occurs.

Players should retain skating momentum while possessing the puck.

Implement a short, configurable pickup restriction following a shot or pass to prevent the releasing player from immediately recapturing the puck.

Shooting

For the initial prototype:

* Aim with the cursor.
* Left-click to shoot.
* Release the puck toward the cursor.
* Apply a configurable shot velocity.

Shooting and future passing should share the same underlying puck-release system.

Charged shots, slapshots, shot accuracy variations, and specialized shooting mechanics are deferred.

Puck Physics

The puck should:

* Glide across the ice.
* Lose velocity gradually.
* Rebound from rink boundaries.
* Collide with goalies and relevant physical objects.
* Enter goals reliably.

Physics should feel satisfying and predictable.

A subtle, temporary visual scent trail should reinforce shot direction, velocity, and visibility.

The trail is initially cosmetic and must not modify puck physics.

Goalie Behavior

Goalies are permanently AI-controlled.

Each goalie operates within a triangular defensive zone extending outward from the goal.

The goalie should:

* Track the puck’s position.
* Adjust positioning to reduce available shooting angles.
* Move within its permitted defensive region.
* Attempt to intercept incoming shots.
* Exhibit limited reaction speed and movement capability.

Goalie behavior should feel intelligent but beatable.

Configurable parameters should include:

* Movement speed.
* Reaction delay.
* Tracking sensitivity.
* Defensive zone dimensions.
* Collision radius.

Exact tracking and interception algorithms remain open to implementation and playtesting.

Defensive Mechanics

Introduce defensive interactions during the 1v1 milestone.

Potential mechanics include:

* Body collisions.
* Body checking.
* Puck stealing.
* Tail-hook stealing.

A future tail-hook mechanic could involve a spinning mouse using its crooked tail to hook the puck away from an opponent.

The precise controls and success conditions remain undecided.

Do not implement tail-hook mechanics in the initial shootout.

Passing and Player Switching

Introduce passing during 2v2 development.

Passing should reuse the shooting system where practical.

The intended full-team control model is possession-based switching. When a teammate acquires the puck, player control should transfer to that skater.

Defensive switching and control behavior when nobody on the human-controlled team possesses the puck remain unresolved and should be addressed before the 2v2 milestone.

Team Intelligence

AI-controlled skaters should eventually evaluate:

* Puck location.
* Teammate positioning.
* Opponent positioning.
* Passing opportunities.
* Shooting lanes.
* Defensive coverage.
* Offensive spacing.

Treat positioning and coordination as an optimization problem.

Introduce bounded decision-making errors, imperfect information where appropriate, and reaction delays to simulate natural behavior.

Avoid agents that behave perfectly, move identically, or coordinate unrealistically.

AI behavior must accommodate configurable team sizes.

Scope Boundaries

The initial shootout does not require:

* Teammates.
* Opposing skaters.
* Defensive stealing.
* Passing logic.
* Team strategy.
* Multiplayer.
* Tournaments.
* Interactive environmental hazards.
* Power-ups.

These systems belong to later milestones.