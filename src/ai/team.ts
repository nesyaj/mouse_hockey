import type { GameState } from '../core/state';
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

  constructor(readonly team: string) {}

  reset(): void {
    this.roles = {};
    this.lastTime = -1;
    this.pursuer = null;
    this.challenger = null;
    this.challengeTime = 0;
    this.lastCarrier = undefined;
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

    if (carrier !== null && mates.some((m) => m.id === carrier)) {
      for (const m of mates) roles[m.id] = m.id === carrier ? 'carrier' : 'support';
      this.pursuer = null;
      this.challenger = null;
      this.challengeTime = 0;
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
    for (const m of mates) roles[m.id] = m.id === this.pursuer ? 'pursuer' : 'cover';
    this.roles = roles;
  }
}
