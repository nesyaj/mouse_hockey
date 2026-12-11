import { describe, expect, it } from 'vitest';
import { createPuck } from '../src/entities/puck';
import { containInRink } from '../src/physics/boards';
import { stepPuck } from '../src/physics/puck';
import { seededRandom } from '../src/core/random';
import type { SimEvent } from '../src/core/events';
import { DT, freshTuning, rink, speedOf } from './helpers';

/** True if a circle at p is within the rounded-rectangle boards (clamping would not move it). */
function isInside(p: { x: number; y: number }, r: number): boolean {
  const c = containInRink(rink, p, r).pos;
  return Math.abs(c.x - p.x) < 1e-6 && Math.abs(c.y - p.y) < 1e-6;
}

describe('puck physics', () => {
  it('glides and loses speed gradually', () => {
    const t = freshTuning();
    const p = createPuck({ x: -300, y: 0 });
    p.vel = { x: 200, y: 0 };
    stepPuck(p, t.puck, rink, 0.1);
    const expected = 200 * Math.exp(-t.puck.friction * 0.1) - t.puck.stopDeceleration * 0.1;
    expect(p.vel.x).toBeLessThan(200);
    expect(p.vel.x).toBeCloseTo(expected, 6);
    expect(p.vel.x).toBeGreaterThan(150); // still gliding, not stopped
    expect(p.pos.x).toBeGreaterThan(-300);
  });

  it('eventually comes to a complete stop', () => {
    const t = freshTuning();
    const p = createPuck({ x: 0, y: 0 });
    p.vel = { x: 60, y: 20 };
    for (let i = 0; i < 120 * 20; i++) stepPuck(p, t.puck, rink, DT);
    expect(speedOf(p.vel)).toBe(0);
  });

  it('rebounds off a straight board with the configured restitution', () => {
    const t = freshTuning();
    const p = createPuck({ x: rink.width / 2 - 20, y: 0 });
    p.vel = { x: 600, y: 0 };
    const events: SimEvent[] = [];
    for (let i = 0; i < 10; i++) stepPuck(p, t.puck, rink, DT, events);
    expect(p.vel.x).toBeLessThan(0);
    // Close to 600 * restitution, minus a little friction.
    expect(-p.vel.x).toBeGreaterThan(600 * t.puck.boardRestitution * 0.9);
    expect(-p.vel.x).toBeLessThanOrEqual(600 * t.puck.boardRestitution + 1e-6);
    expect(events.some((e) => e.type === 'boardHit' && e.body === 'puck')).toBe(true);
  });

  it('reflects angle predictably (angle in equals angle out, scaled by grip/restitution)', () => {
    const t = freshTuning();
    t.puck.boardRestitution = 1;
    t.puck.boardGrip = 1;
    t.puck.friction = 0;
    t.puck.stopDeceleration = 0;
    const p = createPuck({ x: 0, y: rink.height / 2 - 30 });
    p.vel = { x: 300, y: 300 };
    for (let i = 0; i < 30; i++) stepPuck(p, t.puck, rink, DT);
    expect(p.vel.x).toBeCloseTo(300, 6);
    expect(p.vel.y).toBeCloseTo(-300, 6);
  });

  it('never leaves the rink, even at extreme speed in random directions', () => {
    const t = freshTuning();
    const rand = seededRandom(42);
    for (let trial = 0; trial < 200; trial++) {
      const p = createPuck({ x: (rand() - 0.5) * 800, y: (rand() - 0.5) * 300 });
      const a = rand() * Math.PI * 2;
      const speed = 2500 + rand() * 7500; // far above the max slider value
      p.vel = { x: Math.cos(a) * speed, y: Math.sin(a) * speed };
      for (let i = 0; i < 240; i++) {
        stepPuck(p, t.puck, rink, DT);
        expect(Math.abs(p.pos.x)).toBeLessThanOrEqual(rink.width / 2 - p.radius + 1e-6);
        expect(Math.abs(p.pos.y)).toBeLessThanOrEqual(rink.height / 2 - p.radius + 1e-6);
        expect(isInside(p.pos, p.radius)).toBe(true);
      }
    }
  });

  it('bounces cleanly out of a rounded corner', () => {
    const t = freshTuning();
    const p = createPuck({ x: rink.width / 2 - 120, y: rink.height / 2 - 120 });
    p.vel = { x: 900, y: 900 };
    for (let i = 0; i < 60; i++) stepPuck(p, t.puck, rink, DT);
    // Heading back out of the corner toward center.
    expect(p.vel.x).toBeLessThan(0);
    expect(p.vel.y).toBeLessThan(0);
  });

  it('does not move while carried', () => {
    const t = freshTuning();
    const p = createPuck({ x: 0, y: 0 });
    p.vel = { x: 500, y: 0 };
    p.carrierId = 'player';
    stepPuck(p, t.puck, rink, DT);
    expect(p.pos).toEqual({ x: 0, y: 0 });
  });
});
