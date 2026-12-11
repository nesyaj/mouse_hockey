import { describe, expect, it } from 'vitest';
import { GHOST_MOUSE_LINES, type LineCategory } from '../src/content/ghostMouseLines';
import { Commentary } from '../src/ui/referee';

describe('Ghost Mouse commentary', () => {
  it('every category has at least one short, readable line', () => {
    for (const [cat, { lines }] of Object.entries(GHOST_MOUSE_LINES)) {
      expect(lines.length, cat).toBeGreaterThan(0);
      for (const l of lines) {
        expect(l.length, l).toBeLessThanOrEqual(80);
        expect(l.includes('—'), `no em dashes: ${l}`).toBe(false);
      }
    }
  });

  it('does not repeat the same line twice in a row', () => {
    const c = new Commentary();
    let prev = '';
    for (let i = 0; i < 50; i++) {
      const l = c.pick('goal').text;
      expect(l).not.toBe(prev);
      prev = l;
    }
  });

  it('greets on the first mode start, then announces modes', () => {
    const c = new Commentary();
    expect(c.handle([{ type: 'modeStart', mode: 'practice' }])?.category).toBe('welcome');
    c.tick(10);
    expect(c.handle([{ type: 'modeStart', mode: 'shootout' }])?.category).toBe('shootoutStart');
  });

  it('a goal is never talked over by a lesser line', () => {
    const c = new Commentary();
    c.handle([{ type: 'goal', pos: { x: 0, y: 0 }, speed: 900 }, { type: 'practiceGoal', goals: 1 }]);
    expect(c.showing?.category).toBe('goal');
    expect(c.handle([{ type: 'post', pos: { x: 0, y: 0 }, impactSpeed: 500 }])).toBeNull();
    expect(c.showing?.category).toBe('goal');
    c.tick(5); // line expires
    expect(c.handle([{ type: 'post', pos: { x: 0, y: 0 }, impactSpeed: 500 }])?.category).toBe('post');
  });

  it('maps shootout results to the right reactions', () => {
    const cases: [string, LineCategory][] = [['save', 'cover'], ['miss', 'miss'], ['time', 'timeout']];
    for (const [result, cat] of cases) {
      const c = new Commentary();
      const line = c.handle([{ type: 'attemptEnd', attempt: 1, result: result as 'save' | 'miss' | 'time', streak: 0 }]);
      expect(line?.category).toBe(cat);
    }
    const c = new Commentary();
    expect(c.handle([{ type: 'attemptEnd', attempt: 3, result: 'goal', streak: 3 }])?.category).toBe('streak');
  });
});
