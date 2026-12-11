import { describe, expect, it } from 'vitest';
import type { Controller, PlayerCommand } from '../src/core/commands';
import { runStep, updateControl, type HumanInput } from '../src/core/control';
import type { ModeEvent, SimEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, HOME_TEAM, PLAYER_ID, restartWithPossession, RIVAL_ID, setLayout, TEAM2_IDS, type GameState } from '../src/core/state';
import { distance } from '../src/core/vec2';
import { mirrorY } from '../src/physics/colliders';
import { resolveSkaterCollisions } from '../src/physics/contact';
import { updatePossession } from '../src/physics/possession';
import type { GameMode, HudModel } from '../src/modes/mode';
import { DT, freshState } from './helpers';
import { versusState } from './versusHelpers';
import { give, place, sk, teamState } from './teamHelpers';

const noOverlaps = (s: GameState): boolean =>
  s.skaters.every((a, i) => s.skaters.every((b, j) => j <= i || distance(a.pos, b.pos) > a.radius + b.radius));

const human = (cmd: Partial<PlayerCommand> = {}, switchPressed = false): HumanInput => ({
  cmd: { move: cmd.move ?? { x: 0, y: 0 }, aim: cmd.aim ?? { x: 0, y: -600 }, shoot: cmd.shoot ?? false, pass: cmd.pass ?? false, steal: cmd.steal ?? false },
  switchPressed,
});

describe('2v2 layout and restarts (Checkpoint 3A)', () => {
  it('puts six mice on the ice: four skaters with stable ids and two goalies', () => {
    const s = teamState();
    expect(s.skaters.map((k) => [k.id, k.team])).toEqual([
      ['home-1', HOME_TEAM], ['home-2', HOME_TEAM], ['away-1', AWAY_TEAM], ['away-2', AWAY_TEAM],
    ]);
    expect(s.goalies.length).toBe(2);
    expect(s.goals.map((g) => g.end)).toEqual(['top', 'bottom']);
    expect(s.controlledId).toBe('home-1');
  });

  it('faceoff slots are mirrored across center ice and never overlap', () => {
    const s = teamState();
    TEAM2_IDS.home.forEach((id, i) => expect(sk(s, TEAM2_IDS.away[i]).pos).toEqual(mirrorY(sk(s, id).pos)));
    expect(noOverlaps(s)).toBe(true);
    // The two centers are the same distance from the puck.
    expect(distance(sk(s, 'home-1').pos, s.puck.pos)).toBe(distance(sk(s, 'away-1').pos, s.puck.pos));
  });

  for (const conceding of [HOME_TEAM, AWAY_TEAM]) {
    it(`restart after a goal (${conceding} conceded): mirrored, non-overlapping, conceding team carries`, () => {
      const s = teamState();
      restartWithPossession(s, conceding);
      expect(noOverlaps(s)).toBe(true);
      const carrier = sk(s, s.puck.carrierId!);
      expect(carrier.team).toBe(conceding);
      expect(carrier.id).toBe(conceding === HOME_TEAM ? 'home-1' : 'away-1');
      // Every skater is on its own side of center ice.
      for (const k of s.skaters) expect(k.team === HOME_TEAM ? k.pos.y > 0 : k.pos.y < 0).toBe(true);
      // Mirror check against the opposite restart.
      const t = teamState();
      restartWithPossession(t, conceding === HOME_TEAM ? AWAY_TEAM : HOME_TEAM);
      TEAM2_IDS.home.forEach((id, i) => expect(sk(t, TEAM2_IDS.away[i]).pos).toEqual(mirrorY(sk(s, id).pos)));
      if (conceding === HOME_TEAM) expect(s.controlledId).toBe('home-1');
    });
  }

  it('switching layouts keeps tuning; 1v1 and Free Practice keep their Round 2 rosters', () => {
    const s = freshState();
    const tuning = s.tuning;
    setLayout(s, 'team2');
    expect(s.skaters.length).toBe(4);
    setLayout(s, 'versus');
    expect(s.skaters.map((k) => k.id)).toEqual([PLAYER_ID, RIVAL_ID]);
    expect(s.controlledId).toBe(PLAYER_ID);
    setLayout(s, 'single');
    expect(s.skaters.map((k) => k.id)).toEqual([PLAYER_ID]);
    expect(s.tuning).toBe(tuning);
  });
});

