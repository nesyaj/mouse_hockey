import type { GameState } from './state';
import type { Vec2 } from './vec2';

/**
 * What a controller (human input, AI, or network later) asks a skater to do
 * for one simulation step. The simulation only ever sees commands, never raw input.
 */
export interface PlayerCommand {
  /** Desired skating direction. Any length; the simulation normalizes it. */
  move: Vec2;
  /** Aim target in world coordinates. */
  aim: Vec2;
  /** True on the step a shot is requested (edge-triggered, not held). */
  shoot: boolean;
  /** True on the step a tail-hook spin is requested (edge-triggered). Optional; defaults to false. */
  steal?: boolean;
  /**
   * True on the step a pass is requested (edge-triggered). Optional; defaults to false.
   * If `shoot` is also set on the same step, the shot wins and the pass is ignored.
   */
  pass?: boolean;
  /** Skater id to pass to. Omitted = the nearest teammate (the only teammate in 2v2). */
  passTo?: string;
}

export const idleCommand = (aim: Vec2): PlayerCommand => ({ move: { x: 0, y: 0 }, aim, shoot: false });

/**
 * Anything that drives a skater by producing one command per simulation step.
 * The human and the AI both implement this, so the simulation cannot tell them apart
 * and both are bound by exactly the same rules.
 */
export interface Controller {
  readonly skaterId: string;
  /** Read the game (never change it) and decide this step's command. */
  command(state: Readonly<GameState>, dt: number): PlayerCommand;
  /** Forget any memory (after resets). */
  reset?(): void;
}
