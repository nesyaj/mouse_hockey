import { describe, expect, it } from 'vitest';
import { goalieZoneWorld, updateGoalie } from '../src/ai/goalie';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, HOME_TEAM, PLAYER_ID, RIVAL_ID, setLayout } from '../src/core/state';
import { createPuck } from '../src/entities/puck';
import { buildGoal, mirrorY } from '../src/physics/colliders';
import { isInGoal } from '../src/physics/puck';
import { count, DT, freshState } from './helpers';
import { freezeGoalies, holdPuck, park, playerOf, rivalOf, runVersus, versusState } from './versusHelpers';

describe('1v1 layout (Checkpoint 2A)', () => {
  it('has two goals, two goalies, and one skater per team at mirrored spots', () => {
    const s = versusState();
    expect(s.goals.map((g) => [g.end, g.team])).toEqual([['top', AWAY_TEAM], ['bottom', HOME_TEAM]]);
    expect(s.goalies.map((g) => [g.team, g.goalIndex])).toEqual([[AWAY_TEAM, 0], [HOME_TEAM, 1]]);
    expect(s.skaters.map((k) => [k.id, k.team])).toEqual([[PLAYER_ID, HOME_TEAM], [RIVAL_ID, AWAY_TEAM]]);
    expect(rivalOf(s).pos).toEqual(mirrorY(playerOf(s).pos));
    expect(s.goalies[1].pos).toEqual(mirrorY(s.goalies[0].pos));
    // Round 1 shorthands still point at the top goal and goalie.
    expect(s.goal).toBe(s.goals[0]);
    expect(s.goalie).toBe(s.goalies[0]);
  });

  it('the bottom goal is an exact mirror of the top goal', () => {
    const s = versusState();
    const [top, bottom] = s.goals;
    expect(bottom.lineY).toBe(-top.lineY);
    expect(bottom.backY).toBe(-top.backY);
    expect(bottom.facing).toBe(-1);
    bottom.colliders.forEach((c, i) => {
      expect(c.a).toEqual(mirrorY(top.colliders[i].a));
      expect(c.kind).toBe(top.colliders[i].kind);
    });
  });

  it('switching layouts keeps tuning and returns Free Practice to exactly one goal', () => {
    const s = freshState();
    const tuning = s.tuning;
    setLayout(s, 'versus');
    expect(s.goals.length).toBe(2);
    setLayout(s, 'single');
    expect(s.goals.length).toBe(1);
    expect(s.goalies.length).toBe(1);
    expect(s.skaters.length).toBe(1);
    expect(s.tuning).toBe(tuning);
  });
});

describe('goalie reuse at the bottom end', () => {
  it('the bottom goalie mirrors the top goalie exactly for mirrored puck motion', () => {
    const s = versusState();
    const [top, bottom] = s.goalies;
    const t = s.tuning.goalie;
    // A puck drifting across the slot, then a shot at the net, seen from both ends.
    const puck = createPuck({ x: -150, y: s.goals[0].lineY + 260 });
    puck.vel = { x: 220, y: -40 };
    for (let i = 0; i < 240; i++) {
      if (i === 120) puck.vel = { x: -300, y: -1100 };
      puck.pos = { x: puck.pos.x + puck.vel.x * DT, y: puck.pos.y + puck.vel.y * DT };
      const mirrored = { ...puck, pos: mirrorY(puck.pos), vel: mirrorY(puck.vel) };
      updateGoalie(top, puck, s.goals[0], t, s.rink.goal.width, DT);
      updateGoalie(bottom, mirrored, s.goals[1], t, s.rink.goal.width, DT);
      expect(bottom.pos).toEqual(mirrorY(top.pos));
      expect(bottom.intent).toBe(top.intent);
    }
  });

  it('the bottom goalie stays in its own mirrored zone', () => {
    const s = versusState();
    const z = goalieZoneWorld(s.goals[1], s.tuning.goalie);
    expect(z.a.y).toBeGreaterThan(s.goals[1].lineY - 20);
    expect(z.c.y).toBeLessThan(s.goals[1].lineY); // apex points up toward center ice
  });
});

