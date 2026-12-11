import type { Controller, PlayerCommand } from '../core/commands';
import { seededRandom } from '../core/random';
import { attackGoalOf, ownGoalOf, type GameState } from '../core/state';
import { distance, normalizeOrZero, type Vec2 } from '../core/vec2';
import type { Skater } from '../entities/skater';
import type { GoalGeometry } from '../physics/colliders';

/**
 * Opposing skater AI.
 *
 * Architecture: utility-scored behavior selection with commitment, on a fixed decision tick.
 *
 *   Perception (delayed) -> Decision (score each behavior) -> Behavior -> Steering -> PlayerCommand
 *
 * - Perception: the AI acts on where the puck and opponent were `ai.reactionTime` seconds ago.
 *   It always knows its own position and whether it has the puck.
 * - Decision: every `ai.decisionInterval` seconds each behavior gets a 0 to 1 score from a few
 *   readable factors. The current behavior gets a small commitment bonus so it does not dither,
 *   and bounded noise (`ai.decisionNoise`) occasionally makes it pick a slightly worse option.
 * - Output: a normal PlayerCommand. The AI cannot touch the game state, so it skates, shoots,
 *   and steals under exactly the same rules as the player.
 *
 * Adding teammates later (Round 3) means adding factors (for example "a teammate is closer to
 * the puck") and behaviors (support, pass), not rewiring transitions.
 *
 * Randomness comes from a seeded generator, so a match with the same seed is reproducible.
 */
export type Behavior = 'chase' | 'attack' | 'defend' | 'challenge' | 'recover' | 'wait';

export const BEHAVIORS: Behavior[] = ['chase', 'attack', 'defend', 'challenge', 'recover', 'wait'];

/** Bonus for sticking with the current behavior. */
const COMMITMENT = 0.1;
/** After losing the puck, the AI favors getting back on defense for this long. */
const RECOVER_SECONDS = 0.6;
/** Distance kept between the AI and the puck carrier when holding a defensive gap. */
const DEFENSE_GAP = 105;
/** Closest the AI stands to its own goal when defending. */
const MIN_DEFENSE_DEPTH = 70;
/** Where the AI likes to shoot from: this far out from the goal line. */
const SHOOTING_DEPTH = 185;
/** An opponent this close counts as pressure. */
const PRESSURE_RADIUS = 55;
/** Steering gain: how sharply the AI slows as it reaches its target. */
const ARRIVE_GAIN = 3.2;
/** Longest delay the perception memory supports (matches the slider maximum). */
const MAX_REACTION = 0.6;

interface Snapshot {
  puckPos: Vec2;
  puckVel: Vec2;
  carrierId: string | null;
  loose: boolean;
  oppPos: Vec2 | null;
  oppVel: Vec2 | null;
}

export interface ShotEvaluation {
  /** 0 (hopeless) to 1 (excellent). */
  quality: number;
  /** Where to aim: the middle of the bigger open gap, just past the goal line. */
  target: Vec2;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * Rate a shot from `from` on `goal` with a goalie at `goaliePos`.
 * quality = distance factor x angle factor x open-net factor.
 */
export function evaluateShot(from: Vec2, goal: GoalGeometry, goaliePos: Vec2, goalieRadius: number, maxDistance: number, postRadius = 4): ShotEvaluation {
  const out = goal.facing * (from.y - goal.lineY); // distance out from the goal line
  const d = distance(from, goal.center);
  const left = goal.leftX + postRadius + 3;
  const right = goal.rightX - postRadius - 3;
  const fallback = { quality: 0, target: { x: 0, y: goal.lineY - goal.facing * 4 } };
  if (out <= 10 || d < 1) return fallback;

  const distF = clamp01(1 - (d - 100) / Math.max(1, maxDistance - 100));
  const cos = out / d;
  const angF = clamp01((cos - 0.25) / 0.75);

  // Project the goalie onto the goal line as seen from the shooter.
  let gapLo = left;
  let gapHi = right;
  const gkOut = goal.facing * (goaliePos.y - goal.lineY);
  if (gkOut > -goalieRadius && gkOut < out) {
    const t = out / Math.max(1e-6, out - gkOut); // shooter-to-line over shooter-to-goalie
    const xp = from.x + (goaliePos.x - from.x) * t;
    const half = goalieRadius * t;
    const leftGap = xp - half - left;
    const rightGap = right - (xp + half);
    if (leftGap >= rightGap) {
      gapLo = left;
      gapHi = Math.min(right, xp - half);
    } else {
      gapLo = Math.max(left, xp + half);
      gapHi = right;
    }
  }
  const gap = Math.max(0, gapHi - gapLo);
  const openF = clamp01(gap / 30);
  const targetX = gap > 0 ? (gapLo + gapHi) / 2 : (left + right) / 2;
  return { quality: distF * angF * (0.25 + 0.75 * openF), target: { x: targetX, y: goal.lineY - goal.facing * 4 } };
}

export class SkaterAI implements Controller {
  behavior: Behavior = 'wait';
  scores: Record<Behavior, number> = { chase: 0, attack: 0, defend: 0, challenge: 0, recover: 0, wait: 0 };
  /** Last shot evaluation while carrying (for the debug overlay). */
  lastShot: ShotEvaluation | null = null;
  private memory: Snapshot[] = [];
  private decisionTimer = 0;
  private recoverTimer = 0;
  private carryTime = 0;
  private hadPuck = false;
  private rand: () => number;

