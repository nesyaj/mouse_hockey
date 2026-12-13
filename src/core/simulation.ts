import { copy, distance, normalizeOrZero, type Vec2 } from './vec2';
import type { PlayerCommand } from './commands';
import type { SimEvent } from './events';
import { isTeamLayout, type GameState } from './state';
import { SKATER_NET_RESTITUTION } from '../config/rink';
import { updateGoalie } from '../ai/goalie';
import type { Skater } from '../entities/skater';
import { bounce, containInRink } from '../physics/boards';
import { resolveCircleCapsule, resolveCircleCircle } from '../physics/colliders';
import { resolveSkaterCollisions, resolveSteals, skatingFor, tickContactTimers, tryStartSpin } from '../physics/contact';
import { stepSkater, stepStick, type SkaterObstacles } from '../physics/skating';
import { stepPuck, type PuckBody } from '../physics/puck';
import { releasePuck, shotDirection, updatePossession } from '../physics/possession';
import { planPass } from '../physics/passing';

/** A slow puck this close to the goalie (beyond touching) counts as "resting against" him. */
const COVER_CONTACT_SLACK = 6;
/** Loose pucks slower than this can be covered. */
const COVER_MAX_PUCK_SPEED = 60;
/** After clearing a puck, the goalie will not cover again for this long. */
const CLEAR_COVER_COOLDOWN = 0.8;
/** Speed of a goalie clear in Free Practice. */
const CLEAR_SPEED = 420;

/**
 * Advance the whole game by one fixed step.
 *
 * Pure gameplay: no DOM, no drawing, no camera. Takes one command per skater id and
 * returns what happened so presentation and game modes can react. Works for any number of
 * goals, goalies, and skaters; every skater obeys exactly the same rules.
 *
 * Order matters:
 *  1. Shots, passes, and tail-hook spin starts (positions from the end of last step, matching what the player saw).
 *  2. Skater movement and stick swing (boards, nets, goal-mouth barriers, goalie bodies).
 *  3. Skater-to-skater collisions (bumps and, if enabled, body checks).
 *  4. Goalie AI (sees the puck as it was before this step's puck movement, then delayed further).
 *  5. Loose puck movement (boards, posts, nets, goalies, shot blocks, goal lines).
 *  6. Possession: pickups, placing a carried puck, goalie poke-checks.
 *  7. Tail-hook steals (against the puck where it now sits on the stick).
 *  8. Goalies covering a puck resting against them.
 *  9. Contact timers.
 */
export function step(state: GameState, commands: Record<string, PlayerCommand>, dt: number): SimEvent[] {
  const events: SimEvent[] = [];
  const { tuning, rink, puck, skaters, goalies, goals } = state;
  const gt = tuning.goalie;
  const ct = tuning.contact;

  for (const s of skaters) s.prevPos = copy(s.pos);
  for (const g of goalies) g.prevPos = copy(g.pos);
  puck.prevPos = copy(puck.pos);

  for (const s of skaters) {
    const cmd = commands[s.id];
    if (!cmd) continue;
    s.aim = copy(cmd.aim);
    if (cmd.shoot && puck.carrierId === s.id) {
      const dir = shotDirection(puck, s);
      releasePuck(puck, s, dir, tuning.shooting.shotSpeed, tuning.shooting.momentumInheritance, tuning.possession.releaseCooldown);
      puck.releaseKind = 'shot';
      puck.releaseBy = s.id;
      puck.passTargetId = null;
      events.push({ type: 'release', skaterId: s.id, pos: copy(puck.pos), speed: Math.hypot(puck.vel.x, puck.vel.y), kind: 'shot' });
    } else if (cmd.pass && puck.carrierId === s.id) {
      // Shot wins over pass on the same step (only one release per step). Same release path as a shot.
      const plan = planPass(puck, s, skaters, tuning, cmd.passTo);
      if (plan) {
        releasePuck(puck, s, plan.dir, plan.speed, tuning.shooting.momentumInheritance, tuning.possession.releaseCooldown);
        puck.liveShotId = 0; // a pass is not a shot: a goalie touching it is not a save
        puck.releaseKind = 'pass';
        puck.releaseBy = s.id;
        puck.passTargetId = plan.target.id;
        events.push({ type: 'release', skaterId: s.id, pos: copy(puck.pos), speed: Math.hypot(puck.vel.x, puck.vel.y), kind: 'pass', targetId: plan.target.id });
      }
    }
    if (cmd.steal) tryStartSpin(s, puck, ct, events);
  }

  const allColliders = goals.length === 1 ? goals[0].colliders : goals.flatMap((g) => g.colliders);
  const obstacles: SkaterObstacles = { capsules: allColliders, circles: goalies.map((g) => ({ pos: g.pos, radius: gt.radius })) };
  for (const s of skaters) {
    const cmd = commands[s.id];
    stepSkater(s, cmd ? cmd.move : { x: 0, y: 0 }, skatingFor(s, tuning.skating, ct), rink, dt, events, obstacles);
    stepStick(s, tuning.possession.stickSwingSpeed, dt);
  }
  if (skaters.length > 1) {
    resolveSkaterCollisions(skaters, puck, ct, events, (s) => settleSkater(s, state, obstacles));
  }

  for (const g of goalies) updateGoalie(g, puck, goals[g.goalIndex], gt, rink.goal.width, dt);

  const goalieBodies: PuckBody[] = goalies.map((g) => ({ id: g.id, pos: g.pos, vel: g.vel, radius: gt.radius, restitution: gt.restitution }));
  const blockers: PuckBody[] =
    puck.lastCarrierTeam === null
      ? []
      : skaters
          .filter((s) => s.team !== puck.lastCarrierTeam)
          .map((s) => ({ id: s.id, pos: s.pos, vel: s.vel, radius: s.radius, restitution: ct.shotBlockRestitution }));
  stepPuck(puck, tuning.puck, rink, dt, events, { goals, goalies: goalieBodies, blockers, blockMinSpeed: ct.catchMaxSpeed });

  updatePossession(
    puck,
    skaters,
    tuning.possession,
    rink,
    dt,
    events,
    allColliders,
    goalies.map((g) => ({ pos: g.pos, vel: g.vel, radius: gt.radius, knockSpeed: gt.knockSpeed, team: g.team })),
    { catchMaxSpeed: ct.catchMaxSpeed, possessionProtect: ct.possessionProtect, neutralTies: isTeamLayout(state.layout) },
  );
  resolveSteals(skaters, puck, ct, events);

  for (let i = 0; i < goalies.length; i++) updateCover(state, i, dt, events);
  tickContactTimers(skaters, dt, events);

  state.time += dt;
  return events;
}