describe('scoring at both ends', () => {
  it('isInGoal works at the bottom goal', () => {
    const g = buildGoal(versusState().rink, 'bottom');
    const r = 6;
    expect(isInGoal({ x: 0, y: g.lineY + r + 0.1 }, r, g)).toBe(true);
    expect(isInGoal({ x: 0, y: g.lineY + r - 0.1 }, r, g)).toBe(false);
    expect(isInGoal({ x: g.rightX + 1, y: g.lineY + r + 2 }, r, g)).toBe(false);
  });

  it('the player scores on the top goal and the event names the defending team', () => {
    const s = versusState();
    freezeGoalies(s);
    s.goalies[0].pos = { x: -50, y: s.goals[0].lineY + 9 };
    park(rivalOf(s));
    const target = { x: 25, y: s.goals[0].lineY - 10 };
    holdPuck(s, playerOf(s), { x: 40, y: s.goals[0].lineY + 200 }, target);
    const ev = runVersus(s, 1.5, { [PLAYER_ID]: { aim: target, shoot: true } });
    const goal = ev.find((e) => e.type === 'goal');
    expect(goal).toMatchObject({ goalIndex: 0, team: AWAY_TEAM });
    expect(count(ev, 'goal')).toBe(1);
  });

  it('the rival scores on the bottom goal with the same shooting rules', () => {
    const s = versusState();
    freezeGoalies(s);
    s.goalies[1].pos = { x: -50, y: s.goals[1].lineY - 9 };
    park(playerOf(s));
    const target = { x: 25, y: s.goals[1].lineY + 10 };
    holdPuck(s, rivalOf(s), { x: 40, y: s.goals[1].lineY - 200 }, target);
    const ev = runVersus(s, 1.5, { [RIVAL_ID]: { aim: target, shoot: true } });
    expect(ev.find((e) => e.type === 'goal')).toMatchObject({ goalIndex: 1, team: HOME_TEAM });
  });
});

describe('same physics for both teams', () => {
  it('mirrored commands produce exactly mirrored skating, including board bounces', () => {
    const s = versusState();
    for (let i = 0; i < 240; i++) {
      const mv = { x: Math.cos(i / 25), y: 0.4 };
      step(s, { [PLAYER_ID]: { move: mv, aim: { x: 0, y: 0 }, shoot: false }, [RIVAL_ID]: { move: mirrorY(mv), aim: { x: 0, y: 0 }, shoot: false } }, DT);
      const p = playerOf(s);
      const r = rivalOf(s);
      expect(r.pos.x).toBeCloseTo(p.pos.x, 9);
      expect(r.pos.y).toBeCloseTo(-p.pos.y, 9);
    }
  });

  it('simulation results do not depend on camera settings in 1v1 either', () => {
    const a = versusState();
    const b = versusState();
    b.tuning.camera.viewHeight = 1500;
    b.tuning.camera.attackBias = 0;
    for (let i = 0; i < 400; i++) {
      const c = { move: { x: Math.sin(i / 30), y: -1 }, aim: { x: 0, y: -600 }, shoot: i === 300 };
      const r = { move: { x: 0, y: 1 }, aim: { x: 0, y: 600 }, shoot: false };
      step(a, { [PLAYER_ID]: c, [RIVAL_ID]: r }, DT);
      step(b, { [PLAYER_ID]: c, [RIVAL_ID]: r }, DT);
    }
    expect(b.skaters).toEqual(a.skaters);
    expect(b.puck).toEqual(a.puck);
    expect(b.goalies.map((g) => g.pos)).toEqual(a.goalies.map((g) => g.pos));
  });
});