  constructor(
    readonly skaterId: string,
    private readonly seed = 7,
  ) {
    this.rand = seededRandom(seed);
  }

  reset(): void {
    this.behavior = 'wait';
    this.memory = [];
    this.decisionTimer = 0;
    this.recoverTimer = 0;
    this.carryTime = 0;
    this.hadPuck = false;
    this.lastShot = null;
  }

  /** Restart the random sequence (new match), so a match with the same inputs replays exactly. */
  reseed(): void {
    this.rand = seededRandom(this.seed);
  }

  command(state: Readonly<GameState>, dt: number): PlayerCommand {
    const me = state.skaters.find((s) => s.id === this.skaterId);
    if (!me) return { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shoot: false };
    const opp = nearestOpponent(state, me);
    const ai = state.tuning.ai;

    this.remember(state, opp, dt);
    const seen = this.perceive(ai.reactionTime, dt);

    // Own possession is felt instantly (it is on our own stick).
    const hasPuck = state.puck.carrierId === me.id;
    if (this.hadPuck && !hasPuck && state.puck.carrierId !== null) this.recoverTimer = RECOVER_SECONDS;
    const possessionChanged = hasPuck !== this.hadPuck;
    this.hadPuck = hasPuck;
    this.carryTime = hasPuck ? this.carryTime + dt : 0;
    this.recoverTimer = Math.max(0, this.recoverTimer - dt);

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0 || possessionChanged) {
      this.decide(state, me, opp, seen, hasPuck);
      this.decisionTimer = ai.decisionInterval;
    }
    return this.act(state, me, opp, seen, hasPuck);
  }

  /** Human-readable state for the debug overlay. */
  debugLines(): string[] {
    const s = BEHAVIORS.filter((b) => this.scores[b] > 0)
      .map((b) => `${b} ${this.scores[b].toFixed(2)}`)
      .join('  ');
    const shot = this.lastShot ? `  shot q ${this.lastShot.quality.toFixed(2)}` : '';
    return [`rival AI: ${this.behavior}${shot}`, `  ${s}`];
  }

  private remember(state: Readonly<GameState>, opp: Skater | null, dt: number): void {
    const p = state.puck;
    this.memory.push({
      puckPos: { ...p.pos },
      puckVel: { ...p.vel },
      carrierId: p.carrierId,
      loose: p.carrierId === null && !p.covered && !p.scored,
      oppPos: opp ? { ...opp.pos } : null,
      oppVel: opp ? { ...opp.vel } : null,
    });
    const keep = Math.ceil(MAX_REACTION / dt) + 2;
    if (this.memory.length > keep) this.memory.splice(0, this.memory.length - keep);
  }

  private perceive(delay: number, dt: number): Snapshot {
    const back = Math.round(Math.min(delay, MAX_REACTION) / dt);
    return this.memory[Math.max(0, this.memory.length - 1 - back)];
  }

