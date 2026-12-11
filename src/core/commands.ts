import type { Vec2 } from './vec2';

/**
 * What a controller (human input today, AI or network later) asks a skater to do
 * for one simulation step. The simulation only ever sees commands, never raw input.
 */
export interface PlayerCommand {
  /** Desired skating direction. Any length; the simulation normalizes it. */
  move: Vec2;
  /** Aim target in world coordinates. */
  aim: Vec2;
  /** True on the step a shot is requested (edge-triggered, not held). */
  shoot: boolean;
}

export const idleCommand = (aim: Vec2): PlayerCommand => ({ move: { x: 0, y: 0 }, aim, shoot: false });
