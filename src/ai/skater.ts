import type { Tuning } from '../config/tuning';
import type { Controller, PlayerCommand } from '../core/commands';
import { seededRandom } from '../core/random';
import { attackGoalOf, ownGoalOf, type GameState } from '../core/state';
import { distance, normalizeOrZero, type Vec2 } from '../core/vec2';
import type { Skater } from '../entities/skater';
import type { GoalGeometry } from '../physics/colliders';
import { passLeadPoint } from '../physics/passing';
import type { Role, TeamCoordinator } from './team';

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
 * Round 3 (2v2): when given a TeamCoordinator, the AI also reads its team role (carrier, support,
 * pursuer, cover), adds two behaviors (support, cover), and considers passing while carrying.
 * Without a coordinator (1v1) it runs exactly the Round 2 logic.
 *
 * Randomness comes from a seeded generator, so a match with the same seed is reproducible.
 */
export type Behavior = 'chase' | 'attack' | 'defend' | 'challenge' | 'recover' | 'wait' | 'support' | 'cover' | 'safety' | 'mark';

/** Order matters for reproducibility: Round 4 behaviors are appended so earlier modes consume randomness identically. */
export const BEHAVIORS: Behavior[] = ['chase', 'attack', 'defend', 'challenge', 'recover', 'wait', 'support', 'cover', 'safety', 'mark'];

const zeroScores = (): Record<Behavior, number> => ({ chase: 0, attack: 0, defend: 0, challenge: 0, recover: 0, wait: 0, support: 0, cover: 0, safety: 0, mark: 0 });

/** Round 4: the 3v3 slot defender stays between these distances from its own goal center. */
const SLOT_MIN_DEPTH = 70;
const SLOT_MAX_DEPTH = 170;
/** Round 4: the 3v3 marker stands this far short of the opponent it marks, on the goal side. */
const MARK_GAP = 45;
/** Round 4: the attacking safety never drops deeper than this far in front of its own goal line. */
const SAFETY_MIN_FROM_OWN_GOAL = 200;

/** Round 3: an AI carrier waits this long after gaining the puck before it will pass again (no instant ping-pong). */
const MIN_CARRY_BEFORE_PASS = 0.35;
/** Round 3: under pressure the carrier may pass (or shoot) sooner than that. */
const MIN_CARRY_PRESSURED = 0.12;
/** Round 3: passes shorter or longer than this are not considered. */
const PASS_MIN_DISTANCE = 70;
const PASS_MAX_DISTANCE = 520;
/** Round 3: the cover skater holds this much farther back than the pursuer's defensive gap. */
const COVER_EXTRA_DEPTH = 70;
/** Round 3: stay at least this far from the side boards when picking a support spot. */
const SUPPORT_BOARD_MARGIN = 45;

export interface SkaterAIOptions {
  /** Team coordinator (2v2). Omit for 1v1, which keeps the Round 2 logic exactly. */
  team?: TeamCoordinator;
  /** Which AI skill values to use. Defaults to `tuning.ai` (the Rival difficulty). */
  skill?: (t: Tuning) => Tuning['ai'];
}

