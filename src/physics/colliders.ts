import { goalLineY, type RinkConfig } from '../config/rink';
import type { Vec2 } from '../core/vec2';

/**
 * A capsule: a line segment with thickness. A post is a capsule whose ends coincide.
 * Simple, exact, and easy to test, which is all the net needs.
 */
export interface Capsule {
  a: Vec2;
  b: Vec2;
  radius: number;
  kind: 'post' | 'net' | 'mouth';
  /** Which bodies collide with this capsule. */
  blocksPuck: boolean;
  blocksSkater: boolean;
}

export interface GoalGeometry {
  /** y of the goal line. */
  lineY: number;
  /** x of the left and right posts. */
  leftX: number;
  rightX: number;
  /** y of the back of the net. */
  backY: number;
  /** Goal center on the goal line. */
  center: Vec2;
  colliders: Capsule[];
}

/**
 * Build the top goal: two posts, side walls, back wall, and an invisible barrier
 * across the mouth that stops skaters (and carried pucks) but not loose pucks.
 */
export function buildGoal(rink: RinkConfig): GoalGeometry {
  const g = rink.goal;
  const lineY = goalLineY(rink);
  const leftX = -g.width / 2;
  const rightX = g.width / 2;
  const backY = lineY - g.depth;
  const net = (a: Vec2, b: Vec2): Capsule => ({ a, b, radius: g.netThickness, kind: 'net', blocksPuck: true, blocksSkater: true });
  const colliders: Capsule[] = [
    { a: { x: leftX, y: lineY }, b: { x: leftX, y: lineY }, radius: g.postRadius, kind: 'post', blocksPuck: true, blocksSkater: true },
    { a: { x: rightX, y: lineY }, b: { x: rightX, y: lineY }, radius: g.postRadius, kind: 'post', blocksPuck: true, blocksSkater: true },
    net({ x: leftX, y: lineY }, { x: leftX, y: backY }),
    net({ x: rightX, y: lineY }, { x: rightX, y: backY }),
    net({ x: leftX, y: backY }, { x: rightX, y: backY }),
    { a: { x: leftX, y: lineY }, b: { x: rightX, y: lineY }, radius: 0.5, kind: 'mouth', blocksPuck: false, blocksSkater: true },
  ];
  return { lineY, leftX, rightX, backY, center: { x: 0, y: lineY }, colliders };
}

/** Closest point to `p` on segment ab. */
export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return { x: a.x, y: a.y };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

export interface CapsuleContact {
  hit: boolean;
  /** Position pushed just outside the capsule. */
  pos: Vec2;
  /** Unit normal pointing from the capsule toward the circle. */
  normal: Vec2;
}

/**
 * Push a circle out of a capsule if they overlap.
 * `fallbackNormal` is used only when the circle center lies exactly on the segment.
 */
export function resolveCircleCapsule(pos: Vec2, r: number, cap: Capsule, fallbackNormal: Vec2 = { x: 0, y: 1 }): CapsuleContact {
  const c = closestPointOnSegment(pos, cap.a, cap.b);
  const dx = pos.x - c.x;
  const dy = pos.y - c.y;
  const d = Math.hypot(dx, dy);
  const minD = r + cap.radius;
  if (d >= minD) return { hit: false, pos, normal: { x: 0, y: 0 } };
  const n = d > 1e-9 ? { x: dx / d, y: dy / d } : fallbackNormal;
  return { hit: true, pos: { x: c.x + n.x * minD, y: c.y + n.y * minD }, normal: n };
}

/** Push a circle out of another circle (the second circle does not move). */
export function resolveCircleCircle(pos: Vec2, r: number, center: Vec2, otherR: number): CapsuleContact {
  return resolveCircleCapsule(pos, r, { a: center, b: center, radius: otherR, kind: 'post', blocksPuck: true, blocksSkater: true });
}
