import type { Tuning } from '../config/tuning';
import type { SimEvent } from '../core/events';
import { distance, normalizeOrZero, type Vec2 } from '../core/vec2';
import type { Puck } from '../entities/puck';
import type { Skater } from '../entities/skater';

/**
 * Skater-versus-skater contact (Round 2).
 *
 * Three separate interactions, none random:
 *  1. Passive bumps: mice bounce off each other. A bump never changes possession.
 *  2. Tail-hook steal: an intentional spin. If the PUCK (not the carrier's body) is within
 *     `stealRange` of the spinning mouse during the spin, it is hooked loose toward the stealer.
 *  3. Body check (optional, off by default): hitting the carrier with enough speed toward
 *     them knocks the puck loose.
 *
 * Three timers stop possession from ping-ponging: protection for a fresh carrier,
 * a recovery delay for whoever lost the puck, and a cooldown on spins and checks.
 */

const BUMP_EVENT_MIN_SPEED = 60;
/** Extra nudge a checked-loose puck gets in the direction of the hit. */
const CHECK_PUCK_NUDGE = 120;

/** Start a tail-hook spin if the skater is allowed to. Returns true if a spin started. */
export function tryStartSpin(s: Skater, puck: Puck, c: Tuning['contact'], events?: SimEvent[]): boolean {
  if (puck.carrierId === s.id || s.stealCooldown > 0 || s.spinTimer > 0) return false;
  s.spinTimer = c.stealDuration;
  s.stealCooldown = c.stealCooldown;
  events?.push({ type: 'spinStart', skaterId: s.id, pos: { ...s.pos } });
  return true;
}

/** Skating settings for this step: a spinning mouse has reduced acceleration (the commitment cost). */
export function skatingFor(s: Skater, skating: Tuning['skating'], c: Tuning['contact']): Tuning['skating'] {
  return s.spinTimer > 0 ? { ...skating, acceleration: skating.acceleration * c.stealMoveFactor } : skating;
}

/**
 * Resolve overlaps between skaters as equal-mass circles.
 *
 * Every pair is handled symmetrically (both are pushed apart by half the overlap and receive
 * equal and opposite impulses), so the result does not depend on skater order and momentum is
 * conserved. `fixup` re-applies boards, nets, and goalies after a skater is pushed.
 */
export function resolveSkaterCollisions(
  skaters: Skater[],
  puck: Puck,
  c: Tuning['contact'],
  events: SimEvent[] | undefined,
  fixup: (s: Skater) => void,
): void {
  for (let i = 0; i < skaters.length; i++) {
    for (let j = i + 1; j < skaters.length; j++) {
      const a = skaters[i];
      const b = skaters[j];
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const d = Math.hypot(dx, dy);
      const minD = a.radius + b.radius;
      if (d >= minD) continue;
      const n = d > 1e-9 ? { x: dx / d, y: dy / d } : { x: 0, y: 1 };
      const half = (minD - d) / 2;
      a.pos = { x: a.pos.x - n.x * half, y: a.pos.y - n.y * half };
      b.pos = { x: b.pos.x + n.x * half, y: b.pos.y + n.y * half };

      const vn = (b.vel.x - a.vel.x) * n.x + (b.vel.y - a.vel.y) * n.y;
      if (vn < 0) {
        const aBefore = { ...a.vel };
        const bBefore = { ...b.vel };
        const impulse = (-(1 + c.skaterRestitution) * vn) / 2;
        a.vel = { x: a.vel.x - n.x * impulse, y: a.vel.y - n.y * impulse };
        b.vel = { x: b.vel.x + n.x * impulse, y: b.vel.y + n.y * impulse };
        const mid = { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 };
        if (events && -vn > BUMP_EVENT_MIN_SPEED) events.push({ type: 'skaterBump', aId: a.id, bId: b.id, pos: mid, impactSpeed: -vn });
        if (c.checkEnabled >= 0.5) {
          tryCheck(a, aBefore, b, n, puck, c, events);
          tryCheck(b, bBefore, a, { x: -n.x, y: -n.y }, puck, c, events);
        }
      }
      fixup(a);
      fixup(b);
    }
  }
}

/** `checker` hit `victim` along `toVictim`. Knock the puck loose if the hit was hard enough. */
function tryCheck(checker: Skater, checkerVel: Vec2, victim: Skater, toVictim: Vec2, puck: Puck, c: Tuning['contact'], events?: SimEvent[]): void {
  if (puck.carrierId !== victim.id || checker.team === victim.team) return;
  if (checker.checkCooldown > 0 || victim.protectTimer > 0) return;
  const approach = checkerVel.x * toVictim.x + checkerVel.y * toVictim.y;
  if (approach < c.checkMinSpeed) return;
  victim.vel = { x: victim.vel.x + toVictim.x * c.checkStrength, y: victim.vel.y + toVictim.y * c.checkStrength };
  puck.carrierId = null;
  puck.liveShotId = 0;
  puck.vel = { x: victim.vel.x + toVictim.x * CHECK_PUCK_NUDGE, y: victim.vel.y + toVictim.y * CHECK_PUCK_NUDGE };
  victim.pickupCooldown = c.recoveryDelay;
  checker.checkCooldown = c.checkCooldown;
  events?.push({ type: 'check', skaterId: checker.id, victimId: victim.id, pos: { ...victim.pos }, speed: approach });
}

/**
 * Tail-hook resolution. Runs after the carried puck has been placed on the stick this step,
 * so the reach test uses exactly where the puck is drawn.
 */
export function resolveSteals(skaters: Skater[], puck: Puck, c: Tuning['contact'], events?: SimEvent[]): void {
  for (const s of skaters) {
    if (s.spinTimer <= 0) continue;
    const carrier = puck.carrierId === null ? undefined : skaters.find((k) => k.id === puck.carrierId);
    if (!carrier || carrier.team === s.team || carrier.protectTimer > 0) continue;
    if (distance(s.pos, puck.pos) > c.stealRange) continue;
    const toStealer = normalizeOrZero({ x: s.pos.x - puck.pos.x, y: s.pos.y - puck.pos.y });
    puck.carrierId = null;
    puck.liveShotId = 0;
    puck.vel = { x: s.vel.x + toStealer.x * c.stealTapSpeed, y: s.vel.y + toStealer.y * c.stealTapSpeed };
    carrier.pickupCooldown = c.recoveryDelay;
    s.spinTimer = 0; // one hook per spin; a successful spin ends at once
    s.pickupCooldown = 0;
    events?.push({ type: 'steal', skaterId: s.id, victimId: carrier.id, pos: { ...puck.pos } });
  }
}

/** Count down contact timers. A spin that runs out without hooking anything is a miss. */
export function tickContactTimers(skaters: Skater[], dt: number, events?: SimEvent[]): void {
  for (const s of skaters) {
    if (s.spinTimer > 0) {
      s.spinTimer -= dt;
      if (s.spinTimer <= 0) {
        s.spinTimer = 0;
        events?.push({ type: 'stealMiss', skaterId: s.id, pos: { ...s.pos } });
      }
    }
    s.stealCooldown = Math.max(0, s.stealCooldown - dt);
    s.protectTimer = Math.max(0, s.protectTimer - dt);
    s.checkCooldown = Math.max(0, s.checkCooldown - dt);
  }
}
