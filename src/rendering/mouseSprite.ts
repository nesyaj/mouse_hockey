import { approachAngle, wrapAngle, type Vec2 } from '../core/vec2';

/** Team palette for the procedurally drawn mouse. */
export interface TeamLook {
  fur: string;
  furDark: string;
  jersey: string;
  stripe: string;
  helmet: string;
  /** Furrowed brows for the meaner teams. */
  scowl: boolean;
  /** Display name for the scoreboard. */
  name: string;
}

export const TEAM_LOOKS: Record<string, TeamLook> = {
  'beach-house': {
    fur: '#b9a48e',
    furDark: '#8f7b66',
    jersey: '#3fb7a6',
    stripe: '#f4dca6',
    helmet: '#e8644a',
    scowl: false,
    name: 'Beach House Mice',
  },
  'rugged-rival': {
    fur: '#77706a',
    furDark: '#4f4945',
    jersey: '#8e2b22',
    stripe: '#d9b25b',
    helmet: '#8a939b',
    scowl: true,
    name: 'Rugged Rival Mice',
  },
};

/**
 * Cosmetic animation state for one mouse. Lives in the renderer, never in the simulation,
 * so animation can never affect gameplay.
 */
export interface MouseAnim {
  bodyAngle: number;
  stridePhase: number;
  tailPhase: number;
  /** Smoothed turning rate, used to bend the tail and lean the ears. */
  turn: number;
}

export function createMouseAnim(initialAngle = 0): MouseAnim {
  return { bodyAngle: initialAngle, stridePhase: 0, tailPhase: 0, turn: 0 };
}

/** Round 4: time constant of the body's turn toward the aim (seconds). Small = snappy, never instant. */
export const FACING_TIME_CONSTANT = 0.05;
/** Round 4: fastest the body may turn (rad/s), so a flick across the mouse still reads as a turn. */
export const FACING_MAX_RATE = 25;
/** Round 4: with the aim point this close to the mouse center, keep the current facing (no jitter, no NaN). */
export const FACING_DEADZONE = 6;

/**
 * Round 4: where a skater's body should face. The aim point (the cursor for the human, the commanded
 * aim for AI), never the velocity, so a mouse can skate any direction while facing any other.
 * Returns null when the aim sits on the mouse, meaning "hold the current facing".
 */
export function facingTarget(pos: Vec2, aim: Vec2): number | null {
  const dx = aim.x - pos.x;
  const dy = aim.y - pos.y;
  return Math.hypot(dx, dy) < FACING_DEADZONE ? null : Math.atan2(dy, dx);
}

/**
 * Round 4: turn `current` toward `target` the short way round: exponential approach (time constant
 * FACING_TIME_CONSTANT) capped at FACING_MAX_RATE. Result is wrapped to (-pi, pi].
 */
export function turnToward(current: number, target: number | null, dt: number): number {
  const c = wrapAngle(current);
  if (target === null || dt <= 0) return c;
  const delta = wrapAngle(target - c);
  const k = 1 - Math.exp(-dt / FACING_TIME_CONSTANT);
  const maxStep = FACING_MAX_RATE * dt;
  const stepBy = Math.max(-maxStep, Math.min(maxStep, delta * k));
  return wrapAngle(c + stepBy);
}

/**
 * Round 4 skater animation: the body faces the aim (cursor-driven for the human), independent of
 * skating direction. Stride and tail still come from speed, so skating backward or sideways reads.
 * Presentation only: the physics body is a circle, so facing never changes collisions or shots.
 */
export function updateSkaterAnim(a: MouseAnim, vel: Vec2, facing: number | null, maxSpeed: number, radius: number, dt: number): void {
  const speed = Math.hypot(vel.x, vel.y);
  const before = a.bodyAngle;
  a.bodyAngle = turnToward(a.bodyAngle, facing, dt);
  const turnNow = dt > 0 ? wrapAngle(a.bodyAngle - before) / dt : 0;
  a.turn += (turnNow - a.turn) * Math.min(1, dt * 8);
  a.stridePhase += (speed * dt) / (radius * 2.2) * Math.PI;
  const speedFrac = Math.min(1, speed / Math.max(1, maxSpeed));
  a.tailPhase += dt * (3 + speedFrac * 7);
}

