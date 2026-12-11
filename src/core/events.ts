import type { Vec2 } from './vec2';

/**
 * Things that happened during a simulation step. Rendering, the scoreboard, and
 * Ghost Mouse commentary listen to these; they never change gameplay.
 */
export type SimEvent =
  | { type: 'pickup'; skaterId: string; pos: Vec2 }
  | { type: 'release'; skaterId: string; pos: Vec2; speed: number; kind: 'shot' }
  | { type: 'boardHit'; body: 'puck' | 'skater'; id: string; pos: Vec2; impactSpeed: number }
  | { type: 'post'; pos: Vec2; impactSpeed: number }
  | { type: 'netHit'; pos: Vec2; impactSpeed: number }
  | { type: 'goal'; pos: Vec2; speed: number }
  | { type: 'save'; pos: Vec2; speed: number }
  | { type: 'knockLoose'; skaterId: string; pos: Vec2 }
  | { type: 'cover'; pos: Vec2 };

export type AttemptResult = 'goal' | 'save' | 'miss' | 'time';

/** Events produced by game modes (rules layer) rather than physics. */
export type ModeEvent =
  | { type: 'modeStart'; mode: 'practice' | 'shootout' }
  | { type: 'attemptStart'; attempt: number }
  | { type: 'attemptEnd'; attempt: number; result: AttemptResult; streak: number }
  | { type: 'practiceGoal'; goals: number }
  | { type: 'goalieClear'; pos: Vec2 }
  /** Positions were reset by the mode. `full` = everything; otherwise only the puck. */
  | { type: 'positionsReset'; full: boolean };

export type GameEvent = SimEvent | ModeEvent;
