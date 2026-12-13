import { describe, expect, it } from 'vitest';
import { routeAroundNets3, safetySpot, slotSpot, SkaterAI, spaced } from '../src/ai/skater';
import { TeamCoordinator } from '../src/ai/team';
import type { PlayerCommand } from '../src/core/commands';
import { resolveAction, runStep, updateControl, type HumanInput } from '../src/core/control';
import type { GameEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, createGameState, HOME_TEAM, ownGoalOf, restartWithPossession, setLayout, TEAM3_IDS, type GameState } from '../src/core/state';
import { distance } from '../src/core/vec2';
import { Match } from '../src/modes/match';
import { mirrorY } from '../src/physics/colliders';
import { directionalPassTarget } from '../src/physics/passing';
import { facingTarget, turnToward, FACING_DEADZONE } from '../src/rendering/mouseSprite';
import { DT, freshState, freshTuning } from './helpers';
import { freezeGoalies, give, place, sk, soakTeam } from './teamHelpers';
import { versusState } from './versusHelpers';

const team3 = (): GameState => createGameState(freshTuning(), undefined, 'team3');
const noOverlaps = (s: GameState, gap = 0): boolean =>
  s.skaters.every((a, i) => s.skaters.every((b, j) => j <= i || distance(a.pos, b.pos) > a.radius + b.radius + gap));
const human = (cmd: Partial<PlayerCommand> = {}, opts: { switchPressed?: boolean; action?: boolean } = {}): HumanInput => ({
  cmd: { move: cmd.move ?? { x: 0, y: 0 }, aim: cmd.aim ?? { x: 0, y: -600 }, shoot: cmd.shoot ?? false, steal: cmd.steal ?? false },
  switchPressed: opts.switchPressed ?? false,
  action: opts.action ?? false,
});
/** A match already live, so the mode does not freeze input. */
function liveMatch(s: GameState): Match {
  const m = new Match(3, { layout: 'team3' });
  m.start(s);
  m.phase = 'live';
  return m;
}
const has = (ev: GameEvent[], type: string) => ev.some((e) => e.type === type);

describe('3v3 roster and restarts (Checkpoint 4A)', () => {
  it('eight mice: six unique skaters, two goalies, the human starts on home-1', () => {
    const s = team3();
    expect(s.skaters.map((k) => k.id)).toEqual([...TEAM3_IDS.home, ...TEAM3_IDS.away]);
    expect(new Set(s.skaters.map((k) => k.id)).size).toBe(6);
    expect(s.goalies).toHaveLength(2);
    expect(s.controlledId).toBe('home-1');
  });

  it('faceoff and both restart cases are mirrored and well spaced', () => {
    const s = team3();
    TEAM3_IDS.home.forEach((id, i) => expect(sk(s, TEAM3_IDS.away[i]).pos).toEqual(mirrorY(sk(s, id).pos)));
    expect(noOverlaps(s, 60)).toBe(true);
    for (const conceding of [HOME_TEAM, AWAY_TEAM]) {
      const t = team3();
      restartWithPossession(t, conceding);
      expect(noOverlaps(t, 60)).toBe(true);
      expect(sk(t, t.puck.carrierId!).team).toBe(conceding);
      for (const k of t.skaters) expect(k.team === HOME_TEAM ? k.pos.y > 0 : k.pos.y < 0).toBe(true);
    }
  });

  it('switching layouts keeps the older rosters exactly', () => {
    const s = freshState();
    setLayout(s, 'team3');
    expect(s.skaters).toHaveLength(6);
    setLayout(s, 'team2');
    expect(s.skaters.map((k) => k.id)).toEqual(['home-1', 'home-2', 'away-1', 'away-2']);
    setLayout(s, 'versus');
    expect(s.skaters).toHaveLength(2);
  });

  it('a 3v3 match is titled 3v3 and uses mode id team3', () => {
    const s = team3();
    const m = new Match(1, { layout: 'team3' });
    expect(m.start(s)[0]).toEqual({ type: 'modeStart', mode: 'team3' });
    expect(m.hud(s).title).toBe('3v3');
    expect(m.ais).toHaveLength(6);
  });
});

