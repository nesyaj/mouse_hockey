/**
 * Fixed-timestep accumulator.
 *
 * Rendering runs at whatever rate the browser gives us (60 Hz, 120 Hz, uneven).
 * The simulation always advances in identical steps so physics behaves the same
 * on every machine. `alpha` tells the renderer how far we are between the last
 * two simulation states so it can interpolate smoothly.
 */
export class FixedStepLoop {
  private accumulator = 0;

  constructor(
    /** Seconds per simulation step (1/120 for 120 Hz). */
    readonly stepSeconds: number,
    /** Largest frame time we will try to catch up on. Prevents a "spiral of death" after a stall. */
    readonly maxFrameSeconds: number,
  ) {}

  /** Add elapsed real time and return how many simulation steps to run now. */
  advance(frameSeconds: number): number {
    const dt = Math.min(Math.max(frameSeconds, 0), this.maxFrameSeconds);
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= this.stepSeconds) {
      this.accumulator -= this.stepSeconds;
      steps++;
    }
    return steps;
  }

  /** Fraction (0 to 1) of the way to the next simulation step. */
  get alpha(): number {
    return this.accumulator / this.stepSeconds;
  }
}
