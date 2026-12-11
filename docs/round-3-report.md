# Round 3 Completion Report: 2v2 Team Hockey

Status: checkpoints 3A to 3D complete in one pass. **Awaiting human playtest.** Nothing has been committed, pushed, or merged (D-023). Round 4 not started.

## 1. Baseline and branch

| Check | Result |
|---|---|
| Round 2 in `main` | **Confirmed.** GitHub `main` is `6c3a9a1`, "Merge pull request #1 from nesyaj/round-2-1v1". `316ae77` is its ancestor, and the `main` tree is identical to `316ae77`. Checked in a throwaway clone outside your repo. Your local refs were not changed. |
| Your working copy | Still on `round-2-1v1` (`316ae77`), with the Round 3 changes uncommitted. Because that tree matches `main` exactly, the commands in Section 7 move the work onto a new `round-3-2v2` branch based on `origin/main` with no conflicts. |
| Lock files | None |
| Baseline before changes | 142 / 142 tests, typecheck pass, build pass |

## 2. What changed

**3A Team foundations**

- 1v1 golden run recorded on the unchanged Round 2 code before any refactor (`tests/goldenVersus.test.ts`, D-032). It still replays exactly, as does the Round 1 golden run.
- New `team2` layout. Six mice, stable ids `home-1`, `home-2`, `away-1`, `away-2`. Mirrored, non-overlapping slots for the faceoff and both restart cases (D-033).
- Control ownership is separate from identity: `state.controlledId` plus `core/control.ts`. `runStep` gives each skater exactly one command per step and is shared by the browser and the tests (D-034).
- `Match` now runs both 1v1 and 2v2 with one rules engine (D-039). There is a new **2v2** button.
- Renderer, HUD, and Ghost Mouse now key off `controlledId` and the home team instead of `PLAYER_ID`.

**3B Passing and switching**

- **E** passes and **Q** switches. A pass goes through the same `releasePuck` path as a shot. The release is solved so the puck travels at exactly the pass speed toward the lead point (D-035).
- New `passComplete` and `interception` events. Passes are never counted as shots or credited as saves (D-036).
- Switching follows the approved rules. Queued shoot, pass, and steal inputs are dropped on any switch (G-042).
- Neutral pickup ties apply in 2v2 only (G-043). Shoot beats pass on the same step (G-044).
- Visuals: a white arrow and solid ring on the mouse you control, a dashed ring on your teammate, an "E" marker on the teammate while you carry, a fading pass line, and a "PICKED OFF" effect.

**3C Team intelligence**

- One `TeamCoordinator` per team assigns roles: carrier, support, pursuer, or cover. Roles have commitment and a margin before they swap, and the human's skater counts in the assignment (D-037).
- `SkaterAI` gained Support (trailer), Cover (goal-side, shaded toward the second Rival), and a pass decision with lane checks. These only run in 2v2. The 1v1 logic is unchanged (D-038).
- The AI watches while you drive its skater and decides afresh when control comes back.
- Your AI teammate plays at Normal; Rival difficulty sets only the rivals (G-041).
- The debug overlay shows each AI skater's role, behavior, scores, and pass evaluation, plus skater ids on the ice.

**3D Complete playable 2v2**

- New Ghost Mouse lines for 2v2: start, good pass, picked off, interception. Control hints appear in 2v2.
- All four modes verified.
- Updated docs: README, decision register, configuration reference, playtest log (Round 2 feedback, pushed and merged status, Round 3 questions), Round 3 plan and status.

New files: `src/core/control.ts`, `src/physics/passing.ts`, `src/ai/team.ts`, four test files plus helpers, one fixture, this report, and the plan.

## 3. Tests, typecheck, build

| Gate | Result |
|---|---|
| Tests | **184 / 184 pass** in my Linux sandbox (20 files): the original 142 unmodified, plus 42 new |
| Golden runs | Round 1 (Free Practice, Shootout) reproduces exactly. Round 2 (1v1) reproduces exactly on the platform that recorded it; see the note below |
| Typecheck | Pass |
| Production build | Pass (136 kB JS, 44 kB gzipped) |

New coverage includes:

