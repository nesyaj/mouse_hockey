import type { RinkConfig } from '../config/rink';
import type { Tuning } from '../config/tuning';
import type { SimEvent } from '../core/events';
import { distance, fromAngle, length, normalizeOrZero, type Vec2 } from '../core/vec2';
import type { Puck } from '../entities/puck';
import type { Skater } from '../entities/skater';
import { containInRink } from './boards';
import { resolveCircleCapsule, type Capsule } from './colliders';
import { stickPoint } from './skating';

/** A goalie as seen by the possession system. */
export interface PossessionGoalie {
  pos: Vec2;
  vel: Vec2;
  radius: number;
  knockSpeed: number;
  /** Goalies only knock loose pucks carried by the other team (approved Decision 6). */
  team?: string;
}

/** Optional Round 2 rules. Leaving them out gives exactly the Round 1 behavior. */
export interface PossessionRules {
  /**
   * A loose puck last carried by another team and moving faster than this cannot be
   * picked up (it is a shot; skaters block it instead). Teammates and the shooter are unaffected.
   */
  catchMaxSpeed?: number;
  /** Seconds a skater's fresh possession is protected from steals and checks. */
  possessionProtect?: number;
  /**
   * Round 3 (2v2 only): on an exact distance tie between skaters of different teams, the team
   * that did not last touch the puck wins; with no last touch, the winner alternates.
   * Off = Round 2 rule (exact ties keep array order), so 1v1 and the single-skater modes are unchanged.
   */
  neutralTies?: boolean;
}

/**
 * Automatic possession.
 *
 * - A carried puck sits on the stick blade and moves with the skater (momentum is kept).
 * - A loose puck attaches to the nearest eligible skater within `pickupRadius`.
 * - A skater who just released or lost the puck is ineligible while `pickupCooldown` runs.
 * - A carried puck that touches an opposing goalie is knocked loose (approved decision G-001).
 * - Proximity alone never takes a carried puck from its carrier (Round 2). Only a steal or a
 *   check can, and those live in physics/contact.ts.
 */
export function updatePossession(
  puck: Puck,
  skaters: Skater[],
  tuning: Tuning['possession'],
  rink: RinkConfig,
  dt: number,
  events?: SimEvent[],
  colliders: Capsule[] = [],
  goalies: PossessionGoalie | PossessionGoalie[] = [],
  rules: PossessionRules = {},
): void {
  const goalieList = Array.isArray(goalies) ? goalies : [goalies];
  for (const s of skaters) s.pickupCooldown = Math.max(0, s.pickupCooldown - dt);

  if (puck.carrierId === null && !puck.scored && !puck.covered) {
    const puckSpeed = Math.hypot(puck.vel.x, puck.vel.y);
    let best: Skater | null = null;
    let bestD = Infinity;
    for (const s of skaters) {
      if (s.pickupCooldown > 0) continue;
      const d = distance(s.pos, puck.pos);
      if (d > tuning.pickupRadius || d > bestD) continue;
      const opposing = puck.lastCarrierTeam !== null && puck.lastCarrierTeam !== s.team;
      if (opposing && rules.catchMaxSpeed !== undefined && puckSpeed > rules.catchMaxSpeed) continue;
      if (d === bestD && best) {
        if (!rules.neutralTies || best.team === s.team) continue; // Round 2 rule: array order
        if (!tieGoesTo(puck, s, best)) continue;
      }
      best = s;
      bestD = d;
    }
    if (best) {
      const s = best;
      const kind = puck.releaseKind;
      const from = puck.releaseBy;
      puck.releaseKind = null;
      puck.releaseBy = null;
      puck.passTargetId = null;
      puck.carrierId = s.id;
      puck.liveShotId = 0;
      puck.lastCarrierId = s.id;
      puck.lastCarrierTeam = s.team;
      if (rules.possessionProtect) s.protectTimer = rules.possessionProtect;
      // Point the stick at where the puck already is so it does not visibly snap.
      s.stickAngle = Math.atan2(puck.pos.y - s.pos.y, puck.pos.x - s.pos.x);
      events?.push({ type: 'pickup', skaterId: s.id, pos: { ...puck.pos } });
      if (kind === 'pass' && from !== null && from !== s.id) {
        const passer = skaters.find((k) => k.id === from);
        const type = passer && passer.team === s.team ? 'passComplete' : 'interception';
        events?.push({ type, skaterId: s.id, fromId: from, pos: { ...puck.pos } });
      }
    }
  }

  const carrier = skaters.find((s) => s.id === puck.carrierId);
  if (!carrier) return;
  carryPuck(puck, carrier, tuning.carryDistance, rink, colliders);

  for (const goalie of goalieList) {
    if (goalie.team !== undefined && goalie.team === carrier.team) continue;
    if (distance(puck.pos, goalie.pos) < puck.radius + goalie.radius) {
      const n = normalizeOrZero({ x: puck.pos.x - goalie.pos.x, y: puck.pos.y - goalie.pos.y });
      puck.carrierId = null;
      puck.vel = { x: n.x * goalie.knockSpeed + goalie.vel.x, y: n.y * goalie.knockSpeed + goalie.vel.y };
      carrier.pickupCooldown = tuning.releaseCooldown;
      events?.push({ type: 'knockLoose', skaterId: carrier.id, pos: { ...puck.pos } });
      break;
    }
  }
}

