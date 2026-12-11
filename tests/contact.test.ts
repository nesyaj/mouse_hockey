import { describe, expect, it } from 'vitest';
import type { PlayerCommand } from '../src/core/commands';
import { step } from '../src/core/simulation';
import { PLAYER_ID, RIVAL_ID } from '../src/core/state';
import { count, DT } from './helpers';
import { holdPuck, park, playerOf, rivalOf, runVersus, versusState } from './versusHelpers';

/**
 * Setup used by most steal tests: the player carries the puck facing up the ice at (0, 0),
 * so the puck sits at (0, -28). The rival stands at `rivalPos`, standing still.
 */
function standoff(rivalPos: { x: number; y: number }, stickTarget = { x: 0, y: -600 }) {
  const s = versusState();
  const p = playerOf(s);
  const r = rivalOf(s);
  holdPuck(s, p, { x: 0, y: 0 }, stickTarget);
  park(r, rivalPos);
  return { s, p, r };
}

describe('tail-hook steal (Checkpoint 2B)', () => {
  it('hooks the puck loose when it is within reach during the spin, and the stealer collects it', () => {
    const { s, p } = standoff({ x: 0, y: -60 }); // puck at (0,-28): 32 u from the rival
    const ev = runVersus(s, 0.3, { [RIVAL_ID]: { steal: true } });
    expect(count(ev, 'steal')).toBe(1);
    expect(ev.find((e) => e.type === 'steal')).toMatchObject({ skaterId: RIVAL_ID, victimId: PLAYER_ID });
    expect(s.puck.carrierId).toBe(RIVAL_ID);
    expect(p.pickupCooldown).toBeGreaterThan(0); // victim is in recovery
  });

  it('misses when the puck is out of reach, with a whiff event and a cooldown', () => {
    const { s, r } = standoff({ x: 0, y: -80 }); // 52 u away
    const ev = runVersus(s, 0.4, { [RIVAL_ID]: { steal: true } });
    expect(count(ev, 'steal')).toBe(0);
    expect(count(ev, 'stealMiss')).toBe(1);
    expect(s.puck.carrierId).toBe(PLAYER_ID);
    expect(r.stealCooldown).toBeGreaterThan(0);
  });

  it('shielding works: same positions, puck turned to the far side, steal fails', () => {
    // Rival right behind the player; the player's stick points away from the rival.
    const exposed = standoff({ x: 0, y: -50 }, { x: 0, y: -600 });
    const shielded = standoff({ x: 0, y: -50 }, { x: 0, y: 600 });
    const evExposed = runVersus(exposed.s, 0.3, { [RIVAL_ID]: { steal: true }, [PLAYER_ID]: { aim: { x: 0, y: -600 } } });
    const evShielded = runVersus(shielded.s, 0.3, { [RIVAL_ID]: { steal: true }, [PLAYER_ID]: { aim: { x: 0, y: 600 } } });
    expect(count(evExposed, 'steal')).toBe(1);
    expect(count(evShielded, 'steal')).toBe(0);
  });

  it('the spin targets the puck, not the body: touching the carrier is not enough', () => {
    const { s } = standoff({ x: 0, y: 29 }, { x: 0, y: -600 }); // body to body, puck 57 u away
    const ev = runVersus(s, 0.3, { [RIVAL_ID]: { steal: true } });
    expect(count(ev, 'steal')).toBe(0);
  });

  it('a fresh carrier is protected: no steal during the protection window', () => {
    const { s, p } = standoff({ x: 0, y: -60 });
    p.protectTimer = s.tuning.contact.possessionProtect;
    const ev = runVersus(s, s.tuning.contact.stealDuration, { [RIVAL_ID]: { steal: true } });
    expect(count(ev, 'steal')).toBe(0);
  });

  it('the cooldown blocks spamming: a second request right after a spin does nothing', () => {
    const { s, r } = standoff({ x: 0, y: -80 });
    runVersus(s, 0.3, { [RIVAL_ID]: { steal: true } }); // whiff
    expect(r.stealCooldown).toBeGreaterThan(0);
    const ev = runVersus(s, 0.1, { [RIVAL_ID]: { steal: true } });
    expect(count(ev, 'spinStart')).toBe(0);
  });

  it('a skater cannot spin while carrying the puck', () => {
    const { s } = standoff({ x: 0, y: -200 });
    const ev = runVersus(s, 0.1, { [PLAYER_ID]: { steal: true } });
    expect(count(ev, 'spinStart')).toBe(0);
  });

  it('spinning costs skating acceleration (the commitment)', () => {
    const a = versusState();
    const b = versusState();
    for (const s of [a, b]) park(rivalOf(s), { x: -250, y: -400 });
    runVersus(a, 0.2, { [PLAYER_ID]: { move: { x: 1, y: 0 } } });
    runVersus(b, 0.2, { [PLAYER_ID]: { move: { x: 1, y: 0 }, steal: true } });
    expect(playerOf(b).vel.x).toBeLessThan(playerOf(a).vel.x * 0.8);
  });

  it('possession cannot oscillate: two mice overlapping and spamming steals for 10 s', () => {
    const s = versusState();
    const p = playerOf(s);
    const r = rivalOf(s);
    holdPuck(s, p, { x: 0, y: 0 }, { x: 0, y: -600 });
    park(r, { x: 0, y: -40 });
    let steals = 0;
    for (let i = 0; i < 10 / DT; i++) {
      // Both press steal every step and lean into each other, keeping the puck between them.
      const c = (dir: number): PlayerCommand => ({ move: { x: 0, y: dir }, aim: { x: 0, y: dir * 600 }, shoot: false, steal: true });
      const ev = step(s, { [PLAYER_ID]: c(-1), [RIVAL_ID]: c(1) }, DT);
      steals += count(ev, 'steal');
    }
    // Each mouse may hook at most once per stealCooldown, so the hard ceiling is 2 per cooldown period.
    const ceiling = 2 * Math.ceil(10 / s.tuning.contact.stealCooldown);
    expect(steals).toBeGreaterThan(0);
    expect(steals).toBeLessThanOrEqual(ceiling);
  });
});