describe('cursor-facing orientation (Checkpoint 4A, presentation only)', () => {
  it('faces the aim point, not the velocity, and holds when the aim sits on the mouse', () => {
    expect(facingTarget({ x: 0, y: 0 }, { x: 0, y: -100 })).toBeCloseTo(-Math.PI / 2, 12);
    expect(facingTarget({ x: 0, y: 0 }, { x: FACING_DEADZONE / 2, y: 0 })).toBeNull();
    expect(turnToward(1.2, null, DT)).toBeCloseTo(1.2, 12);
  });

  it('turns the short way across the +-pi wrap and never produces invalid angles', () => {
    let a = Math.PI - 0.1;
    a = turnToward(a, -Math.PI + 0.1, DT);
    expect(a).toBeGreaterThan(Math.PI - 0.1); // went up through pi...
    for (let i = 0; i < 60; i++) a = turnToward(a, -Math.PI + 0.1, DT);
    expect(Math.abs(a - (-Math.PI + 0.1))).toBeLessThan(1e-3); // ...and arrived
    for (const t of [0, 1, -3, 3.14, -3.14, 100, -100]) expect(Number.isFinite(turnToward(0.3, t, DT))).toBe(true);
  });

  it('is responsive but not instant: settles within about a quarter second, never in one frame', () => {
    let a = 0;
    a = turnToward(a, Math.PI / 2, 1 / 60);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(Math.PI / 2 - 0.1);
    for (let i = 0; i < 15; i++) a = turnToward(a, Math.PI / 2, 1 / 60);
    expect(Math.abs(a - Math.PI / 2)).toBeLessThan(0.05);
  });

  it('a full 360-degree cursor sweep is followed whatever direction the mouse skates', () => {
    for (const vel of [{ x: 0, y: 0 }, { x: 330, y: 0 }, { x: 0, y: 330 }, { x: -230, y: 230 }]) {
      let body = 0;
      let worst = 0;
      const pos = { x: 0, y: 0 };
      for (let i = 0; i <= 240; i++) {
        const angle = (i / 240) * Math.PI * 2;
        const aim = { x: Math.cos(angle) * 200, y: Math.sin(angle) * 200 };
        body = turnToward(body, facingTarget(pos, aim), 1 / 120);
        if (i > 20) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(angle - body), Math.cos(angle - body))));
        void vel; // facing never reads velocity
      }
      expect(worst).toBeLessThan(0.3);
    }
  });

  it('orientation is presentation only: skating physics are identical whatever the aim', () => {
    const run = (aim: { x: number; y: number }) => {
      const s = team3();
      const id = 'home-2';
      for (let i = 0; i < 120; i++) step(s, { [id]: { move: { x: 1, y: 0.3 }, aim, shoot: false } }, DT);
      return sk(s, id);
    };
    const a = run({ x: 0, y: -600 });
    const b = run({ x: -600, y: 600 });
    expect(a.pos).toEqual(b.pos);
    expect(a.vel).toEqual(b.vel);
  });
});

