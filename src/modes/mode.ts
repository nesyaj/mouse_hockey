import type { PlayerCommand } from '../core/commands';
import type { ModeEvent, SimEvent } from '../core/events';
import type { GameState } from '../core/state';

/** What the scoreboard shows. Modes produce it; the UI just displays it. */
export interface HudModel {
  title: string;
  /** Big number on the scoreboard. */
  headline: string;
  stats: [label: string, value: string][];
  /** Seconds left in the current attempt, if timed. */
  timeLeft: number | null;
  /** Short status such as "Get ready" or "Attempt 3". */
  status: string;
  resetLabel: string;
}

/**
 * A game mode is a thin rules layer on top of the shared simulation.
 * It never touches physics directly; it reads simulation events and uses the
 * same reset helpers every mode shares.
 */
export interface GameMode {
  readonly id: 'practice' | 'shootout';
  start(state: GameState): ModeEvent[];
  /** Adjust the player's command (for example, freeze input between attempts). */
  filterCommand(cmd: PlayerCommand): PlayerCommand;
  /** React to one simulation step. */
  afterStep(state: GameState, events: SimEvent[], dt: number): ModeEvent[];
  /** The mode's reset button: manual reset in practice, restart in shootout. */
  reset(state: GameState): ModeEvent[];
  hud(state: GameState): HudModel;
}

export interface ShotStats {
  shots: number;
  goals: number;
  saves: number;
  posts: number;
  pokeChecks: number;
}

export const emptyStats = (): ShotStats => ({ shots: 0, goals: 0, saves: 0, posts: 0, pokeChecks: 0 });

/** Count the shot-related events every mode cares about. */
export function tallyEvents(stats: ShotStats, events: SimEvent[]): void {
  for (const e of events) {
    if (e.type === 'release') stats.shots++;
    else if (e.type === 'save') stats.saves++;
    else if (e.type === 'post') stats.posts++;
    else if (e.type === 'knockLoose') stats.pokeChecks++;
  }
}

export const pct = (num: number, den: number): string => (den > 0 ? `${Math.round((num / den) * 100)}%` : '-');
