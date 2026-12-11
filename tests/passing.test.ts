import { describe, expect, it } from 'vitest';
import { step } from '../src/core/simulation';
import { HOME_TEAM } from '../src/core/state';
import { length } from '../src/core/vec2';
import { Match } from '../src/modes/match';
import { passLeadPoint, passRelease } from '../src/physics/passing';
import { releaseVelocity } from '../src/physics/possession';
import { createSkater } from '../src/entities/skater';
import { count, DT, freshState, holdPuckAt, run } from './helpers';
import { freezeGoalies, give, place, runTeam, sk, teamState } from './teamHelpers';

/** Standard setup: home-1 carries at (-120, 250), home-2 waits at (120, 250), rivals far away. */
function setup() {
  const s = teamState();
  freezeGoalies(s);
  place(sk(s, 'away-1'), { x: 250, y: -500 });
  place(sk(s, 'away-2'), { x: -250, y: -500 });
  place(sk(s, 'home-2'), { x: 120, y: 250 });
  give(s, sk(s, 'home-1'), { x: -120, y: 250 }, { x: 0, y: -600 });
  return s;
}

describe('pass release (Checkpoint 3B)', () => {
  it('the puck leaves at pass speed toward the target, even while the passer is skating', () => {
    const passSpeed = 600;
    for (const vel of [{ x: 0, y: 0 }, { x: 0, y: -330 }, { x: 250, y: 200 }]) {
      const r = passRelease({ x: 0, y: 0 }, { x: 300, y: -100 }, vel, 0.55, passSpeed, { x: 1, y: 0 });
      const v = releaseVelocity(r.dir, r.speed, vel, 0.55);
      expect(length(v)).toBeCloseTo(passSpeed, 6);
      expect(Math.atan2(v.y, v.x)).toBeCloseTo(Math.atan2(-100, 300), 6);
    }
  });

  it('leads a moving receiver, but never by more than maxLeadTime', () => {
    const r = createSkater('r', HOME_TEAM, { x: 300, y: 0 });
    r.vel = { x: 0, y: -300 };
    // Travel time is 300 / 600 = 0.5 s, capped at 0.35 s: lead 300 u/s x 0.35 s = 105 u.
    expect(passLeadPoint({ x: 0, y: 0 }, r, 600, 0.35)).toEqual({ x: 300, y: -105 });
    // A short pass leads by its own travel time.
    expect(passLeadPoint({ x: 240, y: 0 }, r, 600, 0.35).y).toBeCloseTo(-30, 6);
    // No lead when disabled.
    expect(passLeadPoint({ x: 0, y: 0 }, r, 600, 0)).toEqual({ x: 300, y: 0 });
  });

  it('E sends a real puck that the teammate collects under normal pickup rules', () => {
    const s = setup();
    const ev = runTeam(s, 1, { 'home-1': { pass: true } });
    const rel = ev.find((e) => e.type === 'release');
    expect(rel).toMatchObject({ kind: 'pass', skaterId: 'home-1', targetId: 'home-2' });
    expect(count(ev, 'passComplete')).toBe(1);
    expect(s.puck.carrierId).toBe('home-2');
    // It travelled: it took a while to arrive.
    const pickupIndex = ev.findIndex((e) => e.type === 'pickup');
    expect(pickupIndex).toBeGreaterThan(0);
  });

  it('a pass is not a shot: no save is credited and the pass does not arm the shot counter', () => {
    const s = setup();
    runTeam(s, DT, { 'home-1': { pass: true } });
    expect(s.puck.liveShotId).toBe(0);
    expect(s.puck.releaseKind).toBe('pass');
  });

  it('an opponent standing in the lane intercepts the pass', () => {
    const s = setup();
    place(sk(s, 'away-1'), { x: 0, y: 252 });
    const ev = runTeam(s, 1, { 'home-1': { pass: true } });
    expect(count(ev, 'interception')).toBe(1);
    expect(s.puck.carrierId).toBe('away-1');
    expect(count(ev, 'shotBlock')).toBe(0); // pass speed is below the shot-block threshold
  });

  it('a pass nobody reaches stays live off the boards', () => {
    const s = setup();
    // Receiver skates hard away right after the pass, so the puck misses.
    const ev = runTeam(s, 1.2, { 'home-1': { pass: true }, 'home-2': { move: { x: 0, y: 1 } } });
    expect(count(ev, 'passComplete')).toBe(0);
    expect(count(ev, 'pickup')).toBe(0);
    // Loose and live past the receiver's spot, heading for the boards.
    expect(s.puck.carrierId).toBeNull();
    expect(s.puck.pos.x).toBeGreaterThan(200);
    expect(s.puck.scored || s.puck.covered).toBe(false);
  });

  it('shoot and pass on the same step: the shot wins, and only one release happens', () => {
    const s = setup();
    const ev = runTeam(s, DT, { 'home-1': { pass: true, shoot: true, aim: { x: 0, y: -600 } } });
    const releases = ev.filter((e) => e.type === 'release');
    expect(releases).toHaveLength(1);
    expect(releases[0]).toMatchObject({ kind: 'shot' });
  });

  it('with no teammate (Free Practice) E does nothing', () => {
    const s = freshState();
    holdPuckAt(s, { x: 0, y: 200 }, { x: 0, y: -600 });
    const ev = step(s, { player: { move: { x: 0, y: 0 }, aim: { x: 0, y: -600 }, shoot: false, pass: true } }, DT);
    expect(count(ev, 'release')).toBe(0);
    expect(s.puck.carrierId).toBe('player');
    run(s, 0.1);
  });

  it('match stats keep passes and shots apart', () => {
    const s = setup();
    const m = new Match(5, { layout: 'team2' });
    m.phase = 'live';
    const ev = runTeam(s, 1, { 'home-1': { pass: true } });
    m.afterStep(s, ev, DT);
    expect(m.stats[HOME_TEAM]).toMatchObject({ passes: 1, completions: 1, shots: 0 });
    expect(m.hud(s).stats.find(([l]) => l === 'Passes')?.[1]).toBe('1/1 - 0/0');
  });
});