describe('directional passing (Checkpoint 4B)', () => {
  function setup(m?: { start(st: GameState): unknown }) {
    const s = team3();
    m?.start(s);
    freezeGoalies(s);
    place(sk(s, 'away-1'), { x: 250, y: -550 });
    place(sk(s, 'away-2'), { x: -250, y: -550 });
    place(sk(s, 'away-3'), { x: 0, y: -600 });
    give(s, sk(s, 'home-1'), { x: 0, y: 200 }, { x: 0, y: 0 });
    place(sk(s, 'home-2'), { x: -200, y: 120 }); // up-left
    place(sk(s, 'home-3'), { x: 220, y: 60 }); // up-right, farther
    return s;
  }

  it('picks the teammate in the aimed direction, not simply the nearest', () => {
    const s = setup();
    const me = sk(s, 'home-1');
    expect(directionalPassTarget(s.skaters, me, { x: 1, y: -0.4 }, 60, 520)?.id).toBe('home-3');
    expect(directionalPassTarget(s.skaters, me, { x: -1, y: -0.4 }, 60, 520)?.id).toBe('home-2');
  });

  it('with both teammates in the cone, the closer one wins; exact ties go to the smaller angle', () => {
    const s = setup();
    const me = sk(s, 'home-1');
    expect(directionalPassTarget(s.skaters, me, { x: 0, y: -1 }, 89, 520)?.id).toBe('home-2');
    place(sk(s, 'home-2'), { x: -60, y: 120 });
    place(sk(s, 'home-3'), { x: 80, y: 140 });
    // Same distance (100 u); home-2 is 36.9 deg off the aim, home-3 is 53.1 deg off.
    expect(distance(sk(s, 'home-2').pos, me.pos)).toBe(distance(sk(s, 'home-3').pos, me.pos));
    expect(directionalPassTarget(s.skaters, me, { x: 0, y: -1 }, 89, 520)?.id).toBe('home-2');
  });

  it('nobody in the cone (or out of range): no target, so no backward or cross-ice pass', () => {
    const s = setup();
    const me = sk(s, 'home-1');
    expect(directionalPassTarget(s.skaters, me, { x: 0, y: 1 }, 60, 520)).toBeNull();
    expect(directionalPassTarget(s.skaters, me, { x: 1, y: -0.4 }, 60, 150)).toBeNull();
  });

  it('E while carrying passes to the aimed teammate through the normal release', () => {
    const m = new Match(3, { layout: 'team3' });
    const s = setup(m);
    m.phase = 'live';
    const ev = runStep(s, m, human({ aim: { x: 440, y: 20 } }, { action: true }), DT);
    expect(ev.find((e) => e.type === 'release')).toMatchObject({ kind: 'pass', skaterId: 'home-1', targetId: 'home-3' });
    expect(has(ev, 'spinStart')).toBe(false);
  });

  it('E while carrying with nobody in the cone does nothing (and says so), never a steal', () => {
    const m = new Match(3, { layout: 'team3' });
    const s = setup(m);
    m.phase = 'live';
    const ev = runStep(s, m, human({ aim: { x: 0, y: 600 } }, { action: true }), DT);
    expect(has(ev, 'release')).toBe(false);
    expect(has(ev, 'spinStart')).toBe(false);
    expect(ev.find((e) => e.type === 'passNoTarget')).toMatchObject({ skaterId: 'home-1' });
    expect(s.puck.carrierId).toBe('home-1');
  });

  it('a directional pass can be intercepted, and the receiver (not the target) gets control', () => {
    const m = new Match(3, { layout: 'team3' });
    const s = setup(m);
    m.phase = 'live';
    place(sk(s, 'away-1'), { x: 110, y: 130 }); // in the lane to home-3
    const ev: GameEvent[] = runStep(s, m, human({ aim: { x: 440, y: 20 } }, { action: true }), DT);
    for (let i = 0; i < 90; i++) ev.push(...runStep(s, m, human(), DT));
    expect(has(ev, 'interception')).toBe(true);
    expect(s.puck.carrierId).toBe('away-1');
    expect(s.controlledId).toBe('home-1'); // no friendly carrier, so control stays
  });
});

describe('context-sensitive E (Checkpoint 4B)', () => {
  it('without the puck, E is the existing tail-hook (spin, cooldown), and never a pass', () => {
    const s = team3();
    const m = liveMatch(s);
    give(s, sk(s, 'away-1'), { x: 0, y: 100 });
    place(sk(s, 'home-1'), { x: 30, y: 100 });
    const ev = runStep(s, m, human({}, { action: true }), DT);
    expect(ev.filter((e) => e.type === 'spinStart')).toHaveLength(1);
    expect(has(ev, 'release')).toBe(false);
    expect(sk(s, 'home-1').stealCooldown).toBeGreaterThan(0);
    // Pressing E again during the cooldown starts nothing.
    const again = runStep(s, m, human({}, { action: true }), DT);
    expect(has(again, 'spinStart')).toBe(false);
  });

  it('E plus Space on the same step still starts only one spin', () => {
    const s = team3();
    const m = liveMatch(s);
    const ev = runStep(s, m, human({ steal: true }, { action: true }), DT);
    expect(ev.filter((e) => e.type === 'spinStart')).toHaveLength(1);
  });

  it('shoot beats E on the same step', () => {
    const s = team3();
    const m = liveMatch(s);
    give(s, sk(s, 'home-1'), { x: 0, y: 200 });
    place(sk(s, 'home-2'), { x: 0, y: 0 });
    const ev = runStep(s, m, human({ shoot: true, aim: { x: 0, y: -600 } }, { action: true }), DT);
    const rel = ev.filter((e) => e.type === 'release');
    expect(rel).toHaveLength(1);
    expect(rel[0]).toMatchObject({ kind: 'shot' });
  });

  it('an E press on the same step as a control switch is dropped (no action from the new skater)', () => {
    const s = team3();
    const m = liveMatch(s);
    give(s, sk(s, 'home-3'), { x: 0, y: 200 });
    place(sk(s, 'home-1'), { x: 0, y: 0 });
    const ev = runStep(s, m, human({ aim: { x: 0, y: -100 } }, { action: true }), DT);
    expect(ev[0]).toMatchObject({ type: 'controlSwitch', to: 'home-3' });
    expect(has(ev, 'release')).toBe(false);
    expect(has(ev, 'spinStart')).toBe(false);
    expect(s.puck.carrierId).toBe('home-3');
  });

  it('1v1: E without the puck steals (approved convenience); Practice: E does nothing', () => {
    const v = versusState();
    expect(resolveAction(v, human().cmd).cmd.steal).toBe(true);
    const p = freshState();
    expect(resolveAction(p, human().cmd).cmd.steal).toBeFalsy();
  });
});

