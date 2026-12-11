import type { Tuning } from '../config/tuning';
import { copy, type Vec2 } from '../core/vec2';
import { MAX_REACTION_DELAY, type Goalie, type PuckSighting } from '../entities/goalie';
import type { Puck } from '../entities/puck';
import { goalFrame, mirrorY, type GoalGeometry } from '../physics/colliders';

/**
 * Goalie AI.
 *
 * The goalie lives inside a triangle: its base runs along the front of the goal line
 * (a little past the posts) and its apex points out toward the slot. That shape lets
 * the goalie come out to challenge a shooter in the middle while forcing it back
 * toward the post on sharp angles.
 *
 * Each step the goalie:
 *  1. Remembers where the puck is, but acts on where it was `reactionDelay` seconds ago.
 *  2. Picks an intent:
 *     - intercept: a fast loose puck is heading at the net; move across to its path.
 *     - cover: a slow loose puck is in or next to the crease; move onto it.
 *     - position: otherwise, stand on the line from goal center to the puck (cutting the
 *       angle), farther out when the puck is farther away.
 *  3. Moves toward that point with limited speed and acceleration, staying in the zone.
 *
 * Nothing here is random, so behavior is repeatable and testable. Imperfection comes
 * from the reaction delay, limited speed, and smoothed tracking.
 */

/** Shots slower than this are not worth diving for. */
const INTERCEPT_MIN_SPEED = 250;
/** Loose pucks slower than this, near the crease, are worth covering. */
const COVER_MAX_SPEED = 90;
/** How far outside the zone (beyond the goalie's reach) a slow puck can be and still be chased. */
const COVER_REACH = 18;
/** How strongly the goalie slows as it arrives at its target (higher = snappier stop). */
const ARRIVE_GAIN = 10;
/** Closest the goalie stays to the goal line when centered. */
const MIN_DEPTH = 16;

export interface Triangle {
  a: Vec2;
  b: Vec2;
  c: Vec2;
}

/** The goalie's allowed region for its center point. */
export function goalieZone(goal: GoalGeometry, t: Tuning['goalie']): Triangle {
  const baseY = goal.lineY + t.radius * 0.5;
  const apexY = Math.max(baseY + 2, goal.lineY + t.zoneDepth);
  return {
    a: { x: -t.zoneHalfWidth, y: baseY },
    b: { x: t.zoneHalfWidth, y: baseY },
    c: { x: 0, y: apexY },
  };
}

/** The goalie zone in world coordinates for either end (for drawing and tests). */
export function goalieZoneWorld(goal: GoalGeometry, t: Tuning['goalie']): Triangle {
  const z = goalieZone(goalFrame(goal), t);
  return goal.end === 'top' ? z : { a: mirrorY(z.a), b: mirrorY(z.b), c: mirrorY(z.c) };
}

const cross = (o: Vec2, a: Vec2, b: Vec2): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

export function isInTriangle(p: Vec2, tri: Triangle, eps = 1e-6): boolean {
  const d1 = cross(tri.a, tri.b, p);
  const d2 = cross(tri.b, tri.c, p);
  const d3 = cross(tri.c, tri.a, p);
  const hasNeg = d1 < -eps || d2 < -eps || d3 < -eps;
  const hasPos = d1 > eps || d2 > eps || d3 > eps;
  return !(hasNeg && hasPos);
}

function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

