import { GHOST_MOUSE_LINES, type LineCategory } from '../content/ghostMouseLines';
import type { GameEvent } from '../core/events';
import { seededRandom } from '../core/random';
import { drawGhostMouse, type GhostMood } from '../rendering/mouseSprite';

/** How long a line stays up, in seconds. */
const LINE_SECONDS = 3.2;
/** After this long with nothing said, he gets bored and says so. */
const IDLE_SECONDS = 25;
/** Shots faster than this when they go in get the "big goal" line. */
const BIG_GOAL_SPEED = 1300;

const PRIORITY: Record<LineCategory, number> = {
  goal: 3, bigGoal: 3, streak: 3,
  save: 2, cover: 2, post: 2, miss: 2, timeout: 2, pokeCheck: 2,
  // Switching modes is the player's own action, so its line always takes over.
  welcome: 4, practiceStart: 4, shootoutStart: 4,
  attemptStart: 1,
  boardRattle: 0, idle: 0,
};

export interface Line {
  text: string;
  mood: GhostMood;
  category: LineCategory;
}

/**
 * Decides what the Ghost Mouse says in response to game events.
 * Pure logic (no DOM), so it can be tested. He comments; he never affects play.
 */
export class Commentary {
  private rand = seededRandom(31);
  private lastIndex = new Map<LineCategory, number>();
  private current: { line: Line; until: number; priority: number } | null = null;
  private quietFor = 0;
  private lastGoalSpeed = 0;
  private rattles = 0;
  private clock = 0;
  private greeted = false;

  /** Pick a line, avoiding the one used last time in the same category. */
  pick(category: LineCategory): Line {
    const { mood, lines } = GHOST_MOUSE_LINES[category];
    let i = Math.floor(this.rand() * lines.length);
    if (lines.length > 1 && i === this.lastIndex.get(category)) i = (i + 1) % lines.length;
    this.lastIndex.set(category, i);
    return { text: lines[i], mood, category };
  }

  /** Map events to a line, respecting priority so a goal is never talked over. Returns the new line, if any. */
  handle(events: GameEvent[]): Line | null {
    let said: Line | null = null;
    for (const e of events) {
      const cat = this.categoryFor(e);
      if (cat) said = this.say(cat) ?? said;
    }
    return said;
  }

  /** Advance time; returns an idle line when he has been quiet too long. */
  tick(dt: number): Line | null {
    this.clock += dt;
    this.quietFor += dt;
    if (this.current && this.clock >= this.current.until) this.current = null;
    if (this.quietFor >= IDLE_SECONDS) return this.say('idle');
    return null;
  }

  get showing(): Line | null {
    return this.current?.line ?? null;
  }

  private say(cat: LineCategory): Line | null {
    const pr = PRIORITY[cat];
    if (this.current && this.current.priority > pr) return null;
    const line = this.pick(cat);
    this.current = { line, until: this.clock + LINE_SECONDS, priority: pr };
    this.quietFor = 0;
    return line;
  }

  private categoryFor(e: GameEvent): LineCategory | null {
    switch (e.type) {
      case 'modeStart':
        if (!this.greeted) {
          this.greeted = true;
          return 'welcome';
        }
        return e.mode === 'practice' ? 'practiceStart' : 'shootoutStart';
      case 'attemptStart':
        return e.attempt > 1 ? 'attemptStart' : null;
      case 'goal':
        this.lastGoalSpeed = e.speed;
        return null; // the mode decides when a goal counts
      case 'practiceGoal':
        return this.lastGoalSpeed > BIG_GOAL_SPEED ? 'bigGoal' : 'goal';
      case 'attemptEnd':
        if (e.result === 'goal') return e.streak >= 3 ? 'streak' : this.lastGoalSpeed > BIG_GOAL_SPEED ? 'bigGoal' : 'goal';
        if (e.result === 'save') return 'cover';
        return e.result === 'miss' ? 'miss' : 'timeout';
      case 'save':
        return 'save';
      case 'cover':
        return 'cover';
      case 'post':
        return 'post';
      case 'knockLoose':
        return 'pokeCheck';
      case 'boardHit':
        // Only the occasional hard puck rattle, so he does not chatter.
        if (e.body === 'puck' && e.impactSpeed > 900 && ++this.rattles % 4 === 0) return 'boardRattle';
        return null;
      default:
        return null;
    }
  }
}

/** Speech bubble and portrait in the corner of the screen. */
export class RefereeView {
  private ctx: CanvasRenderingContext2D;
  private mood: GhostMood = 'smug';
  private t = 0;

  constructor(
    private bubble: HTMLElement,
    private portrait: HTMLCanvasElement,
  ) {
    this.ctx = portrait.getContext('2d')!;
  }

  show(line: Line): void {
    this.mood = line.mood;
    this.bubble.textContent = line.text;
    this.bubble.classList.add('visible');
  }

  hide(): void {
    this.bubble.classList.remove('visible');
  }

  get currentMood(): GhostMood {
    return this.mood;
  }

  draw(dt: number): void {
    this.t += dt;
    const dpr = window.devicePixelRatio || 1;
    const size = this.portrait.clientWidth;
    if (this.portrait.width !== Math.round(size * dpr)) {
      this.portrait.width = Math.round(size * dpr);
      this.portrait.height = Math.round(size * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, size, size);
    drawGhostMouse(this.ctx, size / 2, size * 0.52, size * 0.95, this.mood, this.t);
  }
}
