import type { Tuning } from '../config/tuning';
import type { Vec2 } from '../core/vec2';

/**
 * Three coordinate spaces, kept separate:
 *
 *  - World:  simulation units (u). The rink is centered on (0, 0). Physics only ever sees these.
 *  - Camera: a point in world space the view is centered on, plus how many world units are
 *            visible top to bottom. Lives entirely in the presentation layer.
 *  - Screen: CSS pixels on the canvas, (0, 0) at its top-left. Pointer events arrive here.
 *
 * `ViewTransform` is the camera resolved for a particular canvas size:
 *   screen = world * scale + offset
 */
export interface ViewTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface Camera {
  /** World point at the center of the screen. */
  center: Vec2;
}

/** World-space rectangle the camera view must stay inside. */
export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function createCamera(center: Vec2): Camera {
  return { center: { ...center } };
}

/** Pixels per world unit for a canvas of this height. */
export function cameraScale(cssHeight: number, viewHeight: number): number {
  return cssHeight / Math.max(1, viewHeight);
}

/**
 * Keep the visible rectangle inside `bounds`. If the view is larger than the bounds on an
 * axis (for example, a wide window showing the full rink width), center it on that axis.
 */
export function clampCenter(center: Vec2, halfW: number, halfH: number, b: Bounds): Vec2 {
  const clampAxis = (c: number, half: number, min: number, max: number): number =>
    max - min <= half * 2 ? (min + max) / 2 : Math.min(max - half, Math.max(min + half, c));
  return { x: clampAxis(center.x, halfW, b.minX, b.maxX), y: clampAxis(center.y, halfH, b.minY, b.maxY) };
}

/**
 * Where the camera wants to be: the player, led slightly by their velocity, shifted toward
 * the attacking end (negative y) so the player sees more ice ahead of them.
 */
export function cameraGoal(player: Vec2, playerVel: Vec2, t: Tuning['camera']): Vec2 {
  return { x: player.x + playerVel.x * t.lookAhead, y: player.y + playerVel.y * t.lookAhead - t.attackBias };
}

/**
 * Smoothly move the camera toward its goal. Exponential smoothing is frame-rate independent:
 * the same `followSharpness` feels the same at 60 Hz and 120 Hz.
 */
export function updateCamera(
  cam: Camera,
  player: Vec2,
  playerVel: Vec2,
  t: Tuning['camera'],
  cssW: number,
  cssH: number,
  bounds: Bounds,
  dt: number,
): void {
  const scale = cameraScale(cssH, t.viewHeight);
  const halfW = cssW / scale / 2;
  const halfH = cssH / scale / 2;
  const goal = clampCenter(cameraGoal(player, playerVel, t), halfW, halfH, bounds);
  const k = 1 - Math.exp(-t.followSharpness * Math.max(0, dt));
  const next = { x: cam.center.x + (goal.x - cam.center.x) * k, y: cam.center.y + (goal.y - cam.center.y) * k };
  // Clamp the result too, so zoom changes never leave the view outside the bounds.
  cam.center = clampCenter(next, halfW, halfH, bounds);
}

/** Jump straight to the goal (used on resets so the view does not sweep across the rink). */
export function snapCamera(cam: Camera, player: Vec2, t: Tuning['camera'], cssW: number, cssH: number, bounds: Bounds): void {
  const scale = cameraScale(cssH, t.viewHeight);
  cam.center = clampCenter(cameraGoal(player, { x: 0, y: 0 }, t), cssW / scale / 2, cssH / scale / 2, bounds);
}

export function viewTransform(cam: Camera, viewHeight: number, cssW: number, cssH: number): ViewTransform {
  const scale = cameraScale(cssH, viewHeight);
  return { scale, offsetX: cssW / 2 - cam.center.x * scale, offsetY: cssH / 2 - cam.center.y * scale };
}

export function screenToWorld(v: ViewTransform, sx: number, sy: number): Vec2 {
  return { x: (sx - v.offsetX) / v.scale, y: (sy - v.offsetY) / v.scale };
}

export function worldToScreen(v: ViewTransform, p: Vec2): Vec2 {
  return { x: p.x * v.scale + v.offsetX, y: p.y * v.scale + v.offsetY };
}
