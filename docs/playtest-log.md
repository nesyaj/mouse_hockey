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

### Round 1 complete (shootout), awaiting playtest

(add entry here)