describe('Q cycling with three skaters (Checkpoint 4B)', () => {
  it('cycles home-1 -> home-2 -> home-3 -> home-1 without possession, ignored with possession', () => {
    const s = team3();
    expect(updateControl(s, true)).toMatchObject({ to: 'home-2' });
    expect(updateControl(s, true)).toMatchObject({ to: 'home-3' });
    expect(updateControl(s, true)).toMatchObject({ to: 'home-1' });
    give(s, sk(s, 'home-1'));
    expect(updateControl(s, true)).toBeNull();
  });

  it('Q works while our pass is in flight; control then goes to whoever actually collects it', () => {
    const s = team3();
    freezeGoalies(s);
    const m = liveMatch(s);
    for (const id of TEAM3_IDS.away) place(sk(s, id), { x: 0, y: -600 + TEAM3_IDS.away.indexOf(id) * 40 });
    give(s, sk(s, 'home-1'), { x: -150, y: 200 }, { x: 150, y: 200 });
    place(sk(s, 'home-2'), { x: 150, y: 200 });
    place(sk(s, 'home-3'), { x: -250, y: 450 });
    runStep(s, m, human({ aim: { x: 300, y: 200 } }, { action: true }), DT);
    expect(s.puck.carrierId).toBeNull();
    const sw = runStep(s, m, human({}, { switchPressed: true }), DT);
    expect(sw[0]).toMatchObject({ type: 'controlSwitch', to: 'home-2', reason: 'manual' });
    runStep(s, m, human({}, { switchPressed: true }), DT);
    expect(s.controlledId).toBe('home-3');
    for (let i = 0; i < 90 && s.puck.carrierId === null; i++) runStep(s, m, human(), DT);
    runStep(s, m, human(), DT);
    expect(s.puck.carrierId).toBe('home-2');
    expect(s.controlledId).toBe('home-2');
  });
});

