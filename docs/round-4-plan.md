# Round 4 Plan: 3v3 Team Hockey

Status: **Approved and implemented** (all six decisions as recommended). Checkpoints 4A to 4D were completed in a single pass. Awaiting the Round 4 playtest. See the decision register (D-042 to D-048, G-048 to G-057) and `docs/round-4-report.md`.

Branch: `round-4-3v3`, from `main` at `860da4b` (the PR #2 merge of Round 3; its tree is identical to `e4ea759`).

## Implementation notes (differences from the plan below)

| Item | Plan | Built | Why |
|---|---|---|---|
| Our own pass in flight (3v3) | Not planned | Counts as our possession for roles: the intended receiver goes to meet the puck; the others keep attacking shape. New `puck.passTargetId`. | In the first soak, the receiver was treated as a defender while its pass was loose and skated away from it. Fixing this raised AI pass completion from about 64% to about 80%. |
| Net routing (3v3) | Not planned | Two-way routing around a net (in and out) for 3v3 AI chasers, carriers, and challengers | Soak found a 30 s stall and a steal ping-pong (641 steals in one 5-minute Hard run) with two mice pinned behind a net. Two-skater teams keep the Round 3 routing so the 2v2 golden still holds. |
| Debug | Role labels and target crosses | As planned; the 3v3 text panel shows one line per skater | Keeps the panel short with six AI skaters. |
| Possession tuning | Only if evidence demanded | No changes | Turnover analysis: 3v3 possession changes come from passes and shots, not steals or bumps. |

---

## Original plan (as approved)

---

## 1. Repository and Baseline Verification

| Check | Result |
|---|---|
| Local branch | `round-3-2v2` at `e4ea759` ("Complete Round 3: 2v2 team hockey"), clean, up to date with `origin/round-3-2v2` |
| Live remote `main` (`git ls-remote`, read-only) | Still **`6c3a9a1`** (the Round 2 merge). **Round 3 is not in `main`.** There is no PR ref for Round 3 on GitHub (only `refs/pull/1`), so it looks like the Round 3 PR was never opened. |
| Local `main` / `origin/main` refs | Stale at `42243be` (Round 1) |
| Lock files (D-023) | None |
| Node | v22.23.5 in my sandbox. Your Mac recorded the 1v1 golden on Node v26.13.0. |
| Tests (committed `e4ea759`, isolated copy) | **184 / 184 pass** (20 files) |
| 1v1 golden (D-041) | Two recordings exist: `4997ad6a` (Linux, my sandbox) and `30a6e5f7` (darwin-arm64, your Mac). In my sandbox the exact check **ran and passed** (not skipped). On your Mac it should also run exactly, since your recording is present. |
| Typecheck / build | Pass / pass (136 kB JS) |

### Commands for Jaysen (run before implementation)

**1. Open and merge the Round 3 PR on GitHub:** `round-3-2v2` into `main` (or run `gh pr create --base main --head round-3-2v2`), then merge it.

**2. Then:**

```bash
cd ~/Desktop/mouse_hockey
git fetch origin
git log --oneline -3 origin/main
git merge-base --is-ancestor e4ea759 origin/main && echo "Round 3 is in main"
git diff --quiet e4ea759 origin/main && echo "main has exactly the Round 3 code"
git switch main
git pull --ff-only origin main
git switch -c round-4-3v3
npm install
npm test          # expect 184 passing
```

If neither message prints, stop and tell me before I start.

---

## 2. Architecture Constraints Found

| Location | Constraint |
|---|---|
| `rendering/mouseSprite.ts` `updateMouseAnim` | Body angle follows **velocity** above 25 u/s (turning at 9 rad/s), and only follows the stick when nearly still (4 rad/s). This is the "faces where it skates" problem. The body is a circle in physics, so facing is purely presentation: **fixing it cannot change hitboxes or shot physics.** |
| `physics/skating.ts` `stepStick` | Stick (and the carried puck) swing toward the aim at `possession.stickSwingSpeed` = **4 rad/s** (playtested, G-005). Shots aim at the cursor from the puck, not along the stick, so the stick only affects puck placement, shielding, and steal exposure. |
| `core/state.ts` | Layouts `single`, `versus`, `team2`. `TEAM2_IDS` and `team2Slots` are fixed at two skaters. `restartTeam2` assumes two slots. |
| `core/control.ts` | Q already cycles in roster order and skips during friendly possession. No context-sensitive action: E is hard-wired to `pass` in `input.ts`, and Space and right-click to `steal`. |
| `physics/passing.ts` | `passTargetFor` takes `passTo` or falls back to the **nearest teammate regardless of direction**. Fine for one teammate, wrong for two. |
| `ai/team.ts` | Roles: all non-carriers get `support`, and all non-pursuers get `cover`. With two off-puck teammates, both get the **same role and target** (the Round 3 weakness the handoff names). |
| `ai/skater.ts` | `supportSpot` and `coverSpot` produce one target per role. `considerPass` already loops over all teammates (works for two receivers). Opponent "mark" in cover picks the opponent nearest our goal, so two cover skaters would mark the same mouse. |
| `modes/match.ts` | Layout union `versus \| team2`; builds AIs from `TEAM2_IDS`. Easy to generalize to N per side. |
| HUD / referee / renderer | Use `controlledId`, `isHumanTeamId('home-…')`, and `HUMAN_TEAM`, so they scale to three skaters. HUD needs a 3v3 button; the debug panel gets longer. |

---

## 3. Proposed Changes

### 3.1 Independent 360-degree orientation (4A, high priority)

- Renderer only: `updateMouseAnim` takes the skater's **aim direction** (world aim minus position) as the body target, never velocity. Turning is fast and smooth: exponential approach with a ~0.05 s time constant, capped at 25 rad/s. Angles are wrapped so the body always takes the short way round.
- Cursor on the mouse (aim under 6 u from the center): hold the current facing, the same rule as `stepStick`. No NaN, no snap.
- **Control transfer:** each mouse keeps its own animation state, so switching never makes a body jump. Camera motion and resizing don't matter, because aim is already converted to world space every step (D-015).
- **Tail-hook spin:** still drawn as a full spin on top of the facing.
- **Stride:** animation keeps running from speed, so skating backward or sideways while facing forward reads as skating.
- **Applies to every skater, human and AI** (AI already commands an aim). Goalies keep facing the puck.
- **Physics is untouched**, so all goldens are unaffected by this change.
- **The stick question (see Decision 1):** the body will now turn much faster than the stick (4 rad/s). Shot direction is unaffected, but the puck on the blade lags behind the facing for up to about 0.8 s on a 180-degree turn.

### 3.2 Roster, layout, and match (4A)

- New layout `team3`, generalized with `team2` behind one helper (`teamIds(n)`, `teamSlots(n)`). Ids are `home-1..3` and `away-1..3`; `home-1` is the human's starting skater. `team2` slots and ids stay byte-identical.
- 3v3 slots for the home team, mirrored for the away team by flipping y (D-026). Gaps of at least 100 u everywhere:

| Situation | Slot 1 | Slot 2 | Slot 3 |
|---|---|---|---|
| Faceoff | (0, 126) center | (-150, 230) wing | (110, 330) back |
| After a goal, conceding team | (0, 329) carrier | (-150, 380) | (150, 440) |
| After a goal, scoring team | (0, 60) | (-140, 150) | (140, 200) |

- `Match` takes `layout: 'versus' | 'team2' | 'team3'`, with new mode id `team3` and title "3v3". Same rules engine and scoreboard stats as 2v2. Friendly AI plays at Normal; Rival difficulty applies to rivals only; Goalie difficulty applies to both goalies.

### 3.3 Controls (4B)

- **Context-sensitive E.** Input produces one generic `action` edge. `runStep` resolves it after the switching rules, using the controlled skater's current possession:
  - Carrying: a **pass** to the directional target, or nothing if no target qualifies (no steal).
  - Not carrying: a **tail-hook steal** through the existing `tryStartSpin`, with unchanged reach, spin, protection, and cooldown.
  - One action per press, never both. Shoot still beats pass on the same step. A switch on that step still drops the edge (G-042), so a queued E can never fire from another skater.
  - Right-click and Space stay as steal alternatives.
- **Directional pass target** (shared helper in `physics/passing.ts`, used by both the router and the renderer):
  - **Aim direction** runs from the carrier to the cursor. With the cursor on the mouse, it uses the stick direction instead.
  - **Eligible teammates** are inside a forward cone of ±`passing.aimConeDegrees` (default **60**) and within `passing.maxRange` (default **520 u**, the AI's existing limit).
  - **Choice:** the closest eligible teammate by distance. Ties go to the smaller angle from the aim, then roster order.
  - **No eligible teammate:** E does nothing (no backward or cross-ice pass, no steal). A small "no target" mark flashes at the crosshair.
  - **Highlight:** while you carry, the intended recipient gets the dashed "E" ring before you press. When nobody qualifies, the crosshair shows a faint "no target" mark instead.
  - The chosen id goes into the existing `passTo`. The simulation still validates it (same team, not the passer). Pass speed and lead defaults stay as they are.
- **Q:** cycles the three friendly skaters in roster order while the team lacks possession, including during a pass in flight. Ignored while the team has the puck. Already implemented; it gets 3-skater tests.

### 3.4 Team coordination (4C)

`TeamCoordinator` keeps the same structure, still recomputing once per step. It gains distinct off-puck roles and commitment.

| Team situation | Primary (1 skater) | Off-puck skater A | Off-puck skater B |
|---|---|---|---|
| We have the puck | `carrier` | **`support`**: wide outlet on the far side of the carrier, level with or slightly behind | **`cover`**: high trailer, central, behind the play, goal-side of the opposing forwards |
| Loose puck, or opponent has it | `pursuer` (lowest time-to-puck, with the Round 3 margin and commitment) | **`support`** (help defender): marks the most dangerous opposing off-puck skater, between them and our net | **`cover`**: holds the slot in front of our net, goal-side of the puck |

- **Who gets which off-puck role:** the off-puck teammate closer to our own net (measured along the ice) becomes `cover`. The other becomes `support`. The same commitment and margin as the pursuer apply, so the two don't keep swapping.
- **After a turnover:** `cover` is assigned the same step the puck changes hands, so someone heads goal-side immediately.
- **The human's skater** gets a role inferred from where it actually is (Round 3 rule, extended). The AI teammates take the two remaining roles. If the human is the deepest skater, the AI teammates won't also drop back.
- **No corner pile-ups:** support targets are pushed laterally away from the carrier and the other teammate, with a minimum teammate spacing (`team.minSpacing`, about 110 u). Cover never goes deeper than the attacking blue line.
- **Two-skater teams:** the assignment reduces exactly to Round 3 (carrier + support, pursuer + cover). The 2v2 golden (Section 4) enforces this.
- **AI passing:** `considerPass` already scores every teammate. It will now pass to either receiver through the same release and pickup rules.
- **Debug overlay:** a role label and a small target cross drawn for every AI skater.

### 3.5 Possession refinement (4B, deliberately modest)

- **First, no tuning changes.** Facing, shielding (puck placement follows the cursor), and spacing should remove much of the scramble on their own. Passive bumps already never change possession (tested since Round 2).
- **Evidence:** six-skater crowd tests near boards and nets, and possession-change rate in the 3v3 soak (with the Round 2 hard ceiling on changes per second).
- **If the evidence shows ping-pong or no time to decide:** modest changes to `contact.possessionProtect` (0.35 s) and/or `contact.recoveryDelay` (0.6 s). See Decision 4 for how that interacts with other modes.

### 3.6 Tuning additions

- `passing.aimConeDegrees`: 60
- `passing.maxRange`: 520 u
- `team.minSpacing`: 110 u
- `team.coverDepth`: how far behind the play the cover trails

All other settings are unchanged. Storage merges the new values onto saved settings, so old saved settings and named configurations keep working.

---

## 4. Verification Strategy

**Regression baselines (recorded before touching team logic, never from Round 4 code):**

- **Round 1 golden:** unchanged.
- **1v1 golden:** unchanged, keyed by fingerprint (D-041).
- **New Round 3 2v2 golden:** a seeded all-AI 2v2 match recorded on `e4ea759`, keyed by fingerprint like the 1v1 golden. I will record the Linux entry. You can add a Mac entry from `e4ea759` with the same `git archive` procedure as before. Until then it skips on your Mac and says so. Directional passing and E routing only affect human input, so an all-AI 2v2 run isolates the AI and physics.

**New deterministic tests:**

- 3v3 roster: eight mice, unique ids, mirrored non-overlapping slots for faceoff and both restarts.
- Orientation: wraparound across ±π, full 360° sweep while skating in each direction, cursor on center, no NaN, independence from velocity, and the facing kept across a control switch.
- Directional pass choice: cone in/out, closest wins, tie-breaks, no target, cursor on center, and correct attribution of pass, interception, and shot to either teammate.
- E routing: carrying gives a pass, not carrying gives a steal, never both. Shoot beats E. An E press on the same step as a switch is dropped.
- Q cycling through three in roster order; ignored during possession; works during a pass in flight; automatic transfer goes to the actual carrier, not the intended target.
- Roles: exactly one primary; distinct off-puck roles and targets; commitment (no flip-flop); cover assigned on the turnover step; human deviation (human dives deep, AI doesn't double up).
- Six-skater contact: pile-ups near boards and nets, momentum conservation, no persistent overlap or invalid state, possession-change ceiling.
- 3v3 match completion and restarts.

**Seeded headless 3v3 soak** (Easy, Normal, Hard; several seeds). Report:

- Goals, passes, completions, interceptions, and possession changes.
- Same-team crowding: two or three teammates within 60 u of each other.
- Role duplication.
- Breakaways and stalls.

These numbers are tuning evidence only.

**Visual check:** inline production build rendered in the preview panel, as in Round 3. That can confirm layout, markers, and AI facing, but not keyboard or mouse input. Browser automation remains blocked by the sandbox network.

---

## 5. Decisions Needed Before Coding

| # | Decision | Recommendation |
|---|---|---|
| 1 | Stick swing speed vs. fast body facing | **Keep 4 rad/s (G-005) for now.** It is a playtested value, and keeping it preserves every golden run. The body turns fast and the stick follows at its playtested rate. If shielding feels laggy in playtest, raise `possession.stickSwingSpeed` (it's already a slider). Alternative: raise it to about 7 rad/s for all modes now, recorded as an approved cross-mode change, with goldens pinned to 4. |
| 2 | Apply context-sensitive E and directional passing to **2v2** too? | **Yes.** One control scheme for both team modes. This changes approved G-039 (2v2 auto-targets the only teammate). With one teammate, a pass behind you no longer happens. |
| 3 | E without a teammate (1v1, Practice) | **1v1: E steals** (input convenience, recorded as a cross-mode change). Practice and Shootout: E does nothing new (no rival to steal from; a spin is harmless). |
| 4 | If possession tuning must change, how? | **Global default change, documented as an approved cross-mode change, with the Round 1, 1v1, and 2v2 golden tests pinned to the tuning they were recorded with.** That way the goldens still prove the code is unchanged, and no baseline is re-recorded. I'll only do this if the 3v3 evidence calls for it. The alternative is 3v3-only overrides, which add a second tuning path. |
| 5 | Pass cone and fallback | **±60°, 520 u, closest wins, tie: smaller angle then roster order; no target = no pass, plus a "no target" mark.** |
| 6 | 3v3 slots | As in the table in 3.2. |

Not reopening: body checks (stay off, not on E), goalie AI, physics, match format, pass speed and lead defaults, camera model, difficulty model.

---

## 6. Single-Pass Checkpoints

Each ends with tests, typecheck, and build passing. No Git writes by me (D-023).

- **4A Foundation and orientation:** record the 2v2 golden on `e4ea759` first; `team3` layout and slots; generalized team ids and slots; `Match` 3v3; 3v3 HUD button; renderer-only cursor-facing rotation for all skaters; roster, reset, and orientation tests; all modes verified.
- **4B Controls and possession:** `action` edge and E routing; directional target helper, highlight, and no-target mark; Q three-way tests; possession crowd tests; tuning only if evidence demands it (Decision 4).
- **4C Team coordination:** distinct off-puck roles and targets with commitment; turnover cover; human-aware assignment; spacing; AI passes to either teammate; debug role and target markers; headless soak and a light tuning pass.
- **4D Complete 3v3:** hints, scoreboard, and Ghost Mouse lines; all-mode verification; docs (README, register with the handoff's Round 4 decisions, configuration, playtest log with Round 3 feedback and Round 4 questions, plan status); completion report with playtest checklist and Git commands.

---

## 7. Risks and Watch Items

- **Facing vs. stick mismatch** (Decision 1): the most likely thing to feel off in the first playtest.
- **Six AI-driven bodies near the boards** may still produce brief scrums. Crowd tests and soak stall detection cover it, but feel needs a human.
- **Directional passing removes "free" passes behind you.** It may feel stricter at first, which is intended.
- **The friendly goalie is unchanged** by design. Cover should reduce breakaways, but goalie weakness stays logged for later.
- **Debug panel length** with six AI skaters. Role labels move onto the ice to keep the text panel short.