/**
 * Update animation from motion (goalies; skaters used this before Round 4).
 * The body faces the direction of travel when moving and turns toward the stick when nearly still.
 */
export function updateMouseAnim(
  a: MouseAnim,
  vel: Vec2,
  stickAngle: number,
  maxSpeed: number,
  radius: number,
  dt: number,
): void {
  const speed = Math.hypot(vel.x, vel.y);
  const target = speed > 25 ? Math.atan2(vel.y, vel.x) : stickAngle;
  const before = a.bodyAngle;
  a.bodyAngle = approachAngle(a.bodyAngle, target, (speed > 25 ? 9 : 4) * dt);
  const turnNow = dt > 0 ? wrapAngle(a.bodyAngle - before) / dt : 0;
  a.turn += (turnNow - a.turn) * Math.min(1, dt * 8);
  // One full stride (left + right push) per ~2.2 body lengths travelled.
  a.stridePhase += (speed * dt) / (radius * 2.2) * Math.PI;
  const speedFrac = Math.min(1, speed / Math.max(1, maxSpeed));
  a.tailPhase += dt * (3 + speedFrac * 7);
}

/**
 * Draw a top-down mouse on skates at (x, y). Local +x is "forward".
 * Shapes are scaled from the collision radius so the drawing matches the physics body.
 */
