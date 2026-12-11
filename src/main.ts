import './style.css';
import { SIM_HZ } from './config/rink';
import { browserStore, clearSavedTuning, loadTuning, saveTuning } from './config/storage';
import {
  DEFAULT_TUNING,
  applyDifficulty,
  applyOpponentDifficulty,
  assignTuning,
  cloneTuning,
  currentDifficulty,
  currentOpponentDifficulty,
} from './config/tuning';
import type { PlayerCommand } from './core/commands';
import type { GameEvent, ModeId } from './core/events';
import { FixedStepLoop } from './core/loop';
import { createGameState, PLAYER_ID, setLayout } from './core/state';
import { step } from './core/simulation';
import { InputController } from './input/input';
import { FreePractice } from './modes/freePractice';
import { Match } from './modes/match';
import type { GameMode } from './modes/mode';
import { Shootout } from './modes/shootout';
import { Renderer } from './rendering/renderer';
import { Hud } from './ui/hud';
import { Commentary, RefereeView } from './ui/referee';
import { createTuningPanel } from './ui/tuningPanel';

/**
 * Entry point: wires input -> mode -> simulation -> presentation.
 * main.ts owns no gameplay rules; it only moves data between systems.
 */
const canvas = document.getElementById('game') as HTMLCanvasElement;

// Tuning: last session's settings from this browser, or the playtested defaults.
const store = browserStore();
const loaded = loadTuning(store, DEFAULT_TUNING);
const tuning = loaded.tuning;

const state = createGameState(tuning);
const input = new InputController(canvas);
const renderer = new Renderer(canvas);
const loop = new FixedStepLoop(1 / SIM_HZ, 0.25);
const commentary = new Commentary();
const refView = new RefereeView(document.getElementById('ref-bubble')!, document.getElementById('ref-portrait') as HTMLCanvasElement);

const match = new Match(Date.now() % 100000);
const modes: Record<ModeId, GameMode> = { practice: new FreePractice(), shootout: new Shootout(), match };
let mode: GameMode = modes.practice;

const debug = { enabled: new URLSearchParams(location.search).has('debug') };

let saveTimer: number | undefined;
const panel = createTuningPanel({
  tuning,
  debug,
  savedOnLoad: loaded.fromStorage,
  onChange: () => {
    hud.setDifficulty(currentDifficulty(tuning));
    hud.setOpponent(currentOpponentDifficulty(tuning));
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveTuning(store, tuning), 300);
  },
  onForget: () => {
    clearSavedTuning(store);
    assignTuning(tuning, cloneTuning(DEFAULT_TUNING));
    panel.refresh();
    hud.setDifficulty(currentDifficulty(tuning));
    hud.setOpponent(currentOpponentDifficulty(tuning));
  },
});

const hud = new Hud({
  onMode: (m) => switchMode(m),
  onReset: () => present(mode.reset(state)),
  onDifficulty: (d) => {
    applyDifficulty(tuning, d);
    panel.refresh();
    saveTuning(store, tuning);
  },
  onOpponent: (d) => {
    applyOpponentDifficulty(tuning, d);
    panel.refresh();
    saveTuning(store, tuning);
  },
});
hud.setDifficulty(currentDifficulty(tuning));
hud.setOpponent(currentOpponentDifficulty(tuning));

function switchMode(m: ModeId): void {
  mode = modes[m];
  hud.setMode(m);
  setLayout(state, mode.layout ?? 'single');
  present(mode.start(state));
}

/** Send events to every presentation listener. */
function present(events: GameEvent[]): void {
  if (events.length === 0) return;
  if (events.some((e) => e.type === 'positionsReset')) {
    renderer.clearEffects();
    if (events.some((e) => e.type === 'positionsReset' && e.full)) renderer.snapCameraNextFrame();
  }
  renderer.handleEvents(events, state.time);
  hud.handleEvents(events);
  const line = commentary.handle(events);
  if (line) refView.show(line);
}

switchMode('practice');

let last = performance.now();
function frame(now: number): void {
  const frameDt = Math.min((now - last) / 1000, 0.1);
  last = now;

  renderer.resize(state);
  renderer.debug = debug.enabled;
  renderer.debugExtra = debug.enabled && mode === match ? match.ai.debugLines() : [];

  // Simulation steps. The cursor is converted to world space with the camera transform
  // of the frame currently on screen, so aim matches what the player sees.
  const steps = loop.advance(frameDt);
  // Every skater gets its command the same way: human from input, AI from its controller,
  // and the mode filters both identically.
  for (let i = 0; i < steps; i++) {
    const player = state.skaters.find((s) => s.id === PLAYER_ID)!;
    const commands: Record<string, PlayerCommand> = { [PLAYER_ID]: mode.filterCommand(input.command(renderer.view, player.aim), PLAYER_ID) };
    for (const c of mode.controllers?.() ?? []) commands[c.skaterId] = mode.filterCommand(c.command(state, loop.stepSeconds), c.skaterId);
    const simEvents = step(state, commands, loop.stepSeconds);
    const modeEvents = mode.afterStep(state, simEvents, loop.stepSeconds);
    present([...simEvents, ...modeEvents]);
  }

  // Presentation: commentary timing, camera, drawing, HUD.
  const idle = commentary.tick(frameDt);
  if (idle) refView.show(idle);
  if (!commentary.showing) refView.hide();
  renderer.refMood = refView.currentMood;
  refView.draw(frameDt);

  renderer.updateCamera(state, loop.alpha, frameDt);
  renderer.render(state, loop.alpha, input.pointer, frameDt);
  hud.update(mode.hud(state), frameDt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
