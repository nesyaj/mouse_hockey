import { describe, expect, it } from 'vitest';
import { evaluateShot, gapPoint, SkaterAI } from '../src/ai/skater';
import { applyOpponentDifficulty, type Difficulty } from '../src/config/tuning';
import type { PlayerCommand } from '../src/core/commands';
import type { SimEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { PLAYER_ID, RIVAL_ID, type GameState } from '../src/core/state';
import { distance } from '../src/core/vec2';
import { Match } from '../src/modes/match';
import { count, DT } from './helpers';
import { holdPuck, park, playerOf, rivalOf, versusState } from './versusHelpers';

/** Run the rival AI against a scripted (or idle) player for `seconds`. */
function runAI(state: GameState, ai: SkaterAI, seconds: number, player?: (s: GameState) => PlayerCommand): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    const pc = player ? player(state) : { move: { x: 0, y: 0 }, aim: playerOf(state).aim, shoot: false };
    events.push(...step(state, { [PLAYER_ID]: pc, [RIVAL_ID]: ai.command(state, DT) }, DT));
  }
  return events;
}

describe('opponent AI (Checkpoint 2C)', () => {
  it('only produces commands: asking for a command never changes the game state', () => {
    const s = versusState();
    const before = JSON.stringify(s);
    const ai = new SkaterAI(RIVAL_ID);
    for (let i = 0; i < 50; i++) ai.command(s, DT);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('retrieves a loose puck', () => {
    const s = versusState();
    park(playerOf(s), { x: 250, y: 600 });
    s.puck.pos = { x: -150, y: 200 };
    const ev = runAI(s, new SkaterAI(RIVAL_ID), 3);
    expect(ev.some((e) => e.type === 'pickup' && e.skaterId === RIVAL_ID)).toBe(true);
  });

  it('carries the puck up the ice and scores on an undefended net', () => {
    const s = versusState();
    s.tuning.goalie.speed = 0;
    s.tuning.goalie.acceleration = 0;
    s.goalies[1].pos = { x: -250, y: s.goals[1].lineY - 40 }; // goalie out of the way
    park(playerOf(s), { x: 250, y: -600 });
    const ev = runAI(s, new SkaterAI(RIVAL_ID), 8);
    expect(ev.some((e) => e.type === 'goal' && e.goalIndex === 1)).toBe(true);
  });

  it('defends by holding a gap between the puck carrier and its own net', () => {
    const s = versusState();
    const p = playerOf(s);
    holdPuck(s, p, { x: 60, y: -250 }, { x: 0, y: -620 });
    // The player stands still with the puck; the AI should settle between player and the top goal.
    s.tuning.ai.aggression = 0;
    s.tuning.ai.decisionNoise = 0;
    const ai = new SkaterAI(RIVAL_ID);
    runAI(s, ai, 3, () => ({ move: { x: 0, y: 0 }, aim: { x: 0, y: -620 }, shoot: false }));
    const r = rivalOf(s);
    const spot = gapPoint(s.goals[0], p.pos);
    expect(ai.behavior).toBe('defend');
    expect(distance(r.pos, spot)).toBeLessThan(40);
    expect(r.pos.y).toBeLessThan(p.pos.y); // goal side of the carrier
  });

  it('attempts steals only when the puck is in reach, and actually wins the puck sometimes', () => {
    const s = versusState();
    const p = playerOf(s);
    s.tuning.ai.aggression = 1;
    s.tuning.ai.decisionNoise = 0;
    holdPuck(s, p, { x: 0, y: -100 }, { x: 0, y: -620 });
    const ai = new SkaterAI(RIVAL_ID);
    const reach = s.tuning.contact.stealRange;
    const events: SimEvent[] = [];
    for (let i = 0; i < 4 / DT; i++) {
      const cmd = ai.command(s, DT);
      if (cmd.steal) expect(distance(rivalOf(s).pos, s.puck.pos)).toBeLessThan(reach + 25); // judged on a slightly stale view
      // The player slowly skates in circles, puck exposed in front.
      const pc = { move: { x: Math.cos(i / 90), y: Math.sin(i / 90) }, aim: { x: p.pos.x, y: p.pos.y - 300 }, shoot: false };
      events.push(...step(s, { [PLAYER_ID]: pc, [RIVAL_ID]: cmd }, DT));
    }
    expect(count(events, 'spinStart')).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'steal' && e.skaterId === RIVAL_ID)).toBe(true);
  });

  it('switches to recovery and defense after losing the puck', () => {
    const s = versusState();
    const r = rivalOf(s);
    const ai = new SkaterAI(RIVAL_ID);
    holdPuck(s, r, { x: 0, y: 100 }, { x: 0, y: 620 });
    ai.command(s, DT);
    expect(ai.behavior).toBe('attack');
    // The player takes the puck away.
    holdPuck(s, playerOf(s), { x: 0, y: 160 }, { x: 0, y: -620 });
    r.pickupCooldown = 0.6;
    for (let i = 0; i < Math.round(0.35 / DT); i++) ai.command(s, DT);
    expect(['recover', 'defend', 'challenge']).toContain(ai.behavior);
  });

  it('rates shots sensibly: close and central beats far and wide; an open side beats a covered one', () => {
    const s = versusState();
    const g = s.goals[0];
    const gk = { x: 0, y: g.lineY + 20 };
    const close = evaluateShot({ x: 0, y: g.lineY + 150 }, g, gk, 17, 460).quality;
    const far = evaluateShot({ x: 0, y: g.lineY + 600 }, g, gk, 17, 460).quality;
    const wide = evaluateShot({ x: 250, y: g.lineY + 40 }, g, gk, 17, 460).quality;
    expect(close).toBeGreaterThan(far);
    expect(close).toBeGreaterThan(wide);
    const goalieLeft = evaluateShot({ x: 0, y: g.lineY + 150 }, g, { x: -30, y: g.lineY + 15 }, 17, 460);
    expect(goalieLeft.target.x).toBeGreaterThan(0); // aims at the open (right) side
    expect(evaluateShot({ x: 0, y: g.lineY - 5 }, g, gk, 17, 460).quality).toBe(0); // behind the line
  });

  it('is reproducible: the same seed plays the same match', () => {
    const play = () => {
      const s = versusState();
      return { ev: runAI(s, new SkaterAI(RIVAL_ID, 42), 6).map((e) => e.type).join(','), pos: rivalOf(s).pos };
    };
    expect(play()).toEqual(play());
  });
});