describe('bumps and body checks', () => {
  function charge(enabled: boolean, speed: number) {
    const s = versusState();
    s.tuning.contact.checkEnabled = enabled ? 1 : 0;
    const p = playerOf(s);
    const r = rivalOf(s);
    // Player carries the puck forward (up); the rival charges in from the side.
    holdPuck(s, p, { x: 0, y: 0 }, { x: 0, y: -600 });
    park(r, { x: -40, y: 0 });
    r.vel = { x: speed, y: 0 };
    const ev = runVersus(s, 0.15, { [RIVAL_ID]: { move: { x: 1, y: 0 } }, [PLAYER_ID]: { aim: { x: 0, y: -600 } } });
    return { s, ev };
  }

  it('passive bumps never change possession', () => {
    const { s, ev } = charge(false, 330);
    expect(count(ev, 'skaterBump')).toBeGreaterThan(0);
    expect(count(ev, 'check')).toBe(0);
    expect(s.puck.carrierId).toBe(PLAYER_ID);
  });

  it('body checks are off by default', () => {
    expect(versusState().tuning.contact.checkEnabled).toBe(0);
  });

  it('when enabled, a hard hit knocks the puck loose', () => {
    const { s, ev } = charge(true, 330);
    expect(count(ev, 'check')).toBe(1);
    expect(s.puck.carrierId).not.toBe(PLAYER_ID);
  });

  it('when enabled, a hit below the speed threshold is only a bump', () => {
    const { s, ev } = charge(true, 120);
    expect(count(ev, 'check')).toBe(0);
    expect(s.puck.carrierId).toBe(PLAYER_ID);
  });
});
