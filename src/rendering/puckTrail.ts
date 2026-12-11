import type { Vec2 } from '../core/vec2';

interface TrailPoint {
  x: number;
  y: number;
  t: number;
  speed: number;
}

/**
 * Cheese-scent trail. Purely cosmetic: it records where the puck was drawn and
 * never feeds back into physics (approved: the trail must not modify puck physics).
 */
export class PuckTrail {
  private points: TrailPoint[] = [];

  record(pos: Vec2, speed: number, time: number, minSpeed: number): void {
    if (speed < minSpeed) {
      // Break the ribbon so a slow puck does not connect to an old fast segment.
      if (this.points.length && this.points[this.points.length - 1].speed >= 0) {
        this.points.push({ x: pos.x, y: pos.y, t: time, speed: -1 });
      }
      return;
    }
    this.points.push({ x: pos.x, y: pos.y, t: time, speed });
  }

  clear(): void {
    this.points = [];
  }

  draw(ctx: CanvasRenderingContext2D, time: number, duration: number, maxSpeed: number): void {
    if (duration <= 0) {
      this.points = [];
      return;
    }
    while (this.points.length && time - this.points[0].t > duration) this.points.shift();
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      if (a.speed < 0 || b.speed < 0) continue;
      const life = 1 - (time - b.t) / duration; // 1 = fresh, 0 = expired
      const speedFrac = Math.min(1, b.speed / maxSpeed);
      // Gentle wobble so it reads as a wafting scent rather than a laser line.
      const wob = Math.sin(b.t * 40 + i) * 1.2 * (1 - life);
      ctx.strokeStyle = `rgba(255, 200, 60, ${0.5 * life * (0.4 + 0.6 * speedFrac)})`;
      ctx.lineWidth = 2 + 5 * life * speedFrac;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + wob);
      ctx.lineTo(b.x, b.y + wob);
      ctx.stroke();
    }
    ctx.restore();
  }
}