describe('3v3 team roles (Checkpoint 4C)', () => {
  const roles = (c: TeamCoordinator) => Object.values(c.roles).sort();

  it('with the puck: one carrier, one support, one cover', () => {
    const s = team3();
    give(s, sk(s, 'home-2'), { x: 0, y: -100 });
    const c = new TeamCoordinator(HOME_TEAM);
    c.update(s);
    expect(roles(c)).toEqual(['carrier', 'cover', 'support']);
    // Cover is the off-puck skater nearest our own goal.
    const coverId = Object.keys(c.roles).find((k) => c.roles[k] === 'cover')!;
    const other = Object.keys(c.roles).find((k) => c.roles[k] === 'support')!;
    const own = ownGoalOf(s, HOME_TEAM).center;
    expect(distance(sk(s, coverId).pos, own)).toBeLessThan(distance(sk(s, other).pos, own));
  });

  it('without the puck: one pursuer, one support (marker), one cover', () => {
    const s = team3();
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      const c = new TeamCoordinator(team);
      c.update(s);
      expect(roles(c)).toEqual(['cover', 'pursuer', 'support']);
    }
  });

  it('cover is reassigned on the very step possession changes (turnover defense)', () => {
    const s = team3();
    const c = new TeamCoordinator(HOME_TEAM);
    give(s, sk(s, 'home-1'), { x: 0, y: -300 });
    place(sk(s, 'home-2'), { x: -150, y: -350 });
    place(sk(s, 'home-3'), { x: 150, y: 50 });
    c.update(s);
    expect(c.roles['home-3']).toBe('cover');
    // Turnover: away-1 takes it. home-2 is now... still the deeper of the off-puck pair? No: home-3 is.
    place(sk(s, 'home-3'), { x: 150, y: -420 });
    place(sk(s, 'home-2'), { x: -150, y: 100 });
    give(s, sk(s, 'away-1'), { x: 0, y: -260 });
    s.time += DT;
    c.update(s);
    expect(c.roles['home-2']).toBe('cover'); // switched at once, no commitment wait
  });

  it('off-puck roles do not flip-flop: a short-lived depth change does not swap cover', () => {
    const s = team3();
    s.tuning.team.roleCommitment = 0.4;
    const c = new TeamCoordinator(HOME_TEAM);
    give(s, sk(s, 'home-1'), { x: 0, y: -300 });
    place(sk(s, 'home-2'), { x: -150, y: -100 });
    place(sk(s, 'home-3'), { x: 150, y: 100 });
    c.update(s);
    expect(c.roles['home-3']).toBe('cover');
    place(sk(s, 'home-2'), { x: -150, y: 300 }); // home-2 now clearly deeper
    for (let i = 0; i < 30; i++) {
      s.time += DT;
      c.update(s);
      expect(c.roles['home-3']).toBe('cover');
    }
    for (let i = 0; i < 40; i++) {
      s.time += DT;
      c.update(s);
    }
    expect(c.roles['home-2']).toBe('cover');
  });

  it('the human counts on defense: when you chase the carrier, both AI teammates stay off the puck', () => {
    const s = team3();
    const m = liveMatch(s);
    freezeGoalies(s);
    give(s, sk(s, 'away-1'), { x: 0, y: 150 }, { x: 0, y: 600 });
    place(sk(s, 'away-2'), { x: -180, y: 250 });
    place(sk(s, 'away-3'), { x: 180, y: 0 });
    place(sk(s, 'home-1'), { x: 0, y: 200 }); // the human, right on the carrier
    place(sk(s, 'home-2'), { x: -60, y: 80 });
    place(sk(s, 'home-3'), { x: 120, y: 120 });
    for (let i = 0; i < 30; i++) runStep(s, m, human({ move: { x: 0, y: -1 }, aim: sk(s, 'away-1').pos }), DT);
    const ai = (id: string) => m.ais.find((a) => a.skaterId === id)!;
    expect(s.controlledId).toBe('home-1');
    expect(ai('home-1').role).toBe('pursuer');
    expect(new Set([ai('home-2').role, ai('home-3').role])).toEqual(new Set(['support', 'cover']));
    for (const id of ['home-2', 'home-3']) expect(['chase', 'challenge']).not.toContain(ai(id).behavior);
  });

  it('a teammate held deep becomes cover, freeing the other AI teammate to support', () => {
    const s = team3();
    const m = liveMatch(s);
    freezeGoalies(s);
    for (const id of TEAM3_IDS.away) place(sk(s, id), { x: TEAM3_IDS.away.indexOf(id) * 120 - 120, y: -560 });
    // The human (home-1) parks deep in front of our own net while home-2 carries up ice.
    give(s, sk(s, 'home-2'), { x: 0, y: -250 });
    for (let i = 0; i < 20; i++) {
      place(sk(s, 'home-1'), { x: 0, y: 470 }); // the human keeps standing deep (we hold it there)
      runStep(s, m, human(), DT);
    }
    // Control followed the carrier (home-2). home-1 is an AI skater held deep; read the team's roles.
    const ai = (id: string) => m.ais.find((a) => a.skaterId === id)!;
    const r = TEAM3_IDS.home.map((id) => ai(id).role);
    expect(r.filter((x) => x === 'carrier')).toHaveLength(1);
    expect(r.filter((x) => x === 'cover')).toHaveLength(1);
    expect(r.filter((x) => x === 'support')).toHaveLength(1);
    expect(ai('home-1').role).toBe('cover'); // the deep skater is the cover, so home-3 is free to support
    expect(ai('home-3').role).toBe('support');
  });

  it('distinct off-puck targets: support, safety, slot, and marker spots differ and keep spacing', () => {
    const s = team3();
    const own = ownGoalOf(s, HOME_TEAM);
    const attack = s.goals[0];
    const safety = safetySpot(s, { x: 50, y: -300 }, attack, own);
    expect(safety.y).toBeGreaterThanOrEqual(-s.rink.blueLineOffset - 1e-9); // never past the attacking blue line
    const slot = slotSpot(own, { x: 100, y: 300 });
    expect(distance(slot, own.center)).toBeLessThanOrEqual(170 + 1e-9);
    place(sk(s, 'home-2'), { x: 0, y: 0 });
    const nudged = spaced(s, sk(s, 'home-1'), { x: 20, y: 0 });
    expect(distance(nudged, sk(s, 'home-2').pos)).toBeGreaterThanOrEqual(s.tuning.team.minSpacing - 1e-9);
  });

  it('our pass in flight: the receiver goes to meet it and the others keep attacking shape', () => {
    const s = team3();
    freezeGoalies(s);
    const team = new TeamCoordinator(AWAY_TEAM);
    const ais = TEAM3_IDS.away.map((id, i) => new SkaterAI(id, 10 + i, { team }));
    for (const id of TEAM3_IDS.home) place(sk(s, id), { x: TEAM3_IDS.home.indexOf(id) * 100 - 100, y: 550 });
    give(s, sk(s, 'away-1'), { x: -150, y: 0 }, { x: 150, y: 0 });
    place(sk(s, 'away-2'), { x: 150, y: 0 });
    place(sk(s, 'away-3'), { x: 0, y: -300 });
    step(s, { 'away-1': { move: { x: 0, y: 0 }, aim: { x: 150, y: 0 }, shoot: false, pass: true, passTo: 'away-2' } }, DT);
    expect(s.puck.passTargetId).toBe('away-2');
    const cmds: Record<string, PlayerCommand> = {};
    for (const a of ais) cmds[a.skaterId] = a.command(s, DT);
    expect(ais[1].role).toBe('pursuer');
    expect(ais[1].behavior).toBe('chase');
    expect(['support', 'safety']).toContain(ais[0].behavior);
    expect(['support', 'safety']).toContain(ais[2].behavior);
  });
});

