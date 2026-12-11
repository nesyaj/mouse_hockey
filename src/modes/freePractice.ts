import type { PlayerCommand } from '../core/commands';
import type { ModeEvent, SimEvent } from '../core/events';
import { goalieClearPuck } from '../core/simulation';
import { resetPositions, resetPuck, type GameState } from '../core/state';
import { emptyStats, pct, tallyEvents, type GameMode, type HudModel } from './mode';

/** After a goal, how long the puck stays in the net before returning to center ice. */
export const PRACTICE_GOAL_PAUSE = 1.2;
/** After the goalie covers, how long he holds the puck before sweeping it back out. */
export const PRACTICE_CLEAR_DELAY = 0.6;

/**
 * Free Practice: unlimited skating and shooting, live rebounds, no time limit.
 * Goals return the puck to center ice (the skater keeps skating). A covered puck is
 * swept back out by the goalie so play never stalls. The reset button resets everything.
 */
export class FreePractice implements GameMode {
  readonly id = 'practice' as const;
  readonly layout = 'single' as const;
  stats = emptyStats();
  private goalTimer: number | null = null;
  private clearTimer: number | null = null;

  start(state: GameState): ModeEvent[] {
    resetPositions(state);
    this.stats = emptyStats();
    this.goalTimer = null;
    this.clearTimer = null;
    return [{ type: 'modeStart', mode: 'practice' }, { type: 'positionsReset', full: true }];
  }

  filterCommand(cmd: PlayerCommand): PlayerCommand {
    return cmd;
  }

  afterStep(state: GameState, events: SimEvent[], dt: number): ModeEvent[] {
    const out: ModeEvent[] = [];
    tallyEvents(this.stats, events);
    for (const e of events) {
      if (e.type === 'goal') {
        this.stats.goals++;
        this.goalTimer = PRACTICE_GOAL_PAUSE;
        out.push({ type: 'practiceGoal', goals: this.stats.goals });
      } else if (e.type === 'cover') {
        this.clearTimer = PRACTICE_CLEAR_DELAY;
      }
    }
    if (this.goalTimer !== null) {
      this.goalTimer -= dt;
      if (this.goalTimer <= 0) {
        this.goalTimer = null;
        resetPuck(state);
        out.push({ type: 'positionsReset', full: false });
      }
    }
    if (this.clearTimer !== null) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this.clearTimer = null;
        if (state.puck.covered) {
          goalieClearPuck(state);
          out.push({ type: 'goalieClear', pos: { ...state.puck.pos } });
        }
      }
    }
    return out;
  }

  reset(state: GameState): ModeEvent[] {
    resetPositions(state);
    this.goalTimer = null;
    this.clearTimer = null;
    return [{ type: 'positionsReset', full: true }];
  }

  hud(): HudModel {
    const s = this.stats;
    return {
      title: 'Free Practice',
      headline: `${s.goals}`,
      stats: [
        ['Shots', `${s.shots}`],
        ['Saves', `${s.saves}`],
        ['Posts', `${s.posts}`],
        ['Shooting', pct(s.goals, s.shots)],
      ],
      timeLeft: null,
      status: 'No clock. Shoot all you like.',
      resetLabel: 'Reset',
    };
  }
}