export function drawMouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  anim: MouseAnim,
  speedFrac: number,
  look: TeamLook,
  gear: 'skater' | 'goalie' = 'skater',
  /** 0 to 1 body squash (from hard acceleration or braking) for a little extra life. */
  squash = 0,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Shadow (not rotated, offset toward the lamp's opposite side)
  ctx.fillStyle = 'rgba(30, 50, 70, 0.18)';
  ctx.beginPath();
  ctx.ellipse(2, 3, r * 1.15, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(anim.bodyAngle);
  // Squash along the direction of travel on hard pushes and stops.
  ctx.scale(1 - squash * 0.12, 1 + squash * 0.1);

  // Tail: swings side to side with stride, bends against turns, streams out at speed.
  const sway = Math.sin(anim.tailPhase) * r * (0.35 + speedFrac * 0.25);
  const bend = Math.max(-1, Math.min(1, -anim.turn * 0.25)) * r * 1.2;
  const tailLen = r * (2.4 + speedFrac * 0.5);
  ctx.strokeStyle = '#d9a0a0';
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, 0);
  ctx.bezierCurveTo(
    -r * 1.5, sway * 0.6 + bend * 0.4,
    -tailLen * 0.8, -sway + bend,
    -tailLen, sway * 0.8 + bend * 1.2,
  );
  ctx.stroke();

  // Skates: two blades that alternate forward/back with the stride.
  const stride = Math.sin(anim.stridePhase) * r * 0.35 * Math.min(1, speedFrac * 2 + 0.1);
  for (const side of [-1, 1]) {
    const fx = r * 0.05 + stride * side;
    const fy = side * r * 0.8;
    ctx.strokeStyle = '#8796a6';
    ctx.lineWidth = r * 0.13;
    ctx.beginPath();
    ctx.moveTo(fx - r * 0.45, fy);
    ctx.lineTo(fx + r * 0.5, fy);
    ctx.stroke();
    ctx.fillStyle = '#4b3a2e';
    ctx.beginPath();
    ctx.ellipse(fx, fy, r * 0.24, r * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body with jersey
  ctx.fillStyle = look.fur;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.95, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.jersey;
  ctx.beginPath();
  ctx.ellipse(-r * 0.05, 0, r * 0.78, r * 0.64, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.stripe;
  ctx.fillRect(-r * 0.38, -r * 0.6, r * 0.18, r * 1.2);

  // Ears: big and round, flatten back and flap a little at speed.
  const earBack = speedFrac * r * 0.18;
  const flap = Math.sin(anim.tailPhase * 1.7) * r * 0.05 * speedFrac;
  for (const side of [-1, 1]) {
    const ex = r * 0.55 - earBack;
    const ey = side * (r * 0.5 + flap - anim.turn * side * 0.6);
    ctx.fillStyle = look.furDark;
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2b8c0';
    ctx.beginPath();
    ctx.arc(ex + r * 0.04, ey, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head and snout
  ctx.fillStyle = look.fur;
  ctx.beginPath();
  ctx.ellipse(r * 0.85, 0, r * 0.5, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(r * 1.22, 0, r * 0.28, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bottle-cap helmet on the crown, behind the eyes so the face stays readable
  ctx.fillStyle = look.helmet;
  ctx.beginPath();
  ctx.arc(r * 0.6, 0, r * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = r * 0.05;
  ctx.stroke();

  // Eyes, nose, whiskers
  ctx.fillStyle = '#1d1410';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(r * 1.06, side * r * 0.19, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e26d7d';
  ctx.beginPath();
  ctx.arc(r * 1.48, 0, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 40, 30, 0.55)';
  ctx.lineWidth = r * 0.035;
  for (const side of [-1, 1]) {
    for (const spread of [-0.25, 0, 0.25]) {
      ctx.beginPath();
      ctx.moveTo(r * 1.32, side * r * 0.1);
      ctx.lineTo(r * 1.6, side * (r * 0.45 + spread * r));
      ctx.stroke();
    }
  }

  if (look.scowl) {
    ctx.strokeStyle = '#1d1410';
    ctx.lineWidth = r * 0.07;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.96, side * r * 0.32);
      ctx.lineTo(r * 1.14, side * r * 0.12);
      ctx.stroke();
    }
  }

  if (gear === 'goalie') drawGoalieGear(ctx, r);

  ctx.restore();
}

/** Kitchen-sponge leg pads, a cracker-box blocker, a bottle-cap glove, and a wire mask. */
function drawGoalieGear(ctx: CanvasRenderingContext2D, r: number): void {
  // Wire mask over the face
  ctx.strokeStyle = 'rgba(220, 225, 230, 0.9)';
  ctx.lineWidth = r * 0.05;
  for (const y of [-0.22, 0, 0.22]) {
    ctx.beginPath();
    ctx.moveTo(r * 0.98, y * r);
    ctx.lineTo(r * 1.42, y * r * 0.6);
    ctx.stroke();
  }
  // Sponge pads: two blocks in front of the body
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#e7d84a';
    ctx.strokeStyle = '#4f9a49';
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.roundRect(r * 0.1, side > 0 ? r * 0.55 : -r * 1.15, r * 0.6, r * 0.6, r * 0.12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(160, 140, 40, 0.5)';
    for (const [hx, hy] of [[0.25, 0.7], [0.5, 0.85], [0.3, 1.0]]) {
      ctx.beginPath();
      ctx.arc(r * hx, side * r * hy, r * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Blocker (cracker box) on one side, catching glove (bottle cap) on the other
  ctx.fillStyle = '#e0b46a';
  ctx.strokeStyle = '#9c7436';
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.roundRect(-r * 0.45, r * 0.95, r * 0.5, r * 0.4, r * 0.06);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8e2b22';
  ctx.beginPath();
  ctx.arc(-r * 0.2, -r * 1.2, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.stroke();
}

export type GhostMood = 'neutral' | 'smug' | 'shocked' | 'delighted' | 'bored';

/**
 * The Ghost Mouse referee: a translucent mouse in a striped shirt with a whistle.
 * Drawn facing the viewer (front view) so his expressions read clearly.
 */
export function drawGhostMouse(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, mood: GhostMood, t: number): void {
  const s = size;
  const bob = Math.sin(t * 2.2) * s * 0.04;
  ctx.save();
  ctx.translate(x, y + bob);

  // Wispy tail (ghost bottom)
  ctx.fillStyle = 'rgba(235, 245, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(-s * 0.38, s * 0.1);
  for (let i = 0; i <= 6; i++) {
    const px = -s * 0.38 + (i / 6) * s * 0.76;
    const py = s * 0.52 + Math.sin(t * 4 + i * 1.3) * s * 0.04 + (i % 2 ? s * 0.06 : 0);
    ctx.lineTo(px, py);
  }
  ctx.lineTo(s * 0.38, s * 0.1);
  ctx.closePath();
  ctx.fill();

  // Striped referee shirt
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, s * 0.18, s * 0.36, s * 0.3, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(250, 252, 255, 0.85)';
  ctx.fillRect(-s * 0.4, -s * 0.2, s * 0.8, s * 0.8);
  ctx.fillStyle = 'rgba(30, 30, 40, 0.75)';
  for (let i = -3; i <= 3; i++) ctx.fillRect(i * s * 0.12 - s * 0.03, -s * 0.2, s * 0.06, s * 0.8);
  ctx.restore();

  // Ears
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(235, 245, 255, 0.8)';
    ctx.beginPath();
    ctx.arc(side * s * 0.27, -s * 0.33, s * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240, 180, 200, 0.55)';
    ctx.beginPath();
    ctx.arc(side * s * 0.27, -s * 0.33, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Head
  ctx.fillStyle = 'rgba(240, 248, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.12, s * 0.3, s * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes by mood
  ctx.fillStyle = '#2a3a55';
  ctx.strokeStyle = '#2a3a55';
  ctx.lineWidth = s * 0.03;
  for (const side of [-1, 1]) {
    const ex = side * s * 0.11;
    const ey = -s * 0.15;
    ctx.beginPath();
    if (mood === 'shocked') ctx.arc(ex, ey, s * 0.055, 0, Math.PI * 2);
    else if (mood === 'bored') ctx.ellipse(ex, ey + s * 0.01, s * 0.045, s * 0.018, 0, 0, Math.PI * 2);
    else ctx.arc(ex, ey, s * 0.035, 0, Math.PI * 2);
    ctx.fill();
    if (mood === 'smug') {
      // One raised brow
      ctx.beginPath();
      ctx.moveTo(ex - s * 0.05, ey - s * (side > 0 ? 0.1 : 0.07));
      ctx.lineTo(ex + s * 0.05, ey - s * (side > 0 ? 0.08 : 0.07));
      ctx.stroke();
    }
  }
  // Nose and whiskers
  ctx.fillStyle = 'rgba(230, 130, 160, 0.9)';
  ctx.beginPath();
  ctx.arc(0, -s * 0.05, s * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 140, 170, 0.6)';
  ctx.lineWidth = s * 0.012;
  for (const side of [-1, 1]) {
    for (const dy of [-0.03, 0.01]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.06, -s * 0.04);
      ctx.lineTo(side * s * 0.3, -s * 0.04 + dy * s * 2);
      ctx.stroke();
    }
  }
  // Mouth
  ctx.strokeStyle = '#2a3a55';
  ctx.lineWidth = s * 0.025;
  ctx.beginPath();
  if (mood === 'delighted') ctx.arc(0, -s * 0.02, s * 0.07, 0.15 * Math.PI, 0.85 * Math.PI);
  else if (mood === 'shocked') ctx.ellipse(0, s * 0.02, s * 0.03, s * 0.04, 0, 0, Math.PI * 2);
  else if (mood === 'smug') {
    ctx.moveTo(-s * 0.05, s * 0.01);
    ctx.quadraticCurveTo(s * 0.02, s * 0.03, s * 0.07, -s * 0.01);
  } else {
    ctx.moveTo(-s * 0.04, s * 0.015);
    ctx.lineTo(s * 0.04, s * 0.015);
  }
  ctx.stroke();

  // Whistle on a cord
  ctx.strokeStyle = 'rgba(40, 40, 50, 0.6)';
  ctx.lineWidth = s * 0.015;
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, s * 0.06);
  ctx.quadraticCurveTo(0, s * 0.2, s * 0.12, s * 0.06);
  ctx.stroke();
  ctx.fillStyle = '#c9ccd2';
  ctx.beginPath();
  ctx.roundRect(-s * 0.04, s * 0.15, s * 0.1, s * 0.05, s * 0.02);
  ctx.fill();

  ctx.restore();
}
