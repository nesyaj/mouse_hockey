import { describe, expect, it } from 'vitest';
import { evaluatePass, routeAroundNets, SkaterAI } from '../src/ai/skater';
import { TeamCoordinator } from '../src/ai/team';
import type { PlayerCommand } from '../src/core/commands';
import { runStep } from '../src/core/control';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, HOME_TEAM, ownGoalOf, type GameState } from '../src/core/state';
import { distance } from '../src/core/vec2';
import { Match } from '../src/modes/match';
import { DT } from './helpers';
import { freezeGoalies, give, place, sk, soak2v2, teamState } from './teamHelpers';

/** Step a 2v2 state with the given AIs; any skater without an AI stands still. */
function runAIs(state: GameState, ais: SkaterAI[], seconds: number, extra: Record<string, PlayerCommand> = {}) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const cmds: Record<string, PlayerCommand> = { ...extra };
    for (const a of ais) cmds[a.skaterId] = a.command(state, DT);
    step(state, cmds, DT);
  }
}

describe('team roles (Checkpoint 3C)', () => {
  it('exactly one pursuer per team on a loose puck; the other covers', () => {
    const s = teamState();
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      const c = new TeamCoordinator(team);
      c.update(s);
      const roles = Object.values(c.roles);
      expect(roles.filter((r) => r === 'pursuer')).toHaveLength(1);
      expect(roles.filter((r) => r === 'cover')).toHaveLength(1);
    }
  });

  it('roles change with possession: carrier and support for the team with the puck', () => {
    const s = teamState();
    const home = new TeamCoordinator(HOME_TEAM);
    const away = new TeamCoordinator(AWAY_TEAM);
    give(s, sk(s, 'home-2'));
    s.time += DT;
    home.update(s);
    away.update(s);
    expect(home.roles).toEqual({ 'home-1': 'support', 'home-2': 'carrier' });
    expect(Object.values(away.roles).sort()).toEqual(['cover', 'pursuer']);
  });

  it('the chaser does not flip-flop: a teammate must be clearly closer for the commitment time', () => {
    const s = teamState();
    s.tuning.team.roleCommitment = 0.4;
    s.tuning.team.roleMargin = 40;
    const c = new TeamCoordinator(HOME_TEAM);
    s.puck.pos = { x: 0, y: 200 };
    place(sk(s, 'home-1'), { x: 0, y: 250 });
    place(sk(s, 'home-2'), { x: 0, y: 400 });
    c.update(s);
    expect(c.roles['home-1']).toBe('pursuer');
    // home-2 becomes clearly closer, but only for 0.3 s: no swap.
    place(sk(s, 'home-2'), { x: 0, y: 210 });
    for (let i = 0; i < 36; i++) {
      s.time += DT;
      c.update(s);
      expect(c.roles['home-1']).toBe('pursuer');
    }
    // Distances jitter back and forth: still no swap.
    place(sk(s, 'home-2'), { x: 0, y: 260 });
    for (let i = 0; i < 60; i++) {
      s.time += DT;
      c.update(s);
    }
    expect(c.roles['home-1']).toBe('pursuer');
    // Clearly closer for longer than the commitment: swap.
    place(sk(s, 'home-2'), { x: 0, y: 205 });
    for (let i = 0; i < 60; i++) {
      s.time += DT;
      c.update(s);
    }
    expect(c.roles['home-2']).toBe('pursuer');
    expect(c.roles['home-1']).toBe('cover');
  });

  it('the human counts: if the human is chasing the loose puck, the AI teammate covers instead of swarming', () => {
    const s = teamState();
    const m = new Match(3, { layout: 'team2' });
    m.start(s);
    m.phase = 'live';
    s.puck.pos = { x: -150, y: 300 };
    place(sk(s, 'home-1'), { x: -120, y: 300 }); // the human, right on the puck
    place(sk(s, 'home-2'), { x: 100, y: 200 });
    for (let i = 0; i < 60; i++) runStep(s, m, { cmd: { move: { x: -1, y: 0 }, aim: { x: 0, y: -600 }, shoot: false }, switchPressed: false }, DT);
    const mate = m.ais.find((a) => a.skaterId === 'home-2')!;
    expect(['cover', 'support']).toContain(mate.role);
    expect(mate.behavior === 'chase').toBe(false);
  });
});