/** Another skater as remembered by the AI. */
interface Seen {
  id: string;
  team: string;
  pos: Vec2;
  vel: Vec2;
}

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
  /** Round 3: every other skater (delayed like everything else). */
  others: Seen[];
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
  scores: Record<Behavior, number> = zeroScores();
  /** Round 3: current team role (2v2 only), for the debug overlay. */
  role: Role | null = null;
  /** Round 4: the spot this AI is currently heading for (debug overlay). */
  lastTarget: Vec2 | null = null;
  /** Round 3: last pass evaluation while carrying (for the debug overlay). */
  lastPass: { value: number; open: number; targetId: string } | null = null;
  /** Last shot evaluation while carrying (for the debug overlay). */
  lastShot: ShotEvaluation | null = null;
  private memory: Snapshot[] = [];
  private decisionTimer = 0;
  private recoverTimer = 0;
  private carryTime = 0;
  private hadPuck = false;
  /** True while the human drives this skater (the AI only watches). */
  private watching = false;
  /** True on the step a decision was made (pass choices are only made on decision ticks). */
  private decidedThisStep = false;
  /** This step's delayed view (for the pass decision). */
  private lastSeen: Snapshot | null = null;
  private rand: () => number;
  private readonly team?: TeamCoordinator;
  private readonly skill?: (t: Tuning) => Tuning['ai'];

  constructor(
    readonly skaterId: string,
    private readonly seed = 7,
    opts: SkaterAIOptions = {},
  ) {
    this.rand = seededRandom(seed);
    this.team = opts.team;
    this.skill = opts.skill;
  }

  /** The skill values this AI plays with. */
  private aiOf(state: Readonly<GameState>): Tuning['ai'] {
    return this.skill ? this.skill(state.tuning) : state.tuning.ai;
  }

  reset(): void {
    this.behavior = 'wait';
    this.memory = [];
    this.decisionTimer = 0;
    this.recoverTimer = 0;
    this.carryTime = 0;
    this.hadPuck = false;
    this.lastShot = null;
    this.lastPass = null;
    this.role = null;
    this.watching = false;
    this.team?.reset();
  }

  /** Restart the random sequence (new match), so a match with the same inputs replays exactly. */
  reseed(): void {
    this.rand = seededRandom(this.seed);
  }

  command(state: Readonly<GameState>, dt: number): PlayerCommand {
    const me = state.skaters.find((s) => s.id === this.skaterId);
    if (!me) return { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shoot: false };
    const opp = nearestOpponent(state, me);
    const ai = this.aiOf(state);

    if (this.watching) {
      // Handing back from the human: decide afresh right away, with no stale plan or timers.
      this.watching = false;
      this.behavior = 'wait';
      this.decisionTimer = 0;
      this.recoverTimer = 0;
    }
    const { seen, hasPuck, possessionChanged } = this.track(state, me, opp, ai, dt);
    this.lastSeen = seen;

    this.decisionTimer -= dt;
    this.decidedThisStep = false;
    if (this.decisionTimer <= 0 || possessionChanged) {
      if (this.team) this.decideTeam(state, me, seen, hasPuck, ai);
      else this.decide(state, me, opp, seen, hasPuck);
      this.decisionTimer = ai.decisionInterval;
      this.decidedThisStep = true;
    }
    return this.act(state, me, opp, seen, hasPuck);
  }

  /**
   * Round 3: the human is driving this skater. Keep perception and possession memory current
   * so the AI can take over smoothly later, but make no decisions and output nothing.
   */
  observe(state: Readonly<GameState>, dt: number): void {
    const me = state.skaters.find((s) => s.id === this.skaterId);
    if (!me) return;
    this.watching = true;
    this.track(state, me, nearestOpponent(state, me), this.aiOf(state), dt);
    this.behavior = 'wait';
    this.role = this.team ? this.team.roleOf(state, me.id) : null;
    this.lastShot = null;
    this.lastPass = null;
    this.lastTarget = null;
  }

  /** True while the human drives this skater. */
  get humanControlled(): boolean {
    return this.watching;
  }

  /** Perception and possession bookkeeping shared by command() and observe(). */
  private track(state: Readonly<GameState>, me: Skater, opp: Skater | null, ai: Tuning['ai'], dt: number): { seen: Snapshot; hasPuck: boolean; possessionChanged: boolean } {
    this.remember(state, opp, dt);
    const seen = this.perceive(ai.reactionTime, dt);

    // Own possession is felt instantly (it is on our own stick).
    const hasPuck = state.puck.carrierId === me.id;
    if (this.hadPuck && !hasPuck && state.puck.carrierId !== null) this.recoverTimer = RECOVER_SECONDS;
    const possessionChanged = hasPuck !== this.hadPuck;
    this.hadPuck = hasPuck;
    this.carryTime = hasPuck ? this.carryTime + dt : 0;
    this.recoverTimer = Math.max(0, this.recoverTimer - dt);
    return { seen, hasPuck, possessionChanged };
  }

  /** Human-readable state for the debug overlay. */
  debugLines(): string[] {
    const s = BEHAVIORS.filter((b) => this.scores[b] > 0)
      .map((b) => `${b} ${this.scores[b].toFixed(2)}`)
      .join('  ');
    const shot = this.lastShot ? `  shot q ${this.lastShot.quality.toFixed(2)}` : '';
    if (!this.team) return [`rival AI: ${this.behavior}${shot}`, `  ${s}`];
    const pass = this.lastPass ? `  pass ${this.lastPass.value.toFixed(2)} open ${this.lastPass.open.toFixed(2)}` : '';
    const who = this.watching ? 'YOU' : this.behavior;
    return [`${this.skaterId} [${this.role ?? '-'}] ${who}${shot}${pass}`, ...(this.watching ? [] : [`  ${s}`])];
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
      others: this.team
        ? state.skaters.filter((k) => k.id !== this.skaterId).map((k) => ({ id: k.id, team: k.team, pos: { ...k.pos }, vel: { ...k.vel } }))
        : [],
    });
    const keep = Math.ceil(MAX_REACTION / dt) + 2;
    if (this.memory.length > keep) this.memory.splice(0, this.memory.length - keep);
  }

  private perceive(delay: number, dt: number): Snapshot {
    const back = Math.round(Math.min(delay, MAX_REACTION) / dt);
    return this.memory[Math.max(0, this.memory.length - 1 - back)];
  }

  private decide(state: Readonly<GameState>, me: Skater, opp: Skater | null, seen: Snapshot, hasPuck: boolean): void {
    const ai = this.aiOf(state);
    const oppHas = opp !== null && seen.carrierId === opp.id;
    const dMe = distance(me.pos, seen.puckPos);
    const dOpp = seen.oppPos ? distance(seen.oppPos, seen.puckPos) : Infinity;

    const s = zeroScores();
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

    this.pick(s, ai);
  }

  /** Choose the best-scoring behavior with bounded noise and a commitment bonus. */
  private pick(s: Record<Behavior, number>, ai: Tuning['ai']): void {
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

  /**
   * Round 3 team decision. Same factors as 1v1, reshaped by the team role:
   *  - a teammate has the puck: support;
   *  - pursuer: chase / challenge / defend as in 1v1;
   *  - cover: hold the dangerous space between the puck and our goal; only chase a loose puck
   *    that is right on top of us.
   */
  private decideTeam(state: Readonly<GameState>, me: Skater, seen: Snapshot, hasPuck: boolean, ai: Tuning['ai']): void {
    const role = this.team!.roleOf(state, me.id);
    this.role = role;
    const teamOf = (id: string | null): string | null => (id === null ? null : (state.skaters.find((k) => k.id === id)?.team ?? null));
    const carrierTeam = teamOf(seen.carrierId);
    const s = zeroScores();
    if (hasPuck) {
      s.attack = 1;
      this.pick(s, ai);
      return;
    }
    const big = teamSize(state, me.team) >= 3;
    // Round 4 (3v3): our pass is in flight. The receiver goes to meet it; the others keep their
    // attacking shape instead of switching to defense while the puck is technically loose.
    const p = state.puck;
    const ourPassInFlight = big && p.carrierId === null && p.releaseKind === 'pass' && p.passTargetId !== null && teamOf(p.releaseBy) === me.team;
    if (ourPassInFlight) {
      if (p.passTargetId === me.id) s.chase = 1;
      else if (role === 'cover') s.safety = 1;
      else s.support = 1;
      this.pick(s, ai);
      return;
    }
    if (carrierTeam === me.team) {
      // Round 4 (3v3): the cover skater plays safety behind the play; everyone else supports.
      if (big && role === 'cover') s.safety = 1;
      else s.support = 1;
      this.pick(s, ai);
      return;
    }
    // Round 4 (3v3): on defense the support skater marks an opponent instead of joining the chase.
    const offPuck = role === 'cover' || (big && role === 'support');
    const markInstead = big && role === 'support';
    const dMe = distance(me.pos, seen.puckPos);
    let dOpp = Infinity;
    for (const o of seen.others) if (o.team !== me.team) dOpp = Math.min(dOpp, distance(o.pos, seen.puckPos));
    const carrier = seen.others.find((o) => o.id === seen.carrierId);

    if (seen.loose) {
      s.chase = 0.5 + 0.4 * clamp01((dOpp - dMe) / 200 + 0.5);
      s.defend = dMe > dOpp + 150 ? 0.75 : 0.35;
      if (offPuck) {
        s.chase = dMe < 70 ? 0.9 : s.chase * 0.25;
        s.defend = 0;
        if (markInstead) s.mark = 0.85;
        else s.cover = 0.85;
      }
    } else if (carrier) {
      const exposed = distance(me.pos, seen.puckPos) < distance(me.pos, carrier.pos);
      s.defend = 0.6;
      s.challenge = ai.aggression * (1 - clamp01(dMe / 220)) * 1.3 + (exposed ? 0.15 : 0);
      if (this.recoverTimer > 0) {
        s.recover = 0.75;
        s.challenge *= 0.3;
      }
      if (offPuck) {
        s.challenge *= 0.2;
        s.defend = 0;
        s.recover = 0;
        if (markInstead) s.mark = 0.85;
        else s.cover = 0.85;
      }
    } else {
      s.wait = 0.5; // puck covered or in a net
    }
    this.pick(s, ai);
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
        const route = teamSize(state, me.team) >= 3 ? routeAroundNets3(state, me, target) : this.team ? routeAroundNets(state, me, target) : target;
        cmd.move = steer(me, route, maxSpeed, false);
        cmd.aim = attack.center;
        this.lastShot = null;
        return cmd;
      }
      case 'support': {
        const carrier = state.skaters.find((k) => k.id === (state.puck.carrierId ?? (teamSize(state, me.team) >= 3 ? state.puck.passTargetId : null)));
        let target = carrier ? this.supportSpot(state, me, carrier.pos, attack, seen) : gapPoint(own, seen.puckPos);
        if (teamSize(state, me.team) >= 3) target = spaced(state, me, target);
        this.lastTarget = target;
        cmd.move = steer(me, target, maxSpeed, true);
        cmd.aim = carrier ? carrier.pos : seen.puckPos;
        this.lastShot = null;
        return cmd;
      }
      case 'cover': {
        const target = teamSize(state, me.team) >= 3 ? spaced(state, me, slotSpot(own, seen.puckPos)) : this.coverSpot(me, own, seen);
        this.lastTarget = target;
        cmd.move = steer(me, target, maxSpeed, true);
        cmd.aim = seen.puckPos;
        this.lastShot = null;
        return cmd;
      }
      case 'safety': {
        const carrier = state.skaters.find((k) => k.id === (state.puck.carrierId ?? state.puck.passTargetId));
        const target = spaced(state, me, safetySpot(state, carrier ? carrier.pos : seen.puckPos, attack, own));
        this.lastTarget = target;
        cmd.move = steer(me, target, maxSpeed, true);
        cmd.aim = carrier ? carrier.pos : seen.puckPos;
        this.lastShot = null;
        return cmd;
      }
      case 'mark': {
        const target = spaced(state, me, markSpot(me, own, seen));
        this.lastTarget = target;
        cmd.move = steer(me, target, maxSpeed, true);
        cmd.aim = seen.puckPos;
        this.lastShot = null;
        return cmd;
      }
      case 'challenge': {
        if (this.team) return this.challengeTeam(state, me, seen, cmd);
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
        const threat = behavior === 'wait' ? { x: seen.puckPos.x * 0.5, y: seen.puckPos.y * 0.5 } : this.team ? this.teamThreat(me, seen) : seen.carrierId && seen.oppPos ? seen.oppPos : seen.puckPos;
        cmd.move = steer(me, gapPoint(own, threat), maxSpeed, true);
        cmd.aim = threat;
        this.lastShot = null;
        return cmd;
      }
    }
  }

  /** Round 3: the opposing carrier as we remember them, or the puck. */
  private teamThreat(me: Skater, seen: Snapshot): Vec2 {
    const c = seen.others.find((o) => o.id === seen.carrierId);
    return c && c.team !== me.team ? c.pos : seen.puckPos;
  }

  /** Round 3 challenge: like 1v1, but against whichever opponent actually carries the puck. */
  private challengeTeam(state: Readonly<GameState>, me: Skater, seen: Snapshot, cmd: PlayerCommand): PlayerCommand {
    const seenCarrier = seen.others.find((o) => o.id === seen.carrierId);
    const leadVel = seenCarrier?.vel ?? { x: 0, y: 0 };
    const target = { x: seen.puckPos.x + leadVel.x * 0.15, y: seen.puckPos.y + leadVel.y * 0.15 };
    cmd.move = steer(me, teamSize(state, me.team) >= 3 ? routeAroundNets3(state, me, target) : target, state.tuning.skating.maxSpeed, false);
    cmd.aim = seen.puckPos;
    const carrier = state.skaters.find((k) => k.id === state.puck.carrierId && k.team !== me.team);
    const reach = state.tuning.contact.stealRange * 0.9;
    if (carrier && carrier.protectTimer <= 0 && me.stealCooldown <= 0 && distance(me.pos, target) <= reach) cmd.steal = true;
    this.lastShot = null;
    return cmd;
  }

  /**
   * Round 3 support spot: beside and a little behind the carrier (a trailer), on the open side,
   * away from the nearest opponent. Trailing gives a safe passing option and puts this skater
   * first back on defense after a missed shot.
   */
  private supportSpot(state: Readonly<GameState>, me: Skater, carrierPos: Vec2, attack: GoalGeometry, seen: Snapshot): Vec2 {
    const t = state.tuning.team;
    const fwdY = -attack.facing; // direction of attack along y
    const side = Math.abs(carrierPos.x) > 25 ? (carrierPos.x > 0 ? -1 : 1) : me.pos.x >= carrierPos.x ? 1 : -1;
    const halfW = state.rink.width / 2 - SUPPORT_BOARD_MARGIN;
    let x = Math.max(-halfW, Math.min(halfW, carrierPos.x + side * t.supportWidth));
    let y = carrierPos.y - fwdY * t.supportDepth;
    // Never deeper than the top of the crease area: stay in front of the net, not behind it.
    const deepest = attack.lineY + attack.facing * 120;
    if ((y - deepest) * fwdY > 0) y = deepest;
    // Step away from the nearest opponent so the lane stays open.
    for (const o of seen.others) {
      if (o.team === me.team) continue;
      const d = distance(o.pos, { x, y });
      if (d < 70 && d > 1e-6) {
        x += ((x - o.pos.x) / d) * (70 - d);
        y += ((y - o.pos.y) / d) * (70 - d);
      }
    }
    return { x: Math.max(-halfW, Math.min(halfW, x)), y };
  }

  /**
   * Round 3 cover spot: deeper than the pursuer's gap on the line from our goal to the puck,
   * shaded toward the most dangerous opponent without the puck to guard that passing lane.
   */
  private coverSpot(me: Skater, own: GoalGeometry, seen: Snapshot): Vec2 {
    const onPuck = gapPoint(own, seen.puckPos, DEFENSE_GAP + COVER_EXTRA_DEPTH);
    let mark: Seen | null = null;
    let markD = Infinity;
    for (const o of seen.others) {
      if (o.team === me.team || o.id === seen.carrierId) continue;
      const d = distance(o.pos, own.center);
      if (d < markD) {
        mark = o;
        markD = d;
      }
    }
    if (!mark) return onPuck;
    const onMark = gapPoint(own, mark.pos, 60);
    return { x: onPuck.x * 0.6 + onMark.x * 0.4, y: onPuck.y * 0.6 + onMark.y * 0.4 };
  }

  /**
   * Round 3: should the carrier pass? On decision ticks (every step under pressure), never right after gaining the puck,
   * and only through a lane that looks open on the (delayed) view of the opponents.
   */
  private considerPass(state: Readonly<GameState>, me: Skater, goal: GoalGeometry, myShot: number, pressured: boolean, ai: Tuning['ai']): { to: string; lead: Vec2 } | null {
    if (!this.team || this.carryTime < (pressured ? MIN_CARRY_PRESSURED : MIN_CARRY_BEFORE_PASS)) return null;
    if (!this.decidedThisStep && !pressured) return null; // unpressured: think on decision ticks only
    const seen = this.lastSeen;
    if (!seen) return null;
    const opponents = seen.others.filter((o) => o.team !== me.team);
    const goalie = state.goalies.find((g) => state.goals[g.goalIndex] === goal);
    let best: { to: string; lead: Vec2; value: number; open: number } | null = null;
    for (const mate of state.skaters) {
      if (mate.team !== me.team || mate.id === me.id) continue;
      const ev = evaluatePass(state, state.puck.pos, mate, opponents, goal, goalie ? goalie.pos : goal.center);
      if (!best || ev.value > best.value) best = { to: mate.id, lead: ev.lead, value: ev.value, open: ev.open };
    }
    if (!best) return null;
    const p = state.tuning.passing;
    const value = best.value + p.aiPassBias + (pressured ? 0.25 : 0) + (this.carryTime > 2.5 ? 0.15 : 0);
    this.lastPass = { value, open: best.open, targetId: best.to };
    const keep = myShot + (pressured ? 0 : 0.4);
    const noise = (this.rand() * 2 - 1) * ai.decisionNoise;
    return best.open >= 0.5 && value + noise > keep + 0.05 ? { to: best.to, lead: best.lead } : null;
  }

  /** Carry toward a shooting spot, avoid the defender, and shoot when the chance is good enough. */
  private attack(state: Readonly<GameState>, me: Skater, opp: Skater | null, goal: GoalGeometry, cmd: PlayerCommand): PlayerCommand {
    const ai = this.aiOf(state);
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
    // Round 4 (3v3): a carrier behind a net goes around it instead of pressing into the back of it.
    cmd.move = steer(me, this.team && teamSize(state, me.team) >= 3 ? routeAroundNets3(state, me, spot) : spot, state.tuning.skating.maxSpeed, false);

    // Round 3: a good pass beats carrying or a poor shot.
    if (this.team && (shot.quality < ai.shootThreshold || pressure)) {
      const pass = this.considerPass(state, me, goal, shot.quality, pressure, ai);
      if (pass) {
        cmd.aim = pass.lead;
        cmd.pass = true;
        cmd.passTo = pass.to;
        return cmd;
      }
    }

    // Aim (and so the stick and puck) at the chosen target, with bounded error on the shot itself.
    cmd.aim = shot.target;
    const desperate = this.carryTime > 5 && shot.quality > 0.06;
    // In 2v2 a fresh, pressured carrier takes a moment to look for a pass before snapping a shot.
    const pressured = pressure && shot.quality > 0.18 && (!this.team || this.carryTime >= MIN_CARRY_PRESSURED);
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

/** Defensive spot: on the line from our goal to the threat, `gap` (default `DEFENSE_GAP`) short of the threat. */
export function gapPoint(own: GoalGeometry, threat: Vec2, gap = DEFENSE_GAP): Vec2 {
  const dx = threat.x - own.center.x;
  const dy = threat.y - own.center.y;
  const d = Math.hypot(dx, dy) || 1;
  const depth = Math.max(MIN_DEFENSE_DEPTH, d - gap);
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

/** A skater as seen by the pass evaluator. */
interface LaneObstacle {
  pos: Vec2;
}

/**
 * Round 3: rate a pass from `from` to `mate`.
 *  - open (0 to 1): can any opponent (or goalie) reach the pass path before the puck does?
 *    For each opponent, the distance from the path is compared with how far they can skate in
 *    the time the puck takes to get level with them, plus `passing.aiLaneClearance`.
 *  - value: open x distance factor x how good a shot the receiver would have.
 */
export function evaluatePass(
  state: Readonly<GameState>,
  from: Vec2,
  mate: Skater,
  opponents: LaneObstacle[],
  goal: GoalGeometry,
  goaliePos: Vec2,
): { open: number; value: number; lead: Vec2; mateShot: number } {
  const t = state.tuning;
  const lead = passLeadPoint(from, mate, t.passing.passSpeed, t.passing.maxLeadTime);
  const dx = lead.x - from.x;
  const dy = lead.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < PASS_MIN_DISTANCE || len > PASS_MAX_DISTANCE) return { open: 0, value: 0, lead, mateShot: 0 };
  const ux = dx / len;
  const uy = dy / len;
  const clearance = Math.max(1, t.passing.aiLaneClearance);
  let open = 1;
  const check = (pos: Vec2, speed: number, body: number): void => {
    const rx = pos.x - from.x;
    const ry = pos.y - from.y;
    const along = Math.max(0, Math.min(len, rx * ux + ry * uy));
    const px = from.x + ux * along;
    const py = from.y + uy * along;
    const off = Math.hypot(pos.x - px, pos.y - py);
    const reach = body + speed * (along / t.passing.passSpeed) * 0.85;
    open = Math.min(open, clamp01((off - reach) / clearance));
  };
  for (const o of opponents) check(o.pos, t.skating.maxSpeed, t.possession.pickupRadius);
  check(goaliePos, 0, t.goalie.radius + 6);
  const distF = clamp01(1 - Math.max(0, len - 300) / 250);
  const mateShot = evaluateShot(lead, goal, goaliePos, t.goalie.radius, t.ai.maxShotDistance, state.rink.goal.postRadius).quality;
  return { open, value: open * distF * (0.3 + 0.7 * mateShot), lead, mateShot };
}

/**
 * Round 3: a puck behind a net cannot be reached by skating straight at it (the net and the
 * goal-mouth barrier are in the way). Head for the side of the net first, then go in behind.
 */
export function routeAroundNets(state: Readonly<GameState>, me: Skater, target: Vec2): Vec2 {
  for (const g of state.goals) {
    const behind = (p: Vec2): boolean => (p.y - g.lineY) * g.facing < 0;
    if (!behind(target) || behind(me.pos)) continue;
    const half = state.rink.goal.width / 2;
    if (Math.abs(target.x) > half + 25 && Math.abs(me.pos.x) > half + 10) continue; // clear path down the side
    const side = Math.abs(me.pos.x) > 6 ? Math.sign(me.pos.x) : target.x >= 0 ? 1 : -1;
    return { x: side * (half + me.radius + 24), y: g.lineY - g.facing * 6 };
  }
  return target;
}

/** Round 4: number of skaters on a team. */
function teamSize(state: Readonly<GameState>, team: string): number {
  let n = 0;
  for (const k of state.skaters) if (k.team === team) n++;
  return n;
}

/**
 * Round 4 (3v3) slot defender: on the line from our goal toward the puck, close to the net
 * (between SLOT_MIN_DEPTH and SLOT_MAX_DEPTH out), so it guards the most dangerous space.
 */
export function slotSpot(own: GoalGeometry, puck: Vec2): Vec2 {
  const dx = puck.x - own.center.x;
  const dy = puck.y - own.center.y;
  const d = Math.hypot(dx, dy) || 1;
  const depth = Math.max(SLOT_MIN_DEPTH, Math.min(SLOT_MAX_DEPTH, d * 0.35));
  return { x: own.center.x + (dx / d) * depth, y: own.center.y + (dy / d) * depth };
}

/**
 * Round 4 (3v3) marker: goal-side of the most dangerous opponent without the puck (the one
 * nearest our goal). Falls back to the slot if there is nobody to mark.
 */
function markSpot(me: Skater, own: GoalGeometry, seen: Snapshot): Vec2 {
  let mark: Seen | null = null;
  let markD = Infinity;
  for (const o of seen.others) {
    if (o.team === me.team || o.id === seen.carrierId) continue;
    const d = distance(o.pos, own.center);
    if (d < markD) {
      mark = o;
      markD = d;
    }
  }
  return mark ? gapPoint(own, mark.pos, MARK_GAP) : slotSpot(own, seen.puckPos);
}

/**
 * Round 4 (3v3) attacking safety: central and `team.coverDepth` behind the carrier, never past
 * the attacking blue line and never deeper than SAFETY_MIN_FROM_OWN_GOAL in front of our own goal.
 * It is the outlet of last resort and the first one back after a turnover.
 */
export function safetySpot(state: Readonly<GameState>, carrierPos: Vec2, attack: GoalGeometry, own: GoalGeometry): Vec2 {
  const fwdY = -attack.facing; // direction of attack along y
  const blue = state.rink.blueLineOffset;
  let y = carrierPos.y - fwdY * state.tuning.team.coverDepth;
  if (y * fwdY > blue) y = fwdY * blue; // not past the attacking blue line
  const deepest = own.lineY + own.facing * SAFETY_MIN_FROM_OWN_GOAL;
  if ((y - deepest) * fwdY < 0) y = deepest;
  return { x: carrierPos.x * 0.25, y };
}

/**
 * Round 4 (3v3): nudge a target away from teammates (actual positions) so no two AI skaters
 * stand within `team.minSpacing` of each other, and keep it inside the rink.
 */
export function spaced(state: Readonly<GameState>, me: Skater, target: Vec2): Vec2 {
  const min = state.tuning.team.minSpacing;
  let { x, y } = target;
  for (const k of state.skaters) {
    if (k.team !== me.team || k.id === me.id) continue;
    const dx = x - k.pos.x;
    const dy = y - k.pos.y;
    const d = Math.hypot(dx, dy);
    if (d >= min) continue;
    if (d < 1e-6) {
      x += min;
      continue;
    }
    x = k.pos.x + (dx / d) * min;
    y = k.pos.y + (dy / d) * min;
  }
  const halfW = state.rink.width / 2 - SUPPORT_BOARD_MARGIN;
  const halfH = state.rink.height / 2 - SUPPORT_BOARD_MARGIN;
  return { x: Math.max(-halfW, Math.min(halfW, x)), y: Math.max(-halfH, Math.min(halfH, y)) };
}

/**
 * Round 4 (3v3) net routing, both directions. Skating straight between the front of a net and
 * the space behind it runs into the net, so go via two corner waypoints on one side:
 *   W1 beside the post, just in front of the goal line;  W2 beside the back corner, behind the net.
 * Going in (target behind, me in front): W1, then W2 if the target is behind the net itself, then the target.
 * Coming out (me behind, target in front): W2 if I am behind the net itself, then W1, then the target.
 * The side is the one the behind-the-line point is on (or my side if it is dead centre).
 * Found by the 3v3 soak: a puck behind the net produced a stall and a steal ping-pong between two
 * mice pinned against the end boards. Two-skater teams keep the Round 3 routing unchanged.
 */
export function routeAroundNets3(state: Readonly<GameState>, me: Skater, target: Vec2): Vec2 {
  const half = state.rink.goal.width / 2;
  const clearX = half + me.radius + 12;
  for (const g of state.goals) {
    const behind = (p: Vec2): boolean => (p.y - g.lineY) * g.facing < 0;
    const tb = behind(target);
    const mb = behind(me.pos);
    if (tb === mb) continue;
    const p = tb ? target : me.pos;
    const other = tb ? me.pos : target;
    const side = Math.abs(p.x) > half ? Math.sign(p.x) : Math.abs(other.x) > 6 ? Math.sign(other.x) : 1;
    const w1 = { x: side * clearX, y: g.lineY + g.facing * 12 };
    const w2 = { x: side * clearX, y: g.backY - g.facing * (me.radius + 8) };
    const meWide = me.pos.x * side >= clearX - 6;
    if (tb) {
      if (!meWide) return w1;
      return Math.abs(target.x) < clearX ? w2 : target;
    }
    // Coming out from behind the line.
    if (!meWide && Math.abs(me.pos.x) < clearX) return w2;
    return w1;
  }
  return target;
}
