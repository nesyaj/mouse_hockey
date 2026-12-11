import type { RinkConfig } from '../config/rink';
import type { Vec2 } from '../core/vec2';

export interface ContainResult {
  /** Corrected center position (inside the boards). */
  pos: Vec2;
  /** True if the circle was touching or past the boards. */
  hit: boolean;
  /** Unit normal pointing back into the rink at the contact point. (0,0) if no hit. */
  normal: Vec2;
}

/**
 * Keep a circle of radius `r` inside the rounded-rectangle rink.
 *
 * This is an exact containment test, not a segment approximation: the circle's
 * center is clamped to a smaller rounded rectangle shrunk by `r`. Because the
 * test is "are you inside?", a fast object cannot tunnel through the boards.
 */
export function containInRink(rink: RinkConfig, pos: Vec2, r: number): ContainResult {
  const hx = rink.width / 2 - r;
  const hy = rink.height / 2 - r;
  const cr = Math.max(rink.cornerRadius - r, 0);
  // Centers of the four corner arcs (for the shrunken rectangle).
  const cx = hx - cr;
  const cy = hy - cr;

  let x = pos.x;
  let y = pos.y;
  const ax = Math.abs(x);
  const ay = Math.abs(y);

  if (ax > cx && ay > cy && cr > 0) {
    // In a corner region: distance from the corner arc center must not exceed cr.
    const ccx = Math.sign(x) * cx;
    const ccy = Math.sign(y) * cy;
    const dx = x - ccx;
    const dy = y - ccy;
    const d = Math.hypot(dx, dy);
    if (d >= cr) {
      const nx = dx / d;
      const ny = dy / d;
      return { pos: { x: ccx + nx * cr, y: ccy + ny * cr }, hit: true, normal: { x: -nx, y: -ny } };
    }
    return { pos: { x, y }, hit: false, normal: { x: 0, y: 0 } };
  }

  let nx = 0;
  let ny = 0;
  let hit = false;
  if (ax >= hx) {
    x = Math.sign(x) * hx;
    nx = -Math.sign(x);
    hit = true;
  }
  if (ay >= hy) {
    y = Math.sign(y) * hy;
    ny = -Math.sign(y);
    hit = true;
  }
  const nl = Math.hypot(nx, ny) || 1;
  return { pos: { x, y }, hit, normal: { x: nx / nl, y: ny / nl } };
}

/**
 * Bounce a velocity off a surface with inward normal `n`.
 * Only applies when moving into the surface. Returns the new velocity and impact speed.
 *
 * @param restitution share of the normal (into-wall) speed kept, reversed
 * @param grip share of the tangential (along-wall) speed kept
 */
export function bounce(vel: Vec2, n: Vec2, restitution: number, grip: number): { vel: Vec2; impactSpeed: number } {
  const vn = vel.x * n.x + vel.y * n.y;
  if (vn >= 0) return { vel, impactSpeed: 0 }; // already moving away from the wall
  const tx = vel.x - vn * n.x;
  const ty = vel.y - vn * n.y;
  const outN = -vn * restitution;
  return {
    vel: { x: tx * grip + n.x * outN, y: ty * grip + n.y * outN },
    impactSpeed: -vn,
  };
}
