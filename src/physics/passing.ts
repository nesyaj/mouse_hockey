import type { Tuning } from '../config/tuning';
import { distance, length, normalizeOrZero, type Vec2 } from '../core/vec2';
import type { Puck } from '../entities/puck';
import type { Skater } from '../entities/skater';

/**
 * Passing (Round 3).
 *
 * A pass is an ordinary puck release (the same `releasePuck` path as a shot) aimed at a
 * teammate. Nothing about it is guaranteed: the puck travels, bounces, can be intercepted by
 * anyone who reaches it, and is collected by the normal pickup rule.
 *
 * Aim assistance is modest and bounded:
 *  - Lead: aim where the receiver will be, using their current velocity for at most
 *    `passing.maxLeadTime` seconds.
 *  - Momentum: the release is solved so the puck's resulting velocity (after the passer's
 *    momentum is added, exactly as for shots) points at the lead point with speed `passSpeed`.
 *    So skating while passing does not bend the pass, and pass speed stays below the
 *    shot-block threshold no matter how fast the passer is moving.
 */

/** The teammate a pass goes to: `preferred` if it is a valid teammate, else the nearest teammate. */
export function passTargetFor(skaters: Skater[], passer: Skater, preferred?: string): Skater | null {
  if (preferred) {
    const p = skaters.find((s) => s.id === preferred);
    if (p && p.team === passer.team && p.id !== passer.id) return p;
  }
  let best: Skater | null = null;
  let bestD = Infinity;
  for (const s of skaters) {
    if (s.team !== passer.team || s.id === passer.id) continue;
    const d = distance(s.pos, passer.pos);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Where the pass should arrive: the receiver's position led by their velocity (bounded). */
export function passLeadPoint(from: Vec2, receiver: Skater, passSpeed: number, maxLeadTime: number): Vec2 {
  const travel = distance(from, receiver.pos) / Math.max(1, passSpeed);
  const t = Math.min(maxLeadTime, travel);
  return { x: receiver.pos.x + receiver.vel.x * t, y: receiver.pos.y + receiver.vel.y * t };
}

/**
 * Direction and stick speed to hand to `releasePuck` so that the puck's resulting velocity
 * (`dir * speed + carrierVel * inheritance`) equals `passSpeed` toward `target`.
 */
export function passRelease(from: Vec2, target: Vec2, carrierVel: Vec2, inheritance: number, passSpeed: number, fallbackDir: Vec2): { dir: Vec2; speed: number } {
  const toTarget = { x: target.x - from.x, y: target.y - from.y };
  const u = length(toTarget) >= 1 ? normalizeOrZero(toTarget) : normalizeOrZero(fallbackDir);
  const want = { x: u.x * passSpeed, y: u.y * passSpeed };
  const stick = { x: want.x - carrierVel.x * inheritance, y: want.y - carrierVel.y * inheritance };
  const speed = length(stick);
  return speed > 1e-6 ? { dir: { x: stick.x / speed, y: stick.y / speed }, speed } : { dir: u, speed: 0 };
}

/** Everything the simulation needs to release a pass from `passer` (who must carry the puck). */
export function planPass(puck: Puck, passer: Skater, skaters: Skater[], tuning: Pick<Tuning, 'passing' | 'shooting'>, preferred?: string): { dir: Vec2; speed: number; target: Skater; lead: Vec2 } | null {
  const target = passTargetFor(skaters, passer, preferred);
  if (!target) return null;
  const lead = passLeadPoint(puck.pos, target, tuning.passing.passSpeed, tuning.passing.maxLeadTime);
  const fallback = { x: Math.cos(passer.stickAngle), y: Math.sin(passer.stickAngle) };
  const r = passRelease(puck.pos, lead, passer.vel, tuning.shooting.momentumInheritance, tuning.passing.passSpeed, fallback);
  return { ...r, target, lead };
}

/**
 * Round 4 directional pass target for the human: the closest teammate inside a forward cone of
 * +-`coneDegrees` around `aimDir`, no farther than `maxRange`. Exact distance ties go to the smaller
 * angle from the aim, then roster order. Returns null when nobody qualifies (no backward or
 * cross-ice "surprise" passes). The player picks the direction; this picks the recipient.
 */
export function directionalPassTarget(skaters: Skater[], passer: Skater, aimDir: Vec2, coneDegrees: number, maxRange: number): Skater | null {
  const dir = length(aimDir) >= 1e-9 ? normalizeOrZero(aimDir) : { x: Math.cos(passer.stickAngle), y: Math.sin(passer.stickAngle) };
  const cosLimit = Math.cos((Math.max(0, Math.min(180, coneDegrees)) * Math.PI) / 180);
  let best: Skater | null = null;
  let bestD = Infinity;
  let bestCos = -Infinity;
  for (const s of skaters) {
    if (s.team !== passer.team || s.id === passer.id) continue;
    const dx = s.pos.x - passer.pos.x;
    const dy = s.pos.y - passer.pos.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > maxRange) continue;
    const c = (dx * dir.x + dy * dir.y) / d;
    if (c < cosLimit) continue;
    if (d < bestD || (d === bestD && c > bestCos)) {
      best = s;
      bestD = d;
      bestCos = c;
    }
  }
  return best;
}

/** The aim direction a human pass uses: carrier toward the aim point, or the stick if the aim sits on the mouse. */
export function humanAimDirection(passer: Skater, aim: Vec2): Vec2 {
  const d = { x: aim.x - passer.pos.x, y: aim.y - passer.pos.y };
  return length(d) >= 1 ? d : { x: Math.cos(passer.stickAngle), y: Math.sin(passer.stickAngle) };
}
