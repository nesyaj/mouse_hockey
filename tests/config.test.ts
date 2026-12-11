import { describe, expect, it } from 'vitest';
import { exportTuning, importTuning } from '../src/config/configIO';
import { DEFAULT_TUNING, NAMED_CONFIGS, ORIGINAL_DEFAULTS, PLAYTESTED_V1, TUNING_META, applyDifficulty, assignTuning, cloneTuning, currentDifficulty, type TuningGroup } from '../src/config/tuning';
import { freshTuning } from './helpers';

describe('tuning configuration', () => {
  it('every value in every named configuration sits inside its slider range', () => {
    for (const named of NAMED_CONFIGS) {
      for (const group of Object.keys(TUNING_META) as TuningGroup[]) {
        const params = TUNING_META[group].params as Record<string, { min: number; max: number }>;
        for (const [key, meta] of Object.entries(params)) {
          const value = (named.tuning[group] as Record<string, number>)[key];
          expect(value, `${named.id} ${group}.${key}`).toBeGreaterThanOrEqual(meta.min);
          expect(value, `${named.id} ${group}.${key}`).toBeLessThanOrEqual(meta.max);
        }
      }
    }
  });

  it('the playtested configuration matches the values from Checkpoint 1 playtesting', () => {
    expect(PLAYTESTED_V1.skating).toEqual({ acceleration: 790, maxSpeed: 330, friction: 0.7, turnRate: 13.7, brakeAccel: 2090, boardRestitution: 1 });
    expect(PLAYTESTED_V1.puck).toEqual({ friction: 0.97, stopDeceleration: 92, boardRestitution: 0.55, boardGrip: 0.67 });
    expect(PLAYTESTED_V1.shooting).toEqual({ shotSpeed: 1510, momentumInheritance: 0.55 });
    expect(PLAYTESTED_V1.possession).toEqual({ pickupRadius: 37, releaseCooldown: 0.5, carryDistance: 28, stickSwingSpeed: 4 });
    expect(PLAYTESTED_V1.visuals).toEqual({ trailDuration: 1.01, trailMinSpeed: 45 });
    expect(DEFAULT_TUNING).toBe(PLAYTESTED_V1);
  });

  it('original defaults are preserved for restoring', () => {
    expect(ORIGINAL_DEFAULTS.skating.acceleration).toBe(900);
    expect(ORIGINAL_DEFAULTS.shooting.momentumInheritance).toBe(0);
    // Named configurations do not share objects, so editing one cannot change another.
    expect(ORIGINAL_DEFAULTS.goalie).not.toBe(PLAYTESTED_V1.goalie);
  });

  it('difficulty presets apply and are recognized', () => {
    const t = freshTuning();
    expect(currentDifficulty(t)).toBe('normal');
    applyDifficulty(t, 'hard');
    expect(currentDifficulty(t)).toBe('hard');
    t.goalie.speed += 1;
    expect(currentDifficulty(t)).toBe('custom');
  });

  it('every tuning value has panel metadata, and vice versa', () => {
    for (const group of Object.keys(DEFAULT_TUNING) as TuningGroup[]) {
      expect(Object.keys(TUNING_META[group].params).sort()).toEqual(Object.keys(DEFAULT_TUNING[group]).sort());
    }
  });

  it('export then import round-trips exactly', () => {
    const t = freshTuning();
    t.skating.maxSpeed = 412;
    t.puck.friction = 0.8;
    const result = importTuning(exportTuning(t), freshTuning());
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.tuning).toEqual(t);
  });

  it('keeps current values for settings missing from the import', () => {
    const base = freshTuning();
    base.shooting.shotSpeed = 1234;
    const result = importTuning('{"skating": {"maxSpeed": 500}}', base);
    expect(result.tuning.skating.maxSpeed).toBe(500);
    expect(result.tuning.shooting.shotSpeed).toBe(1234);
  });

  it('clamps out-of-range values and ignores unknown or invalid ones, with warnings', () => {
    const result = importTuning(
      JSON.stringify({ tuning: { skating: { maxSpeed: 99999, wings: 3, friction: 'fast' }, jetpack: {} } }),
      freshTuning(),
    );
    expect(result.ok).toBe(true);
    expect(result.tuning.skating.maxSpeed).toBe(TUNING_META.skating.params.maxSpeed.max);
    expect(result.tuning.skating.friction).toBe(DEFAULT_TUNING.skating.friction);
    expect(result.warnings.length).toBe(4);
  });

  it('rejects text that is not JSON without changing anything', () => {
    const base = freshTuning();
    const result = importTuning('not json', base);
    expect(result.ok).toBe(false);
    expect(result.tuning).toEqual(base);
  });

  it('restoring defaults keeps the same object (so the live panel stays connected)', () => {
    const t = freshTuning();
    const skatingRef = t.skating;
    t.skating.maxSpeed = 700;
    assignTuning(t, cloneTuning(DEFAULT_TUNING));
    expect(t.skating).toBe(skatingRef);
    expect(t.skating.maxSpeed).toBe(DEFAULT_TUNING.skating.maxSpeed);
  });
});
