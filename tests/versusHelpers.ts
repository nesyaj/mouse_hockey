import type { PlayerCommand } from '../src/core/commands';
import type { SimEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { createGameState, PLAYER_ID, RIVAL_ID, type GameState } from '../src/core/state';
import type { Vec2 } from '../src/core/vec2';
import type { Skater } from '../src/entities/skater';
import { carryPuck } from '../src/physics/possession';
import { DT, freshTuning } from './helpers';

export function versusState(): GameState {
  return createGameState(freshTuning(), undefined, 'versus');
}

export const playerOf = (s: GameState): Skater => s.skaters.find((k) => k.id === PLAYER_ID)!;
export const rivalOf = (s: GameState): Skater => s.skaters.find((k) => k.id === RIVAL_ID)!;

export const idle = (aim: Vec2 = { x: 0, y: 0 }): PlayerCommand => ({ move: { x: 0, y: 0 }, aim, shoot: false });

/** Run with fixed per-skater commands. Edge-triggered inputs (shoot, steal) fire on the first step only. */
export function runVersus(state: GameState, seconds: number, cmds: Record<string, Partial<PlayerCommand>> = {}): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const c: Record<string, PlayerCommand> = {};
    for (const s of state.skaters) {
      const p = cmds[s.id] ?? {};
      c[s.id] = { move: p.move ?? { x: 0, y: 0 }, aim: p.aim ?? s.aim, shoot: i === 0 ? (p.shoot ?? false) : false, steal: i === 0 ? (p.steal ?? false) : false };
    }
    events.push(...step(state, c, DT));
  }
  return events;
}

/** Give `skater` the puck at `pos`, stick pointed toward `target`, standing still. */
export function holdPuck(state: GameState, skater: Skater, pos: Vec2, target: Vec2): void {
  skater.pos = { ...pos };
  skater.prevPos = { ...pos };
  skater.vel = { x: 0, y: 0 };
  skater.aim = { ...target };
  skater.stickAngle = Math.atan2(target.y - pos.y, target.x - pos.x);
  state.puck.carrierId = skater.id;
  state.puck.lastCarrierId = skater.id;
  state.puck.lastCarrierTeam = skater.team;
  carryPuck(state.puck, skater, state.tuning.possession.carryDistance, state.rink, state.goals.flatMap((g) => g.colliders));
}

/** Move a skater out of the way (far corner, not moving). */
export function park(skater: Skater, pos: Vec2 = { x: -250, y: 0 }): void {
  skater.pos = { ...pos };
  skater.prevPos = { ...pos };
  skater.vel = { x: 0, y: 0 };
}

/** Freeze both goalies (speed 0) so shots are judged on aim alone. */
export function freezeGoalies(state: GameState): void {
  state.tuning.goalie.speed = 0;
  state.tuning.goalie.acceleration = 0;
}
