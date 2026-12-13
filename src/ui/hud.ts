import type { GameEvent, ModeId } from '../core/events';
import { HOME_TEAM, isHumanTeamId } from '../core/state';
import { TEAM_LOOKS } from '../rendering/mouseSprite';
import type { HudModel } from '../modes/mode';
import type { Difficulty } from '../config/tuning';

export interface HudCallbacks {
  onMode: (mode: ModeId) => void;
  onReset: () => void;
  onDifficulty: (d: Difficulty) => void;
  onOpponent: (d: Difficulty) => void;
}

/**
 * Scoreboard, mode switcher, difficulty picker, and the big GOAL/SAVE banner.
 * Displays what modes report; holds no game rules.
 */
export class Hud {
  private el = {
    title: byId('sb-title'),
    headline: byId('sb-headline'),
    stats: byId('sb-stats'),
    status: byId('sb-status'),
    timer: byId('sb-timer'),
    reset: byId('btn-reset') as HTMLButtonElement,
    practice: byId('btn-practice') as HTMLButtonElement,
    shootout: byId('btn-shootout') as HTMLButtonElement,
    match: byId('btn-match') as HTMLButtonElement,
    team: byId('btn-team') as HTMLButtonElement,
    team3: byId('btn-team3') as HTMLButtonElement,
    controlsTeam: byId('controls-2v2'),
    difficulty: byId('sel-difficulty') as HTMLSelectElement,
    opponent: byId('sel-opponent') as HTMLSelectElement,
    opponentLabel: byId('lbl-opponent'),
    controls1v1: byId('controls-1v1'),
    banner: byId('banner'),
    home: byId('sb-home'),
    away: byId('sb-away'),
  };
  private bannerTimer = 0;
  private lastKey = '';

  constructor(cb: HudCallbacks) {
    this.el.home.textContent = TEAM_LOOKS['beach-house'].name;
    this.el.away.textContent = TEAM_LOOKS['rugged-rival'].name;
    const blurAfter = (fn: () => void) => (e: Event) => {
      fn();
      (e.currentTarget as HTMLElement).blur(); // keep keyboard focus on the game
    };
    this.el.practice.addEventListener('click', blurAfter(() => cb.onMode('practice')));
    this.el.shootout.addEventListener('click', blurAfter(() => cb.onMode('shootout')));
    this.el.match.addEventListener('click', blurAfter(() => cb.onMode('match')));
    this.el.team.addEventListener('click', blurAfter(() => cb.onMode('team')));
    this.el.team3.addEventListener('click', blurAfter(() => cb.onMode('team3')));
    this.el.opponent.addEventListener('change', () => {
      const v = this.el.opponent.value;
      if (v === 'easy' || v === 'normal' || v === 'hard') cb.onOpponent(v);
      this.el.opponent.blur();
    });
    this.el.reset.addEventListener('click', blurAfter(cb.onReset));
    this.el.difficulty.addEventListener('change', () => {
      const v = this.el.difficulty.value;
      if (v === 'easy' || v === 'normal' || v === 'hard') cb.onDifficulty(v);
      this.el.difficulty.blur();
    });
  }

  setMode(mode: ModeId): void {
    this.el.practice.classList.toggle('active', mode === 'practice');
    this.el.shootout.classList.toggle('active', mode === 'shootout');
    this.el.match.classList.toggle('active', mode === 'match');
    this.el.team.classList.toggle('active', mode === 'team');
    this.el.team3.classList.toggle('active', mode === 'team3');
    const competitive = mode === 'match' || mode === 'team' || mode === 'team3';
    this.el.opponentLabel.hidden = !competitive;
    this.el.controls1v1.hidden = !competitive;
    this.el.controlsTeam.hidden = mode !== 'team' && mode !== 'team3';
  }

  setOpponent(d: Difficulty | 'custom'): void {
    this.el.opponent.value = d;
  }

  setDifficulty(d: Difficulty | 'custom'): void {
    this.el.difficulty.value = d;
  }

  update(model: HudModel, dt: number): void {
    // Only touch the DOM when something visible changed.
    const timer = model.timeLeft === null ? '' : formatClock(model.timeLeft);
    const key = JSON.stringify([model.title, model.headline, model.stats, model.status, model.resetLabel, timer]);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.el.title.textContent = model.title;
      this.el.headline.textContent = model.headline;
      this.el.status.textContent = model.status;
      this.el.reset.textContent = model.resetLabel;
      this.el.timer.textContent = timer;
      this.el.timer.classList.toggle('low', model.timeLeft !== null && model.timeLeft < 3);
      this.el.stats.innerHTML = '';
      for (const [label, value] of model.stats) {
        const d = document.createElement('div');
        const l = document.createElement('span');
        l.textContent = label;
        const v = document.createElement('strong');
        v.textContent = value;
        d.append(l, v);
        this.el.stats.append(d);
      }
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.banner.className = '';
    }
  }

  handleEvents(events: GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'practiceGoal') this.banner('GOAL!', 'goal', 1.4);
      else if (e.type === 'attemptEnd') {
        const text = { goal: 'GOAL!', save: 'COVERED', miss: 'MISSED', time: 'TIME!' }[e.result];
        this.banner(text, e.result === 'goal' ? 'goal' : 'other', 1.4);
      } else if (e.type === 'save') this.banner('SAVE!', 'save', 0.9);
      else if (e.type === 'attemptStart') this.banner(`ATTEMPT ${e.attempt}`, 'info', 0.9);
      else if (e.type === 'matchGoal') this.banner(e.team === HOME_TEAM ? 'GOAL!' : 'RIVALS SCORE', e.team === HOME_TEAM ? 'goal' : 'other', 1.8);
      else if (e.type === 'matchEnd') this.banner(e.winner === HOME_TEAM ? 'YOU WIN!' : 'RIVALS WIN', e.winner === HOME_TEAM ? 'goal' : 'other', 3);
      else if (e.type === 'suddenDeath') this.banner('SUDDEN DEATH', 'info', 1.6);
      else if (e.type === 'matchLive') this.banner('GO!', 'info', 0.6);
      else if (e.type === 'steal' && isHumanTeamId(e.skaterId)) this.banner('HOOKED!', 'save', 0.7);
      else if (e.type === 'interception' && isHumanTeamId(e.skaterId)) this.banner('PICKED OFF!', 'save', 0.7);
    }
  }

  private banner(text: string, kind: 'goal' | 'save' | 'info' | 'other', seconds: number): void {
    // A goal banner is never replaced by a lesser one while it shows.
    if (this.bannerTimer > 0 && this.el.banner.classList.contains('goal') && kind !== 'goal') return;
    this.el.banner.textContent = text;
    this.el.banner.className = `show ${kind}`;
    this.bannerTimer = seconds;
  }
}

/** Seconds as "m:ss" from a minute up, otherwise "s.s". */
export function formatClock(seconds: number): string {
  const t = Math.max(0, seconds);
  if (t < 60) return `${t.toFixed(1)}s`;
  const whole = Math.ceil(t);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el;
}
