import type { GameEvent } from '../core/events';
import { TEAM_LOOKS } from '../rendering/mouseSprite';
import type { HudModel } from '../modes/mode';
import type { Difficulty } from '../config/tuning';

export interface HudCallbacks {
  onMode: (mode: 'practice' | 'shootout') => void;
  onReset: () => void;
  onDifficulty: (d: Difficulty) => void;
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
    difficulty: byId('sel-difficulty') as HTMLSelectElement,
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
    this.el.reset.addEventListener('click', blurAfter(cb.onReset));
    this.el.difficulty.addEventListener('change', () => {
      const v = this.el.difficulty.value;
      if (v === 'easy' || v === 'normal' || v === 'hard') cb.onDifficulty(v);
      this.el.difficulty.blur();
    });
  }

  setMode(mode: 'practice' | 'shootout'): void {
    this.el.practice.classList.toggle('active', mode === 'practice');
    this.el.shootout.classList.toggle('active', mode === 'shootout');
  }

  setDifficulty(d: Difficulty | 'custom'): void {
    this.el.difficulty.value = d;
  }

  update(model: HudModel, dt: number): void {
    // Only touch the DOM when something visible changed.
    const timer = model.timeLeft === null ? '' : `${Math.max(0, model.timeLeft).toFixed(1)}s`;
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

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el;
}
