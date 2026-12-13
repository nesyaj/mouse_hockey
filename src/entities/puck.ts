import { copy, vec, type Vec2 } from '../core/vec2';

export interface Puck {
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  radius: number;
  /** Id of the skater carrying the puck, or null when loose. */
  carrierId: string | null;
  /** True once the puck has crossed the goal line; it stays dead until reset. */
  scored: boolean;
  /** True while the goalie has the puck covered; it cannot be picked up. */
  covered: boolean;
  /** Increments on each shot. Used so a single shot produces at most one save. */
  shotId: number;
  /** The shot id still "live" for save/goal accounting, or 0. */
  liveShotId: number;
  /** Last skater to carry the puck (kept after release), or null. */
  lastCarrierId: string | null;
  /** Team of the last skater to carry the puck, or null. */
  lastCarrierTeam: string | null;
  /** Index (in state.goalies) of the goalie covering the puck, when covered. */
  coveredBy: number;
  /**
   * Round 3: how the puck last left a stick ('shot' or 'pass'), cleared on the next pickup.
   * Lets possession tell a completed pass from an interception.
   */
  releaseKind: 'shot' | 'pass' | null;
  /** Skater who made the last release (for pass events), or null. */
  releaseBy: string | null;
  /** Round 4: intended receiver of the pass in flight (cleared with releaseKind). Read by 3v3 team AI. */
  passTargetId: string | null;
  /** Round 3: alternates on each exact pickup tie between teams in 2v2, so neither team is favored. */
  tieBreak: number;
}

export const PUCK_RADIUS = 6;

export function createPuck(pos: Vec2): Puck {
  return {
    pos: copy(pos),
    prevPos: copy(pos),
    vel: vec(),
    radius: PUCK_RADIUS,
    carrierId: null,
    scored: false,
    covered: false,
    shotId: 0,
    liveShotId: 0,
    lastCarrierId: null,
    lastCarrierTeam: null,
    coveredBy: 0,
    releaseKind: null,
    releaseBy: null,
    passTargetId: null,
    tieBreak: 0,
  };
}