  private decide(state: Readonly<GameState>, me: Skater, opp: Skater | null, seen: Snapshot, hasPuck: boolean): void {
    const ai = state.tuning.ai;
    const oppHas = opp !== null && seen.carrierId === opp.id;
    const dMe = distance(me.pos, seen.puckPos);
    const dOpp = seen.oppPos ? distance(seen.oppPos, seen.puckPos) : Infinity;

    const s: Record<Behavior, number> = { chase: 0, attack: 0, defend: 0, challenge: 0, recover: 0, wait: 0 };
    if (hasPuck) {
      s.attack = 1;
    } else if (seen.loose) {
      s.chase = 0.5 + 0.4 * clamp01((dOpp - dMe) / 200 + 0.5);
      s.defend = dMe > dOpp + 150 ? 0.75 : 0.35;
    } else if (oppHas) {
      // Is the puck on our side of the carrier (exposed), or shielded behind their body?
      const exposed = seen.oppPos ? distance(me.pos, seen.puckPos) < distance(me.pos, seen.oppPos) : false;
      s.defend = 0.6;
      s.challenge = ai.aggression * (1 - clamp01(dMe / 220)) * 1.3 + (exposed ? 0.15 : 0);
      if (this.recoverTimer > 0) {
        s.recover = 0.75;
        s.challenge *= 0.3;
      }
    } else {
      s.wait = 0.5; // puck covered or in a net
    }

    let best: Behavior = 'wait';
    let bestScore = -Infinity;
    for (const b of BEHAVIORS) {
      if (s[b] <= 0) continue;
      const noisy = s[b] + (this.rand() * 2 - 1) * ai.decisionNoise + (b === this.behavior ? COMMITMENT : 0);
      if (noisy > bestScore) {
        bestScore = noisy;
        best = b;
      }
    }
    this.scores = s;
    this.behavior = best;
  }

  private act(state: Readonly<GameState>, me: Skater, opp: Skater | null, seen: Snapshot, hasPuck: boolean): PlayerCommand {
    const attack = attackGoalOf(state, me.team);
    const own = ownGoalOf(state, me.team);
    const maxSpeed = state.tuning.skating.maxSpeed;
    const cmd: PlayerCommand = { move: { x: 0, y: 0 }, aim: attack.center, shoot: false, steal: false };

    // Behavior can lag a step behind a sudden possession change; possession always wins.
    const behavior: Behavior = hasPuck ? 'attack' : this.behavior === 'attack' ? 'chase' : this.behavior;

    switch (behavior) {
      case 'attack':
        return this.attack(state, me, opp, attack, cmd);
      case 'chase': {
        const lead = Math.min(0.4, distance(me.pos, seen.puckPos) / 400);
        const target = { x: seen.puckPos.x + seen.puckVel.x * lead, y: seen.puckPos.y + seen.puckVel.y * lead };
        cmd.move = steer(me, target, maxSpeed, false);
        cmd.aim = attack.center;
        this.lastShot = null;
        return cmd;
      }
      case 'challenge': {
        const leadVel = seen.oppVel ?? { x: 0, y: 0 };
        const target = { x: seen.puckPos.x + leadVel.x * 0.15, y: seen.puckPos.y + leadVel.y * 0.15 };
        cmd.move = steer(me, target, maxSpeed, false);
        cmd.aim = seen.puckPos;
        const carrier = opp && state.puck.carrierId === opp.id ? opp : null;
        const reach = state.tuning.contact.stealRange * 0.9;
        // Steal timing is judged on the delayed view of the puck, so it can mistime.
        if (carrier && carrier.protectTimer <= 0 && me.stealCooldown <= 0 && distance(me.pos, target) <= reach) cmd.steal = true;
        this.lastShot = null;
        return cmd;
      }
      case 'defend':
      case 'recover':
      case 'wait': {
        const threat = behavior === 'wait' ? { x: seen.puckPos.x * 0.5, y: seen.puckPos.y * 0.5 } : (seen.carrierId && seen.oppPos ? seen.oppPos : seen.puckPos);
        cmd.move = steer(me, gapPoint(own, threat), maxSpeed, true);
        cmd.aim = threat;
        this.lastShot = null;
        return cmd;
      }
    }
  }