- Layout and restart symmetry.
- Every control transition, including the switch while a pass is in flight.
- One command per skater per step, and edges dropped on a switch.
- Pass release math, lead cap, completion, interception, missed pass, and shoot-over-pass precedence.
- No saves on passes, and passes kept separate from shots in stats.
- Neutral ties in 2v2 and the legacy tie rule in 1v1.
- A four-skater pile-up, overlap bounds, and teammate bumps.
- Role assignment, no flip-flopping, and the human being counted.
- Support spacing and cover position.
- AI passes through open lanes and refuses blocked ones.
- Routing around the net.
- Seeded repeatability.
- Headless 2v2 at all three Rival levels.

**1v1 golden and platforms (D-041).** Your first Mac run failed this test while the same code passed in my Linux sandbox. Cause: the 1v1 match is chaotic. I injected a single 1-ulp rounding change into `Math.atan2`, and the run diverged within about 2 seconds (`sin`, `cos`, `exp` within 10 to 22 seconds). The Round 1 golden survived the same noise. JavaScript engines on different platforms can round these functions differently, so one bit-exact recording cannot pass everywhere. This is not a Round 3 behavior change. The test now keys each recording to a fingerprint of the machine's Math results. It runs the exact check when a recording exists for that fingerprint, and otherwise skips with instructions. To get the exact check on your Mac, record once from the untouched Round 2 code (Section 7). I dry-ran that procedure in Linux, and it reproduces the existing recording exactly.

As in Round 2, these ran in an isolated Linux copy with a fresh `npm ci`. Your Mac `node_modules` was not touched.

## 4. Headless evidence (tuning evidence, not a verdict on fun)

**All-AI 2v2.** Three seeds per Rival level, 5 simulated minutes each, home team at Normal.

| Rival | Goals (home - away) | Shots | Passes completed / attempted | Interceptions | Turnovers | "Breakaways" | Swarming | Two chasers | Longest stall | Max overlap |
|---|---|---|---|---|---|---|---|---|---|---|
| Easy | 54 - 13 | 204 | 192 / 232 (83%) | 40 | 156 | 30 | 1 to 3% of live time | under 1.1% | 0.5 s | 0.2 u |
| Normal | 41 - 39 | 211 | 156 / 179 (87%) | 23 | 148 | 22 | 2 to 4% | under 1.1% | 0.8 s | 0.7 u |
| Hard | 39 - 62 | 191 | 105 / 109 (96%) | 4 | 162 | 18 | 1 to 3% | under 1.3% | 0.5 s | 0.3 u |

No invalid positions. 26 matches completed and restarted.

**Breakaway check with a scripted stand-in player.** The stand-in chases, carries, shoots, passes at random, and presses Q at random. Rivals at Normal. A "rush against" is an opposing shot within 4 s of the player's own shot.

| Mode | Player shots | Rushes against | Rate |
|---|---|---|---|
| 1v1 | 165 | 29 | 0.18 per shot |
| 2v2 | 130 | 13 | **0.10 per shot** |

The teammate roughly halves the missed-shot rush problem for this crude stand-in, without any goalie changes. Real players will differ, so this is question 7 in the playtest list.

**What the numbers suggest for tuning (not done, by design):**

- AI passes complete very often (83 to 96%) because the AI only passes into lanes it judges open. If AI play looks too tidy, lower `passing.aiLaneClearance`.
- The stand-in's random passes completed about 37%. Real aimed passes should do much better.
- Easy Rivals rarely score against a Normal team. That fits "Easy," but watch whether Easy feels too passive.

## 5. Visual check

- **Done:** I built the production bundle, inlined it into one HTML file, and rendered it in a real browser engine (the Claude preview panel) with 2v2 selected automatically. Confirmed:
  - 2v2 scoreboard and stats.
  - The match starting and running live.
  - The active-mouse arrow and solid ring, and the teammate's dashed ring.
  - Rival AI attacking and scoring.
  - The teammate defending.
  - The Ghost Mouse 2v2 line.
- **Not possible:** sending keyboard or mouse input. So E, Q, aiming, and the camera glide on a switch were verified only by automated tests, not by eye. Browser automation (Playwright) could not be installed because its download is blocked by the sandbox network allowlist.

## 6. Limitations and assumptions