/** Nearest point inside (or on the edge of) the triangle. */
export function clampToTriangle(p: Vec2, tri: Triangle): Vec2 {
  if (isInTriangle(p, tri)) return copy(p);
  let best = tri.a;
  let bestD = Infinity;
  for (const [u, v] of [[tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]] as const) {
    const q = closestOnSegment(p, u, v);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return copy(best);
}

/** Store what the goalie sees this step; drop memories older than the longest possible delay. */
export function rememberPuck(gk: Goalie, puck: Puck, dt: number): void {
  gk.memory.push({ pos: copy(puck.pos), vel: copy(puck.vel), loose: puck.carrierId === null && !puck.covered && !puck.scored });
  const keep = Math.ceil(MAX_REACTION_DELAY / dt) + 2;
  if (gk.memory.length > keep) gk.memory.splice(0, gk.memory.length - keep);
}

/** What the goalie believes about the puck, `delay` seconds late. */
export function perceivedPuck(gk: Goalie, delay: number, dt: number): PuckSighting | null {
  if (gk.memory.length === 0) return null;
  const back = Math.round(Math.min(delay, MAX_REACTION_DELAY) / dt);
  return gk.memory[Math.max(0, gk.memory.length - 1 - back)];
}

/** Angle-cutting position for a puck at `puckPos` (before smoothing). */
export function positionTarget(puckPos: Vec2, goal: GoalGeometry, zone: Triangle, t: Tuning['goalie']): Vec2 {
  if (puckPos.y <= goal.lineY) {
    // Puck behind the goal line: seal the near post.
    const side = puckPos.x >= 0 ? 1 : -1;
    return clampToTriangle({ x: side * goal.rightX, y: zone.a.y }, zone);
  }
  const dx = puckPos.x - goal.center.x;
  const dy = puckPos.y - goal.center.y;
  const dist = Math.hypot(dx, dy) || 1;
  const depth = Math.max(MIN_DEPTH, Math.min(t.zoneDepth, dist * t.challenge));
  return clampToTriangle({ x: goal.center.x + (dx / dist) * depth, y: goal.center.y + (dy / dist) * depth }, zone);
}

/**
 * If a seen puck is a shot that would cross the goal line near the net, return the point
 * on the goalie's current depth where the puck will pass. Otherwise null.
 */
export function interceptTarget(seen: PuckSighting, gk: Goalie, goal: GoalGeometry, zone: Triangle, goalWidth: number): Vec2 | null {
  if (!seen.loose) return null;
  const speed = Math.hypot(seen.vel.x, seen.vel.y);
  if (speed < INTERCEPT_MIN_SPEED || seen.vel.y >= -1) return null; // not moving toward the goal
  const tGoal = (goal.lineY - seen.pos.y) / seen.vel.y;
  if (tGoal < 0) return null;
  const xAtGoal = seen.pos.x + seen.vel.x * tGoal;
  if (Math.abs(xAtGoal - goal.center.x) > goalWidth / 2 + 15) return null; // missing the net
  const depthY = Math.min(gk.pos.y, seen.pos.y);
  const tDepth = Math.max(0, (depthY - seen.pos.y) / seen.vel.y);
  return clampToTriangle({ x: seen.pos.x + seen.vel.x * tDepth, y: depthY }, zone);
}

/**
 * Advance the goalie one step. `puck` is the true puck; the goalie only acts on its delayed memory.
 *
 * All goalie logic is written for the top goal. A bottom-goal goalie is handled by mirroring
 * the goalie and puck into the top-goal frame, running the identical logic, and mirroring back.
 * Mirroring is an exact sign flip, so no precision is lost and both ends behave identically.
 */
export function updateGoalie(gk: Goalie, puck: Puck, goal: GoalGeometry, t: Tuning['goalie'], goalWidth: number, dt: number): void {
  if (goal.end === 'top') {
    updateGoalieTopFrame(gk, puck, goal, t, goalWidth, dt);
    return;
  }
  mirrorGoalieInPlace(gk);
  const localPuck = { ...puck, pos: mirrorY(puck.pos), vel: mirrorY(puck.vel) };
  updateGoalieTopFrame(gk, localPuck, goalFrame(goal), t, goalWidth, dt);
  mirrorGoalieInPlace(gk);
}

/** Reflect everything the goalie AI reads or writes across center ice. */
function mirrorGoalieInPlace(gk: Goalie): void {
  gk.pos = mirrorY(gk.pos);
  gk.vel = mirrorY(gk.vel);
  gk.aimPoint = mirrorY(gk.aimPoint);
  for (const m of gk.memory) {
    m.pos = mirrorY(m.pos);
    m.vel = mirrorY(m.vel);
  }
}

function updateGoalieTopFrame(gk: Goalie, puck: Puck, goal: GoalGeometry, t: Tuning['goalie'], goalWidth: number, dt: number): void {
  rememberPuck(gk, puck, dt);
  const zone = goalieZone(goal, t);
  const seen = perceivedPuck(gk, t.reactionDelay, dt);

  let target = positionTarget(goal.center, goal, zone, t);
  gk.intent = 'position';
  if (seen) {
    const intercept = interceptTarget(seen, gk, goal, zone, goalWidth);
    const seenSpeed = Math.hypot(seen.vel.x, seen.vel.y);
    const inZone = clampToTriangle(seen.pos, zone);
    const nearCrease = Math.hypot(inZone.x - seen.pos.x, inZone.y - seen.pos.y) < t.radius + COVER_REACH;
    if (intercept) {
      gk.intent = 'intercept';
      target = intercept;
    } else if (seen.loose && seenSpeed < COVER_MAX_SPEED && nearCrease && seen.pos.y > goal.lineY) {
      gk.intent = 'cover';
      // Stop with the body touching the puck rather than trying to stand on it.
      const dx = seen.pos.x - gk.pos.x;
      const dy = seen.pos.y - gk.pos.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = t.radius + 6;
      target = clampToTriangle({ x: seen.pos.x - (dx / d) * reach, y: seen.pos.y - (dy / d) * reach }, zone);
    } else {
      target = positionTarget(seen.pos, goal, zone, t);
    }
  }

  if (gk.intent === 'position') {
    // Smoothed tracking: the goalie drifts toward the ideal spot rather than snapping to it.
    const k = 1 - Math.exp(-t.trackingSensitivity * dt);
    gk.aimPoint = { x: gk.aimPoint.x + (target.x - gk.aimPoint.x) * k, y: gk.aimPoint.y + (target.y - gk.aimPoint.y) * k };
  } else {
    gk.aimPoint = target;
  }

  // Arrive at the aim point with limited speed and acceleration.
  const dx = gk.aimPoint.x - gk.pos.x;
  const dy = gk.aimPoint.y - gk.pos.y;
  const dist = Math.hypot(dx, dy);
  const desiredSpeed = Math.min(t.speed, dist * ARRIVE_GAIN);
  const desired = dist > 1e-6 ? { x: (dx / dist) * desiredSpeed, y: (dy / dist) * desiredSpeed } : { x: 0, y: 0 };
  let dvx = desired.x - gk.vel.x;
  let dvy = desired.y - gk.vel.y;
  const dv = Math.hypot(dvx, dvy);
  const maxDv = t.acceleration * dt;
  if (dv > maxDv) {
    dvx = (dvx / dv) * maxDv;
    dvy = (dvy / dv) * maxDv;
  }
  const vel = { x: gk.vel.x + dvx, y: gk.vel.y + dvy };
  const before = copy(gk.pos);
  gk.pos = clampToTriangle({ x: gk.pos.x + vel.x * dt, y: gk.pos.y + vel.y * dt }, zone);
  // Velocity is what actually happened, so pressing against the zone edge does not build up speed.
  gk.vel = { x: (gk.pos.x - before.x) / dt, y: (gk.pos.y - before.y) / dt };
}
