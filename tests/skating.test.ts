import { describe, expect, it } from 'vitest';
import { createSkater } from '../src/entities/skater';
import { stepSkater } from '../src/physics/skating';
import { DT, freshTuning, rink, speedOf } from './helpers';

function skate(seconds: number, move: { x: number; y: number }, start = { x: 0, y: 0 }, vel = { x: 0, y: 0 }) {
  const t = freshTuning();
  const s = createSkater('p', 'beach-house', start);
  s.vel = { ...vel };
  const n = Math.round(seconds / DT);
  let maxSeen = 0;
  for (let i = 0; i < n; i++) {
    stepSkater(s, move, t.skating, rink, DT);
    maxSeen = Math.max(maxSeen, speedOf(s.vel));
  }
  return { s, t, maxSeen };
}

describe('skating', () => {
  it('accelerates gradually rather than instantly', () => {
    const { s, t } = skate(0.05, { x: 1, y: 0 });
    const v = speedOf(s.vel);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(t.skating.maxSpeed * 0.5);
  });

  it('reaches but never exceeds max speed', () => {
    const { s, t, maxSeen } = skate(3, { x: 1, y: 0 }, { x: -400, y: 0 });
    expect(maxSeen).toBeLessThanOrEqual(t.skating.maxSpeed + 1e-9);
    // Board contact may have stopped it by now, so check peak speed instead.
    expect(maxSeen).toBeGreaterThan(t.skating.maxSpeed * 0.95);
    expect(s.pos.x).toBeLessThanOrEqual(rink.width / 2);
  });

  it('diagonal input is not faster than straight input', () => {
    const straight = skate(0.6, { x: 1, y: 0 }).s;
    const diagonal = skate(0.6, { x: 1, y: 1 }).s;
    expect(Math.abs(speedOf(diagonal.vel) - speedOf(straight.vel))).toBeLessThan(1e-6);
    const unnormalized = skate(0.6, { x: 5, y: -5 }).s;
    expect(Math.abs(speedOf(unnormalized.vel) - speedOf(straight.vel))).toBeLessThan(1e-6);
  });

  it('coasts to a gradual stop when no key is held', () => {
    const t = freshTuning();
    const s = createSkater('p', 'beach-house', { x: 0, y: 0 });
    s.vel = { x: 300, y: 0 };
    stepSkater(s, { x: 0, y: 0 }, t.skating, rink, 0.25);
    // Still gliding after a quarter second (not instant stop)...
    expect(s.vel.x).toBeGreaterThan(200);
    for (let i = 0; i < 120 * 6; i++) stepSkater(s, { x: 0, y: 0 }, t.skating, rink, DT);
    // ...but clearly slowed after several seconds.
    expect(speedOf(s.vel)).toBeLessThan(30);
  });

  it('hockey stop (steering against motion) stops faster than coasting', () => {
    const t = freshTuning();
    const coast = createSkater('a', 'beach-house', { x: 0, y: 0 });
    const brake = createSkater('b', 'beach-house', { x: 0, y: 0 });
    coast.vel = { x: 300, y: 0 };
    brake.vel = { x: 300, y: 0 };
    let coastTime = 0;
    let brakeTime = 0;
    while (coast.vel.x > 10 && coastTime < 20) {
      stepSkater(coast, { x: 0, y: 0 }, t.skating, rink, DT);
      coastTime += DT;
    }
    while (brake.vel.x > 10 && brakeTime < 20) {
      stepSkater(brake, { x: -1, y: 0 }, t.skating, rink, DT);
      brakeTime += DT;
    }
    expect(brakeTime).toBeLessThan(coastTime / 4);
  });

  it('carving redirects momentum without losing speed', () => {
    const t = freshTuning();
    const s = createSkater('p', 'beach-house', { x: 0, y: 0 });
    s.vel = { x: t.skating.maxSpeed, y: 0 };
    for (let i = 0; i < 60; i++) stepSkater(s, { x: 0, y: 1 }, t.skating, rink, DT);
    // After half a second steering down, the mouse is mostly heading down at near top speed.
    expect(s.vel.y).toBeGreaterThan(Math.abs(s.vel.x));
    expect(speedOf(s.vel)).toBeGreaterThan(t.skating.maxSpeed * 0.9);
  });

  it('cannot escape the boards, including at the corners', () => {
    const directions = [
      { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
      { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
    ];
    for (const d of directions) {
      const { s } = skate(5, d);
      expect(Math.abs(s.pos.x)).toBeLessThanOrEqual(rink.width / 2 - s.radius + 1e-6);
      expect(Math.abs(s.pos.y)).toBeLessThanOrEqual(rink.height / 2 - s.radius + 1e-6);
      // Inside the rounded corner arc too.
      const cr = rink.cornerRadius - s.radius;
      const cx = rink.width / 2 - rink.cornerRadius;
      const cy = rink.height / 2 - rink.cornerRadius;
      if (Math.abs(s.pos.x) > cx && Math.abs(s.pos.y) > cy) {
        const d2 = Math.hypot(Math.abs(s.pos.x) - cx, Math.abs(s.pos.y) - cy);
        expect(d2).toBeLessThanOrEqual(cr + 1e-6);
      }
    }
  });

  it('loses most speed when hitting the boards (no pinball skaters)', () => {
    const t = freshTuning();
    const s = createSkater('p', 'beach-house', { x: rink.width / 2 - 30, y: 0 });
    s.vel = { x: 300, y: 0 };
    for (let i = 0; i < 20; i++) stepSkater(s, { x: 0, y: 0 }, t.skating, rink, DT);
    expect(s.vel.x).toBeLessThan(0); // bounced back
    expect(Math.abs(s.vel.x)).toBeLessThanOrEqual(300 * t.skating.boardRestitution + 1);
  });
});
