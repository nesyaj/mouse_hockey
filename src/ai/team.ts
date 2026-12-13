import { ownGoalOf, type GameState } from '../core/state';
import { distance } from '../core/vec2';

/**
 * Team roles (Round 3).
 *
 * One coordinator per team assigns a role to every skater on the team, including a
 * human-controlled skater (who is never commanded; the AI teammates just take the
 * complementary role). It works for any roster size, so Round 4 can add roles without rewiring.
 *
 *   We have the puck:          carrier, everyone else support
 *   Opponent has it, or loose: pursuer (best placed to reach the puck), everyone else cover
 *
 * Commitment: the pursuer only changes when possession changes, or when another teammate has
 * been closer to the puck by at least `team.roleMargin` for `team.roleCommitment` seconds.
 * So roles do not flip every frame as distances change.
 *
 * Teammates share this picture without perception delay (they can see each other); each
 * skater's own decisions still use its delayed view of the puck and opponents.
 *
 * Round 4 (three or more skaters): the off-puck skaters get DIFFERENT roles instead of all sharing one.
 *   We have the puck:          carrier, support (wide outlet), cover (high safety behind the play)
 *   Opponent has it, or loose: pursuer, support (marks the most dangerous opponent), cover (holds the slot)
 * Of the off-puck skaters, the one nearest our own goal is cover; the rest are support. The same margin
 * and commitment apply, except on a change of possession, when cover is reassigned at once so somebody
 * heads goal-side immediately. The human's skater is included by where it actually is.
 * Two-skater teams are unaffected (exactly the Round 3 assignment).
 */
export type Role = 'carrier' | 'support' | 'pursuer' | 'cover';

/** How far ahead (seconds of puck motion) to judge who is best placed to reach a loose puck. */
const PUCK_LOOKAHEAD = 0.3;

export class TeamCoordinator {
  roles: Record<string, Role> = {};
  private lastTime = -1;
  private pursuer: string | null = null;
  private challenger: string | null = null;
  private challengeTime = 0;
  private lastCarrier: string | null | undefined = undefined;
  /** Round 4: the off-puck skater currently holding cover (3+ skaters only). */
  private coverId: string | null = null;
  private coverChallenger: string | null = null;
  private coverChallengeTime = 0;

  constructor(readonly team: string) {}

  reset(): void {
    this.roles = {};
    this.lastTime = -1;
    this.pursuer = null;
    this.challenger = null;
    this.challengeTime = 0;
    this.lastCarrier = undefined;
    this.coverId = null;
    this.coverChallenger = null;
    this.coverChallengeTime = 0;
  }

  roleOf(state: Readonly<GameState>, id: string): Role {
    this.update(state);
    return this.roles[id] ?? 'pursuer';
  }

  /** Recompute roles at most once per simulation step (every AI on the team shares the result). */
  update(state: Readonly<GameState>): void {
    if (state.time === this.lastTime) return;
    const dt = this.lastTime < 0 ? 0 : Math.max(0, state.time - this.lastTime);
    this.lastTime = state.time;

    const mates = state.skaters.filter((s) => s.team === this.team);
    const puck = state.puck;
    const carrier = puck.carrierId;
    const possessionChanged = carrier !== this.lastCarrier;
    this.lastCarrier = carrier;
    const roles: Record<string, Role> = {};

    // Round 4 (3+ skaters): our own pass in flight counts as our possession, with the intended
    // receiver as the primary (it goes to collect the puck) and the rest keeping their attacking shape.
    const transit =
      mates.length >= 3 && carrier === null && puck.releaseKind === 'pass' && puck.passTargetId !== null && mates.some((m) => m.id === puck.passTargetId) && mates.some((m) => m.id === puck.releaseBy);
    if (transit) {
      const receiver = puck.passTargetId as string;
      for (const m of mates) roles[m.id] = m.id === receiver ? 'pursuer' : 'support';
      this.pursuer = receiver;
      this.challenger = null;
      this.challengeTime = 0;
      this.assignCover(state, mates, receiver, roles, false, dt);
      this.roles = roles;
      return;
    }

    if (carrier !== null && mates.some((m) => m.id === carrier)) {
      for (const m of mates) roles[m.id] = m.id === carrier ? 'carrier' : 'support';
      this.pursuer = null;
      this.challenger = null;
      this.challengeTime = 0;
      if (mates.length >= 3) this.assignCover(state, mates, carrier, roles, possessionChanged, dt);
      this.roles = roles;
      return;
    }

    // Who is best placed to reach the puck (or the opposing carrier).
    const target = { x: puck.pos.x + puck.vel.x * PUCK_LOOKAHEAD, y: puck.pos.y + puck.vel.y * PUCK_LOOKAHEAD };
    const cost = (id: string): number => {
      const m = mates.find((k) => k.id === id);
      return m ? distance(m.pos, target) : Infinity;
    };
    let best: string | null = null;
    for (const m of mates) if (best === null || cost(m.id) < cost(best)) best = m.id;

    if (this.pursuer === null || possessionChanged || !mates.some((m) => m.id === this.pursuer)) {
      this.pursuer = best;
      this.challenger = null;
      this.challengeTime = 0;
    } else if (best !== null && best !== this.pursuer && cost(best) + state.tuning.team.roleMargin < cost(this.pursuer)) {
      if (this.challenger !== best) {
        this.challenger = best;
        this.challengeTime = 0;
      }
      this.challengeTime += dt;
      if (this.challengeTime >= state.tuning.team.roleCommitment) {
        this.pursuer = best;
        this.challenger = null;
        this.challengeTime = 0;
      }
    } else {
      this.challenger = null;
      this.challengeTime = 0;
    }
    if (mates.length >= 3) {
      for (const m of mates) roles[m.id] = m.id === this.pursuer ? 'pursuer' : 'support';
      this.assignCover(state, mates, this.pursuer, roles, possessionChanged, dt);
    } else {
      for (const m of mates) roles[m.id] = m.id === this.pursuer ? 'pursuer' : 'cover';
    }
    this.roles = roles;
  }

  /**
   * Round 4: pick which off-puck skater is cover (nearest our own goal), with margin and commitment.
   * On a change of possession the choice is made fresh, so cover is established at once.
   */
  private assignCover(state: Readonly<GameState>, mates: GameState['skaters'], primary: string | null, roles: Record<string, Role>, fresh: boolean, dt: number): void {
    const own = ownGoalOf(state, this.team).center;
    const off = mates.filter((m) => m.id !== primary);
    if (off.length === 0) return;
    const depth = (id: string): number => {
      const m = off.find((k) => k.id === id);
      return m ? distance(m.pos, own) : Infinity;
    };
    let deepest = off[0].id;
    for (const m of off) if (depth(m.id) < depth(deepest)) deepest = m.id;
    const t = state.tuning.team;
    if (fresh || this.coverId === null || !off.some((m) => m.id === this.coverId)) {
      this.coverId = deepest;
      this.coverChallenger = null;
      this.coverChallengeTime = 0;
    } else if (deepest !== this.coverId && depth(deepest) + t.roleMargin < depth(this.coverId)) {
      if (this.coverChallenger !== deepest) {
        this.coverChallenger = deepest;
        this.coverChallengeTime = 0;
      }
      this.coverChallengeTime += dt;
      if (this.coverChallengeTime >= t.roleCommitment) {
        this.coverId = deepest;
        this.coverChallenger = null;
        this.coverChallengeTime = 0;
      }
    } else {
      this.coverChallenger = null;
      this.coverChallengeTime = 0;
    }
    roles[this.coverId] = 'cover';
  }
}