describe('AI vs AI soak (headless matches)', () => {
  /** Both skaters driven by AI, through the real match rules, for `seconds` of game time. */
  function soak(home: Difficulty, away: Difficulty, seconds: number) {
    const s = versusState();
    s.tuning.match.goalTarget = 99;
    const m = new Match(3);
    m.start(s);
    const homeAI = new SkaterAI(PLAYER_ID, 99);
    const counts: Record<string, number> = {};
    const goals: Record<string, number> = { 'beach-house': 0, 'rugged-rival': 0 };
    let lastPuckMove = 0;
    let longestStall = 0;
    let prevPuck = { ...s.puck.pos };
    for (let i = 0; i < seconds / DT; i++) {
      applyOpponentDifficulty(s.tuning, home);
      const hc = homeAI.command(s, DT);
      applyOpponentDifficulty(s.tuning, away);
      const ac = m.ai.command(s, DT);
      const ev = step(s, { [PLAYER_ID]: m.filterCommand(hc), [RIVAL_ID]: m.filterCommand(ac) }, DT);
      for (const e of ev) counts[e.type] = (counts[e.type] ?? 0) + 1;
      for (const e of m.afterStep(s, ev, DT)) {
        if (e.type === 'matchGoal') goals[e.team]++;
        if (e.type === 'positionsReset') homeAI.reset();
      }
      for (const k of [...s.skaters.map((x) => x.pos), s.puck.pos]) expect(Number.isFinite(k.x + k.y)).toBe(true);
      if (distance(prevPuck, s.puck.pos) > 0.5) lastPuckMove = i * DT;
      longestStall = Math.max(longestStall, i * DT - lastPuckMove);
      prevPuck = { ...s.puck.pos };
    }
    return { counts, goals, longestStall, steals: counts.steal ?? 0 };
  }

  it('normal vs normal: both teams score, shoot, and steal, and play never stalls', () => {
    const r = soak('normal', 'normal', 180);
    expect(r.goals['beach-house']).toBeGreaterThan(0);
    expect(r.goals['rugged-rival']).toBeGreaterThan(0);
    expect(r.counts.release).toBeGreaterThan(20);
    expect(r.steals).toBeGreaterThan(0);
    expect(r.longestStall).toBeLessThan(8);
    // Possession changes stay bounded (no ping-pong): far fewer than one per second.
    expect((r.counts.pickup ?? 0) / 180).toBeLessThan(1);
  }, 60000);

  it('difficulty matters: Hard beats Easy over a long match', () => {
    const r = soak('easy', 'hard', 240);
    expect(r.goals['rugged-rival']).toBeGreaterThan(r.goals['beach-house']);
  }, 60000);
});
