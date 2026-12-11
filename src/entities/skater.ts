import { copy, vec, type Vec2 } from '../core/vec2';

export interface Skater {
  id: string;
  team: string;
  pos: Vec2;
  /** Position at the start of the current step, for render interpolation. */
  prevPos: Vec2;
  vel: Vec2;
  radius: number;
  /** Where the stick blade points (radians). Follows the aim target at a limited swing speed. */
  stickAngle: number;
  /** Latest aim target in world coordinates. */
  aim: Vec2;
  /** Seconds until this skater may collect the puck again (after releasing it or losing it). */
  pickupCooldown: number;
  /** Seconds left in an active tail-hook spin (0 when not spinning). */
  spinTimer: number;
  /** Seconds until this skater may start another tail-hook spin. */
  stealCooldown: number;
  /** Seconds this skater's fresh possession is protected from steals and checks. */
  protectTimer: number;
  /** Seconds until this skater may land another body check. */
  checkCooldown: number;
}

/** Collision radius of a skater mouse. Body size, not a feel parameter, so it lives here. */
export const SKATER_RADIUS = 14;

export function createSkater(id: string, team: string, pos: Vec2): Skater {
  return {
    id,
    team,
    pos: copy(pos),
    prevPos: copy(pos),
    vel: vec(),
    radius: SKATER_RADIUS,
    stickAngle: 0,
    aim: { x: pos.x + 100, y: pos.y },
    pickupCooldown: 0,
    spinTimer: 0,
    stealCooldown: 0,
    protectTimer: 0,
    checkCooldown: 0,
  };
}
