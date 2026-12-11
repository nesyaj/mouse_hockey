import { describe, expect, it } from 'vitest';
import { FixedStepLoop } from '../src/core/loop';

describe('FixedStepLoop', () => {
  it('runs 120 steps per simulated second regardless of frame rate', () => {
    for (const fps of [30, 60, 75, 144]) {
      const loop = new FixedStepLoop(1 / 120, 0.25);
      let steps = 0;
      for (let i = 0; i < fps * 10; i++) steps += loop.advance(1 / fps);
      expect(Math.abs(steps - 1200)).toBeLessThanOrEqual(1);
    }
  });

  it('caps catch-up after a long stall', () => {
    const loop = new FixedStepLoop(1 / 120, 0.25);
    expect(loop.advance(5)).toBe(30); // 0.25 s worth, not 5 s
  });

  it('reports interpolation alpha between 0 and 1', () => {
    const loop = new FixedStepLoop(1 / 120, 0.25);
    loop.advance(1.5 / 120);
    expect(loop.alpha).toBeGreaterThan(0.49);
    expect(loop.alpha).toBeLessThan(0.51);
  });

  it('ignores negative frame times', () => {
    const loop = new FixedStepLoop(1 / 120, 0.25);
    expect(loop.advance(-1)).toBe(0);
  });
});
