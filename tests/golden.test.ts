import { describe, expect, it } from 'vitest';
import type { PlayerCommand } from '../src/core/commands';
import { seededRandom } from '../src/core/random';
import { step } from '../src/core/simulation';
import { PLAYER_ID, type GameState } from '../src/core/state';
import { FreePractice } from '../src/modes/freePractice';
import type { GameMode } from '../src/modes/mode';
import { Shootout } from '../src/modes/shootout';
import { DT, freshState } from './helpers';
import recordedFixture from './fixtures/round1-golden.json';

/**
 * Golden runs: scripted Free Practice and Shootout sessions recorded on the Round 1
 * baseline (commit 42243be) before any Round 2 change. Round 2 must reproduce them,
 * which proves the single-goal modes behave exactly as they did in Round 1.
 *
 * Regenerate only on purpose: GOLDEN_WRITE=1 npx vitest run tests/golden.test.ts
 */
const FIXTURE_URL = new URL('./fixtures/round1-golden.json', import.meta.url);
/** Node's process.env without needing @types/node. */
const env = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});
const SAMPLE_EVERY = 30;

interface Sample {
  t: number;
  skater: number[];
  puck: number[];
  carrier: string | null;
  scored: boolean;
  covered: boolean;
  goalie: number[];
}

interface Golden {
  samples: Sample[];
  simEvents: string[];
  modeEvents: string[];
}

const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;

function sample(state: GameState, i: number): Sample {
  const s = state.skaters[0];
  const g = state.goalie;
  return {
    t: i,
    skater: [s.pos.x, s.pos.y, s.vel.x, s.vel.y].map(r6),
    puck: [state.puck.pos.x, state.puck.pos.y, state.puck.vel.x, state.puck.vel.y].map(r6),
    carrier: state.puck.carrierId,
    scored: state.puck.scored,
    covered: state.puck.covered,
    goalie: [g.pos.x, g.pos.y, g.vel.x, g.vel.y].map(r6),
  };
}

/** A seeded "player": skates in changing directions toward the goal, aims around the net, shoots now and then. */
function script(mode: GameMode, seconds: number, seed: number): Golden {
  const state = freshState();
  const rand = seededRandom(seed);
  const out: Golden = { samples: [], simEvents: [], modeEvents: [] };
  out.modeEvents.push(...mode.start(state).map((e) => e.type));
  let move = { x: 0, y: -1 };
  let aim = { x: 0, y: -600 };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    if (i % 60 === 0) {
      const toPuck = { x: state.puck.pos.x - state.skaters[0].pos.x, y: state.puck.pos.y - state.skaters[0].pos.y };
      const chase = state.puck.carrierId === null;
      move = chase ? toPuck : { x: rand() * 2 - 1, y: -0.4 - rand() };
      aim = { x: (rand() * 2 - 1) * 60, y: state.goal.lineY - 5 };
    }
    const raw: PlayerCommand = { move, aim, shoot: i % 97 === 50 && rand() < 0.8 };
    const ev = step(state, { [PLAYER_ID]: mode.filterCommand(raw) }, DT);
    out.simEvents.push(...ev.map((e) => e.type));
    out.modeEvents.push(...mode.afterStep(state, ev, DT).map((e) => e.type));
    if (i % SAMPLE_EVERY === 0) out.samples.push(sample(state, i));
  }
  return out;
}

function runAll(): Record<string, Golden> {
  return {
    practice: script(new FreePractice(), 25, 11),
    shootout: script(new Shootout(), 40, 23),
  };
}

describe('golden runs (Round 1 behavior preserved)', () => {
  it('Free Practice and Shootout reproduce the recorded Round 1 sessions', async () => {
    const now = runAll();
    if (env.GOLDEN_WRITE === '1') {
      const fsName = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsName);
      fs.writeFileSync(FIXTURE_URL, JSON.stringify(now));
      return;
    }
    const recorded = recordedFixture as unknown as Record<string, Golden>;
    for (const name of Object.keys(recorded)) {
      const a = recorded[name];
      const b = now[name];
      expect(b.simEvents, `${name} sim events`).toEqual(a.simEvents);
      expect(b.modeEvents, `${name} mode events`).toEqual(a.modeEvents);
      expect(b.samples.length).toBe(a.samples.length);
      for (let i = 0; i < a.samples.length; i++) {
        const sa = a.samples[i];
        const sb = b.samples[i];
        expect(sb.carrier, `${name} carrier @${sa.t}`).toBe(sa.carrier);
        expect(sb.scored).toBe(sa.scored);
        expect(sb.covered).toBe(sa.covered);
        for (const k of ['skater', 'puck', 'goalie'] as const) {
          sa[k].forEach((v, j) => expect(Math.abs(sb[k][j] - v), `${name} ${k}[${j}] @${sa.t}`).toBeLessThan(1e-6));
        }
      }
    }
    // Sanity: the script actually exercised scoring, saves, and pickups.
    expect(recorded.practice.simEvents).toContain('goal');
    expect(recorded.shootout.modeEvents).toContain('attemptEnd');
  });
});