/** Neutral tie rule (2v2): true if `challenger` should win an exact tie against `current`. */
function tieGoesTo(puck: Puck, challenger: Skater, current: Skater): boolean {
  if (puck.lastCarrierTeam !== null) {
    if (current.team === puck.lastCarrierTeam && challenger.team !== puck.lastCarrierTeam) return true;
    if (challenger.team === puck.lastCarrierTeam && current.team !== puck.lastCarrierTeam) return false;
  }
  // Nobody (or a third team) touched it last: alternate which side wins.
  const flip = puck.tieBreak++ % 2 === 1;
  return flip;
}

/**
 * Place the puck on the carrier's stick blade.
 *
 * The puck is swept from the skater's center out to the blade in small steps, colliding
 * with the boards, the net, and the goal-mouth barrier along the way. This stops a stick
 * from poking the puck through the net or carrying it across the goal line.
 */
export function carryPuck(puck: Puck, carrier: Skater, carryDistance: number, rink: RinkConfig, colliders: Capsule[] = []): void {
  const target = stickPoint(carrier, carryDistance);
  const steps = Math.max(1, Math.ceil(carryDistance / (puck.radius * 0.5)));
  const stepX = (target.x - carrier.pos.x) / steps;
  const stepY = (target.y - carrier.pos.y) / steps;
  let pos = { ...carrier.pos };
  for (let i = 0; i < steps; i++) {
    pos = { x: pos.x + stepX, y: pos.y + stepY };
    for (const cap of colliders) {
      if (!cap.blocksPuck && cap.kind !== 'mouth') continue;
      const hit = resolveCircleCapsule(pos, puck.radius, cap, { x: 0, y: 1 });
      if (hit.hit) pos = hit.pos;
    }
    pos = containInRink(rink, pos, puck.radius).pos;
  }
  puck.pos = pos;
  puck.vel = { ...carrier.vel };
}

/**
 * Release velocity for a puck leaving a stick: aimed direction at `speed`, plus a share
 * of the carrier's velocity. Shared by the simulation and the aim indicator so the
 * indicator always shows where the puck will actually go.
 */
export function releaseVelocity(direction: Vec2, speed: number, carrierVel: Vec2, momentumInheritance: number): Vec2 {
  const dir = normalizeOrZero(direction);
  return {
    x: dir.x * speed + carrierVel.x * momentumInheritance,
    y: dir.y * speed + carrierVel.y * momentumInheritance,
  };
}

/**
 * Release the puck from its carrier in a direction at a speed.
 *
 * This is the single release path for every way a puck leaves a stick:
 * shots now, passes in Round 3. Callers decide direction and speed.
 */
export function releasePuck(
  puck: Puck,
  carrier: Skater,
  direction: Vec2,
  speed: number,
  momentumInheritance: number,
  releaseCooldown: number,
): void {
  puck.vel = releaseVelocity(direction, speed, carrier.vel, momentumInheritance);
  puck.carrierId = null;
  puck.shotId += 1;
  puck.liveShotId = puck.shotId;
  carrier.pickupCooldown = releaseCooldown;
}

/**
 * Shot direction: from the puck toward the aim target.
 * If the cursor sits right on the puck, fall back to the stick direction.
 */
export function shotDirection(puck: Puck, carrier: Skater): Vec2 {
  const toAim = { x: carrier.aim.x - puck.pos.x, y: carrier.aim.y - puck.pos.y };
  return length(toAim) >= 1 ? normalizeOrZero(toAim) : fromAngle(carrier.stickAngle);
}
