import type { Difficulty } from '../config/tuning';
import { runStep, type HumanInput } from '../core/control';
import type { GameEvent } from '../core/events';
import { setLayout, type GameState, type TeamLayout } from '../core/state';
import { Match, type MatchResult } from '../modes/match';

/**
 * Story-facing match API (Round 5).
 *
 * A story chapter (to be written later) uses this to:
 *   1. start a hockey match with chosen settings:   const session = startMatch(state, { layout: 'team3', goalTarget: 3, rival: 'easy' });
 *   2. pause and resume it:                           session.pause(); session.resume();
 *   3. read the winner and final score at the end:    session.result()  // { winner, playerWon, home, away, decidedBy, ... }
 *
 * It is a thin wrapper over the existing match rules and step routing, with no DOM, so it runs in
 * tests and in the browser alike. Settings apply to this match only; the saved tuning is never changed.
 * Leaving a setting out uses the normal tuning-panel value, so a match started here plays exactly like
 * the same mode started from the scoreboard.
 */
export interface MatchSettings {
  /** 'versus' = 1v1, 'team2' = 2v2, 'team3' = 3v3. */
  layout: 'versus' | TeamLayout;
  /** Goals to win. Default: the tuning value (5). */
  goalTarget?: number;
  /** Clock length in seconds of live play, 0 = no clock. Tied at time: sudden death. Default: the tuning value (off). */
  timeLimit?: number;
  /** Rival skill for this match. Default: the Rival menu setting. Your AI teammates always play at Normal. */
  rival?: Difficulty;
  /** Seed for the AI's bounded randomness. Same seed and same inputs = same match. Default 7. */
  seed?: number;
}

export class MatchSession {
  readonly match: Match;
  private paused = false;
  private endListeners: ((result: MatchResult) => void)[] = [];
  private reported = false;

  constructor(
    private readonly state: GameState,
    readonly settings: MatchSettings,
  ) {
    this.match = new Match(settings.seed ?? 7, {
      layout: settings.layout,
      goalTarget: settings.goalTarget,
      timeLimit: settings.timeLimit,
      rival: settings.rival,
    });
    setLayout(state, settings.layout);
    this.match.start(state);
  }

  /** Freeze the match: no physics, no AI, no clock until resume(). */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isOver(): boolean {
    return this.match.phase === 'over';
  }

  /** Winner and final score once the match is over, otherwise null. */
  result(): MatchResult | null {
    return this.match.result();
  }

  /** Call `fn` once with the result when the match ends (immediately if it already has). */
  onEnd(fn: (result: MatchResult) => void): void {
    const r = this.result();
    if (r && this.reported) fn(r);
    else this.endListeners.push(fn);
  }

  /**
   * Advance one fixed simulation step with the human's input. While paused or after the match is
   * over this does nothing, and the input passed in is discarded, so a click or key press made during
   * a pause never fires on resume.
   */
  step(human: HumanInput, dt: number): GameEvent[] {
    if (this.paused || this.isOver) return [];
    const events = runStep(this.state, this.match, human, dt);
    const r = this.result();
    if (r && !this.reported) {
      this.reported = true;
      for (const fn of this.endListeners.splice(0)) fn(r);
    }
    return events;
  }
}

/** Start a hockey match with chosen settings. The state's layout is switched to match. */
export function startMatch(state: GameState, settings: MatchSettings): MatchSession {
  return new MatchSession(state, settings);
}
