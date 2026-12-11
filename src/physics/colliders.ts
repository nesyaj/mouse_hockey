import { goalLineY, type RinkConfig, type RinkEnd } from '../config/rink';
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
  /** Which end of the rink this goal is at. */
  end: RinkEnd;
  /** Direction from the goal line out into the rink along y: +1 for the top goal, -1 for the bottom goal. */
  facing: 1 | -1;
  /** Team that defends this goal (empty string when no team is assigned). */
  team: string;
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
 * Build a goal: two posts, side walls, back wall, and an invisible barrier across the
 * mouth that stops skaters (and carried pucks) but not loose pucks.
 *
 * The top goal is built directly; the bottom goal is its mirror image across center ice,
 * so both ends are guaranteed to be identical.
 */
export function buildGoal(rink: RinkConfig, end: RinkEnd = 'top', team = ''): GoalGeometry {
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
  const top: GoalGeometry = { end: 'top', facing: 1, team, lineY, leftX, rightX, backY, center: { x: 0, y: lineY }, colliders };
  return end === 'top' ? top : mirrorGoal(top);
}

/** Reflect a point across center ice (y -> -y). Applying it twice returns the original exactly. */
export const mirrorY = (v: Vec2): Vec2 => ({ x: v.x, y: -v.y });

/** The same goal reflected to the other end of the rink. */
export function mirrorGoal(goal: GoalGeometry): GoalGeometry {
  return {
    end: goal.end === 'top' ? 'bottom' : 'top',
    facing: goal.facing === 1 ? -1 : 1,
    team: goal.team,
    lineY: -goal.lineY,
    leftX: goal.leftX,
    rightX: goal.rightX,
    backY: -goal.backY,
    center: mirrorY(goal.center),
    colliders: goal.colliders.map((c) => ({ ...c, a: mirrorY(c.a), b: mirrorY(c.b) })),
  };
}

const topFrameCache = new WeakMap<GoalGeometry, GoalGeometry>();

/**
 * The goal as seen in its own "top goal" frame. Logic written for the top goal (the goalie AI)
 * runs unchanged on the bottom goal by mirroring inputs into this frame and results back out.
 */
export function goalFrame(goal: GoalGeometry): GoalGeometry {
  if (goal.end === 'top') return goal;
  let f = topFrameCache.get(goal);
  if (!f) {
    f = mirrorGoal(goal);
    topFrameCache.set(goal, f);
  }
  return f;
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
