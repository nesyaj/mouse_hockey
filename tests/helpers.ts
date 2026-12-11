import { DEFAULT_RINK } from '../src/config/rink';
import { DEFAULT_TUNING, cloneTuning, type Tuning } from '../src/config/tuning';
import type { PlayerCommand } from '../src/core/commands';
import { step } from '../src/core/simulation';
import { createGameState, PLAYER_ID, type GameState } from '../src/core/state';
import type { ModeEvent, SimEvent } from '../src/core/events';
import type { Vec2 } from '../src/core/vec2';
import type { GameMode } from '../src/modes/mode';
import { carryPuck } from '../src/physics/possession';

export const DT = 1 / 120;
export const rink = DEFAULT_RINK;

export function freshTuning(): Tuning {
  return cloneTuning(DEFAULT_TUNING);
}

export function freshState(): GameState {
  return createGameState(freshTuning());
}

/** Run the full simulation for `seconds` with a constant command. Shoot (if set) fires on the first step only. */
export function run(state: GameState, seconds: number, cmd: Partial<PlayerCommand> = {}): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const c: PlayerCommand = {
      move: cmd.move ?? { x: 0, y: 0 },
      aim: cmd.aim ?? { x: 0, y: -600 },
      shoot: i === 0 ? (cmd.shoot ?? false) : false,
    };
    events.push(...step(state, { [PLAYER_ID]: c }, DT));
  }
  return events;
}

/** Run the simulation plus a game mode, the same way main.ts does. */
export function runMode(state: GameState, mode: GameMode, seconds: number, cmd: Partial<PlayerCommand> = {}): { sim: SimEvent[]; mode: ModeEvent[] } {
  const sim: SimEvent[] = [];
  const modeEvents: ModeEvent[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const raw: PlayerCommand = {
      move: cmd.move ?? { x: 0, y: 0 },
      aim: cmd.aim ?? { x: 0, y: -600 },
      shoot: i === 0 ? (cmd.shoot ?? false) : false,
    };
    const ev = step(state, { [PLAYER_ID]: mode.filterCommand(raw) }, DT);
    sim.push(...ev);
    modeEvents.push(...mode.afterStep(state, ev, DT));
  }
  return { sim, mode: modeEvents };
}

/** Put the puck on the player's stick at `pos`, pointed at `target`, standing still. */
export function holdPuckAt(state: GameState, pos: Vec2, target: Vec2): void {
  const s = state.skaters[0];
  s.pos = { ...pos };
  s.prevPos = { ...pos };
  s.vel = { x: 0, y: 0 };
  s.aim = { ...target };
  s.stickAngle = Math.atan2(target.y - pos.y, target.x - pos.x);
  state.puck.carrierId = s.id;
  carryPuck(state.puck, s, state.tuning.possession.carryDistance, state.rink, state.goal.colliders);
}

/** Hold the puck at `pos`, then shoot at `target` and let the play run for `seconds`. */
export function shootAt(state: GameState, pos: Vec2, target: Vec2, seconds = 1.5): SimEvent[] {
  holdPuckAt(state, pos, target);
  return run(state, seconds, { aim: target, shoot: true });
}

/** Park the goalie still at the left post so the right side of the net is open. */
export function parkGoalieLeft(state: GameState): void {
  const g = state.tuning.goalie;
  g.speed = 0;
  g.acceleration = 0;
  state.goalie.pos = { x: -g.zoneHalfWidth, y: state.goal.lineY + g.radius * 0.5 };
  state.goalie.aimPoint = { ...state.goalie.pos };
}

export const speedOf = (v: Vec2): number => Math.hypot(v.x, v.y);
export const count = (events: { type: string }[], type: string): number => events.filter((e) => e.type === type).length;
