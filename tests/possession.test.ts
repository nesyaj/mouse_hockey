import { describe, expect, it } from 'vitest';
import { PLAYER_ID } from '../src/core/state';
import { distance } from '../src/core/vec2';
import { DT, freshState, rink, run, speedOf } from './helpers';

describe('possession and shooting', () => {
  it('picks up the puck automatically inside the pickup radius', () => {
    const state = freshState();
    const player = state.skaters[0];
    player.pos = { x: -state.tuning.possession.pickupRadius + 2, y: 0 };
    const events = run(state, DT);
    expect(state.puck.carrierId).toBe(PLAYER_ID);
    expect(events.some((e) => e.type === 'pickup')).toBe(true);
  });

  it('does not pick up the puck outside the pickup radius', () => {
    const state = freshState();
    state.skaters[0].pos = { x: -state.tuning.possession.pickupRadius - 10, y: 0 };
    run(state, DT);
    expect(state.puck.carrierId).toBeNull();
  });

  it('keeps the puck on the stick while skating, turning, and braking', () => {
    const state = freshState();
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, DT);
    expect(state.puck.carrierId).toBe(PLAYER_ID);
    run(state, 1, { move: { x: 1, y: 0 } });
    run(state, 0.5, { move: { x: 0, y: 1 }, aim: { x: 0, y: 400 } });
    run(state, 0.5, { move: { x: -1, y: -1 }, aim: { x: -400, y: -200 } });
    run(state, 1);
    expect(state.puck.carrierId).toBe(PLAYER_ID);
    const p = state.skaters[0];
    expect(distance(p.pos, state.puck.pos)).toBeLessThanOrEqual(state.tuning.possession.carryDistance + 1e-6);
  });

  it('carried puck keeps the skater\'s momentum', () => {
    const state = freshState();
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, 0.5, { move: { x: 1, y: 0 } });
    expect(state.puck.vel).toEqual(state.skaters[0].vel);
  });

  it('left click releases the puck toward the cursor at shot speed', () => {
    const state = freshState();
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, 0.3); // pick up and let the stick swing to the aim
    const aim = { x: 200, y: -300 };
    run(state, 0.3, { aim });
    const puckBefore = { ...state.puck.pos };
    const events = run(state, DT, { aim, shoot: true });
    expect(state.puck.carrierId).toBeNull();
    expect(events.some((e) => e.type === 'release')).toBe(true);
    // Direction: from puck toward aim (momentum inheritance defaults to 0).
    const dx = aim.x - puckBefore.x;
    const dy = aim.y - puckBefore.y;
    const cross = state.puck.vel.x * dy - state.puck.vel.y * dx;
    expect(Math.abs(cross) / (speedOf(state.puck.vel) * Math.hypot(dx, dy))).toBeLessThan(1e-6);
    expect(state.puck.vel.x * dx + state.puck.vel.y * dy).toBeGreaterThan(0);
    // Speed: shot speed minus one step of friction.
    expect(speedOf(state.puck.vel)).toBeGreaterThan(state.tuning.shooting.shotSpeed * 0.98);
  });

  it('can skate one way and shoot another (movement and aim are independent)', () => {
    const state = freshState();
    state.tuning.shooting.momentumInheritance = 0;
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, 0.6, { move: { x: 1, y: 0 }, aim: { x: -450, y: 0 } });
    expect(state.skaters[0].vel.x).toBeGreaterThan(100);
    const aim = { x: -450, y: 0 };
    run(state, DT, { move: { x: 1, y: 0 }, aim, shoot: true });
    expect(state.puck.vel.x).toBeLessThan(-state.tuning.shooting.shotSpeed * 0.9);
  });

  it('momentum inheritance adds a share of skater velocity to the shot', () => {
    const state = freshState();
    state.tuning.shooting.momentumInheritance = 0.5;
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, 0.8, { move: { x: 1, y: 0 }, aim: { x: 0, y: -600 } });
    const vx = state.skaters[0].vel.x;
    expect(vx).toBeGreaterThan(100);
    run(state, DT, { move: { x: 1, y: 0 }, aim: { x: state.puck.pos.x, y: -600 }, shoot: true });
    // Aimed straight up, so all sideways puck speed comes from the skater (minus one step of friction).
    expect(state.puck.vel.x).toBeGreaterThan(vx * 0.5 * 0.95);
    expect(state.puck.vel.x).toBeLessThan(vx * 0.5 * 1.05);
  });

  it('shooting without the puck does nothing', () => {
    const state = freshState();
    const events = run(state, DT, { shoot: true });
    expect(events.some((e) => e.type === 'release')).toBe(false);
    expect(speedOf(state.puck.vel)).toBe(0);
  });

  it('prevents immediate recapture after a shot, then allows it after the cooldown', () => {
    const state = freshState();
    const t = state.tuning;
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, 0.3);
    // A weak "shot" that stays inside the pickup radius tests the cooldown, not distance.
    t.shooting.shotSpeed = 1;
    t.puck.stopDeceleration = 300;
    run(state, DT, { shoot: true });
    expect(state.puck.carrierId).toBeNull();
    run(state, t.possession.releaseCooldown * 0.9);
    expect(state.puck.carrierId).toBeNull();
    run(state, t.possession.releaseCooldown * 0.2 + DT * 2);
    expect(state.puck.carrierId).toBe(PLAYER_ID);
  });

  it('a carried puck stays inside the boards when the skater is pinned against them', () => {
    const state = freshState();
    state.skaters[0].pos = { x: -10, y: 0 };
    run(state, DT);
    // Skate hard into the right boards while aiming into them.
    run(state, 4, { move: { x: 1, y: 0 }, aim: { x: 2000, y: 0 } });
    const p = state.puck;
    expect(p.carrierId).toBe(PLAYER_ID);
    expect(Math.abs(p.pos.x)).toBeLessThanOrEqual(rink.width / 2 - p.radius + 1e-6);
    // Shooting into the boards from there keeps the puck in the rink.
    run(state, 0.5, { aim: { x: 2000, y: 0 }, shoot: true });
    expect(Math.abs(p.pos.x)).toBeLessThanOrEqual(rink.width / 2 - p.radius + 1e-6);
  });
});
