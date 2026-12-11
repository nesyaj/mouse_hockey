import { describe, expect, it } from 'vitest';
import { clampToTriangle, goalieZone, isInTriangle, perceivedPuck, rememberPuck } from '../src/ai/goalie';
import { applyDifficulty, type Difficulty } from '../src/config/tuning';
import { seededRandom } from '../src/core/random';
import { goalieClearPuck } from '../src/core/simulation';
import { createPuck } from '../src/entities/puck';
import { count, DT, freshState, holdPuckAt, run, shootAt } from './helpers';

describe('goalie zone geometry', () => {
  it('clampToTriangle leaves inside points alone and moves outside points onto the edge', () => {
    const state = freshState();
    const z = goalieZone(state.goal, state.tuning.goalie);
    const inside = { x: 0, y: (z.a.y + z.c.y) / 2 };
    expect(clampToTriangle(inside, z)).toEqual(inside);
    const rand = seededRandom(3);
    for (let i = 0; i < 500; i++) {
      const p = { x: (rand() - 0.5) * 600, y: state.goal.lineY + (rand() - 0.5) * 600 };
      expect(isInTriangle(clampToTriangle(p, z), z, 1e-6)).toBe(true);
    }
  });
});

describe('goalie AI', () => {
  it('never leaves its triangular zone, whatever the puck does', () => {
    const state = freshState();
    const z = goalieZone(state.goal, state.tuning.goalie);
    const rand = seededRandom(11);
    state.skaters[0].pos = { x: 0, y: 500 }; // keep the skater out of the way
    for (let i = 0; i < 4000; i++) {
      if (i % 30 === 0) {
        state.puck = createPuck({ x: (rand() - 0.5) * 560, y: -680 + rand() * 900 });
        state.puck.vel = { x: (rand() - 0.5) * 2000, y: (rand() - 0.5) * 2000 };
      }
      run(state, DT);
      expect(isInTriangle(state.goalie.pos, z, 1e-6)).toBe(true);
    }
  });

  it('slides toward the side the puck is on (cuts the angle)', () => {
    for (const side of [1, -1]) {
      const state = freshState();
      holdPuckAt(state, { x: side * 200, y: state.goal.lineY + 200 }, { x: 0, y: state.goal.lineY });
      run(state, 1.5, { aim: { x: 0, y: state.goal.lineY } });
      expect(state.goalie.pos.x * side).toBeGreaterThan(10);
    }
  });

  it('comes out farther against a shooter in the slot than one at a sharp angle', () => {
    const slot = freshState();
    holdPuckAt(slot, { x: 0, y: slot.goal.lineY + 300 }, { x: 0, y: slot.goal.lineY });
    run(slot, 1.5, { aim: { x: 0, y: slot.goal.lineY } });
    const sharp = freshState();
    holdPuckAt(sharp, { x: 260, y: sharp.goal.lineY + 40 }, { x: 0, y: sharp.goal.lineY });
    run(sharp, 1.5, { aim: { x: 0, y: sharp.goal.lineY } });
    expect(slot.goalie.pos.y - slot.goal.lineY).toBeGreaterThan(sharp.goalie.pos.y - sharp.goal.lineY + 10);
  });

  it('acts on where the puck was reactionDelay seconds ago', () => {
    const state = freshState();
    const gk = state.goalie;
    const puck = createPuck({ x: 0, y: 0 });
    for (let i = 0; i < 100; i++) {
      puck.pos = { x: i, y: 0 };
      rememberPuck(gk, puck, DT);
    }
    const seen = perceivedPuck(gk, 0.25, DT)!;
    expect(seen.pos.x).toBe(99 - 30);
  });

  it('does not react to a sudden puck move until its reaction delay has passed', () => {
    const state = freshState();
    state.tuning.goalie.reactionDelay = 0.3;
    holdPuckAt(state, { x: -200, y: state.goal.lineY + 200 }, { x: 0, y: state.goal.lineY });
    run(state, 1.5, { aim: { x: 0, y: state.goal.lineY } });
    const before = state.goalie.pos.x;
    holdPuckAt(state, { x: 200, y: state.goal.lineY + 200 }, { x: 0, y: state.goal.lineY });
    run(state, 0.25, { aim: { x: 0, y: state.goal.lineY } });
    expect(state.goalie.pos.x).toBeLessThanOrEqual(before + 0.5);
    run(state, 1, { aim: { x: 0, y: state.goal.lineY } });
    expect(state.goalie.pos.x).toBeGreaterThan(before + 10);
  });

  it('saves a shot straight at its body', () => {
    const state = freshState();
    const g = state.goal;
    holdPuckAt(state, { x: 0, y: g.lineY + 260 }, { x: 0, y: g.lineY });
    run(state, 1, { aim: { x: 0, y: g.lineY } });
    const events = shootAt(state, { x: 0, y: g.lineY + 260 }, { x: state.goalie.pos.x, y: state.goalie.pos.y }, 1);
    expect(count(events, 'save')).toBe(1);
    expect(count(events, 'goal')).toBe(0);
  });

  it('knocks a carried puck loose on contact', () => {
    const state = freshState();
    const gk = state.goalie;
    const s = state.skaters[0];
    holdPuckAt(state, { x: gk.pos.x, y: gk.pos.y + 70 }, { x: gk.pos.x, y: gk.pos.y });
    let knocked = false;
    for (let i = 0; i < 180 && !knocked; i++) {
      const events = run(state, DT, { move: { x: 0, y: -1 }, aim: { x: gk.pos.x, y: gk.pos.y } });
      if (count(events, 'knockLoose') > 0) {
        knocked = true;
        expect(state.puck.carrierId).toBeNull();
        expect(s.pickupCooldown).toBeGreaterThan(0);
        expect(count(events, 'goal')).toBe(0);
      }
    }
    expect(knocked).toBe(true);
  });

  it('covers a slow puck resting against him, and it cannot be picked up', () => {
    const state = freshState();
    const gk = state.goalie;
    state.skaters[0].pos = { x: 0, y: 400 };
    state.puck.pos = { x: gk.pos.x, y: gk.pos.y + state.tuning.goalie.radius + state.puck.radius + 2 };
    const events = run(state, state.tuning.goalie.coverTime + 0.5);
    expect(count(events, 'cover')).toBe(1);
    expect(state.puck.covered).toBe(true);
    state.skaters[0].pos = { ...state.puck.pos, y: state.puck.pos.y + 15 };
    run(state, 0.2);
    expect(state.puck.carrierId).toBeNull();
  });

  it('can clear a covered puck back into play, away from the net', () => {
    const state = freshState();
    state.puck.covered = true;
    state.puck.pos = { x: state.goalie.pos.x + 5, y: state.goalie.pos.y + 25 };
    goalieClearPuck(state);
    expect(state.puck.covered).toBe(false);
    expect(state.puck.vel.y).toBeGreaterThan(0);
  });

  it('is beatable, and difficulty presets change how often', () => {
    const rate = (d: Difficulty): number => {
      let goals = 0;
      let shots = 0;
      for (const x of [-120, -60, 0, 60, 120]) {
        for (const dy of [170, 250, 330]) {
          for (const corner of [-1, 1]) {
            const state = freshState();
            applyDifficulty(state.tuning, d);
            const g = state.goal;
            const from = { x, y: g.lineY + dy };
            const target = { x: corner * 30, y: g.lineY - 10 };
            // Settle: the goalie watches the shooter for a moment first.
            holdPuckAt(state, from, target);
            run(state, 1.2, { aim: target });
            const events = shootAt(state, from, target, 1.5);
            shots++;
            if (count(events, 'goal') > 0) goals++;
          }
        }
      }
      return goals / shots;
    };
    const easy = rate('easy');
    const normal = rate('normal');
    const hard = rate('hard');
    expect(easy).toBeGreaterThanOrEqual(normal);
    expect(normal).toBeGreaterThanOrEqual(hard);
    expect(easy).toBeGreaterThan(hard);
    // Normal should be neither a wall nor an open door for well-aimed corner shots.
    expect(normal).toBeGreaterThan(0.15);
    expect(normal).toBeLessThan(0.9);
  });
});
