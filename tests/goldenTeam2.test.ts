import { describe, expect, it } from 'vitest';
import type { PlayerCommand } from '../src/core/commands';
import { step } from '../src/core/simulation';
import { createGameState, type GameState } from '../src/core/state';
import { Match } from '../src/modes/match';
import { DT, freshTuning } from './helpers';
import { mathFingerprint } from './goldenUtil';
import recordedFixture from './fixtures/round3-team2-golden.json';

/**
 * 2v2 golden run: a seeded all-AI 2v2 match (all four skaters AI-controlled) through the full match
 * rules, recorded on the Round 3 baseline (commit e4ea759) before any Round 4 change. Round 4 must
 * reproduce it exactly, which proves 2v2 physics, team AI, and match flow are unchanged for two-skater
 * teams. (Human-only input changes such as directional passing are not exercised here by design.)
 *
 * Recordings are keyed by this machine's Math fingerprint (D-041). Record only from the Round 3
 * baseline, never from changed code: GOLDEN_WRITE=1 npx vitest run tests/goldenTeam2.test.ts
 */
const FIXTURE_URL = new URL('./fixtures/round3-team2-golden.json', import.meta.url);
const env = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});
const SAMPLE_EVERY = 30;

interface Golden {
  samples: { t: number; skaters: number[]; puck: number[]; carrier: string | null }[];
  simEvents: string[];
  modeEvents: string[];
  score: { home: number; away: number };
  recordedOn?: string;
}

const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;

function sample(state: GameState, i: number) {
  return {
    t: i,
    skaters: state.skaters.flatMap((s) => [s.pos.x, s.pos.y, s.vel.x, s.vel.y]).map(r6),
    puck: [state.puck.pos.x, state.puck.pos.y, state.puck.vel.x, state.puck.vel.y].map(r6),
    carrier: state.puck.carrierId,
  };
}

function script(seconds: number, seed: number): Golden {
  const state = createGameState(freshTuning(), undefined, 'team2');
  const match = new Match(seed, { layout: 'team2' });
  const out: Golden = { samples: [], simEvents: [], modeEvents: [], score: { home: 0, away: 0 } };
  out.modeEvents.push(...match.start(state).map((e) => e.type));
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const cmds: Record<string, PlayerCommand> = {};
    for (const c of match.controllers()) cmds[c.skaterId] = match.filterCommand(c.command(state, DT), c.skaterId);
    const ev = step(state, cmds, DT);
    out.simEvents.push(...ev.map((e) => e.type));
    out.modeEvents.push(...match.afterStep(state, ev, DT).map((e) => e.type));
    if (i % SAMPLE_EVERY === 0) out.samples.push(sample(state, i));
  }
  out.score = { ...match.score };
  return out;
}

describe('golden run (Round 3 2v2 behavior preserved)', () => {
  it('a seeded all-AI 2v2 match reproduces the recorded Round 3 session', async (ctx) => {
    const fp = mathFingerprint();
    const all = ((recordedFixture as unknown as { team2?: Record<string, Golden> }).team2 ?? {}) as Record<string, Golden>;
    const now = script(90, 5);
    if (env.GOLDEN_WRITE === '1') {
      const fsName = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsName);
      const g = globalThis as { process?: { platform?: string; arch?: string; version?: string } };
      const where = `${g.process?.platform ?? '?'}-${g.process?.arch ?? '?'} node ${g.process?.version ?? '?'}`;
      fs.writeFileSync(FIXTURE_URL, JSON.stringify({ team2: { ...all, [fp]: { ...now, recordedOn: where } } }));
      return;
    }
    const a = all[fp];
    if (!a) {
      console.warn(
        `No 2v2 golden recording for this machine's math fingerprint (${fp}). Recorded: ${Object.keys(all).join(', ') || 'none'}. ` +
          'Record one from the Round 3 baseline (e4ea759) as described in docs/round-4-report.md.',
      );
      ctx.skip();
      return;
    }
    expect(now.simEvents).toEqual(a.simEvents);
    expect(now.modeEvents).toEqual(a.modeEvents);
    expect(now.score).toEqual(a.score);
    expect(now.samples.length).toBe(a.samples.length);
    for (let i = 0; i < a.samples.length; i++) {
      const sa = a.samples[i];
      const sb = now.samples[i];
      expect(sb.carrier, `carrier @${sa.t}`).toBe(sa.carrier);
      for (const k of ['skaters', 'puck'] as const) {
        sa[k].forEach((v, j) => expect(Math.abs(sb[k][j] - v), `${k}[${j}] @${sa.t}`).toBeLessThan(1e-6));
      }
    }
    expect(a.modeEvents).toContain('matchGoal');
    expect(a.simEvents).toContain('passComplete');
  });
});