describe('skater collisions', () => {
  function headOn(order: 'normal' | 'swapped') {
    const s = versusState();
    s.puck.pos = { x: 250, y: 600 };
    const p = playerOf(s);
    const r = rivalOf(s);
    p.pos = { x: 0, y: 40 };
    r.pos = { x: 3, y: -40 };
    p.vel = { x: 0, y: -300 };
    r.vel = { x: 0, y: 200 };
    if (order === 'swapped') s.skaters.reverse();
    const ev = runVersus(s, 0.4);
    return { s, p, r, ev };
  }

  it('conserves momentum, separates the mice, and emits a bump', () => {
    const s = versusState();
    s.tuning.skating.friction = 0; // isolate the collision
    s.puck.pos = { x: 250, y: 600 };
    const p = playerOf(s);
    const r = rivalOf(s);
    p.pos = { x: 0, y: 20 };
    r.pos = { x: 0, y: -20 };
    p.vel = { x: 0, y: -300 };
    r.vel = { x: 0, y: 100 };
    const before = p.vel.y + r.vel.y;
    const ev = runVersus(s, 0.1);
    expect(p.vel.y + r.vel.y).toBeCloseTo(before, 6);
    expect(Math.hypot(p.pos.x - r.pos.x, p.pos.y - r.pos.y)).toBeGreaterThanOrEqual(p.radius + r.radius - 1e-6);
    expect(count(ev, 'skaterBump')).toBe(1);
  });

  it('gives the same result whichever skater is listed first', () => {
    const a = headOn('normal');
    const b = headOn('swapped');
    expect(b.p.pos.x).toBeCloseTo(a.p.pos.x, 9);
    expect(b.p.pos.y).toBeCloseTo(a.p.pos.y, 9);
    expect(b.r.vel.y).toBeCloseTo(a.r.vel.y, 9);
  });

  it('never lets mice pass through each other, even charging at full speed', () => {
    const s = versusState();
    s.puck.pos = { x: 250, y: 600 };
    const p = playerOf(s);
    const r = rivalOf(s);
    p.pos = { x: 0, y: 150 };
    r.pos = { x: 0, y: -150 };
    for (let i = 0; i < 240; i++) {
      step(s, { [PLAYER_ID]: { move: { x: 0, y: -1 }, aim: { x: 0, y: 0 }, shoot: false }, [RIVAL_ID]: { move: { x: 0, y: 1 }, aim: { x: 0, y: 0 }, shoot: false } }, DT);
      expect(p.pos.y).toBeGreaterThan(r.pos.y); // still on their own sides
      expect(Math.hypot(p.pos.x - r.pos.x, p.pos.y - r.pos.y)).toBeGreaterThanOrEqual(p.radius + r.radius - 1e-6);
      expect(Number.isFinite(p.pos.x + p.pos.y + r.pos.x + r.pos.y)).toBe(true);
    }
  });
});

describe('fair loose-puck rules', () => {
  it('when both skaters can reach a loose puck, the nearer one gets it (not the first listed)', () => {
    const s = versusState();
    s.puck.pos = { x: 0, y: 0 };
    playerOf(s).pos = { x: 0, y: 30 };
    rivalOf(s).pos = { x: 0, y: -20 };
    runVersus(s, DT);
    expect(s.puck.carrierId).toBe(RIVAL_ID);
  });

  it('a fast opposing shot bounces off a skater instead of being caught (shot block)', () => {
    const s = versusState();
    const p = playerOf(s);
    const r = rivalOf(s);
    park(r, { x: 0, y: -100 });
    holdPuck(s, p, { x: 0, y: 150 }, { x: 0, y: -600 });
    const ev = runVersus(s, 0.3, { [PLAYER_ID]: { aim: { x: 0, y: -600 }, shoot: true } });
    expect(count(ev, 'shotBlock')).toBe(1);
    // The block slowed the puck below catchable speed, so the defender then collects it legitimately.
    const block = ev.findIndex((e) => e.type === 'shotBlock');
    const pickupAfter = ev.findIndex((e, i) => i > block && e.type === 'pickup');
    expect(pickupAfter).toBeGreaterThan(block);
  });

  it('a slow opposing puck is picked up normally', () => {
    const s = versusState();
    const r = rivalOf(s);
    s.puck.lastCarrierTeam = HOME_TEAM;
    s.puck.pos = { x: 0, y: -60 };
    s.puck.vel = { x: 0, y: -300 };
    park(r, { x: 0, y: -100 });
    const ev = runVersus(s, 0.1);
    expect(count(ev, 'shotBlock')).toBe(0);
    expect(s.puck.carrierId).toBe(RIVAL_ID);
  });

  it('only the opposing goalie knocks a carried puck loose; your own goalie does not', () => {
    const s = versusState();
    const p = playerOf(s);
    park(rivalOf(s));
    const own = s.goalies[1];
    // Carry the puck right into our own goalie.
    holdPuck(s, p, { x: own.pos.x, y: own.pos.y - 45 }, own.pos);
    const ev = runVersus(s, 0.6, { [PLAYER_ID]: { move: { x: 0, y: 1 }, aim: own.pos } });
    expect(count(ev, 'knockLoose')).toBe(0);
    expect(s.puck.carrierId).toBe(PLAYER_ID);
  });
});