describe('human control and switching (Checkpoint 3B)', () => {
  it('a friendly skater gaining the puck takes control automatically', () => {
    const s = teamState();
    give(s, sk(s, 'home-2'));
    const ev = updateControl(s, false);
    expect(s.controlledId).toBe('home-2');
    expect(ev).toEqual({ type: 'controlSwitch', from: 'home-1', to: 'home-2', reason: 'possession' });
  });

  it('Q is ignored while a friendly skater has the puck', () => {
    const s = teamState();
    give(s, sk(s, 'home-1'));
    expect(updateControl(s, true)).toBeNull();
    expect(s.controlledId).toBe('home-1');
  });

  it('Q toggles between the two friendly skaters when the puck is loose or the rivals have it', () => {
    const s = teamState();
    expect(updateControl(s, true)).toMatchObject({ to: 'home-2', reason: 'manual' });
    expect(updateControl(s, true)).toMatchObject({ to: 'home-1', reason: 'manual' });
    give(s, sk(s, 'away-1'));
    expect(updateControl(s, true)).toMatchObject({ to: 'home-2' });
    // No automatic switching without Q, however distances change.
    place(sk(s, 'home-1'), { x: s.puck.pos.x + 20, y: s.puck.pos.y + 20 });
    expect(updateControl(s, false)).toBeNull();
    expect(s.controlledId).toBe('home-2');
  });

  it('never selects a goalie or a rival', () => {
    const s = teamState();
    for (let i = 0; i < 6; i++) {
      updateControl(s, true);
      expect(['home-1', 'home-2']).toContain(s.controlledId);
    }
    give(s, sk(s, 'away-2'));
    updateControl(s, false);
    expect(['home-1', 'home-2']).toContain(s.controlledId);
  });

  it('control stays with the passer while the pass is in flight, then moves to the receiver on pickup', () => {
    const s = teamState();
    place(sk(s, 'away-1'), { x: 250, y: -400 });
    place(sk(s, 'away-2'), { x: -250, y: -400 });
    give(s, sk(s, 'home-1'), { x: -100, y: 200 }, { x: 100, y: 200 });
    place(sk(s, 'home-2'), { x: 100, y: 200 });
    const mode = passthroughMode([]);
    const events = runStep(s, mode, human({ pass: true }), DT);
    expect(events.some((e) => e.type === 'release' && e.kind === 'pass')).toBe(true);
    let switchedAt = -1;
    for (let i = 0; i < 120 && switchedAt < 0; i++) {
      const before = s.puck.carrierId;
      const ev = runStep(s, mode, human(), DT);
      if (before === null) expect(s.controlledId === 'home-1' || ev.some((e) => e.type === 'controlSwitch')).toBe(true);
      if (ev.some((e) => e.type === 'controlSwitch')) switchedAt = i;
    }
    expect(switchedAt).toBeGreaterThan(0);
    expect(s.controlledId).toBe('home-2');
    expect(s.puck.carrierId).toBe('home-2');
  });

  it('every skater gets exactly one command per step; the controlled skater only gets the human one', () => {
    const s = teamState();
    const calls: Record<string, { command: number; observe: number }> = {};
    const ctrls = s.skaters.map((k) => fakeController(k.id, calls));
    const mode = passthroughMode(ctrls);
    for (let i = 0; i < 30; i++) runStep(s, mode, human({ move: { x: 1, y: 0 } }, i === 10), DT);
    expect(calls['home-1']).toEqual({ command: 20, observe: 10 });
    expect(calls['home-2']).toEqual({ command: 10, observe: 20 });
    expect(calls['away-1']).toEqual({ command: 30, observe: 0 });
    // The human's "skate right" went to home-1 for 10 steps, then to home-2.
    expect(sk(s, 'home-2').vel.x).toBeGreaterThan(0);
  });

  it('a switch drops queued shoot/pass/steal so nothing fires from the wrong skater, and keeps velocity and cooldowns', () => {
    const s = teamState();
    give(s, sk(s, 'home-2'), { x: 0, y: 200 });
    const mate = sk(s, 'home-2');
    mate.vel = { x: 40, y: -30 };
    mate.stealCooldown = 0.5;
    const ev = runStep(s, passthroughMode([]), human({ shoot: true, aim: { x: 0, y: -600 } }), DT);
    expect(ev[0]).toMatchObject({ type: 'controlSwitch', to: 'home-2' });
    expect(ev.some((e) => e.type === 'release')).toBe(false);
    expect(s.puck.carrierId).toBe('home-2');
    expect(mate.stealCooldown).toBeCloseTo(0.5 - DT, 9);
    // The next click does shoot.
    const ev2 = runStep(s, passthroughMode([]), human({ shoot: true, aim: { x: 0, y: -600 } }), DT);
    expect(ev2.some((e) => e.type === 'release' && e.kind === 'shot' && e.skaterId === 'home-2')).toBe(true);
  });

  it('in 1v1 and Free Practice control never leaves the player', () => {
    for (const s of [versusState(), freshState()]) {
      for (let i = 0; i < 5; i++) expect(updateControl(s, true)).toBeNull();
      expect(s.controlledId).toBe(PLAYER_ID);
    }
  });
});

