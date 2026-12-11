# Playtest Log

Add one entry per session. Paste exported settings so good configurations are never lost.

## Template

```
### YYYY-MM-DD, Checkpoint N, tester(s)

Build / commit:
Browser and input device (mouse or trackpad):

1. Does skating feel enjoyable?
2. Does movement feel responsive without losing momentum?
3. Is aiming intuitive?
4. Is shooting satisfying?
5. Does automatic possession work naturally?
6. Are puck rebounds predictable?
7. (Step 5+) Does the goalie feel alive and beatable?
8. Does the prototype communicate Mouse Hockey's personality?
9. Would we voluntarily play another round?

Settings changed and why:

Preferred settings (paste export JSON):

Bugs or surprises:

Requests for next step:
```

## Entries

### Checkpoint 1 (skating and shooting), Jaysen and Sam

Summary of feedback (from the Checkpoint 2 authorization):

- Skating and shooting were enjoyable.
- The physics tuning panel was useful.
- Placeholder artwork was functional but below eventual artistic ambitions.
- The underlying gameplay shows promise. Checkpoint 1 approved.

Requested changes: vertical rink attacking upward, larger rink, player-following camera showing about half the rink.

Preferred settings (saved in code as the named configuration "Playtested v1"):

```
skating:    acceleration 790, maxSpeed 330, friction 0.70, turnRate 13.7, brakeAccel 2090, boardRestitution 1.00
puck:       friction 0.97, stopDeceleration 92, boardRestitution 0.55, boardGrip 0.67
shooting:   shotSpeed 1510, momentumInheritance 0.55
possession: pickupRadius 37, releaseCooldown 0.50, carryDistance 28, stickSwingSpeed 4
visuals:    trailDuration 1.01, trailMinSpeed 45
```

### Round 1 complete (shootout), Jaysen and Sam

Playtested and approved. Pushed to GitHub at commit 42243be.

### Round 2 (1v1), Jaysen

Build / commit: `316ae77` on `round-2-1v1`. Pushed, and merged to `main` through PR #1 (merge commit `6c3a9a1`).

Summary of feedback (from the Round 3 handoff):

- Competitive 1v1 is substantially more exciting than the shootout.
- The Rival skater is very capable.
- The friendly goalie feels like "Swiss cheese."
- A missed shot often gives the opponent an immediate breakaway.

Treated as design input for Round 3: the second teammate should provide passing support, defensive cover, and a second line of defense on turnovers. No goalie or physics changes were made to compensate (no hidden advantages for the friendly goalie).

Round 2 questions not answered in the handoff (body checks on or off, match length, clock) remain open; defaults unchanged.

### Round 3 (2v2), awaiting playtest

Build / commit: branch `round-3-2v2`

1. Does passing with **E** feel reliable? Do passes reach a moving teammate?
2. Do interceptions feel fair (you can see the Rival in the lane)?
3. Does control moving to the receiver feel natural? Is the camera glide on a switch easy to follow?
4. Is **Q** switching on defense useful and predictable? Did you ever lose track of which mouse you control?
5. Does your AI teammate get open for passes without crowding you?
6. Does your AI teammate defend usefully (stays back, covers the second Rival) when you chase the puck?
7. Do you still give up breakaways after missing a shot? More or less often than in 1v1?
8. Do the four skaters ever swarm the puck, get stuck, or look silly?
9. Are the Rivals competitive at Easy, Normal, and Hard? Is your Normal teammate a good partner at each level?
10. Does the friendly goalie still feel like Swiss cheese in 2v2?
11. Are 1v1, Shootout, and Free Practice unchanged?
12. Would we voluntarily play another 2v2 match?

Settings changed and why:

Preferred settings (paste export JSON):

Bugs or surprises:
