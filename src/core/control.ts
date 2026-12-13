import type { Controller, PlayerCommand } from './commands';
import type { GameEvent, ModeEvent } from './events';
import { step } from './simulation';
import { HUMAN_TEAM, type GameState } from './state';
import { directionalPassTarget, humanAimDirection } from '../physics/passing';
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
  /**
   * Round 4: true on the step E was pressed (edge-triggered). Resolved at the step from the
   * controlled skater's possession: carrying = directional pass, not carrying = tail-hook steal.
   * Optional so older callers (and tests) keep working.
   */
  action?: boolean;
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
  let action = human.action ?? false;
  if (sw) {
    out.push(sw);
    hc = { ...hc, shoot: false, pass: false, steal: false };
    action = false; // never let a queued press fire from a different skater
  }
  if (action) {
    const resolved = resolveAction(state, hc);
    hc = resolved.cmd;
    if (resolved.event) out.push(resolved.event);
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

/**
 * Round 4 context-sensitive E for the controlled skater, decided at the step (approved):
 *  - carrying the puck: a pass to the closest teammate inside the aim cone, or nothing if no one
 *    qualifies (reported as `passNoTarget`); never a steal;
 *  - not carrying: a tail-hook steal request (the existing spin, reach, protection, and cooldown),
 *    except in the single-skater modes, where E does nothing (no one to steal from);
 *  - shoot on the same step wins over the pass (the simulation already gives shots precedence).
 * One E press produces at most one action.
 */
export function resolveAction(state: Readonly<GameState>, cmd: PlayerCommand): { cmd: PlayerCommand; event: ModeEvent | null } {
  const me = state.skaters.find((s) => s.id === state.controlledId);
  if (!me) return { cmd, event: null };
  if (state.puck.carrierId === me.id) {
    if (cmd.shoot) return { cmd, event: null };
    const p = state.tuning.passing;
    const target = directionalPassTarget(state.skaters, me, humanAimDirection(me, cmd.aim), p.aimConeDegrees, p.maxRange);
    if (!target) return { cmd: { ...cmd, pass: false }, event: hasTeammate(state, me.team) ? { type: 'passNoTarget', skaterId: me.id } : null };
    return { cmd: { ...cmd, pass: true, passTo: target.id }, event: null };
  }
  if (state.layout === 'single') return { cmd, event: null };
  return { cmd: { ...cmd, steal: true }, event: null };
}

function hasTeammate(state: Readonly<GameState>, team: string): boolean {
  return state.skaters.filter((s) => s.team === team).length > 1;
}
