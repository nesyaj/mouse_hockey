import './style.css';
import { SIM_HZ } from './config/rink';
import { DEFAULT_TUNING, cloneTuning } from './config/tuning';
import { FixedStepLoop } from './core/loop';
import { createGameState, PLAYER_ID, resetPositions } from './core/state';
import { step } from './core/simulation';
import { InputController } from './input/input';
import { Renderer } from './rendering/renderer';
import { createTuningPanel } from './ui/tuningPanel';

/**
 * Entry point: wires input -> simulation -> rendering.
 * main.ts owns no gameplay rules; it only moves data between systems.
 */
const canvas = document.getElementById('game') as HTMLCanvasElement;
const tuning = cloneTuning(DEFAULT_TUNING);
const state = createGameState(tuning);
const input = new InputController(canvas);
const renderer = new Renderer(canvas);
const loop = new FixedStepLoop(1 / SIM_HZ, 0.25);

const debug = { enabled: new URLSearchParams(location.search).has('debug') };
createTuningPanel({
  tuning,
  debug,
  onResetPositions: () => {
    resetPositions(state);
    renderer.clearEffects();
  },
});

let last = performance.now();
function frame(now: number): void {
  const frameDt = (now - last) / 1000;
  last = now;

  renderer.resize(state);
  renderer.debug = debug.enabled;

  const steps = loop.advance(frameDt);
  for (let i = 0; i < steps; i++) {
    const player = state.skaters[0];
    const cmd = input.command(renderer.view, player.aim);
    const events = step(state, { [PLAYER_ID]: cmd }, loop.stepSeconds);
    renderer.handleEvents(events, state.time);
  }

  renderer.render(state, loop.alpha, input.pointer, Math.min(frameDt, 0.1));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
