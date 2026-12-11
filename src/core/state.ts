import { DEFAULT_RINK, type RinkConfig } from '../config/rink';
import type { Tuning } from '../config/tuning';
import { createGoalie, type Goalie } from '../entities/goalie';
import { createPuck, type Puck } from '../entities/puck';
import { createSkater, type Skater } from '../entities/skater';
import { buildGoal, type GoalGeometry } from '../physics/colliders';
import type { Vec2 } from './vec2';

export interface GameState {
  /** Simulation time in seconds. */
  time: number;
  rink: RinkConfig;
  goal: GoalGeometry;
  /** Live tuning object. The tuning panel edits this in place. */
  tuning: Tuning;
  skaters: Skater[];
  goalie: Goalie;
  puck: Puck;
}

export const PLAYER_ID = 'player';

/** Starting spots: skater below center ice facing up, puck on the center dot. */
export function startPositions(rink: RinkConfig): { skater: Vec2; puck: Vec2 } {
  return { skater: { x: 0, y: rink.height * 0.09 }, puck: { x: 0, y: 0 } };
}

/** Goalie home: centered, a little out from the goal line. */
export function goalieHome(goal: GoalGeometry): Vec2 {
  return { x: 0, y: goal.lineY + 22 };
}

export function createGameState(tuning: Tuning, rink: RinkConfig = DEFAULT_RINK): GameState {
  const goal = buildGoal(rink);
  const start = startPositions(rink);
  const skater = createSkater(PLAYER_ID, 'beach-house', start.skater);
  skater.stickAngle = -Math.PI / 2; // facing up the ice
  skater.aim = { x: 0, y: goal.lineY };
  return {
    time: 0,
    rink,
    goal,
    tuning,
    skaters: [skater],
    goalie: createGoalie(goalieHome(goal)),
    puck: createPuck(start.puck),
  };
}

/** Put skater, goalie, and puck back at their starting spots without touching tuning. */
export function resetPositions(state: GameState): void {
  const fresh = createGameState(state.tuning, state.rink);
  state.skaters = fresh.skaters;
  state.goalie = fresh.goalie;
  state.puck = fresh.puck;
}

/** Return only the puck to center ice (Free Practice after a goal). */
export function resetPuck(state: GameState): void {
  const start = startPositions(state.rink);
  const shotId = state.puck.shotId;
  state.puck = createPuck(start.puck);
  state.puck.shotId = shotId;
}