describe('six-skater contact and possession (Checkpoint 4B)', () => {
  it('six skaters piling into a corner and the net mouth stay valid, separate, and never ping-pong the puck', () => {
    for (const spot of [{ x: 230, y: -560 }, { x: 0, y: -560 }, { x: -270, y: 0 }]) {
      const s = team3();
      give(s, sk(s, 'home-1'), { x: spot.x, y: spot.y + 40 });
      let changes = 0;
      let last = s.puck.carrierId;
      let worst = 0;
      for (let i = 0; i < 600; i++) {
        const cmds: Record<string, PlayerCommand> = {};
        for (const k of s.skaters) cmds[k.id] = { move: { x: spot.x - k.pos.x, y: spot.y - k.pos.y }, aim: s.puck.pos, shoot: false, steal: k.team === AWAY_TEAM && i % 40 === 0 };
        step(s, cmds, DT);
        if (s.puck.carrierId !== null && s.puck.carrierId !== last) {
          changes++;
          last = s.puck.carrierId;
        }
        for (const a of s.skaters) {
          expect(Number.isFinite(a.pos.x + a.pos.y + a.vel.x + a.vel.y)).toBe(true);
          for (const b of s.skaters) if (a.id < b.id) worst = Math.max(worst, a.radius + b.radius - distance(a.pos, b.pos));
        }
      }
      // Protection, recovery, and steal cooldowns cap changes: at most about one per 0.35 s.
      expect(changes).toBeLessThanOrEqual(Math.ceil(5 / s.tuning.contact.possessionProtect));
      expect(worst).toBeLessThan(8);
    }
  });

  it('bumps alone never take the puck, even from a crowd of three opponents', () => {
    const s = team3();
    give(s, sk(s, 'home-1'), { x: 0, y: 0 }, { x: 0, y: -100 });
    place(sk(s, 'away-1'), { x: -40, y: 10 });
    place(sk(s, 'away-2'), { x: 40, y: 10 });
    place(sk(s, 'away-3'), { x: 0, y: 40 });
    for (let i = 0; i < 240; i++) {
      const cmds: Record<string, PlayerCommand> = {};
      for (const id of TEAM3_IDS.away) cmds[id] = { move: { x: -sk(s, id).pos.x, y: -sk(s, id).pos.y }, aim: { x: 0, y: 0 }, shoot: false };
      cmds['home-1'] = { move: { x: 0, y: 0 }, aim: { x: 0, y: -100 }, shoot: false };
      step(s, cmds, DT);
    }
    expect(s.puck.carrierId).toBe('home-1');
  });
});

