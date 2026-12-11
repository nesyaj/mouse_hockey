import type { RinkConfig } from '../config/rink';
import type { Tuning } from '../config/tuning';
import type { SimEvent } from '../core/events';
import type { Vec2 } from '../core/vec2';
import type { Puck } from '../entities/puck';
import { bounce, containInRink } from './boards';
import { resolveCircleCapsule, resolveCircleCircle, type GoalGeometry } from './colliders';

/** Minimum impact speed that produces a boardHit / netHit event (for effects and commentary). */
const IMPACT_EVENT_MIN_SPEED = 40;
/** Minimum closing speed for a goalie contact to count as a save. */
export const SAVE_MIN_SPEED = 200;

/** A round moving body a loose puck bounces off. */
export interface PuckBody {
  id: string;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  restitution: number;
}

/** Everything a loose puck can touch, apart from the boards. */
export interface PuckWorld {
  goals: GoalGeometry[];
  goalies: PuckBody[];
  /**
   * Skaters who block the puck while it is faster than `blockMinSpeed` (shot blocks).
   * The caller decides who is eligible (opponents of the shooter); slower pucks pass to pickup.
   */
  blockers?: PuckBody[];
  blockMinSpeed?: number;
}

/**
 * Advance a loose puck by `dt` seconds.
 *
 * Movement is split into substeps so the puck never moves more than half its radius at
 * a time. That keeps fast shots from skipping through posts, the net, or the goalie,
 * and lets the goal line be checked at every substep.
 */
export function stepPuck(
  p: Puck,
  tuning: Tuning['puck'],
  rink: RinkConfig,
  dt: number,
  events?: SimEvent[],
  world?: PuckWorld,
): void {
  if (p.carrierId !== null || p.covered) return;

  // Friction: proportional drag plus a small constant drag so the puck eventually stops.
  let speed = Math.hypot(p.vel.x, p.vel.y);
  if (speed > 0) {
    const proportional = speed * Math.exp(-tuning.friction * dt);
    const next = Math.max(0, proportional - tuning.stopDeceleration * dt);
    p.vel = next > 0 ? { x: (p.vel.x / speed) * next, y: (p.vel.y / speed) * next } : { x: 0, y: 0 };
    speed = next;
  }

  // Even a stopped puck must be checked against a goalie that moves into it.
  const goalieMoving = world?.goalies.some((g) => g.vel.x !== 0 || g.vel.y !== 0);
  if (speed === 0 && !goalieMoving) return;

  const maxStepDistance = p.radius * 0.5;
  const substeps = Math.max(1, Math.ceil((speed * dt) / maxStepDistance));
  const h = dt / substeps;

  for (let i = 0; i < substeps; i++) {
    let pos = { x: p.pos.x + p.vel.x * h, y: p.pos.y + p.vel.y * h };

    const c = containInRink(rink, pos, p.radius);
    if (c.hit) {
      const b = bounce(p.vel, c.normal, tuning.boardRestitution, tuning.boardGrip);
      p.vel = b.vel;
      pos = c.pos;
      if (events && b.impactSpeed > IMPACT_EVENT_MIN_SPEED) {
        events.push({ type: 'boardHit', body: 'puck', id: 'puck', pos, impactSpeed: b.impactSpeed });
      }
    }

    if (world) {
      const g = rink.goal;
      for (const goal of world.goals) {
        for (const cap of goal.colliders) {
          // The mouth is open to a live puck; once scored, it closes so the puck stays in the net.
          const solid = cap.blocksPuck || (cap.kind === 'mouth' && p.scored);
          if (!solid) continue;
          const hit = resolveCircleCapsule(pos, p.radius, cap);
          if (!hit.hit) continue;
          const isPost = cap.kind === 'post';
          const b = bounce(p.vel, hit.normal, isPost ? g.postRestitution : g.netRestitution, isPost ? 1 : g.netGrip);
          p.vel = b.vel;
          pos = hit.pos;
          if (events && b.impactSpeed > IMPACT_EVENT_MIN_SPEED) {
            events.push({ type: isPost ? 'post' : 'netHit', pos, impactSpeed: b.impactSpeed });
          }
        }
      }

      for (const gk of world.goalies) {
        if (p.scored) break;
        const hit = resolveCircleCircle(pos, p.radius, gk.pos, gk.radius);
        if (hit.hit) {
          // Bounce in the goalie's frame of reference, so a moving goalie pushes the puck.
          const rel = { x: p.vel.x - gk.vel.x, y: p.vel.y - gk.vel.y };
          const b = bounce(rel, hit.normal, gk.restitution, 0.8);
          p.vel = { x: b.vel.x + gk.vel.x, y: b.vel.y + gk.vel.y };
          pos = hit.pos;
          if (b.impactSpeed > SAVE_MIN_SPEED && p.liveShotId !== 0 && !p.scored) {
            p.liveShotId = 0; // one save per shot
            events?.push({ type: 'save', pos, speed: b.impactSpeed, goalieId: gk.id });
          }
        }
      }

      if (world.blockers && !p.scored) {
        for (const sk of world.blockers) {
          if (Math.hypot(p.vel.x, p.vel.y) <= (world.blockMinSpeed ?? Infinity)) break;
          const hit = resolveCircleCircle(pos, p.radius, sk.pos, sk.radius);
          if (!hit.hit) continue;
          const rel = { x: p.vel.x - sk.vel.x, y: p.vel.y - sk.vel.y };
          const b = bounce(rel, hit.normal, sk.restitution, 0.8);
          p.vel = { x: b.vel.x + sk.vel.x, y: b.vel.y + sk.vel.y };
          pos = hit.pos;
          events?.push({ type: 'shotBlock', skaterId: sk.id, pos, speed: b.impactSpeed });
        }
      }

      if (!p.scored) {
        for (let gi = 0; gi < world.goals.length; gi++) {
          const goal = world.goals[gi];
          if (isInGoal(pos, p.radius, goal)) {
            p.scored = true;
            p.liveShotId = 0;
            events?.push({ type: 'goal', pos, speed: Math.hypot(p.vel.x, p.vel.y), goalIndex: gi, team: goal.team });
            break;
          }
        }
      }
    }

    p.pos = pos;
  }
}

/**
 * Goal rule: the whole puck has crossed the goal line between the posts.
 * The net walls keep a scored puck inside, so this is checked only on the way in.
 */
export function isInGoal(pos: Vec2, r: number, goal: GoalGeometry): boolean {
  const insideX = pos.x > goal.leftX && pos.x < goal.rightX;
  if (goal.end === 'bottom') return pos.y >= goal.lineY + r && pos.y <= goal.backY && insideX;
  return pos.y <= goal.lineY - r && pos.y >= goal.backY && insideX;
}
