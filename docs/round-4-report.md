# Round 4 Completion Report: 3v3 Team Hockey

Status: checkpoints 4A to 4D complete in one pass. **Awaiting human playtest.** Nothing has been committed, pushed, or merged (D-023). Round 5 not started.

## 1. Baseline and branch

| Check | Result |
|---|---|
| Round 3 in `main` | **Confirmed.** GitHub `main` is `860da4b`, "Merge pull request #2 from nesyaj/round-3-2v2". `e4ea759` is its ancestor and the trees are identical. Checked in a throwaway clone outside your repo. |
| Your working copy | Still on `round-3-2v2` (`e4ea759`), with Round 4 uncommitted. Because that tree matches `main`, the commands in Section 7 move the work onto `round-4-3v3` with no conflicts. |
| Baseline before changes | 184 / 184 tests, typecheck pass, build pass. The 1v1 golden ran exactly (Linux recording present). Your Mac recording `30a6e5f7` is in the fixture, so it should run exactly on your Mac too. |
| Lock files | None |

## 2. What changed

**4A Foundation and orientation**

- **2v2 golden recorded first,** on the untouched Round 3 code (`e4ea759`, via read-only `git archive`). It is a seeded all-AI 2v2 match, keyed by Math fingerprint (D-043). It still replays exactly after all Round 4 changes, so 2v2 AI, physics, and match flow are unchanged. Round 1 and 1v1 goldens also unchanged.
- **3v3 layout** `team3`: eight mice, ids `home-1..3` and `away-1..3`, mirrored slots with at least 60 u of clear space between bodies for the faceoff and both restarts (D-042). There is a new **3v3** button, and `Match` runs 1v1, 2v2, and 3v3 with one rules engine.
- **Cursor-facing orientation** for every skater (G-049, D-044). The body faces the aim (your cursor, or the AI's commanded aim), never the velocity. It turns smoothly and quickly: a 0.05 s time constant, capped at 25 rad/s, always the short way round. It holds when the cursor is on the mouse. Presentation only: physics bodies are circles, so collisions and shots cannot change (tested). The tail-hook spin still draws a full spin. Goalies unchanged.

**4B Controls and possession**

- **Context-sensitive E** (G-051, D-045). With the puck it makes a directional pass, or nothing. Without the puck it starts the existing tail-hook, with unchanged reach, spin, protection, and cooldown. One action per press.
  - Shoot still beats a pass on the same step.
  - An E press on the step control switches is dropped.
  - Right-click and Space still steal.
  - 1v1: E steals. Practice and Shootout: E does nothing new.
- **Directional pass target** (G-052, D-046). The pass goes to the closest teammate within ±60° of where you aim, up to 520 u. Exact ties go to the smaller angle, then roster order.
  - Nobody eligible means no pass, plus a "no target" red X.
  - The intended receiver gets the dashed "E" ring before you press.
  - It uses the existing `passTo`, release, lead, and pickup rules. Pass speed and lead are unchanged.
- **Q** cycles three mice in roster order, including during a pass in flight. Control transfers to whoever actually collects the puck, not the intended target (tested).
- **Possession: no tuning changes** (G-056). Turnover analysis showed 3v3 possession changes come from passes (8.5 per minute) and shots (7.5), not steals (2.6) or bumps. Six-skater crowd tests near the boards, the net, and the side wall hold the Round 2 possession-change ceiling.

**4C Team coordination**

- **Distinct off-puck roles** for 3+ skater teams (G-054, D-047):

| | Primary | Off-puck A (`support`) | Off-puck B (`cover`) |
|---|---|---|---|
| We have the puck | carrier | wide outlet beside and behind the carrier | central safety, `team.coverDepth` behind, never past the attacking blue line |
| Loose or opponent's puck | pursuer | marks the most dangerous Rival without the puck (goal-side) | holds the slot in front of our net |

  - Cover goes to the deeper off-puck skater, with margin and commitment. It is reassigned on the very step possession changes, so somebody heads back immediately after a turnover.
  - The human's skater is assigned by where it actually is, so AI teammates fill whatever you are not doing (tested: chase the carrier yourself and both AI teammates stay off the puck).
  - Spacing: targets are nudged at least `team.minSpacing` (110 u) from teammates.
- **Our own pass in flight** counts as possession: the intended receiver goes to meet the puck, and the others keep attacking shape. This was found by soak; it raised AI pass completion from about 64% to about 80%.
- **Two-way net routing** for 3v3 AI. Also found by soak: a puck pinned behind a net caused a 30 s stall, and in one Hard run a steal ping-pong (641 steals in 5 minutes). Both are gone now and covered by a regression test.
- **AI passes to either teammate** through the same release rules.
- **Debug overlay:** a role and behavior label on each mouse, a dotted line to its AI target, and one text line per skater in 3v3.

**4D Complete 3v3:** 3v3 HUD button and control hints (E context, Q), plus docs (README, decision register D-042 to D-048 and G-048 to G-057, configuration reference, playtest log with Round 3 feedback and Round 4 questions, plan status).

## 3. Tests, typecheck, build

| Gate | Result (my Linux sandbox) |
|---|---|
| Tests | **225 / 225 pass** (22 files): the 184 from Round 3 unmodified, plus the 2v2 golden, plus 40 new 3v3 tests |
| Golden runs | Round 1, 1v1, and the new 2v2 golden all run (not skipped) and reproduce exactly |
| Typecheck | Pass |
| Production build | Pass |

**On your Mac:**

- Round 1 and 1v1 goldens should run exactly (your recording exists).
- **The new 2v2 golden will report 1 skipped** until you record it once from the Round 3 code (Section 7). That skip is expected. It is not a failure.

**New coverage:**

- 3v3 roster and mirrored restarts.
- Orientation wrap, responsiveness, full 360° sweep, and independence from physics.
- Directional choice, tie-breaks, and no target.
- E routing: pass, steal, shoot precedence, switch step, and 1v1/Practice behavior.
- Q three-way cycling, and the receiver taking control rather than the target.
- Interception of a directional pass.
- Distinct roles, turnover cover, no flip-flop, and human-aware roles.
- Spots and spacing.
- Pass-in-flight behavior and net routing.
- Six-skater pile-ups and crowd bumps.
- Seeded repeatability, headless 3v3 at all levels, and full match completion.

## 4. Headless evidence (tuning evidence, not proof of fun)

**All-AI 3v3:** 3 seeds × 5 simulated minutes per Rival level; home team AI at Normal.

| Rival | Goals (home - away) | AI passes completed | Interceptions | Possession changes / min | Teammates within 60 u | Two chasers | Role duplication | Breakaways | Longest stall |
|---|---|---|---|---|---|---|---|---|---|
| Easy | 34 - 3 | 213 / 288 (74%) | 72 | 18.8 | 10.8% | 0.9% | 2.3% | 1 | 1.1 s |
| Normal | 33 - 27 | 227 / 275 (83%) | 48 | 16.8 | 6.8% | 0.6% | 1.8% | 0 | 0.7 s |
| Hard | 17 - 46 | 214 / 270 (79%) | 56 | 24.3 | 6.7% | 0.5% | 2.3% | 0 | 0.7 s |

No invalid states; largest momentary overlap 0.7 u. For comparison, 2v2 (unchanged code) has teammates within 60 u 9 to 15% of the time and about 23 breakaways per 15 minutes at Normal.

**Scripted stand-in player** (chases, carries, shoots, passes with E, and presses Q at random; Rivals Normal). A "rush against" is an opposing shot within 4 s of the stand-in's own shot.

| Mode | Stand-in shots | Rushes against | Rate |
|---|---|---|---|
| 1v1 | 165 | 29 | 0.18 |
| 2v2 | 241 | 40 | 0.17 |
| 3v3 | 248 | 28 | **0.11** |

Note: the 2v2 stand-in now passes rarely (aiming at the net seldom has a teammate in the cone), so its 2v2 numbers differ from Round 3's (0.10). That reflects the stand-in's input under directional passing, not an AI change; the 2v2 golden proves the AI is identical.

## 5. Visual check

- I built the production bundle as a single self-contained page with a script that opens 3v3, places the cursor up and to the left, and holds D and S. That would show the mouse facing the cursor while skating down-right.
- **The preview panel did not open for me this time** (two attempts), so I have no screenshot for Round 4. The page is in my outputs as `preview-3v3.html`. Clicking its card should open it, and I can take the screenshot then.
- Browser automation (Playwright) is still blocked by the sandbox network.
- So orientation, E, Q, and the highlight are verified by automated tests and by logic, not by eye. Please check them first in the playtest.

## 6. Limitations and assumptions

- **Stick lag** (Decision 1): the body turns fast; the stick and puck keep the playtested 4 rad/s. Try 6 to 8 rad/s in the panel if the puck trailing your facing feels wrong. That setting would also affect other modes.
- **Easy Rivals are weak in 3v3** (34 - 3 over 15 minutes against a Normal team). This is a balancing candidate.
- **About one AI pass in five is intercepted.** Interceptions are natural, but this is a candidate for `passing.aiLaneClearance`.
- **Directional passing with one teammate (2v2) is stricter than Round 3:** no more passes behind you. That is approved, but watch whether it feels too picky.
- **The friendly goalie is unchanged** by design.
- **The 1v1 Rival still lacks net routing** (left unchanged to preserve 1v1).
- **The camera attack bias** still shows less of your own zone.
- **Possession defaults are unchanged**, so Decision 4's golden pinning was not needed.

## 7. Local playtest instructions

**Get the branch:**

```bash
cd ~/Desktop/mouse_hockey
git fetch origin
git merge-base --is-ancestor e4ea759 origin/main && echo "Round 3 is in main"
git switch --no-track -c round-4-3v3 origin/main   # brings the uncommitted Round 4 work along
git branch -f main origin/main                      # optional: update your stale local main
git status                                          # should list the Round 4 changes
npm install
npm test                                            # expect 224 passed, 1 skipped (the new 2v2 golden)
```

**One-time: record the 2v2 golden for your Mac from the untouched Round 3 code** (read-only `git archive`, temporary folder):

```bash
cd ~/Desktop/mouse_hockey
rm -rf /tmp/mh-r3 && mkdir /tmp/mh-r3
git archive e4ea759 | tar -x -C /tmp/mh-r3
cp tests/goldenTeam2.test.ts tests/goldenUtil.ts /tmp/mh-r3/tests/
cp tests/fixtures/round3-team2-golden.json /tmp/mh-r3/tests/fixtures/
ln -s "$PWD/node_modules" /tmp/mh-r3/node_modules
(cd /tmp/mh-r3 && GOLDEN_WRITE=1 npx vitest run tests/goldenTeam2.test.ts)
cp /tmp/mh-r3/tests/fixtures/round3-team2-golden.json tests/fixtures/
rm -rf /tmp/mh-r3
npm test                                            # expect 225 passing
npm run dev
```

If any golden fails *after* recording from the right baseline commit, that is a real regression. Stop and send me the output.

Open the address Vite prints and click **3v3**. Add `?debug` to the URL to see roles and target lines.

**Checklist:**

1. **Orientation while skating.** Stand still and circle the cursor around your mouse: it should turn all the way round smoothly. Then hold W, A, S, or D and circle the cursor again. Skate backward while facing forward.
2. **Puck placement.** Watch the puck on your stick as you turn. Does it lag too much behind the facing?
3. **Directional pass.** Carry the puck, aim toward one teammate, and check that the dashed "E" ring is on them. Press E. Then aim at the other teammate. Aim at empty ice: the red X shows and E does nothing.
4. **E steal.** Without the puck, get close to a Rival carrier and press E. You should see the tail-hook spin. Pressing E again during the cooldown does nothing.
5. **Q switching.** When the Rivals have the puck, press Q three times: home-1, home-2, home-3, back to home-1. Press Q while carrying: nothing. Pass, then press Q while the puck is in flight. Whoever catches it takes control.
6. **Shielding.** Carry with a Rival close and aim so the puck sits on your far side. Their tail-hook should miss.
7. **Team spacing.** With the puck, look for one teammate wide and one hanging back in the middle. Without the puck, look for one teammate on a Rival and one in front of your net, not all three chasing.
8. **Defensive recovery.** Lose the puck on purpose in the Rivals' zone. Is somebody already back?
9. **Difficulty.** Rival Easy, Normal, Hard.
10. **Other modes.** Free Practice, Shootout, 1v1, 2v2: the same as before, except mice face the cursor and E has its new meanings.

Record answers in `docs/playtest-log.md` under "Round 4 (3v3), awaiting playtest."

## 8. After playtest approval: commit, push, PR

```bash
cd ~/Desktop/mouse_hockey
git switch round-4-3v3
npm test && npm run typecheck && npm run build
git add README.md index.html docs src tests
git status                      # review: no node_modules or dist
git commit -m "Complete Round 4: 3v3 team hockey"
git push -u origin round-4-3v3
```

Then open a pull request from `round-4-3v3` into `main` on GitHub, or run `gh pr create --base main --head round-4-3v3`.