describe('neutral pickup ties (Checkpoint 3B)', () => {
  it('2v2: on an exact tie the team that did not last touch the puck wins; otherwise it alternates', () => {
    const s = teamState();
    const a = sk(s, 'home-1');
    const b = sk(s, 'away-1');
    const tie = (last: string | null) => {
      s.puck.carrierId = null;
      s.puck.pos = { x: 0, y: 0 };
      s.puck.vel = { x: 0, y: 0 };
      s.puck.lastCarrierTeam = last;
      place(a, { x: -20, y: 0 });
      place(b, { x: 20, y: 0 });
      a.pickupCooldown = 0;
      b.pickupCooldown = 0;
      place(sk(s, 'home-2'), { x: -200, y: 300 });
      place(sk(s, 'away-2'), { x: 200, y: -300 });
      updatePossession(s.puck, s.skaters, s.tuning.possession, s.rink, DT, [], [], [], { neutralTies: true });
      return s.puck.carrierId;
    };
    expect(tie(HOME_TEAM)).toBe('away-1');
    expect(tie(AWAY_TEAM)).toBe('home-1');
    const first = tie(null);
    const second = tie(null);
    expect(new Set([first, second])).toEqual(new Set(['home-1', 'away-1']));
  });

  it('1v1 keeps the documented Round 2 rule (exact ties go to the first skater in the roster)', () => {
    const s = versusState();
    s.puck.pos = { x: 0, y: 0 };
    place(s.skaters[0], { x: -20, y: 0 });
    place(s.skaters[1], { x: 20, y: 0 });
    s.puck.lastCarrierTeam = HOME_TEAM;
    updatePossession(s.puck, s.skaters, s.tuning.possession, s.rink, DT, [], [], [], { catchMaxSpeed: 700 });
    expect(s.puck.carrierId).toBe(PLAYER_ID);
  });
});

describe('four-skater contact (Checkpoint 3A)', () => {
  // D-029's order independence is exact for a pair. In a simultaneous pile-up of three or more mice,
  // pairs are resolved one after another, so roster order changes the details (who bounces how
  // much). What must hold whatever the order: momentum is conserved and nothing goes invalid.
  it('a four-skater pile-up conserves momentum whatever the roster order', () => {
    for (const reverse of [false, true]) {
      const s = teamState();
      const spots = [{ x: -20, y: 0 }, { x: 20, y: 0 }, { x: 0, y: -22 }, { x: 0, y: 22 }];
      s.skaters.forEach((k, i) => place(k, spots[i]));
      const vels = [{ x: 200, y: 0 }, { x: -150, y: 10 }, { x: 0, y: 120 }, { x: 30, y: -180 }];
      s.skaters.forEach((k, i) => (k.vel = { ...vels[i] }));
      if (reverse) s.skaters.reverse();
      const sum = () => s.skaters.reduce((m, k) => ({ x: m.x + k.vel.x, y: m.y + k.vel.y }), { x: 0, y: 0 });
      const before = sum();
      resolveSkaterCollisions(s.skaters, s.puck, s.tuning.contact, [], () => {});
      const after = sum();
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
      for (const k of s.skaters) expect(Number.isFinite(k.pos.x + k.pos.y + k.vel.x + k.vel.y)).toBe(true);
    }
  });

  it('four skaters charging the same spot never stay overlapped or go invalid', () => {
    const s = teamState();
    s.puck.pos = { x: 250, y: 600 };
    const cmds: Record<string, PlayerCommand> = {};
    for (const k of s.skaters) cmds[k.id] = { move: { x: -k.pos.x, y: -k.pos.y }, aim: k.aim, shoot: false };
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      for (const k of s.skaters) cmds[k.id] = { move: { x: -k.pos.x, y: -k.pos.y }, aim: k.aim, shoot: false };
      step(s, cmds, DT);
      for (const a of s.skaters) {
        expect(Number.isFinite(a.pos.x + a.pos.y)).toBe(true);
        for (const b of s.skaters) if (a.id < b.id) worst = Math.max(worst, a.radius + b.radius - distance(a.pos, b.pos));
      }
    }
    // Pairwise resolution leaves at most a small residual overlap in a four-way pile-up.
    expect(worst).toBeLessThan(6);
  });

  it('teammate bumps never change possession', () => {
    const s = teamState();
    give(s, sk(s, 'home-1'), { x: 0, y: 200 });
    place(sk(s, 'home-2'), { x: -40, y: 200 });
    sk(s, 'home-2').vel = { x: 330, y: 0 };
    s.tuning.contact.checkEnabled = 1;
    for (let i = 0; i < 60; i++) step(s, { 'home-2': { move: { x: 1, y: 0 }, aim: { x: 0, y: 0 }, shoot: false } }, DT);
    expect(s.puck.carrierId).toBe('home-1');
  });
});

/** A minimal mode: always live, no rules, given controllers. */
function passthroughMode(ctrls: Controller[]): GameMode {
  const hud: HudModel = { title: '', headline: '', stats: [], timeLeft: null, status: '', resetLabel: '' };
  return {
    id: 'team',
    start: (): ModeEvent[] => [],
    filterCommand: (c: PlayerCommand) => c,
    controllers: () => ctrls,
    afterStep: (_s: GameState, _e: SimEvent[]) => [],
    reset: () => [],
    hud: () => hud,
  };
}

function fakeController(id: string, calls: Record<string, { command: number; observe: number }>): Controller & { observe(): void } {
  calls[id] = { command: 0, observe: 0 };
  return {
    skaterId: id,
    command: (st) => {
      calls[id].command++;
      const me = st.skaters.find((k) => k.id === id)!;
      return { move: { x: 0, y: 0 }, aim: me.aim, shoot: false };
    },
    observe: () => {
      calls[id].observe++;
    },
  };
}
