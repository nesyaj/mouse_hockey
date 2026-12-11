import { copy, vec, type Vec2 } from '../core/vec2';

/** What the goalie remembers seeing of the puck on one simulation step. */
export interface PuckSighting {
  pos: Vec2;
  vel: Vec2;
  loose: boolean;
}

export interface Goalie {
  id: string;
  team: string;
  /** Index (in state.goals) of the goal this goalie defends. */
  goalIndex: number;
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  /** Smoothed position the goalie is moving toward. */
  aimPoint: Vec2;
  /** Recent puck sightings, newest last. Reaction delay reads from the past. */
  memory: PuckSighting[];
  /** What the goalie is doing, for debugging and animation. */
  intent: 'position' | 'intercept' | 'cover';
  /** Seconds a slow puck has been resting against the goalie. */
  coverTimer: number;
}

export const GOALIE_ID = 'goalie';

/** Longest reaction delay the memory must support (matches the slider maximum). */
export const MAX_REACTION_DELAY = 0.6;

export function createGoalie(home: Vec2, id = GOALIE_ID, team = 'rugged-rival', goalIndex = 0): Goalie {
  return {
    id,
    team,
    goalIndex,
    pos: copy(home),
    prevPos: copy(home),
    vel: vec(),
    aimPoint: copy(home),
    memory: [],
    intent: 'position',
    coverTimer: 0,
  };
}