/** After a skater is pushed by another, keep it out of the boards, nets, and goalies. */
function settleSkater(s: Skater, state: GameState, obstacles: SkaterObstacles): void {
  let pos = s.pos;
  let vel = s.vel;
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
  const contained = containInRink(state.rink, pos, s.radius);
  if (contained.hit) {
    pos = contained.pos;
    vel = bounce(vel, contained.normal, state.tuning.skating.boardRestitution, 1).vel;
  }
  s.pos = pos;
  s.vel = vel;
}

/** Count how long a slow loose puck rests against a goalie; cover it when the timer fills. */
function updateCover(state: GameState, index: number, dt: number, events: SimEvent[]): void {
  const { puck } = state;
  const goalie = state.goalies[index];
  const gt = state.tuning.goalie;
  if (goalie.coverTimer < 0) {
    goalie.coverTimer = Math.min(0, goalie.coverTimer + dt); // cooldown after a clear
    return;
  }
  const resting =
    puck.carrierId === null &&
    !puck.scored &&
    !puck.covered &&
    Math.hypot(puck.vel.x, puck.vel.y) < COVER_MAX_PUCK_SPEED &&
    distance(puck.pos, goalie.pos) <= gt.radius + puck.radius + COVER_CONTACT_SLACK;
  goalie.coverTimer = resting ? goalie.coverTimer + dt : 0;
  if (goalie.coverTimer >= gt.coverTime) {
    puck.covered = true;
    puck.coveredBy = index;
    puck.vel = { x: 0, y: 0 };
    puck.liveShotId = 0;
    goalie.coverTimer = 0;
    events.push({ type: 'cover', pos: copy(puck.pos), goalieId: goalie.id });
  }
}

/**
 * The covering goalie sweeps the puck out toward a corner so play never stalls.
 * Free Practice sweeps to the puck's side. The 1v1 match passes `awayFrom` (the nearest
 * attacker) so the clear goes to the opposite corner (approved Decision 5).
 */
export function goalieClearPuck(state: GameState, awayFrom?: Vec2): void {
  const { puck } = state;
  const goalie = state.goalies[puck.coveredBy] ?? state.goalies[0];
  const facing = state.goals[goalie.goalIndex]?.facing ?? 1;
  const side = awayFrom ? (awayFrom.x >= goalie.pos.x ? -1 : 1) : puck.pos.x >= goalie.pos.x ? 1 : -1;
  const dir = normalizeOrZero({ x: side * 0.9, y: facing });
  const reach = state.tuning.goalie.radius + puck.radius + 2;
  puck.covered = false;
  puck.pos = { x: goalie.pos.x + dir.x * reach, y: goalie.pos.y + dir.y * reach };
  puck.prevPos = copy(puck.pos);
  puck.vel = { x: dir.x * CLEAR_SPEED, y: dir.y * CLEAR_SPEED };
  // A clear is nobody's shot: anyone may pick it up.
  puck.lastCarrierTeam = null;
  puck.releaseKind = null;
  puck.releaseBy = null;
  puck.passTargetId = null;
  goalie.coverTimer = -CLEAR_COVER_COOLDOWN;
}