describe('3v3 net routing (Checkpoint 4C, found by soak)', () => {
  it('going in: beside the post first, then behind the back corner, then the puck', () => {
    const s = team3();
    const g = s.goals[1]; // bottom goal, faces up (-1)
    const me = sk(s, 'away-1');
    place(me, { x: 10, y: g.lineY - 80 });
    const puck = { x: 0, y: g.backY + 10 }; // pinned behind the net
    const w1 = routeAroundNets3(s, me, puck);
    expect(Math.abs(w1.x)).toBeGreaterThan(s.rink.goal.width / 2);
    expect((w1.y - g.lineY) * g.facing).toBeGreaterThan(0); // still in front of the line
    place(me, { x: w1.x, y: w1.y });
    const w2 = routeAroundNets3(s, me, puck);
    expect((w2.y - g.backY) * g.facing).toBeLessThan(0); // behind the back of the net
    place(me, { x: w2.x, y: w2.y });
    expect(routeAroundNets3(s, me, puck)).toEqual(puck);
  });

  it('coming out: a carrier behind the net goes sideways, then round the post', () => {
    const s = team3();
    const g = s.goals[1];
    const me = sk(s, 'away-1');
    place(me, { x: 0, y: g.backY + 20 });
    const spot = { x: 70, y: g.lineY - 185 };
    const w = routeAroundNets3(s, me, spot);
    expect(Math.abs(w.x)).toBeGreaterThan(s.rink.goal.width / 2);
    place(me, { x: w.x, y: w.y });
    const w1 = routeAroundNets3(s, me, spot);
    expect((w1.y - g.lineY) * g.facing).toBeGreaterThan(0);
  });

  it('regression: the hard-rival seed that ping-ponged steals behind the net now plays on', () => {
    const r = soakTeam('team3', 1, 200, 'hard');
    expect(r.steals).toBeLessThan(80);
    expect(r.longestStall).toBeLessThan(5);
  });
});

describe('headless 3v3 (Checkpoint 4C)', () => {
  it('same seed, same match', () => {
    expect(soakTeam('team3', 4, 30)).toEqual(soakTeam('team3', 4, 30));
  });

  for (const rival of ['easy', 'normal', 'hard'] as const) {
    it(`AI vs AI 3v3 (${rival} rivals): goals, passes, no stalls, invalid states, or systematic swarming`, () => {
      const r = soakTeam('team3', 2, 150, rival);
      expect(r.invalid).toBe(0);
      expect(r.goals.home + r.goals.away).toBeGreaterThan(0);
      expect(r.completions).toBeGreaterThan(5);
      expect(r.longestStall).toBeLessThan(8);
      expect(r.swarmShare).toBeLessThan(0.1);
      expect(r.doublePursuitShare).toBeLessThan(0.05);
      expect(r.roleDuplicationShare!).toBeLessThan(0.05);
      expect(r.maxOverlap).toBeLessThan(8);
    });
  }

  it('a full 3v3 match completes and restarts', () => {
    const r = soakTeam('team3', 1, 420, 'normal');
    expect(r.matchesCompleted).toBeGreaterThan(0);
    expect(r.goals.home + r.goals.away).toBeGreaterThanOrEqual(5);
    // Both teams can score (across a few seeds, both sides find the net).
    const goals = [2, 3].map((seed) => soakTeam('team3', seed, 200, 'normal').goals);
    expect(goals.some((g) => g.home > 0)).toBe(true);
    expect(goals.some((g) => g.away > 0)).toBe(true);
  });
});
