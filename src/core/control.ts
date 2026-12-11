import type { Controller, PlayerCommand } from './commands';
import type { GameEvent, ModeEvent } from './events';
import { step } from './simulation';
import { HUMAN_TEAM, type GameState } from './state';
import type { GameMode } from '../modes/mode';

/**
 * Human control routing (Round 3).
 *
 * Exactly one skater is human-controlled at a time: `state.controlledId`. Control ownership is
 * separate from entity identity, and the simulation never reads it.
 *
 * Approved switching rules:
 *  - A friendly skater gains possession -> the human controls that skater (next step).
 *  - Pass or shot in flight -> control stays put until a friendly skater actually has the puck.
 *  - Opponent has the puck, or it is loose -> selection is stable; Q switches to the next friendly skater.
 *  - Friendly possession and Q pressed -> ignored (the human always controls the carrier).
 *  - Goal / restart / mode change -> the layout's reset picks the friendly carrier, else the starting skater.
 */

/** A human's input for one step: the skater command plus the team-level switch request. */
export interface HumanInput {
  cmd: PlayerCommand;
  /** True on the step Q was pressed (edge-triggered). */
  switchPressed: boolean;
}

/** Friendly skaters the human may control, in roster order. Never goalies or rivals. */
export function controllableSkaters(state: Readonly<GameState>): string[] {
  return state.skaters.filter((s) => s.team === HUMAN_TEAM).map((s) => s.id);
}

/**
 * Apply the switching rules before this step's commands are built.
 * Returns a `controlSwitch` event if control moved, else null.
 */
export function updateControl(state: GameState, switchPressed: boolean): ModeEvent | null {
  const ids = controllableSkaters(state);
  if (ids.length === 0) return null;
  const from = ids.includes(state.controlledId) ? state.controlledId : ids[0];
  state.controlledId = from;

  const carrier = state.puck.carrierId;
  const friendlyCarrier = carrier !== null && ids.includes(carrier) ? carrier : null;
  if (friendlyCarrier !== null) {
    if (friendlyCarrier === from) return null;
    state.controlledId = friendlyCarrier;
    return { type: 'controlSwitch', from, to: friendlyCarrier, reason: 'possession' };
  }
  if (switchPressed && ids.length > 1) {
    const to = ids[(ids.indexOf(from) + 1) % ids.length];
    state.controlledId = to;
    return { type: 'controlSwitch', from, to, reason: 'manual' };
  }
  return null;
}

/** AI controllers that can also just watch (keep perception fresh) while the human drives their skater. */
export interface ObservingController extends Controller {
  observe?(state: Readonly<GameState>, dt: number): void;
}

/**
 * One full game step, exactly as the browser runs it:
 *  1. switching rules, 2. one command per skater (human for the controlled skater, AI for the rest,
 *  both filtered identically by the mode), 3. simulation, 4. mode rules.
 *
 * On a switch, this step's queued shoot / pass / steal edges are dropped so nothing meant for one
 * skater fires from another. Position, velocity, and cooldowns live on the skater and carry over.
 */
export function runStep(state: GameState, mode: GameMode, human: HumanInput, dt: number): GameEvent[] {
  const out: GameEvent[] = [];
  const sw = updateControl(state, human.switchPressed);
  let hc = human.cmd;
  if (sw) {
    out.push(sw);
    hc = { ...hc, shoot: false, pass: false, steal: false };
  }
  const commands: Record<string, PlayerCommand> = { [state.controlledId]: mode.filterCommand(hc, state.controlledId) };
  for (const c of (mode.controllers?.() ?? []) as ObservingController[]) {
    if (c.skaterId === state.controlledId) {
      c.observe?.(state, dt);
      continue;
    }
    commands[c.skaterId] = mode.filterCommand(c.command(state, dt), c.skaterId);
  }
  const sim = step(state, commands, dt);
  out.push(...sim, ...mode.afterStep(state, sim, dt));
  return out;
}
