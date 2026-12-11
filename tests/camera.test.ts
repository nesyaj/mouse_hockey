import { describe, expect, it } from 'vitest';
import { clampCenter, createCamera, screenToWorld, snapCamera, updateCamera, viewTransform, worldToScreen } from '../src/rendering/camera';
import { cameraBounds } from '../src/rendering/view';
import { step } from '../src/core/simulation';
import { PLAYER_ID } from '../src/core/state';
import { freshState, freshTuning, rink } from './helpers';

const W = 1440;
const H = 900;

describe('camera', () => {
  it('shows about half the rink top to bottom at the default zoom', () => {
    const t = freshTuning();
    const cam = createCamera({ x: 0, y: 0 });
    const v = viewTransform(cam, t.camera.viewHeight, W, H);
    const top = screenToWorld(v, 0, 0);
    const bottom = screenToWorld(v, 0, H);
    const visible = bottom.y - top.y;
    expect(visible).toBeCloseTo(t.camera.viewHeight, 6);
    expect(visible / rink.height).toBeGreaterThan(0.45);
    expect(visible / rink.height).toBeLessThan(0.65);
  });

  it('screen and world conversions are exact inverses wherever the camera is', () => {
    const t = freshTuning();
    for (const center of [{ x: 0, y: 0 }, { x: 37, y: -410 }, { x: -12, y: 380 }]) {
      const cam = createCamera(center);
      const v = viewTransform(cam, t.camera.viewHeight, W, H);
      for (const p of [{ x: 0, y: -623 }, { x: 150, y: 20 }, { x: -299, y: 699 }]) {
        const back = screenToWorld(v, worldToScreen(v, p).x, worldToScreen(v, p).y);
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
      }
    }
  });

  it('a fixed cursor aims at the world point under it, even as the camera moves', () => {
    const t = freshTuning();
    const bounds = cameraBounds(rink);
    const cam = createCamera({ x: 0, y: 200 });
    const cursor = { x: W * 0.7, y: H * 0.2 };
    for (let i = 0; i < 60; i++) {
      updateCamera(cam, { x: 0, y: 200 - i * 10 }, { x: 0, y: -300 }, t.camera, W, H, bounds, 1 / 60);
      const v = viewTransform(cam, t.camera.viewHeight, W, H);
      const aimed = screenToWorld(v, cursor.x, cursor.y);
      const onScreen = worldToScreen(v, aimed);
      expect(onScreen.x).toBeCloseTo(cursor.x, 6);
      expect(onScreen.y).toBeCloseTo(cursor.y, 6);
    }
  });

  it('follows smoothly: not instant, but converges', () => {
    const t = freshTuning();
    t.camera.lookAhead = 0;
    t.camera.attackBias = 0;
    const bounds = cameraBounds(rink);
    const cam = createCamera({ x: 0, y: 0 });
    updateCamera(cam, { x: 0, y: -300 }, { x: 0, y: 0 }, t.camera, W, H, bounds, 1 / 60);
    expect(cam.center.y).toBeLessThan(0);
    expect(cam.center.y).toBeGreaterThan(-60); // moved only a little in one frame
    for (let i = 0; i < 600; i++) updateCamera(cam, { x: 0, y: -300 }, { x: 0, y: 0 }, t.camera, W, H, bounds, 1 / 60);
    expect(cam.center.y).toBeCloseTo(-300, 3);
  });

  it('feels the same at 60 Hz and 120 Hz', () => {
    const t = freshTuning();
    const bounds = cameraBounds(rink);
    const a = createCamera({ x: 0, y: 0 });
    const b = createCamera({ x: 0, y: 0 });
    for (let i = 0; i < 60; i++) updateCamera(a, { x: 0, y: -300 }, { x: 0, y: 0 }, t.camera, W, H, bounds, 1 / 60);
    for (let i = 0; i < 120; i++) updateCamera(b, { x: 0, y: -300 }, { x: 0, y: 0 }, t.camera, W, H, bounds, 1 / 120);
    expect(a.center.y).toBeCloseTo(b.center.y, 6);
  });

  it('never shows beyond the world bounds, and centers when the view is wider than the world', () => {
    const t = freshTuning();
    const bounds = cameraBounds(rink);
    const cam = createCamera({ x: 0, y: 0 });
    snapCamera(cam, { x: 0, y: -rink.height / 2 }, t.camera, W, H, bounds);
    const v = viewTransform(cam, t.camera.viewHeight, W, H);
    expect(screenToWorld(v, 0, 0).y).toBeGreaterThanOrEqual(bounds.minY - 1e-6);
    snapCamera(cam, { x: 0, y: rink.height / 2 }, t.camera, W, H, bounds);
    const v2 = viewTransform(cam, t.camera.viewHeight, W, H);
    expect(screenToWorld(v2, 0, H).y).toBeLessThanOrEqual(bounds.maxY + 1e-6);
    // Much wider than the world: centered on x.
    expect(clampCenter({ x: 500, y: 0 }, 5000, 100, bounds).x).toBe(0);
  });

  it('camera settings have no effect on the simulation', () => {
    const a = freshState();
    const b = freshState();
    b.tuning.camera.viewHeight = 1500;
    b.tuning.camera.followSharpness = 0.5;
    b.tuning.camera.attackBias = 0;
    for (let i = 0; i < 400; i++) {
      const cmd = { move: { x: Math.sin(i / 30), y: -1 }, aim: { x: 30, y: -600 }, shoot: i === 300 };
      step(a, { [PLAYER_ID]: cmd }, 1 / 120);
      step(b, { [PLAYER_ID]: cmd }, 1 / 120);
    }
    expect(b.skaters[0].pos).toEqual(a.skaters[0].pos);
    expect(b.puck.pos).toEqual(a.puck.pos);
    expect(b.goalie.pos).toEqual(a.goalie.pos);
  });
});
