import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/core/random';
import { isInGoal } from '../src/physics/puck';
import { count, freshState, parkGoalieLeft, run, shootAt } from './helpers';

describe('goal, net, and posts', () => {
  it('a shot into the open side of the net scores exactly once and stays in', () => {
    const state = freshState();
    parkGoalieLeft(state);
    const g = state.goal;
    const events = shootAt(state, { x: 40, y: g.lineY + 220 }, { x: 25, y: g.lineY - 10 }, 3);
    expect(count(events, 'goal')).toBe(1);
    expect(state.puck.scored).toBe(true);
    // Contained by the net walls for the rest of the play.
    expect(state.puck.pos.y).toBeLessThan(g.lineY);
    expect(state.puck.pos.y).toBeGreaterThanOrEqual(g.backY);
    expect(Math.abs(state.puck.pos.x)).toBeLessThan(g.rightX);
  });

  it('a shot off the post rings it and does not score', () => {
    const state = freshState();
    parkGoalieLeft(state);
    const g = state.goal;
    const events = shootAt(state, { x: g.rightX, y: g.lineY + 250 }, { x: g.rightX, y: g.lineY }, 1);
    expect(count(events, 'post')).toBeGreaterThan(0);
    expect(count(events, 'goal')).toBe(0);
    expect(state.puck.pos.y).toBeGreaterThan(g.lineY);
  });

  it('a shot wide of the posts does not score', () => {
    const state = freshState();
    parkGoalieLeft(state);
    const g = state.goal;
    const events = shootAt(state, { x: 70, y: g.lineY + 220 }, { x: 70, y: g.lineY - 40 }, 1.5);
    expect(count(events, 'goal')).toBe(0);
  });

  it('a shot from behind the net hits the back of the net, not the goal', () => {
    const state = freshState();
    parkGoalieLeft(state);
    const g = state.goal;
    const behind = { x: 0, y: -state.rink.height / 2 + 22 };
    const events = shootAt(state, behind, { x: 0, y: g.lineY + 100 }, 1);
    expect(count(events, 'goal')).toBe(0);
    expect(count(events, 'netHit')).toBeGreaterThan(0);
  });

  it('fast shots at the open net score reliably and never escape the net', () => {
    const rand = seededRandom(5);
    let goals = 0;
    const trials = 40;
    for (let i = 0; i < trials; i++) {
      const state = freshState();
      state.tuning.shooting.shotSpeed = 2500;
      state.tuning.shooting.momentumInheritance = 0;
      parkGoalieLeft(state);
      const g = state.goal;
      const from = { x: 20 + rand() * 80, y: g.lineY + 120 + rand() * 250 };
      const target = { x: 10 + rand() * 18, y: g.lineY - 15 };
      const events = shootAt(state, from, target, 2);
      if (count(events, 'goal') > 0) {
        goals++;
        expect(isInGoal(state.puck.pos, 0, g)).toBe(true);
      }
    }
    expect(goals).toBe(trials);
  });

  it('goal requires the whole puck over the line', () => {
    const state = freshState();
    const g = state.goal;
    const r = state.puck.radius;
    expect(isInGoal({ x: 0, y: g.lineY - r + 0.1 }, r, g)).toBe(false);
    expect(isInGoal({ x: 0, y: g.lineY - r - 0.1 }, r, g)).toBe(true);
    expect(isInGoal({ x: g.rightX + 1, y: g.lineY - r - 2 }, r, g)).toBe(false);
  });

  it('a skater cannot skate into the net or carry the puck over the goal line', () => {
    const state = freshState();
    parkGoalieLeft(state);
    const g = state.goal;
    const s = state.skaters[0];
    s.pos = { x: 25, y: g.lineY + 60 };
    state.puck.pos = { x: 25, y: g.lineY + 40 };
    const events = run(state, 3, { move: { x: 0, y: -1 }, aim: { x: 25, y: g.lineY - 30 } });
    expect(state.puck.carrierId).toBe(s.id);
    expect(count(events, 'goal')).toBe(0);
    expect(s.pos.y).toBeGreaterThanOrEqual(g.lineY + s.radius - 1e-6);
    expect(state.puck.pos.y).toBeGreaterThan(g.lineY);
  });

  it('a skater behind the net cannot pass through it', () => {
    const state = freshState();
    const g = state.goal;
    const s = state.skaters[0];
    s.pos = { x: 0, y: -state.rink.height / 2 + 20 };
    run(state, 2, { move: { x: 0, y: 1 } });
    expect(s.pos.y).toBeLessThan(g.backY);
  });

  it('a skater cannot pass through the goalie', () => {
    const state = freshState();
    const gk = state.goalie;
    const s = state.skaters[0];
    s.pos = { x: gk.pos.x, y: gk.pos.y + 120 };
    for (let i = 0; i < 240; i++) {
      run(state, 1 / 120, { move: { x: 0, y: -1 } });
      expect(Math.hypot(s.pos.x - gk.pos.x, s.pos.y - gk.pos.y)).toBeGreaterThanOrEqual(s.radius + state.tuning.goalie.radius - 3);
    }
  });
});
