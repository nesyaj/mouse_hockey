import { seededRandom } from '../core/random';
import type { Vec2 } from '../core/vec2';

/**
 * Cosmetic effects. Nothing here reads input or changes gameplay.
 * All randomness is seeded so effects look the same run to run.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'dot' | 'crumb';
}

export class Particles {
  private list: Particle[] = [];
  private rand = seededRandom(7);

  /** Ice shavings kicked up by a hard stop. */
  spray(pos: Vec2, dir: Vec2, amount: number): void {
    for (let i = 0; i < amount; i++) {
      const side = this.rand() < 0.5 ? -1 : 1;
      const spread = (this.rand() - 0.5) * 0.8;
      const sp = 60 + this.rand() * 120;
      const px = -dir.y * side + dir.x * spread;
      const py = dir.x * side + dir.y * spread;
      this.push(pos, { x: px * sp, y: py * sp }, 0.35 + this.rand() * 0.25, 1.2 + this.rand() * 1.6, 'rgba(255,255,255,0.9)', 'dot');
    }
  }

  /** Cheese-crumb confetti for a goal. */
  confetti(pos: Vec2, amount = 70): void {
    const colors = ['#f6c544', '#f2a93b', '#ffe08a', '#e8644a', '#3fb7a6'];
    for (let i = 0; i < amount; i++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 80 + this.rand() * 320;
      this.push(pos, { x: Math.cos(a) * sp, y: Math.sin(a) * sp }, 0.9 + this.rand() * 0.9, 2 + this.rand() * 3, colors[i % colors.length], 'crumb');
    }
  }

  /** Small puff of ice where a save happened. */
  puff(pos: Vec2, amount = 14): void {
    for (let i = 0; i < amount; i++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 30 + this.rand() * 110;
      this.push(pos, { x: Math.cos(a) * sp, y: Math.sin(a) * sp }, 0.3 + this.rand() * 0.3, 1.5 + this.rand() * 2, 'rgba(235,245,255,0.95)', 'dot');
    }
  }

  private push(pos: Vec2, vel: Vec2, life: number, size: number, color: string, shape: Particle['shape']): void {
    if (this.list.length > 600) this.list.shift();
    this.list.push({ x: pos.x, y: pos.y, vx: vel.x, vy: vel.y, life, maxLife: life, size, color, shape });
  }

  update(dt: number): void {
    const drag = Math.exp(-3.5 * dt);
    for (const p of this.list) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.life -= dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      if (p.shape === 'crumb') {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.8);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.list = [];
  }
}

interface Mark {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number;
}

/** Fading blade marks left on the ice. */
export class SkateMarks {
  private marks: Mark[] = [];
  private last = new Map<string, { left: Vec2; right: Vec2; dist: number }>();

  /** Record blade positions for a skater. Only adds a segment every few units of travel. */
  record(id: string, pos: Vec2, heading: number, halfGap: number, time: number, speed: number): void {
    const nx = -Math.sin(heading);
    const ny = Math.cos(heading);
    const left = { x: pos.x + nx * halfGap, y: pos.y + ny * halfGap };
    const right = { x: pos.x - nx * halfGap, y: pos.y - ny * halfGap };
    const prev = this.last.get(id);
    if (!prev || speed < 40) {
      this.last.set(id, { left, right, dist: 0 });
      return;
    }
    const moved = Math.hypot(left.x - prev.left.x, left.y - prev.left.y);
    if (moved < 7) return;
    if (moved < 40) {
      this.marks.push({ ax: prev.left.x, ay: prev.left.y, bx: left.x, by: left.y, t: time });
      this.marks.push({ ax: prev.right.x, ay: prev.right.y, bx: right.x, by: right.y, t: time });
      if (this.marks.length > 900) this.marks.splice(0, this.marks.length - 900);
    }
    this.last.set(id, { left, right, dist: 0 });
  }

  draw(ctx: CanvasRenderingContext2D, time: number, lifetime = 4): void {
    this.marks = this.marks.filter((m) => time - m.t < lifetime);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1;
    for (const m of this.marks) {
      const a = 0.28 * (1 - (time - m.t) / lifetime);
      ctx.strokeStyle = `rgba(140, 165, 190, ${a})`;
      ctx.beginPath();
      ctx.moveTo(m.ax, m.ay);
      ctx.lineTo(m.bx, m.by);
      ctx.stroke();
    }
  }

  clear(): void {
    this.marks = [];
    this.last.clear();
  }
}
