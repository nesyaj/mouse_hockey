import { OPPONENT_DIFFICULTY, applyOpponentDifficulty, type Difficulty } from '../src/config/tuning';
import type { PlayerCommand } from '../src/core/commands';
import type { GameEvent, SimEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, createGameState, HOME_TEAM, type GameState } from '../src/core/state';
import { distance } from '../src/core/vec2';
import type { Skater } from '../src/entities/skater';
import { Match } from '../src/modes/match';
import { carryPuck } from '../src/physics/possession';
import { DT, freshTuning } from './helpers';

export function teamState(): GameState {
  return createGameState(freshTuning(), undefined, 'team2');
}

export const sk = (s: GameState, id: string): Skater => s.skaters.find((k) => k.id === id)!;

/** Give `skater` the puck at `pos`, stick pointed at `target`, standing still. */
export function give(state: GameState, skater: Skater, pos = skater.pos, target = { x: pos.x, y: pos.y - 100 }): void {
  skater.pos = { ...pos };
  skater.prevPos = { ...pos };
  skater.vel = { x: 0, y: 0 };
  skater.aim = { ...target };
  skater.stickAngle = Math.atan2(target.y - pos.y, target.x - pos.x);
  state.puck.carrierId = skater.id;
  state.puck.lastCarrierId = skater.id;
  state.puck.lastCarrierTeam = skater.team;
  carryPuck(state.puck, skater, state.tuning.possession.carryDistance, state.rink, state.goals.flatMap((g) => g.colliders));
  state.puck.prevPos = { ...state.puck.pos };
}

export function place(skater: Skater, pos: { x: number; y: number }): void {
  skater.pos = { ...pos };
  skater.prevPos = { ...pos };
  skater.vel = { x: 0, y: 0 };
}

/** Freeze both goalies where they stand. */
export function freezeGoalies(state: GameState): void {
  state.tuning.goalie.speed = 0;
  state.tuning.goalie.acceleration = 0;
}

/** Step with fixed per-skater commands; edge-triggered inputs fire on the first step only. */
export function runTeam(state: GameState, seconds: number, cmds: Record<string, Partial<PlayerCommand>> = {}): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const c: Record<string, PlayerCommand> = {};
    for (const s of state.skaters) {
      const p = cmds[s.id] ?? {};
      c[s.id] = {
        move: p.move ?? { x: 0, y: 0 },
        aim: p.aim ?? s.aim,
        shoot: i === 0 ? (p.shoot ?? false) : false,
        steal: i === 0 ? (p.steal ?? false) : false,
        pass: i === 0 ? (p.pass ?? false) : false,
        passTo: p.passTo,
      };
    }
    events.push(...step(state, c, DT));
  }
  return events;
}

export interface SoakReport {
  seed: number;
  rival: string;
  seconds: number;
  goals: { home: number; away: number };
  shots: number;
  passes: number;
  completions: number;
  interceptions: number;
  steals: number;
  turnovers: number;
  matchesCompleted: number;
  /** Mean distance between teammates (both teams). */
  meanMateSpacing: number;
  /** Share of live time both skaters of one team were within 60 u of the puck. */
  swarmShare: number;
  /** Share of live time some team had two pursuers (should be ~0). */
  doublePursuitShare: number;
  /** Missed shot followed within 4 s by an opposing shot with no defender between the puck and the net. */
  breakaways: number;
  /** Longest stretch (s) with no possession change and a slow puck. */
  longestStall: number;
  invalid: number;
  maxOverlap: number;
  /** Round 4: share of live time two teammates stood within 60 u of each other (per team, averaged). */
  crowdShare?: number;
  /** Round 4: share of live time a team's role set was not one primary plus distinct off-puck roles. */
  roleDuplicationShare?: number;
  /** Round 4: possession changes between teams, per live minute. */
  possessionChangesPerMin?: number;
}

/**
 * Headless 2v2: all four skaters AI-controlled (nobody human), full match rules, restarting
 * matches as they end. Returns tuning evidence, not a verdict on fun.
 */
export function soak2v2(seed: number, seconds: number, rival: Difficulty = 'normal'): SoakReport {
  return soakTeam('team2', seed, seconds, rival);
}

