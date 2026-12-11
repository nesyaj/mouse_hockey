import { DEFAULT_RINK, type RinkConfig } from '../config/rink';
import type { Tuning } from '../config/tuning';
import { createGoalie, GOALIE_ID, type Goalie } from '../entities/goalie';
import { createPuck, type Puck } from '../entities/puck';
import { createSkater, type Skater } from '../entities/skater';
import { buildGoal, type GoalGeometry } from '../physics/colliders';
import { carryPuck } from '../physics/possession';
import type { Vec2 } from './vec2';

/**
 * Which entities exist on the ice.
 *  - single: one top goal, one goalie, one skater (Free Practice and Shootout, exactly as in Round 1).
 *  - versus: two goals, two goalies, one skater per team (1v1).
 * New layouts (2v2, 3v3) slot in here without touching the simulation.
 */
export type Layout = 'single' | 'versus';

export const HOME_TEAM = 'beach-house';
export const AWAY_TEAM = 'rugged-rival';

export interface GameState {
  /** Simulation time in seconds. */
  time: number;
  rink: RinkConfig;
  layout: Layout;
  /** Live tuning object. The tuning panel edits this in place. */
  tuning: Tuning;
  /** Goals. Index 0 is always the top goal (the one the player attacks). */
  goals: GoalGeometry[];
  /** Goalies. Each defends goals[goalie.goalIndex]. Index 0 defends the top goal. */
  goalies: Goalie[];
  skaters: Skater[];
  puck: Puck;
  /** Round 1 shorthand for goals[0] (the top goal). */
  readonly goal: GoalGeometry;
  /** Round 1 shorthand for goalies[0] (the top goalie). */
  readonly goalie: Goalie;
}

export const PLAYER_ID = 'player';
export const RIVAL_ID = 'rival';
export const HOME_GOALIE_ID = 'goalie-home';

/** Starting spots: skater below center ice facing up, puck on the center dot. */
export function startPositions(rink: RinkConfig): { skater: Vec2; puck: Vec2 } {
  return { skater: { x: 0, y: rink.height * 0.09 }, puck: { x: 0, y: 0 } };
}

/** 1v1 opening faceoff: both skaters the same distance from the puck on center ice. */
export function versusStartPositions(rink: RinkConfig): { player: Vec2; rival: Vec2; puck: Vec2 } {
  const d = rink.height * 0.09;
  return { player: { x: 0, y: d }, rival: { x: 0, y: -d }, puck: { x: 0, y: 0 } };
}

/** Goalie home: centered, a little out from the goal line. */
export function goalieHome(goal: GoalGeometry): Vec2 {
  return { x: 0, y: goal.lineY + goal.facing * 22 };
}

export function createGameState(tuning: Tuning, rink: RinkConfig = DEFAULT_RINK, layout: Layout = 'single'): GameState {
  const top = buildGoal(rink, 'top', AWAY_TEAM);
  const goals: GoalGeometry[] = [top];
  const goalies: Goalie[] = [createGoalie(goalieHome(top), GOALIE_ID, AWAY_TEAM, 0)];
  const skaters: Skater[] = [];
  let puckPos: Vec2;

  if (layout === 'single') {
    const start = startPositions(rink);
    const skater = createSkater(PLAYER_ID, HOME_TEAM, start.skater);
    skater.stickAngle = -Math.PI / 2; // facing up the ice
    skater.aim = { x: 0, y: top.lineY };
    skaters.push(skater);
    puckPos = start.puck;
  } else {
    const bottom = buildGoal(rink, 'bottom', HOME_TEAM);
    goals.push(bottom);
    goalies.push(createGoalie(goalieHome(bottom), HOME_GOALIE_ID, HOME_TEAM, 1));
    const start = versusStartPositions(rink);
    const player = createSkater(PLAYER_ID, HOME_TEAM, start.player);
    player.stickAngle = -Math.PI / 2;
    player.aim = { x: 0, y: top.lineY };
    const rival = createSkater(RIVAL_ID, AWAY_TEAM, start.rival);
    rival.stickAngle = Math.PI / 2; // facing down the ice
    rival.aim = { x: 0, y: bottom.lineY };
    skaters.push(player, rival);
    puckPos = start.puck;
  }

  return {
    time: 0,
    rink,
    layout,
    tuning,
    goals,
    goalies,
    skaters,
    puck: createPuck(puckPos),
    get goal() {
      return this.goals[0];
    },
    get goalie() {
      return this.goalies[0];
    },
  };
}

/** Put skaters, goalies, and puck back at their starting spots without touching tuning. */
export function resetPositions(state: GameState): void {
  const fresh = createGameState(state.tuning, state.rink, state.layout);
  state.skaters = fresh.skaters;
  state.goalies = fresh.goalies;
  state.puck = fresh.puck;
}

/** Switch which entities are on the ice (for example, entering or leaving 1v1). Tuning is kept. */
export function setLayout(state: GameState, layout: Layout): void {
  if (state.layout === layout) return;
  const fresh = createGameState(state.tuning, state.rink, layout);
  state.layout = layout;
  state.goals = fresh.goals;
  state.goalies = fresh.goalies;
  state.skaters = fresh.skaters;
  state.puck = fresh.puck;
}

/** Return only the puck to center ice (Free Practice after a goal). */
export function resetPuck(state: GameState): void {
  const start = startPositions(state.rink);
  const shotId = state.puck.shotId;
  state.puck = createPuck(start.puck);
  state.puck.shotId = shotId;
}

/** Index of the goal a team defends, or -1. */
export function goalIndexOf(state: GameState, team: string): number {
  return state.goals.findIndex((g) => g.team === team);
}

/** The goal a team attacks: the one defended by somebody else. */
export function attackGoalOf(state: GameState, team: string): GoalGeometry {
  return state.goals.find((g) => g.team !== team) ?? state.goals[0];
}

/** The goal a team defends (falls back to the last goal). */
export function ownGoalOf(state: GameState, team: string): GoalGeometry {
  return state.goals.find((g) => g.team === team) ?? state.goals[state.goals.length - 1];
}

/**
 * 1v1 restart after a goal (approved Decision 4): the team that was scored on starts with
 * the puck in its own zone; the scoring skater waits on its own side of center ice.
 */
export function restartWithPossession(state: GameState, concedingTeam: string): void {
  resetPositions(state);
  const sign = (team: string) => (ownGoalOf(state, team).facing === 1 ? -1 : 1); // -1 = top half
  for (const s of state.skaters) {
    const own = sign(s.team);
    if (s.team === concedingTeam) {
      s.pos = { x: 0, y: own * state.rink.height * 0.235 };
      s.stickAngle = own === 1 ? -Math.PI / 2 : Math.PI / 2; // toward the far goal
    } else {
      s.pos = { x: 0, y: own * 60 };
    }
    s.prevPos = { ...s.pos };
    s.aim = { x: s.pos.x, y: s.pos.y - own * 300 };
  }
  const carrier = state.skaters.find((s) => s.team === concedingTeam);
  if (!carrier) return;
  state.puck.carrierId = carrier.id;
  state.puck.lastCarrierId = carrier.id;
  state.puck.lastCarrierTeam = carrier.team;
  carrier.protectTimer = state.tuning.contact.possessionProtect;
  carryPuck(state.puck, carrier, state.tuning.possession.carryDistance, state.rink, state.goals.flatMap((g) => g.colliders));
  state.puck.prevPos = { ...state.puck.pos };
}
