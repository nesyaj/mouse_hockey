import { describe, expect, it } from 'vitest';
import type { PlayerCommand } from '../src/core/commands';
import { seededRandom } from '../src/core/random';
import { step } from '../src/core/simulation';
import { createGameState, PLAYER_ID, RIVAL_ID, type GameState } from '../src/core/state';
import { Match } from '../src/modes/match';
import { DT, freshTuning } from './helpers';
import recordedFixture from './fixtures/round2-versus-golden.json';

/**
 * 1v1 golden run: a scripted human against the seeded Rival AI, through the full match rules,
 * recorded on the Round 2 baseline (commit 316ae77) before any Round 3 change.
 * Round 3 must reproduce it exactly, which proves 1v1 physics, AI, and match flow are unchanged.
 *
 * Platform note (D-041): this match is chaotic. A one-ulp rounding difference in Math.atan2 makes
 * it diverge within about 2 s (sin, cos, exp within 10 to 22 s). JavaScript engines on different
 * platforms may round those functions differently, so one recording cannot be bit-exact everywhere.
 * Each recording is therefore keyed by a fingerprint of this machine's Math results. The exact check
 * runs whenever a recording exists for the current fingerprint; otherwise the test is skipped with
 * instructions (record one from the Round 2 code, never from changed code).
 *
 * Record for this machine, from the Round 2 baseline only (see docs/round-3-report.md):
 *   GOLDEN_WRITE=1 npx vitest run tests/goldenVersus.test.ts
 */
const FIXTURE_URL = new URL('./fixtures/round2-versus-golden.json', import.meta.url);
const env = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});
const SAMPLE_EVERY = 30;

/**
 * Fingerprint of this machine's floating-point Math results (the functions the simulation uses).
 * Any rounding difference at these sample points changes it.
 */
export function mathFingerprint(): string {
  const buf = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    buf.setFloat64(0, v);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ buf.getUint8(i), 0x01000193) >>> 0;
  };
  for (let i = 0; i < 4000; i++) {
    const x = (i - 2000) * 0.0157 + 1e-3 * (i % 7);
    mix(Math.sin(x));
    mix(Math.cos(x));
    mix(Math.exp(-Math.abs(x) * 0.37));
    mix(Math.atan2(x, 1.3 + (i % 11) - 5));
    mix(Math.hypot(x, 3.7 - (i % 5)));
  }
  return h.toString(16).padStart(8, '0');
}

interface Sample {
  t: number;
  skaters: number[];
  puck: number[];
  carrier: string | null;
  goalies: number[];
}

interface Golden {
  samples: Sample[];
  simEvents: string[];
  modeEvents: string[];
  score: { home: number; away: number };
}

const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;

function sample(state: GameState, i: number): Sample {
  return {
    t: i,
    skaters: state.skaters.flatMap((s) => [s.pos.x, s.pos.y, s.vel.x, s.vel.y]).map(r6),
    puck: [state.puck.pos.x, state.puck.pos.y, state.puck.vel.x, state.puck.vel.y].map(r6),
    carrier: state.puck.carrierId,
    goalies: state.goalies.flatMap((g) => [g.pos.x, g.pos.y]).map(r6),
  };
}

function script(seconds: number, seed: number): Golden {
  const state = createGameState(freshTuning(), undefined, 'versus');
  const match = new Match(seed);
  const rand = seededRandom(seed + 1);
  const out: Golden = { samples: [], simEvents: [], modeEvents: [], score: { home: 0, away: 0 } };
  out.modeEvents.push(...match.start(state).map((e) => e.type));
  let move = { x: 0, y: -1 };
  let aim = { x: 0, y: -600 };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const me = state.skaters.find((s) => s.id === PLAYER_ID)!;
    if (i % 45 === 0) {
      const chase = state.puck.carrierId !== PLAYER_ID;
      move = chase ? { x: state.puck.pos.x - me.pos.x, y: state.puck.pos.y - me.pos.y } : { x: rand() * 2 - 1, y: -0.3 - rand() };
      aim = { x: (rand() * 2 - 1) * 60, y: state.goals[0].lineY - 5 };
    }
    const raw: PlayerCommand = { move, aim, shoot: i % 83 === 40 && rand() < 0.7, steal: i % 61 === 30 && rand() < 0.5 };
    const cmds: Record<string, PlayerCommand> = { [PLAYER_ID]: match.filterCommand(raw, PLAYER_ID) };
    for (const c of match.controllers()) cmds[c.skaterId] = match.filterCommand(c.command(state, DT), c.skaterId);
    const ev = step(state, cmds, DT);
    out.simEvents.push(...ev.map((e) => e.type));
    out.modeEvents.push(...match.afterStep(state, ev, DT).map((e) => e.type));
    if (i % SAMPLE_EVERY === 0) out.samples.push(sample(state, i));
  }
  out.score = { ...match.score };
  return out;
}

type Recordings = Record<string, Golden & { recordedOn?: string }>;

describe('golden run (Round 2 1v1 behavior preserved)', () => {
  it('a scripted 1v1 match against the seeded Rival reproduces the recorded Round 2 session', async (ctx) => {
    const fp = mathFingerprint();
    const all = (recordedFixture as unknown as { versus: Recordings }).versus;
    const now = script(120, 7);
    if (env.GOLDEN_WRITE === '1') {
      const fsName = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsName);
      const g = globalThis as { process?: { platform?: string; arch?: string; version?: string } };
      const where = `${g.process?.platform ?? '?'}-${g.process?.arch ?? '?'} node ${g.process?.version ?? '?'}`;
      fs.writeFileSync(FIXTURE_URL, JSON.stringify({ versus: { ...all, [fp]: { ...now, recordedOn: where } } }));
      return;
    }
    const a = all[fp];
    if (!a) {
      console.warn(
        `No 1v1 golden recording for this machine's math fingerprint (${fp}). ` +
          `Recorded fingerprints: ${Object.keys(all).join(', ')}. ` +
          'Record one from the Round 2 baseline (316ae77) as described in docs/round-3-report.md.',
      );
      ctx.skip();
      return;
    }
    const b = now;
    expect(b.simEvents).toEqual(a.simEvents);
    expect(b.modeEvents).toEqual(a.modeEvents);
    expect(b.score).toEqual(a.score);
    expect(b.samples.length).toBe(a.samples.length);
    for (let i = 0; i < a.samples.length; i++) {
      const sa = a.samples[i];
      const sb = b.samples[i];
      expect(sb.carrier, `carrier @${sa.t}`).toBe(sa.carrier);
      for (const k of ['skaters', 'puck', 'goalies'] as const) {
        sa[k].forEach((v, j) => expect(Math.abs(sb[k][j] - v), `${k}[${j}] @${sa.t}`).toBeLessThan(1e-6));
      }
    }
    // Sanity: the recorded match exercised goals, steals, and restarts.
    expect(a.modeEvents).toContain('matchGoal');
    expect(a.simEvents).toContain('spinStart');
  });
});

void RIVAL_ID;
