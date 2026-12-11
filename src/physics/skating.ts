import { SKATER_NET_RESTITUTION, type RinkConfig } from '../config/rink';
import type { Tuning } from '../config/tuning';
import type { SimEvent } from '../core/events';
import { angleOf, approachAngle, fromAngle, length, normalizeOrZero, wrapAngle, type Vec2 } from '../core/vec2';
import type { Skater } from '../entities/skater';
import { bounce, containInRink } from './boards';
import { resolveCircleCapsule, resolveCircleCircle, type Capsule } from './colliders';

/** Solid things a skater can bump into besides the boards. */
export interface SkaterObstacles {
  capsules: Capsule[];
  /** Round bodies that do not move when bumped (the goalie). */
  circles: { pos: Vec2; radius: number }[];
}

/**
 * Advance one skater by `dt` seconds of skating physics.
 *
 * Model, in order:
 *  1. Input direction is normalized, so diagonals are never faster.
 *  2. Carving: if steering within 90 degrees of current motion, velocity rotates toward
 *     the input at `turnRate`, keeping its speed (momentum is redirected, not lost).
 *  3. Hockey stop: if steering against current motion, extra `brakeAccel` slows the mouse.
 *  4. Acceleration along the input direction.
 *  5. Ice friction always applies, so a coasting mouse glides to a gradual stop.
 *  6. Speed is capped at `maxSpeed`.
 *  7. Boards contain the mouse (bounce set by boardRestitution).
 *  8. The net, goal-mouth barrier, and goalie push the mouse out softly.
 */
export function stepSkater(
  s: Skater,
  move: Vec2,
  tuning: Tuning['skating'],
  rink: RinkConfig,
  dt: number,
  events?: SimEvent[],
  obstacles?: SkaterObstacles,
): void {
  const dir = normalizeOrZero(move);
  const hasInput = dir.x !== 0 || dir.y !== 0;
  let vx = s.vel.x;
  let vy = s.vel.y;

  if (hasInput) {
    const speed = Math.hypot(vx, vy);
    if (speed > 1e-6) {
      const along = (vx * dir.x + vy * dir.y) / speed; // cos of angle between motion and input
      if (along >= 0) {
        // Carve: rotate the velocity toward the input direction, preserving speed.
        const newAngle = approachAngle(Math.atan2(vy, vx), angleOf(dir), tuning.turnRate * dt);
        vx = Math.cos(newAngle) * speed;
        vy = Math.sin(newAngle) * speed;
      } else {
        // Hockey stop: shed speed opposite to current motion, never reversing past zero.
        const shed = Math.min(speed, tuning.brakeAccel * dt);
        vx -= (vx / speed) * shed;
        vy -= (vy / speed) * shed;
      }
    }
    vx += dir.x * tuning.acceleration * dt;
    vy += dir.y * tuning.acceleration * dt;
  }

  const f = Math.exp(-tuning.friction * dt);
  vx *= f;
  vy *= f;

  const speed = Math.hypot(vx, vy);
  if (speed > tuning.maxSpeed) {
    vx = (vx / speed) * tuning.maxSpeed;
    vy = (vy / speed) * tuning.maxSpeed;
  }

  let pos = { x: s.pos.x + vx * dt, y: s.pos.y + vy * dt };
  let vel = { x: vx, y: vy };

  const c = containInRink(rink, pos, s.radius);
  if (c.hit) {
    pos = c.pos;
    const b = bounce(vel, c.normal, tuning.boardRestitution, 1);
    vel = b.vel;
    if (events && b.impactSpeed > 60) {
      events.push({ type: 'boardHit', body: 'skater', id: s.id, pos, impactSpeed: b.impactSpeed });
    }
  }

  if (obstacles) {
    for (const cap of obstacles.capsules) {
      if (!cap.blocksSkater) continue;
      const hit = resolveCircleCapsule(pos, s.radius, cap, { x: 0, y: 1 });
      if (hit.hit) {
        pos = hit.pos;
        vel = bounce(vel, hit.normal, SKATER_NET_RESTITUTION, 1).vel;
      }
    }
    for (const c of obstacles.circles) {
      const hit = resolveCircleCircle(pos, s.radius, c.pos, c.radius);
      if (hit.hit) {
        pos = hit.pos;
        vel = bounce(vel, hit.normal, SKATER_NET_RESTITUTION, 1).vel;
      }
    }
    // The pushes above could nudge the mouse into the boards near the net; contain again.
    pos = containInRink(rink, pos, s.radius).pos;
  }

  s.pos = pos;
  s.vel = vel;
}

/** Swing the stick toward the aim target at a limited angular speed. */
export function stepStick(s: Skater, stickSwingSpeed: number, dt: number): void {
  const toAim = { x: s.aim.x - s.pos.x, y: s.aim.y - s.pos.y };
  if (length(toAim) < 1) return; // cursor on top of the mouse: hold the current angle
  s.stickAngle = approachAngle(s.stickAngle, angleOf(toAim), stickSwingSpeed * dt);
}

/** World position of the stick blade (where a carried puck sits). */
export function stickPoint(s: Skater, carryDistance: number): Vec2 {
  const o = fromAngle(wrapAngle(s.stickAngle), carryDistance);
  return { x: s.pos.x + o.x, y: s.pos.y + o.y };
}
