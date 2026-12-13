import type { Vec2 } from './vec2';

/**
 * Things that happened during a simulation step. Rendering, the scoreboard, and
 * Ghost Mouse commentary listen to these; they never change gameplay.
 *
 * Identity fields added in Round 2 (goalIndex, goalieId, team) are optional in the type so
 * single-goal code and older tests keep working; the simulation always fills them in.
 */
export type SimEvent =
  | { type: 'pickup'; skaterId: string; pos: Vec2 }
  /** `kind` separates shots from passes for stats and commentary; passes name their `targetId`. */
  | { type: 'release'; skaterId: string; pos: Vec2; speed: number; kind: 'shot' | 'pass'; targetId?: string }
  | { type: 'boardHit'; body: 'puck' | 'skater'; id: string; pos: Vec2; impactSpeed: number }
  | { type: 'post'; pos: Vec2; impactSpeed: number }
  | { type: 'netHit'; pos: Vec2; impactSpeed: number }
  /** `goalIndex` is the goal the puck went into; `team` is the team that defends it. */
  | { type: 'goal'; pos: Vec2; speed: number; goalIndex?: number; team?: string }
  | { type: 'save'; pos: Vec2; speed: number; goalieId?: string }
  | { type: 'knockLoose'; skaterId: string; pos: Vec2 }
  | { type: 'cover'; pos: Vec2; goalieId?: string }
  /** Round 2 contact events. */
  | { type: 'skaterBump'; aId: string; bId: string; pos: Vec2; impactSpeed: number }
  | { type: 'shotBlock'; skaterId: string; pos: Vec2; speed: number }
  | { type: 'spinStart'; skaterId: string; pos: Vec2 }
  | { type: 'steal'; skaterId: string; victimId: string; pos: Vec2 }
  | { type: 'stealMiss'; skaterId: string; pos: Vec2 }
  | { type: 'check'; skaterId: string; victimId: string; pos: Vec2; speed: number }
  /** Round 3 passing events. `skaterId` is who collected the pass; `fromId` who made it. */
  | { type: 'passComplete'; skaterId: string; fromId: string; pos: Vec2 }
  | { type: 'interception'; skaterId: string; fromId: string; pos: Vec2 };

export type AttemptResult = 'goal' | 'save' | 'miss' | 'time';

export type ModeId = 'practice' | 'shootout' | 'match' | 'team' | 'team3';

/** Events produced by game modes (rules layer) rather than physics. */
export type ModeEvent =
  | { type: 'modeStart'; mode: ModeId }
  | { type: 'attemptStart'; attempt: number }
  | { type: 'attemptEnd'; attempt: number; result: AttemptResult; streak: number }
  | { type: 'practiceGoal'; goals: number }
  | { type: 'goalieClear'; pos: Vec2 }
  /** Positions were reset by the mode. `full` = everything; otherwise only the puck. */
  | { type: 'positionsReset'; full: boolean }
  /** 1v1 match events. `team` is the scoring team. */
  | { type: 'matchGoal'; team: string; home: number; away: number; matchPoint: boolean; tied: boolean; comeback: boolean }
  | { type: 'matchLive' }
  | { type: 'suddenDeath' }
  | { type: 'matchEnd'; winner: string; home: number; away: number }
  /** Round 3: the human now controls a different skater. */
  | { type: 'controlSwitch'; from: string; to: string; reason: 'possession' | 'manual' }
  /** Round 4: E pressed while carrying, but no teammate inside the pass cone (nothing happens). */
  | { type: 'passNoTarget'; skaterId: string };

export type GameEvent = SimEvent | ModeEvent;
