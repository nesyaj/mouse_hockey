import { describe, expect, it } from 'vitest';
import { FreePractice, PRACTICE_CLEAR_DELAY, PRACTICE_GOAL_PAUSE } from '../src/modes/freePractice';
import { READY_SECONDS, Shootout } from '../src/modes/shootout';
import { startPositions } from '../src/core/state';
import { count, DT, freshState, holdPuckAt, parkGoalieLeft, runMode } from './helpers';

function openNetShot(state: ReturnType<typeof freshState>) {
  parkGoalieLeft(state);
  const g = state.goal;
  holdPuckAt(state, { x: 40, y: g.lineY + 200 }, { x: 25, y: g.lineY - 10 });
  return { aim: { x: 25, y: g.lineY - 10 }, shoot: true };
}

describe('Structured Shootout', () => {
  it('freezes input during the ready pause, then goes live', () => {
    const state = freshState();
    const m = new Shootout();
    m.start(state);
    expect(m.phase).toBe('ready');
    expect(m.filterCommand({ move: { x: 1, y: 0 }, aim: { x: 0, y: 0 }, shoot: true })).toMatchObject({ move: { x: 0, y: 0 }, shoot: false });
    runMode(state, m, READY_SECONDS + DT * 2);
    expect(m.phase).toBe('live');
  });

  it('a goal ends the attempt, counts, and the next attempt resets automatically', () => {
    const state = freshState();
    const m = new Shootout();
    m.start(state);
    runMode(state, m, READY_SECONDS + DT * 2);
    const shot = openNetShot(state);
    const r = runMode(state, m, 1, shot);
    expect(r.mode.find((e) => e.type === 'attemptEnd')).toMatchObject({ result: 'goal', attempt: 1 });
    expect(m.stats.goals).toBe(1);
    expect(m.streak).toBe(1);
    const next = runMode(state, m, state.tuning.shootout.resultPause + 0.1);
    expect(next.mode.some((e) => e.type === 'attemptStart' && e.attempt === 2)).toBe(true);
    expect(state.puck.scored).toBe(false);
    expect(state.skaters[0].pos).toEqual(startPositions(state.rink).skater);
  });

  it('ends on time at the configured attempt duration', () => {
    const state = freshState();
    state.tuning.shootout.attemptDuration = 3;
    const m = new Shootout();
    m.start(state);
    const early = runMode(state, m, READY_SECONDS + 2.9);
    expect(early.mode.some((e) => e.type === 'attemptEnd')).toBe(false);
    const late = runMode(state, m, 0.2);
    expect(late.mode.find((e) => e.type === 'attemptEnd')).toMatchObject({ result: 'time' });
  });

  it('a goalie cover ends the attempt as a save', () => {
    const state = freshState();
    const m = new Shootout();
    m.start(state);
    runMode(state, m, READY_SECONDS + DT * 2);
    state.skaters[0].pos = { x: 0, y: 400 };
    const gk = state.goalie;
    state.puck.pos = { x: gk.pos.x, y: gk.pos.y + state.tuning.goalie.radius + state.puck.radius + 2 };
    const r = runMode(state, m, state.tuning.goalie.coverTime + 0.3);
    expect(r.mode.find((e) => e.type === 'attemptEnd')).toMatchObject({ result: 'save' });
    expect(m.streak).toBe(0);
  });

  it('a shot that comes back out past center ice is a miss', () => {
    const state = freshState();
    const m = new Shootout();
    m.start(state);
    runMode(state, m, READY_SECONDS + DT * 2);
    holdPuckAt(state, { x: 0, y: -50 }, { x: 0, y: 600 });
    const r = runMode(state, m, 1, { aim: { x: 0, y: 600 }, shoot: true });
    expect(r.mode.find((e) => e.type === 'attemptEnd')).toMatchObject({ result: 'miss' });
  });

  it('restart clears the stats', () => {
    const state = freshState();
    const m = new Shootout();
    m.start(state);
    runMode(state, m, READY_SECONDS + DT * 2);
    runMode(state, m, 1, openNetShot(state));
    expect(m.stats.goals).toBe(1);
    m.reset(state);
    expect(m.stats.goals).toBe(0);
    expect(m.attempts).toBe(1);
  });
});

describe('Free Practice', () => {
  it('has no clock: nothing ends on its own', () => {
    const state = freshState();
    const m = new FreePractice();
    m.start(state);
    const r = runMode(state, m, 40);
    expect(r.mode.length).toBe(0);
    expect(m.hud().timeLeft).toBeNull();
  });

  it('a goal counts and the puck returns to center while the skater keeps skating', () => {
    const state = freshState();
    const m = new FreePractice();
    m.start(state);
    const r = runMode(state, m, 0.5, openNetShot(state));
    expect(count(r.sim, 'goal')).toBe(1);
    expect(m.stats.goals).toBe(1);
    const skaterBefore = { ...state.skaters[0].pos };
    runMode(state, m, PRACTICE_GOAL_PAUSE);
    expect(state.puck.pos).toEqual(startPositions(state.rink).puck);
    expect(state.puck.scored).toBe(false);
    expect(Math.abs(state.skaters[0].pos.y - skaterBefore.y)).toBeLessThan(150); // not teleported to start
  });

  it('a covered puck is swept back into play', () => {
    const state = freshState();
    const m = new FreePractice();
    m.start(state);
    state.skaters[0].pos = { x: 0, y: 400 };
    const gk = state.goalie;
    state.puck.pos = { x: gk.pos.x, y: gk.pos.y + state.tuning.goalie.radius + state.puck.radius + 2 };
    const r = runMode(state, m, state.tuning.goalie.coverTime + PRACTICE_CLEAR_DELAY + 0.2);
    expect(r.mode.some((e) => e.type === 'goalieClear')).toBe(true);
    expect(state.puck.covered).toBe(false);
  });

  it('manual reset puts everything back', () => {
    const state = freshState();
    const m = new FreePractice();
    m.start(state);
    runMode(state, m, 1, { move: { x: 1, y: -1 } });
    m.reset(state);
    expect(state.skaters[0].pos).toEqual(startPositions(state.rink).skater);
    expect(state.puck.pos).toEqual(startPositions(state.rink).puck);
  });
});