/** Round 4: the same headless soak for 2v2 or 3v3. */
export function soakTeam(layout: 'team2' | 'team3', seed: number, seconds: number, rival: Difficulty = 'normal'): SoakReport {
  const state = createGameState(freshTuning(), undefined, layout);
  applyOpponentDifficulty(state.tuning, rival);
  const m = new Match(seed, { layout });
  m.start(state);
  const r: SoakReport = {
    seed, rival, seconds, goals: { home: 0, away: 0 }, shots: 0, passes: 0, completions: 0, interceptions: 0, steals: 0, turnovers: 0,
    matchesCompleted: 0, meanMateSpacing: 0, swarmShare: 0, doublePursuitShare: 0, breakaways: 0, longestStall: 0, invalid: 0, maxOverlap: 0,
  };
  let live = 0;
  let spacingSum = 0;
  let swarm = 0;
  let doublePursuit = 0;
  let stall = 0;
  let lastCarrierTeam: string | null = null;
  let crowd = 0;
  let roleDup = 0;
  const pendingMiss: { team: string; t: number }[] = [];
  const teamOf = (id: string) => sk(state, id)?.team;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const cmds: Record<string, PlayerCommand> = {};
    for (const c of m.controllers()) cmds[c.skaterId] = m.filterCommand(c.command(state, DT), c.skaterId);
    const sim = step(state, cmds, DT);
    const modeEv = m.afterStep(state, sim, DT);
    const all: GameEvent[] = [...sim, ...modeEv];
    for (const e of all) {
      if (e.type === 'release') {
        if (e.kind === 'pass') r.passes++;
        else {
          r.shots++;
          pendingMiss.push({ team: teamOf(e.skaterId) ?? '', t: state.time });
        }
      } else if (e.type === 'passComplete') r.completions++;
      else if (e.type === 'interception') r.interceptions++;
      else if (e.type === 'steal') r.steals++;
      else if (e.type === 'matchGoal') {
        if (e.team === HOME_TEAM) r.goals.home++;
        else r.goals.away++;
        pendingMiss.length = 0;
      } else if (e.type === 'matchEnd') {
        r.matchesCompleted++;
      }
    }
    if (m.phase === 'over') {
      m.start(state);
      continue;
    }
    // Turnovers and stalls.
    const carrier = state.puck.carrierId;
    if (carrier) {
      const t = teamOf(carrier) ?? null;
      if (lastCarrierTeam !== null && t !== lastCarrierTeam) {
        r.turnovers++;
        stall = 0;
      }
      lastCarrierTeam = t;
    }
    if (m.phase !== 'live') continue;
    live += DT;
    const speed = Math.hypot(state.puck.vel.x, state.puck.vel.y);
    stall = speed < 60 && !state.puck.covered ? stall + DT : 0;
    r.longestStall = Math.max(r.longestStall, stall);
    // Breakaways: a shot by team X, then within 4 s a shot by the other team with no X defender between.
    for (const e of sim) {
      if (e.type !== 'release' || e.kind !== 'shot') continue;
      const shooterTeam = teamOf(e.skaterId);
      const miss = pendingMiss.find((p) => p.team !== shooterTeam && state.time - p.t < 4);
      if (miss) {
        const goal = state.goals.find((g) => g.team !== shooterTeam)!;
        const defenders = state.skaters.filter((k) => k.team !== shooterTeam);
        const between = defenders.some((d) => (d.pos.y - goal.lineY) * goal.facing < (e.pos.y - goal.lineY) * goal.facing);
        if (!between) r.breakaways++;
        pendingMiss.splice(pendingMiss.indexOf(miss), 1);
      }
    }
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      const mates = state.skaters.filter((k) => k.team === team);
      let pairSum = 0;
      let pairs = 0;
      let crowded = false;
      for (let a = 0; a < mates.length; a++)
        for (let b = a + 1; b < mates.length; b++) {
          const d = distance(mates[a].pos, mates[b].pos);
          pairSum += d;
          pairs++;
          if (d < 60) crowded = true;
        }
      spacingSum += pairSum / pairs / 2;
      if (crowded) crowd += DT / 2;
      if (mates.filter((k) => distance(k.pos, state.puck.pos) < 60).length >= 2) swarm += DT / 2;
      const ais = m.ais.filter((a) => mates.some((k) => k.id === a.skaterId));
      if (ais.filter((a) => a.behavior === 'chase' || a.behavior === 'challenge').length > 1) doublePursuit += DT / 2;
      const roles = ais.map((a) => a.role);
      const primary = roles.filter((r) => r === 'carrier' || r === 'pursuer').length;
      const off = roles.filter((r) => r !== 'carrier' && r !== 'pursuer');
      const distinctOff = mates.length < 3 || new Set(off).size === off.length;
      if (roles.every((r) => r !== null) && (primary !== 1 || !distinctOff)) roleDup += DT / 2;
    }
    for (const a of state.skaters) {
      if (!Number.isFinite(a.pos.x + a.pos.y + a.vel.x + a.vel.y)) r.invalid++;
      for (const b of state.skaters) {
        if (a.id >= b.id) continue;
        r.maxOverlap = Math.max(r.maxOverlap, a.radius + b.radius - distance(a.pos, b.pos));
      }
    }
  }
  r.meanMateSpacing = spacingSum / Math.max(1e-9, live * 120);
  r.swarmShare = swarm / Math.max(1e-9, live);
  r.doublePursuitShare = doublePursuit / Math.max(1e-9, live);
  r.crowdShare = crowd / Math.max(1e-9, live);
  r.roleDuplicationShare = roleDup / Math.max(1e-9, live);
  r.possessionChangesPerMin = r.turnovers / Math.max(1e-9, live / 60);
  return r;
}

void OPPONENT_DIFFICULTY;
