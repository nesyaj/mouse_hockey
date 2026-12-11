import type { PlayerCommand } from '../core/commands';
import type { AttemptResult, ModeEvent, SimEvent } from '../core/events';
import { resetPositions, type GameState } from '../core/state';
import { emptyStats, pct, tallyEvents, type GameMode, type HudModel } from './mode';

/** Short whistle pause at the start of each attempt, with input frozen. */
export const READY_SECONDS = 0.9;

export type ShootoutPhase = 'ready' | 'live' | 'result';

/**
 * Structured Shootout: individual scoring attempts with automatic resets.
 *
 * Each attempt: ready (frozen) -> live (timer running, rebounds live) -> result (pause) -> next.
 * An attempt ends when:
 *  - goal:  the puck crosses the goal line
 *  - save:  the goalie covers the puck
 *  - miss:  after a shot, the loose puck travels back out past center ice
 *  - time:  the attempt clock (shootout.attemptDuration) runs out
 */
export class Shootout implements GameMode {
  readonly id = 'shootout' as const;
  readonly layout = 'single' as const;
  stats = emptyStats();
  attempts = 0;
  streak = 0;
  bestStreak = 0;
  phase: ShootoutPhase = 'ready';
  lastResult: AttemptResult | null = null;
  private phaseTime = 0;
  private timeLeft = 0;
  private shotThisAttempt = false;

  start(state: GameState): ModeEvent[] {
    this.stats = emptyStats();
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.lastResult = null;
    return [{ type: 'modeStart', mode: 'shootout' }, ...this.beginAttempt(state)];
  }

  private beginAttempt(state: GameState): ModeEvent[] {
    resetPositions(state);
    this.attempts++;
    this.phase = 'ready';
    this.phaseTime = READY_SECONDS;
    this.timeLeft = state.tuning.shootout.attemptDuration;
    this.shotThisAttempt = false;
    return [{ type: 'positionsReset', full: true }, { type: 'attemptStart', attempt: this.attempts }];
  }

  filterCommand(cmd: PlayerCommand): PlayerCommand {
    if (this.phase === 'live') return cmd;
    return { move: { x: 0, y: 0 }, aim: cmd.aim, shoot: false };
  }

  afterStep(state: GameState, events: SimEvent[], dt: number): ModeEvent[] {
    if (this.phase === 'ready') {
      this.phaseTime -= dt;
      if (this.phaseTime <= 0) this.phase = 'live';
      return [];
    }
    if (this.phase === 'result') {
      this.phaseTime -= dt;
      return this.phaseTime <= 0 ? this.beginAttempt(state) : [];
    }

    // Live
    tallyEvents(this.stats, events);
    let result: AttemptResult | null = null;
    for (const e of events) {
      if (e.type === 'release') this.shotThisAttempt = true;
      if (e.type === 'goal') result = 'goal';
      else if (e.type === 'cover' && result === null) result = 'save';
    }
    const puck = state.puck;
    // A shot that comes back out past center ice (moving away from the goal) is over.
    if (result === null && this.shotThisAttempt && puck.carrierId === null && puck.pos.y > 0 && puck.vel.y > 0) result = 'miss';
    this.timeLeft -= dt;
    if (result === null && this.timeLeft <= 0) result = 'time';
    return result ? this.endAttempt(state, result) : [];
  }

  private endAttempt(state: GameState, result: AttemptResult): ModeEvent[] {
    this.lastResult = result;
    if (result === 'goal') {
      this.stats.goals++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else {
      this.streak = 0;
    }
    this.phase = 'result';
    this.phaseTime = state.tuning.shootout.resultPause;
    this.timeLeft = Math.max(0, this.timeLeft);
    return [{ type: 'attemptEnd', attempt: this.attempts, result, streak: this.streak }];
  }

  reset(state: GameState): ModeEvent[] {
    return this.start(state);
  }

  hud(state: GameState): HudModel {
    const s = this.stats;
    const finished = this.phase === 'result' ? this.attempts : this.attempts - 1;
    const status =
      this.phase === 'ready'
        ? `Attempt ${this.attempts}: get ready`
        : this.phase === 'live'
          ? `Attempt ${this.attempts}`
          : RESULT_TEXT[this.lastResult ?? 'time'];
    return {
      title: 'Shootout',
      headline: `${s.goals} / ${Math.max(0, finished)}`,
      stats: [
        ['Shots', `${s.shots}`],
        ['Saves', `${s.saves}`],
        ['Goalie save %', pct(s.saves, s.saves + s.goals)],
        ['Streak', `${this.streak} (best ${this.bestStreak})`],
      ],
      timeLeft: this.phase === 'ready' ? state.tuning.shootout.attemptDuration : this.timeLeft,
      status,
      resetLabel: 'Restart',
    };
  }
}

const RESULT_TEXT: Record<AttemptResult, string> = {
  goal: 'Goal!',
  save: 'Covered by the goalie',
  miss: 'Missed',
  time: 'Out of time',
};