describe('team behaviors (Checkpoint 3C)', () => {
  it('support: the AI teammate trails the carrier at a useful passing distance', () => {
    const s = teamState();
    freezeGoalies(s);
    const team = new TeamCoordinator(AWAY_TEAM);
    const ai = new SkaterAI('away-2', 3, { team });
    give(s, sk(s, 'away-1'), { x: 100, y: 0 }, { x: 0, y: 600 });
    place(sk(s, 'home-1'), { x: -200, y: 500 });
    place(sk(s, 'home-2'), { x: 200, y: 500 });
    runAIs(s, [ai], 2);
    expect(ai.behavior).toBe('support');
    const d = distance(sk(s, 'away-2').pos, sk(s, 'away-1').pos);
    expect(d).toBeGreaterThan(90);
    expect(d).toBeLessThan(260);
    // Trailing: not ahead of the carrier (the away team attacks down, +y).
    expect(sk(s, 'away-2').pos.y).toBeLessThan(sk(s, 'away-1').pos.y);
  });

  it('cover: the second defender holds the space between the puck and its own goal', () => {
    const s = teamState();
    freezeGoalies(s);
    const team = new TeamCoordinator(AWAY_TEAM);
    const ais = [new SkaterAI('away-1', 3, { team }), new SkaterAI('away-2', 4, { team })];
    give(s, sk(s, 'home-1'), { x: 60, y: -150 }, { x: 0, y: -600 });
    place(sk(s, 'home-2'), { x: -150, y: -250 });
    place(sk(s, 'away-1'), { x: 40, y: -260 });
    place(sk(s, 'away-2'), { x: -40, y: -320 });
    runAIs(s, ais, 1.5, { 'home-1': { move: { x: 0, y: 0 }, aim: { x: 0, y: -600 }, shoot: false } });
    const cover = ais.find((a) => a.role === 'cover')!;
    const me = sk(s, cover.skaterId);
    const own = ownGoalOf(s, AWAY_TEAM);
    expect(cover.behavior).toBe('cover');
    // Closer to its own goal than the puck is, and not chasing the carrier.
    expect(distance(me.pos, own.center)).toBeLessThan(distance(s.puck.pos, own.center));
    expect(distance(me.pos, s.puck.pos)).toBeGreaterThan(60);
  });

  it('passes through an open lane to a teammate with the better chance', () => {
    const s = teamState();
    freezeGoalies(s);
    const team = new TeamCoordinator(AWAY_TEAM);
    const ai = new SkaterAI('away-1', 9, { team });
    s.tuning.ai.decisionNoise = 0;
    give(s, sk(s, 'away-1'), { x: -230, y: 300 }, { x: 0, y: 600 });
    place(sk(s, 'away-2'), { x: 40, y: 430 }); // in the slot
    place(sk(s, 'home-1'), { x: -230, y: 250 }); // pressure from behind
    place(sk(s, 'home-2'), { x: 250, y: 100 });
    let passed = false;
    for (let i = 0; i < 120 && !passed; i++) {
      const cmd = ai.command(s, DT);
      if (cmd.pass) passed = true;
      step(s, { 'away-1': cmd }, DT);
    }
    expect(passed).toBe(true);
  });

  it('does not pass into a blocked lane', () => {
    const s = teamState();
    freezeGoalies(s);
    const mate = sk(s, 'away-2');
    place(mate, { x: 150, y: 300 });
    const from = { x: -150, y: 300 };
    const open = evaluatePass(s, from, mate, [], s.goals[1], s.goalies[1].pos);
    const blocked = evaluatePass(s, from, mate, [{ pos: { x: 0, y: 305 } }], s.goals[1], s.goalies[1].pos);
    expect(open.open).toBe(1);
    expect(blocked.open).toBe(0);
    expect(blocked.value).toBe(0);
  });

  it('goes around the net for a puck behind it instead of pressing into the net', () => {
    const s = teamState();
    const top = s.goals[0];
    const me = sk(s, 'home-1');
    place(me, { x: 10, y: top.lineY + 60 });
    const wp = routeAroundNets(s, me, { x: 20, y: top.lineY - 50 });
    expect(Math.abs(wp.x)).toBeGreaterThan(s.rink.goal.width / 2);
    // Once beside the net, it heads straight for the puck.
    place(me, { x: 90, y: top.lineY - 10 });
    expect(routeAroundNets(s, me, { x: 20, y: top.lineY - 50 })).toEqual({ x: 20, y: top.lineY - 50 });
  });

  it('a skater handed back from the human decides afresh (no stale behavior)', () => {
    const s = teamState();
    const team = new TeamCoordinator(HOME_TEAM);
    const ai = new SkaterAI('home-2', 1, { team });
    for (let i = 0; i < 30; i++) ai.observe(s, DT);
    expect(ai.behavior).toBe('wait');
    ai.command(s, DT);
    expect(ai.behavior).not.toBe('wait');
  });
});

describe('headless 2v2 (Checkpoint 3C)', () => {
  it('same seed, same match', () => {
    const a = soak2v2(4, 30);
    const b = soak2v2(4, 30);
    expect(a).toEqual(b);
  });

  for (const rival of ['easy', 'normal', 'hard'] as const) {
    it(`AI vs AI (${rival} rivals): both teams pass, nothing stalls or goes invalid, no swarming`, () => {
      const r = soak2v2(2, 120, rival);
      expect(r.invalid).toBe(0);
      expect(r.passes).toBeGreaterThan(5);
      expect(r.completions).toBeGreaterThan(0);
      expect(r.goals.home + r.goals.away).toBeGreaterThan(0);
      expect(r.longestStall).toBeLessThan(8);
      expect(r.swarmShare).toBeLessThan(0.15);
      expect(r.doublePursuitShare).toBeLessThan(0.05);
      expect(r.maxOverlap).toBeLessThan(6);
    });
  }
});