  /** Carry toward a shooting spot, avoid the defender, and shoot when the chance is good enough. */
  private attack(state: Readonly<GameState>, me: Skater, opp: Skater | null, goal: GoalGeometry, cmd: PlayerCommand): PlayerCommand {
    const ai = state.tuning.ai;
    const puck = state.puck;
    const goalie = state.goalies.find((g) => state.goals[g.goalIndex] === goal);
    const gkPos = goalie ? goalie.pos : goal.center;
    const shot = evaluateShot(puck.pos, goal, gkPos, state.tuning.goalie.radius, ai.maxShotDistance, state.rink.goal.postRadius);
    this.lastShot = shot;

    // Skate toward a shooting spot on our current side of the ice.
    const side = me.pos.x >= 0 ? 1 : -1;
    let spot = { x: side * 70, y: goal.lineY + goal.facing * SHOOTING_DEPTH };
    const pressure = opp ? distance(opp.pos, me.pos) < PRESSURE_RADIUS : false;
    if (opp) {
      // If the defender stands between us and the spot, swing wide around them.
      const toSpot = normalizeOrZero({ x: spot.x - me.pos.x, y: spot.y - me.pos.y });
      const toOpp = { x: opp.pos.x - me.pos.x, y: opp.pos.y - me.pos.y };
      const ahead = toOpp.x * toSpot.x + toOpp.y * toSpot.y;
      const lateral = toOpp.x * -toSpot.y + toOpp.y * toSpot.x;
      if (ahead > 0 && ahead < 220 && Math.abs(lateral) < 60) {
        const dodge = lateral >= 0 ? -1 : 1;
        spot = { x: me.pos.x + (toSpot.x + -toSpot.y * dodge * 1.4) * 120, y: me.pos.y + (toSpot.y + toSpot.x * dodge * 1.4) * 120 };
      }
    }
    cmd.move = steer(me, spot, state.tuning.skating.maxSpeed, false);

    // Aim (and so the stick and puck) at the chosen target, with bounded error on the shot itself.
    cmd.aim = shot.target;
    const desperate = this.carryTime > 5 && shot.quality > 0.06;
    const pressured = pressure && shot.quality > 0.18;
    if (shot.quality >= ai.shootThreshold || desperate || pressured || this.carryTime > 8) {
      const err = (this.rand() * 2 - 1) * ai.aimError;
      const dx = shot.target.x - puck.pos.x;
      const dy = shot.target.y - puck.pos.y;
      const c = Math.cos(err);
      const s = Math.sin(err);
      cmd.aim = { x: puck.pos.x + dx * c - dy * s, y: puck.pos.y + dx * s + dy * c };
      cmd.shoot = true;
    }
    return cmd;
  }
}

function nearestOpponent(state: Readonly<GameState>, me: Skater): Skater | null {
  let best: Skater | null = null;
  let bestD = Infinity;
  for (const s of state.skaters) {
    if (s.team === me.team) continue;
    const d = distance(s.pos, me.pos);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Defensive spot: on the line from our goal to the threat, `DEFENSE_GAP` short of the threat. */
export function gapPoint(own: GoalGeometry, threat: Vec2): Vec2 {
  const dx = threat.x - own.center.x;
  const dy = threat.y - own.center.y;
  const d = Math.hypot(dx, dy) || 1;
  const depth = Math.max(MIN_DEFENSE_DEPTH, d - DEFENSE_GAP);
  return { x: own.center.x + (dx / d) * depth, y: own.center.y + (dy / d) * depth };
}

/**
 * Turn a target point into a skating direction. Asks for the velocity change needed to reach
 * the target, so the skating model naturally carves toward it or hockey-stops when overshooting.
 * `arrive` slows down near the target; otherwise it skates through at full speed.
 */
export function steer(me: Skater, target: Vec2, maxSpeed: number, arrive: boolean): Vec2 {
  const dx = target.x - me.pos.x;
  const dy = target.y - me.pos.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: -me.vel.x, y: -me.vel.y };
  const speed = arrive ? Math.min(maxSpeed, d * ARRIVE_GAIN) : maxSpeed;
  const want = { x: (dx / d) * speed, y: (dy / d) * speed };
  const steerV = { x: want.x - me.vel.x, y: want.y - me.vel.y };
  return Math.hypot(steerV.x, steerV.y) < 8 ? { x: 0, y: 0 } : steerV;
}
