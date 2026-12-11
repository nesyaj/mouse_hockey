import { goalLineY, type RinkConfig, type RinkEnd } from '../config/rink';
import { seededRandom } from '../core/random';
import type { Bounds } from './camera';

/** Thickness of the drawn popsicle-stick boards, in world units (drawn outside the play area). */
export const BOARD_THICKNESS = 16;

export function roundedRectPath(ctx: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  const x = -w / 2;
  const y = -h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draw the static scene (kitchen counter, props, boards, ice, markings) in world coordinates.
 * The renderer caches this in an offscreen canvas; the net is drawn live so the puck can sit inside it.
 */
export function drawBackground(ctx: CanvasRenderingContext2D, rink: RinkConfig, area: Bounds, goalEnds: RinkEnd[] = ['top']): void {
  const rand = seededRandom(1987);
  drawCounter(ctx, area, rand);
  drawProps(ctx, rink, rand);
  drawBoardsAndIce(ctx, rink, rand, goalEnds);
  drawWarmLight(ctx, area);
}

/** Butcher-block kitchen counter, planks running up the screen. */
function drawCounter(ctx: CanvasRenderingContext2D, a: Bounds, rand: () => number): void {
  ctx.fillStyle = '#c4935c';
  ctx.fillRect(a.minX, a.minY, a.maxX - a.minX, a.maxY - a.minY);
  const plank = 52;
  for (let x = a.minX, i = 0; x < a.maxX; x += plank, i++) {
    ctx.fillStyle = i % 2 ? 'rgba(120, 70, 30, 0.10)' : 'rgba(255, 220, 170, 0.08)';
    ctx.fillRect(x, a.minY, plank, a.maxY - a.minY);
    ctx.strokeStyle = 'rgba(90, 50, 20, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, a.minY);
    ctx.lineTo(x, a.maxY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100, 55, 20, 0.12)';
    ctx.lineWidth = 1;
    for (let g = 0; g < 3; g++) {
      const gx = x + 8 + rand() * (plank - 16);
      ctx.beginPath();
      ctx.moveTo(gx, a.minY);
      for (let y = a.minY; y <= a.maxY; y += 60) ctx.lineTo(gx + Math.sin(y * 0.01 + g) * 3, y);
      ctx.stroke();
    }
  }
}

/** Household objects at mouse scale, placed beside the rink. */
function drawProps(ctx: CanvasRenderingContext2D, rink: RinkConfig, rand: () => number): void {
  const L = -rink.width / 2 - BOARD_THICKNESS; // outer edge of left boards
  const R = rink.width / 2 + BOARD_THICKNESS;
  const top = -rink.height / 2;

  // Coffee mug seen from above, half off the counter edge of view (left, attacking end).
  ctx.save();
  ctx.translate(L - 215, top + 260);
  ctx.fillStyle = 'rgba(40,20,5,0.25)';
  ctx.beginPath();
  ctx.arc(8, 10, 132, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e9e3d8';
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b3a24';
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.ellipse(-30, -35, 50, 22, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e9e3d8';
  ctx.fillRect(122, -22, 70, 44); // handle
  ctx.restore();

  // Sugar cubes (bleacher seats for very small fans)
  for (let i = 0; i < 4; i++) {
    const x = L - 70 - (i % 2) * 48;
    const y = -60 + Math.floor(i / 2) * 50;
    ctx.fillStyle = 'rgba(40,20,5,0.2)';
    ctx.fillRect(x + 3, y + 4, 38, 38);
    ctx.fillStyle = '#fbf8f2';
    ctx.fillRect(x, y, 38, 38);
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.strokeRect(x, y, 38, 38);
  }

  // Teaspoon
  ctx.save();
  ctx.translate(L - 150, 360);
  ctx.rotate(0.25);
  ctx.fillStyle = '#b9c0c8';
  ctx.beginPath();
  ctx.ellipse(0, -90, 30, 44, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-7, -50, 14, 200);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(-8, -100, 10, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cheese crumbs scattered near the left boards
  ctx.fillStyle = '#f2c14e';
  for (let i = 0; i < 22; i++) {
    const cx = L - 25 - rand() * 120;
    const cy = 150 + rand() * 380;
    crumb(ctx, cx, cy, 2 + rand() * 4, rand);
  }

  // Cheese wedge (right, attacking end)
  ctx.save();
  ctx.translate(R + 110, top + 230);
  ctx.rotate(0.3);
  ctx.fillStyle = 'rgba(40,20,5,0.25)';
  ctx.beginPath();
  ctx.moveTo(-60, 66);
  ctx.lineTo(66, 66);
  ctx.lineTo(20, -74);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f6c544';
  ctx.strokeStyle = '#d9a21e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-64, 60);
  ctx.lineTo(60, 60);
  ctx.lineTo(14, -80);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0a92a';
  for (const [hx, hy, hr] of [[-14, 30, 11], [20, 4, 8], [10, 44, 6], [-30, 50, 5], [6, -30, 6]]) {
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Bottle caps
  bottleCap(ctx, R + 70, 20, 34, '#c0392b');
  bottleCap(ctx, R + 150, 90, 30, '#2e7d6b');
  bottleCap(ctx, R + 95, 520, 32, '#d4a017');

  // Matchstick and spare toothpicks (sticks for the equipment manager)
  ctx.save();
  ctx.translate(R + 120, 300);
  ctx.rotate(1.45);
  ctx.fillStyle = '#e8c88f';
  ctx.fillRect(-100, -5, 200, 10);
  ctx.fillStyle = '#b3261e';
  ctx.beginPath();
  ctx.ellipse(104, 0, 12, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(R + 40 + i * 14, -300 + i * 10);
    ctx.rotate(1.5 + i * 0.06);
    ctx.fillStyle = '#e6cf9c';
    ctx.beginPath();
    ctx.moveTo(-95, 0);
    ctx.lineTo(0, -3);
    ctx.lineTo(95, 0);
    ctx.lineTo(0, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Shirt button
  ctx.fillStyle = '#f3efe6';
  ctx.beginPath();
  ctx.arc(L - 80, 620, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (const [bx, by] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
    ctx.beginPath();
    ctx.arc(L - 80 + bx, 620 + by, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function crumb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rand: () => number): void {
  ctx.beginPath();
  ctx.moveTo(cx + r, cy);
  for (let k = 1; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const rr = r * (0.6 + rand() * 0.6);
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function bottleCap(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(3, 4, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  const teeth = 21;
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r : r + 3;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Popsicle-stick boards, ice surface, scratches, and line markings for a vertical rink. */
function drawBoardsAndIce(ctx: CanvasRenderingContext2D, rink: RinkConfig, rand: () => number, goalEnds: RinkEnd[]): void {
  const { width: w, height: h, cornerRadius: r } = rink;
  const t = BOARD_THICKNESS;

  ctx.save();
  ctx.translate(5, 7);
  roundedRectPath(ctx, w + t * 2, h + t * 2, r + t);
  ctx.fillStyle = 'rgba(40, 20, 5, 0.35)';
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, w + t * 2, h + t * 2, r + t);
  ctx.fillStyle = '#e2c290';
  ctx.fill();
  ctx.strokeStyle = '#a77d4a';
  ctx.lineWidth = 2;
  ctx.stroke();

  roundedRectPath(ctx, w, h, r);
  const ice = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  ice.addColorStop(0, '#e6f1f8');
  ice.addColorStop(0.5, '#f0f8fc');
  ice.addColorStop(1, '#e2eef6');
  ctx.fillStyle = ice;
  ctx.fill();

  drawBoardSeams(ctx, rink);

  ctx.save();
  roundedRectPath(ctx, w, h, r);
  ctx.clip();

  // Skate scratches
  ctx.lineCap = 'round';
  for (let i = 0; i < 320; i++) {
    const x = (rand() - 0.5) * w;
    const y = (rand() - 0.5) * h;
    const len = 15 + rand() * 50;
    const a = rand() * Math.PI * 2;
    const bend = (rand() - 0.5) * 20;
    ctx.strokeStyle = `rgba(150, 175, 195, ${0.15 + rand() * 0.2})`;
    ctx.lineWidth = 0.6 + rand() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend,
      y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    );
    ctx.stroke();
  }

  const red = 'rgba(200, 40, 40, 0.5)';
  const blue = 'rgba(40, 90, 200, 0.5)';
  const gl = goalLineY(rink);

  // Center red line, blue lines, goal lines
  ctx.fillStyle = red;
  ctx.fillRect(-w / 2, -4, w, 8);
  ctx.fillStyle = blue;
  ctx.fillRect(-w / 2, -rink.blueLineOffset - 6, w, 12);
  ctx.fillRect(-w / 2, rink.blueLineOffset - 6, w, 12);
  ctx.fillStyle = 'rgba(200, 40, 40, 0.45)';
  ctx.fillRect(-w / 2, gl - 1.5, w, 3);
  ctx.fillRect(-w / 2, -gl - 1.5, w, 3);

  // Center circle and dot
  ctx.strokeStyle = blue;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 105, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(40, 90, 200, 0.7)';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();

  // End-zone faceoff circles (both ends) and neutral-zone dots
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const fx = sx * w * 0.26;
      const fy = sy * (h / 2 - 140);
      ctx.strokeStyle = 'rgba(200, 40, 40, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fx, fy, 90, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200, 40, 40, 0.6)';
      ctx.beginPath();
      ctx.arc(fx, fy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx * w * 0.26, sy * (rink.blueLineOffset + 35), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Goal creases: light-blue half circle in front of each goal line that has a net
  ctx.fillStyle = 'rgba(120, 180, 240, 0.35)';
  ctx.strokeStyle = 'rgba(200, 40, 40, 0.5)';
  ctx.lineWidth = 2;
  for (const end of goalEnds) {
    const y = end === 'top' ? gl : -gl;
    ctx.beginPath();
    ctx.moveTo(-rink.goal.width * 0.6, y);
    if (end === 'top') ctx.arc(0, y, rink.goal.width * 0.6, 0, Math.PI, false);
    else ctx.arc(0, y, rink.goal.width * 0.6, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  roundedRectPath(ctx, w, h, r);
  ctx.strokeStyle = 'rgba(90, 120, 150, 0.18)';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.restore();
}

function drawBoardSeams(ctx: CanvasRenderingContext2D, rink: RinkConfig): void {
  const { width: w, height: h } = rink;
  const t = BOARD_THICKNESS;
  ctx.strokeStyle = 'rgba(140, 100, 55, 0.6)';
  ctx.lineWidth = 1.5;
  const straightX = w / 2 - rink.cornerRadius;
  const straightY = h / 2 - rink.cornerRadius;
  for (let x = -straightX; x <= straightX; x += 55) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, sy * (h / 2));
      ctx.lineTo(x, sy * (h / 2 + t));
      ctx.stroke();
    }
  }
  for (let y = -straightY; y <= straightY; y += 55) {
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * (w / 2), y);
      ctx.lineTo(sx * (w / 2 + t), y);
      ctx.stroke();
    }
  }
}

/** Warm, cozy vignette as if lit by an under-cabinet lamp near the attacking end. */
function drawWarmLight(ctx: CanvasRenderingContext2D, a: Bounds): void {
  const W = a.maxX - a.minX;
  const H = a.maxY - a.minY;
  const g = ctx.createRadialGradient(-80, -300, 100, 0, 0, Math.max(W, H) * 0.65);
  g.addColorStop(0, 'rgba(255, 220, 150, 0.12)');
  g.addColorStop(0.6, 'rgba(255, 200, 120, 0)');
  g.addColorStop(1, 'rgba(40, 20, 5, 0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(a.minX, a.minY, W, H);
}