- Team AI and passing are tuned only headlessly. A human playtest decides the feel.
- The friendly goalie is unchanged (no hidden advantages). Remaining goalie weakness is logged for later rounds.
- The 1v1 Rival keeps Round 2 steering, so a puck pinned behind a net can still stall a 1v1. I left it alone to preserve 1v1 behavior; it's a candidate fix for Round 4.
- Pile-ups of three or more mice resolve pair by pair. Results can differ slightly by roster order (D-040).
- The camera attack bias still shows less of your own zone. It matters more in 2v2 (renderer-only fix if needed).
- AI pass "mistakes" come from reaction delay and decision noise, not aim error. The pass command auto-aims identically for human and AI.
- Your handoff approval mentioned "minor technical clarifications in this review." No separate review document was attached, so I applied the clarifications written into the approved plan (Sections 3.3 to 3.5).

## 7. Local playtest instructions

**Get the branch** (in Terminal):

```bash
cd ~/Desktop/mouse_hockey
git fetch origin
git merge-base --is-ancestor 316ae77 origin/main && echo "Round 2 is in main"
git switch --no-track -c round-3-2v2 origin/main   # brings the uncommitted Round 3 work along
git branch -f main origin/main                      # optional: update your stale local main
git status                                          # should list the Round 3 changes
npm install
npm test                                            # expect 183 passed, 1 skipped (the 1v1 golden, until the step below)
```

**One-time: record the 1v1 golden for your Mac from the untouched Round 2 code.** These commands only read from Git (`git archive`) and work in a temporary folder:

```bash
cd ~/Desktop/mouse_hockey
rm -rf /tmp/mh-r2 && mkdir /tmp/mh-r2
git archive 316ae77 | tar -x -C /tmp/mh-r2
cp tests/goldenVersus.test.ts /tmp/mh-r2/tests/
cp tests/fixtures/round2-versus-golden.json /tmp/mh-r2/tests/fixtures/
ln -s "$PWD/node_modules" /tmp/mh-r2/node_modules
(cd /tmp/mh-r2 && GOLDEN_WRITE=1 npx vitest run tests/goldenVersus.test.ts)
cp /tmp/mh-r2/tests/fixtures/round2-versus-golden.json tests/fixtures/
rm -rf /tmp/mh-r2
npm test                                            # expect 184 passing, including the 1v1 golden on your Mac
npm run dev
```

If the last `npm test` fails on the 1v1 golden *after* recording from 316ae77, that would be a real Round 3 change to 1v1. Stop and send me the output.

Open the address Vite prints, then click **2v2**. Add `?debug` to the URL to see roles and pass scores.

**Controls:** WASD skate, mouse aim, left-click shoot, right-click or Space for the tail-hook, **E** pass, **Q** switch (only when your team does not have the puck).

**Things to try:**

1. **Passing.** Carry up ice and press E with your teammate open, then with a Rival standing in the lane. The first should connect and the second should get picked off.
2. **Passing on the move.** Pass while skating fast. The pass should still arrive at your teammate.
3. **Automatic control.** After a pass, control should jump to the receiver when they collect it, and the camera should glide over. Check that you always know which mouse is yours (the white arrow).
4. **Defensive switching.** When the Rivals have the puck, press Q to switch to whichever of your mice is better placed. Press Q while carrying: nothing should happen.
5. **Teammate support.** Carry the puck without passing. Your teammate should trail beside and behind you, not crowd you.
6. **Teammate defense.** Chase a Rival carrier yourself. Your teammate should hang back between the puck and your net, not join the chase.
7. **Breakaways.** Miss a shot on purpose a few times. Does your teammate get back? Compare with 1v1.
8. **Difficulty.** Play at Rival Easy, Normal, and Hard.
9. **Regression.** Play a little Free Practice, Shootout, and 1v1. They should feel exactly as before.

Record answers in `docs/playtest-log.md` under "Round 3 (2v2), awaiting playtest," and paste the exported settings there if you change any.

## 8. After playtest approval: commit, push, PR

```bash
cd ~/Desktop/mouse_hockey
git switch round-3-2v2
npm test && npm run typecheck && npm run build
git add README.md index.html docs src tests
git status                      # review: no node_modules or dist
git commit -m "Complete Round 3: 2v2 team hockey"
git push -u origin round-3-2v2
```

Then open a pull request on GitHub from `round-3-2v2` into `main`, or use `gh pr create --base main --head round-3-2v2` if you use the GitHub CLI.
