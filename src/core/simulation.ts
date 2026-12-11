import { copy, distance, normalizeOrZero } from './vec2';
import type { PlayerCommand } from './commands';
import type { SimEvent } from './events';
import type { GameState } from './state';
import { updateGoalie } from '../ai/goalie';
import { stepSkater, stepStick } from '../physics/skating';
import { stepPuck } from '../physics/puck';
import { releasePuck, shotDirection, updatePossession } from '../physics/possession';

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
 * returns what happened so presentation and game modes can react.
 *
 * Order matters:
 *  1. Shots (release uses positions from the end of last step, matching what the player saw).
 *  2. Skater movement and stick swing (boards, net, goal-mouth barrier, goalie body).
 *  3. Goalie AI (sees the puck as it was before this step's puck movement, then delayed further).
 *  4. Loose puck movement (boards, posts, net, goalie, goal line).
 *  5. Possession: pickups, placing a carried puck, goalie poke-checks.
 *  6. Goalie covering a puck resting against him.
 */
export function step(state: GameState, commands: Record<string, PlayerCommand>, dt: number): SimEvent[] {
  const events: SimEvent[] = [];
  const { tuning, rink, puck, skaters, goalie, goal } = state;
  const gt = tuning.goalie;

  for (const s of skaters) s.prevPos = copy(s.pos);
  goalie.prevPos = copy(goalie.pos);
  puck.prevPos = copy(puck.pos);

  for (const s of skaters) {
    const cmd = commands[s.id];
    if (!cmd) continue;
    s.aim = copy(cmd.aim);
    if (cmd.shoot && puck.carrierId === s.id) {
      const dir = shotDirection(puck, s);
      releasePuck(puck, s, dir, tuning.shooting.shotSpeed, tuning.shooting.momentumInheritance, tuning.possession.releaseCooldown);
      events.push({ type: 'release', skaterId: s.id, pos: copy(puck.pos), speed: Math.hypot(puck.vel.x, puck.vel.y), kind: 'shot' });
    }
  }

  const obstacles = { capsules: goal.colliders, circles: [{ pos: goalie.pos, radius: gt.radius }] };
  for (const s of skaters) {
    const cmd = commands[s.id];
    stepSkater(s, cmd ? cmd.move : { x: 0, y: 0 }, tuning.skating, rink, dt, events, obstacles);
    stepStick(s, tuning.possession.stickSwingSpeed, dt);
  }

  updateGoalie(goalie, puck, goal, gt, rink.goal.width, dt);

  const goalieBody = { pos: goalie.pos, vel: goalie.vel, radius: gt.radius, restitution: gt.restitution };
  stepPuck(puck, tuning.puck, rink, dt, events, { goal, goalie: goalieBody });
  updatePossession(puck, skaters, tuning.possession, rink, dt, events, goal.colliders, {
    pos: goalie.pos,
    vel: goalie.vel,
    radius: gt.radius,
    knockSpeed: gt.knockSpeed,
  });

  updateCover(state, dt, events);

  state.time += dt;
  return events;
}

/** Count how long a slow loose puck rests against the goalie; cover it when the timer fills. */
function updateCover(state: GameState, dt: number, events: SimEvent[]): void {
  const { puck, goalie } = state;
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
    puck.vel = { x: 0, y: 0 };
    puck.liveShotId = 0;
    goalie.coverTimer = 0;
    events.push({ type: 'cover', pos: copy(puck.pos) });
  }
}

/**
 * Goalie sweeps a covered puck out toward the near corner (used by Free Practice so play
 * never stalls). Shootout ends the attempt instead.
 */
export function goalieClearPuck(state: GameState): void {
  const { puck, goalie } = state;
  const side = puck.pos.x >= goalie.pos.x ? 1 : -1;
  const dir = normalizeOrZero({ x: side * 0.9, y: 1 });
  const reach = state.tuning.goalie.radius + puck.radius + 2;
  puck.covered = false;
  puck.pos = { x: goalie.pos.x + dir.x * reach, y: goalie.pos.y + dir.y * reach };
  puck.prevPos = copy(puck.pos);
  puck.vel = { x: dir.x * CLEAR_SPEED, y: dir.y * CLEAR_SPEED };
  goalie.coverTimer = -CLEAR_COVER_COOLDOWN;
}
