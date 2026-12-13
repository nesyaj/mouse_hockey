import { goalieZoneWorld } from '../ai/goalie';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import { HUMAN_TEAM, isTeamLayout } from '../core/state';
import type { GoalGeometry } from '../physics/colliders';
import { distance, normalizeOrZero, type Vec2 } from '../core/vec2';
import { releaseVelocity, shotDirection } from '../physics/possession';
import { directionalPassTarget, humanAimDirection } from '../physics/passing';
import { stickPoint } from '../physics/skating';
import { drawBackground } from './background';
import { createCamera, screenToWorld, snapCamera, updateCamera, viewTransform, type Camera, type ViewTransform } from './camera';
import { Particles, SkateMarks } from './effects';
import { createMouseAnim, drawGhostMouse, drawMouse, facingTarget, TEAM_LOOKS, updateMouseAnim, updateSkaterAnim, type GhostMood, type MouseAnim } from './mouseSprite';
import { PuckTrail } from './puckTrail';
import { cameraBounds } from './view';

/** Resolution of the cached background, in device pixels per world unit. */
const BG_CACHE_SCALE = 2;
const GOAL_LAMP_SECONDS = 1.6;

interface AnimExtra {
  anim: MouseAnim;
  lastVel: Vec2;
  squash: number;
}

/**
 * Draws the current simulation state through the camera. Reads state, never changes gameplay.
 * Positions are interpolated between the last two simulation steps using `alpha`.
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private background: HTMLCanvasElement | null = null;
  private anims = new Map<string, AnimExtra>();
  private trail = new PuckTrail();
  private particles = new Particles();
  private marks = new SkateMarks();
  private rings: { pos: Vec2; t: number; color: string; size: number }[] = [];
  private texts: { pos: Vec2; t: number; text: string; color: string }[] = [];
  /** Round 3: recent passes, drawn as a fading dashed line from the passer toward the receiver. */
  private passLines: { from: Vec2; targetId: string; t: number }[] = [];
  /** Round 4: when E was last pressed with no teammate in the cone (flashes the no-target mark). */
  private noTargetAt = -Infinity;
  private goalLampAt = -Infinity;
  private goalLampIndex = 0;
  private backgroundKey = '';
  private fps = 0;
  private clock = 0;
  readonly camera: Camera = createCamera({ x: 0, y: 0 });
  private cameraReady = false;
  /** The transform used for the most recently drawn frame. Input converts the cursor with this. */
  view: ViewTransform = { scale: 1, offsetX: 0, offsetY: 0 };
  debug = false;
  refMood: GhostMood = 'neutral';
  /** Extra debug text (for example, the opponent AI's current behavior). Set by main.ts. */
  debugExtra: string[] = [];
  /** Round 4: per-skater role labels and AI target spots for the debug overlay. Set by main.ts. */
  debugMarks: { id: string; label: string; target: Vec2 | null }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not supported in this browser.');
    this.ctx = ctx;
  }

  private cssSize(): { w: number; h: number } {
    return { w: this.canvas.clientWidth, h: this.canvas.clientHeight };
  }

  /** Match the canvas backing store to its CSS size and the screen's pixel density. */
  resize(state: GameState): void {
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = this.cssSize();
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    // The background shows a crease for each net, so it is redrawn when the layout changes.
    const key = state.goals.map((g) => g.end).join(',');
    if (!this.background || key !== this.backgroundKey) {
      this.background = this.renderBackground(state);
      this.backgroundKey = key;
    }
  }

  /** Render the static scene once, at a fixed resolution, covering everything the camera may show. */
  private renderBackground(state: GameState): HTMLCanvasElement {
    const b = cameraBounds(state.rink);
    const bg = document.createElement('canvas');
    bg.width = Math.ceil((b.maxX - b.minX) * BG_CACHE_SCALE);
    bg.height = Math.ceil((b.maxY - b.minY) * BG_CACHE_SCALE);
    const c = bg.getContext('2d')!;
    c.setTransform(BG_CACHE_SCALE, 0, 0, BG_CACHE_SCALE, -b.minX * BG_CACHE_SCALE, -b.minY * BG_CACHE_SCALE);
    drawBackground(c, state.rink, b, state.goals.map((g) => g.end));
    return bg;
  }

  /**
   * Move the camera toward the skater the human controls. Called once per rendered frame.
   * After a switch the normal exponential smoothing glides the view to the new skater.
   */
  updateCamera(state: GameState, alpha: number, frameDt: number): void {
    const player = state.skaters.find((s) => s.id === state.controlledId);
    if (!player) return;
    const { w, h } = this.cssSize();
    const pos = lerp(player.prevPos, player.pos, alpha);
    const bounds = cameraBounds(state.rink);
    if (!this.cameraReady) {
      snapCamera(this.camera, pos, state.tuning.camera, w, h, bounds);
      this.cameraReady = true;
    } else {
      updateCamera(this.camera, pos, player.vel, state.tuning.camera, w, h, bounds, frameDt);
    }
    this.view = viewTransform(this.camera, state.tuning.camera.viewHeight, w, h);
  }

  /** Jump the camera to the player on the next frame (after resets). */
  snapCameraNextFrame(): void {
    this.cameraReady = false;
  }

  handleEvents(events: GameEvent[], time: number): void {
    for (const e of events) {
      switch (e.type) {
        case 'release':
          this.rings.push({ pos: e.pos, t: time, color: '255,255,255', size: 16 });
          if (e.kind === 'pass' && e.targetId) this.passLines.push({ from: e.pos, targetId: e.targetId, t: time });
          break;
        case 'passNoTarget':
          this.noTargetAt = time;
          break;
        case 'passComplete':
          this.rings.push({ pos: e.pos, t: time, color: '120,230,190', size: 22 });
          break;
        case 'interception':
          this.rings.push({ pos: e.pos, t: time, color: '255,215,90', size: 30 });
          this.particles.puff(e.pos, 10);
          this.texts.push({ pos: e.pos, t: time, text: 'PICKED OFF', color: '#ffd75a' });
          break;
        case 'post':
          this.rings.push({ pos: e.pos, t: time, color: '255,235,120', size: 26 });
          this.particles.puff(e.pos, 8);
          break;
        case 'save':
          this.particles.puff(e.pos, 18);
          this.rings.push({ pos: e.pos, t: time, color: '200,230,255', size: 22 });
          break;
        case 'knockLoose':
          this.particles.puff(e.pos, 10);
          break;
        case 'goal':
          this.goalLampAt = this.clock;
          this.goalLampIndex = e.goalIndex ?? 0;
          this.particles.confetti(e.pos);
          break;
        case 'steal':
          this.rings.push({ pos: e.pos, t: time, color: '255,215,90', size: 34 });
          this.particles.puff(e.pos, 14);
          this.texts.push({ pos: e.pos, t: time, text: 'HOOKED!', color: '#ffd75a' });
          break;
        case 'stealMiss':
          this.particles.puff(e.pos, 4);
          this.texts.push({ pos: e.pos, t: time, text: 'whiff', color: 'rgba(255,255,255,0.85)' });
          break;
        case 'check':
          this.rings.push({ pos: e.pos, t: time, color: '255,120,90', size: 40 });
          this.particles.puff(e.pos, 20);
          this.texts.push({ pos: e.pos, t: time, text: 'CHECK!', color: '#ff7a5a' });
          break;
        case 'shotBlock':
          this.rings.push({ pos: e.pos, t: time, color: '200,230,255', size: 24 });
          this.particles.puff(e.pos, 10);
          this.texts.push({ pos: e.pos, t: time, text: 'BLOCKED', color: '#cfe6ff' });
          break;
        case 'skaterBump':
          if (e.impactSpeed > 150) this.particles.puff(e.pos, 5);
          break;
        default:
          break;
      }
    }
  }

  /** Forget cosmetic history (used after a reset so trails and marks do not jump). */
  clearEffects(): void {
    this.trail.clear();
    this.particles.clear();
    this.marks.clear();
    this.rings = [];
    this.texts = [];
    this.passLines = [];
  }

  render(state: GameState, alpha: number, pointerCss: Vec2 | null, frameDt: number): void {
    const { ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    this.clock += frameDt;
    this.fps += ((frameDt > 0 ? 1 / frameDt : 0) - this.fps) * 0.05;
    this.particles.update(frameDt);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#b98a55'; // counter color beyond the cached area (very wide windows)
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const v = this.view;
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.offsetX, dpr * v.offsetY);

    if (this.background) {
      const b = cameraBounds(state.rink);
      ctx.drawImage(this.background, b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    }

    const { puck, tuning } = state;
    const time = state.time;

    this.drawGoalLamp(state);
    this.marks.draw(ctx, time);

    const puckPos = lerp(puck.prevPos, puck.pos, alpha);
    const puckSpeed = Math.hypot(puck.vel.x, puck.vel.y);
    const loose = puck.carrierId === null && !puck.covered;
    this.trail.record(puckPos, loose ? puckSpeed : 0, time, tuning.visuals.trailMinSpeed);
    this.trail.draw(ctx, time, tuning.visuals.trailDuration, tuning.shooting.shotSpeed);

    this.rings = this.rings.filter((r) => time - r.t < 0.25);
    for (const r of this.rings) {
      const k = (time - r.t) / 0.25;
      ctx.strokeStyle = `rgba(${r.color}, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.pos.x, r.pos.y, 5 + k * r.size, 0, Math.PI * 2);
      ctx.stroke();
    }

    const puckInNet = state.goals.some((g) => behindGoalLine(puckPos, g));
    if (puckInNet) drawPuck(ctx, puckPos, puck.radius);
    for (const g of state.goals) drawNet(ctx, g, state.rink.goal.netThickness, state.rink.goal.postRadius);
    if (puck.covered) drawPuck(ctx, puckPos, puck.radius);

    // Goalies: face the puck.
    for (const goalie of state.goalies) {
      const gPos = lerp(goalie.prevPos, goalie.pos, alpha);
      const facing = state.goals[goalie.goalIndex]?.facing ?? 1;
      const gAnim = this.animFor(goalie.id, (facing * Math.PI) / 2);
      const faceAngle = Math.atan2(puckPos.y - gPos.y, puckPos.x - gPos.x);
      updateMouseAnim(gAnim.anim, { x: 0, y: 0 }, faceAngle, tuning.goalie.speed, tuning.goalie.radius, frameDt);
      gAnim.anim.stridePhase += Math.hypot(goalie.vel.x, goalie.vel.y) * frameDt * 0.15;
      const look = TEAM_LOOKS[goalie.team] ?? TEAM_LOOKS['rugged-rival'];
      drawMouse(ctx, gPos.x, gPos.y, tuning.goalie.radius * 0.95, gAnim.anim, Math.min(1, Math.hypot(goalie.vel.x, goalie.vel.y) / 300), look, 'goalie');
    }

    // Skaters: stick first (under the body), then the mouse.
    for (const sk of state.skaters) {
      const pos = lerp(sk.prevPos, sk.pos, alpha);
      const ax = this.animFor(sk.id, sk.stickAngle);
      const speed = Math.hypot(sk.vel.x, sk.vel.y);
      // Round 4: the body faces the aim (the cursor for you), not the skating direction.
      updateSkaterAnim(ax.anim, sk.vel, facingTarget(pos, sk.aim), tuning.skating.maxSpeed, sk.radius, frameDt);
      this.updateSquashAndSpray(ax, sk.vel, pos, sk.radius, frameDt);
      this.marks.record(sk.id, pos, ax.anim.bodyAngle, sk.radius * 0.8, time, speed);
      const blade = stickPoint({ ...sk, pos }, tuning.possession.carryDistance - puck.radius * 0.6);
      const isPlayer = sk.id === state.controlledId;
      const isMate = !isPlayer && sk.team === HUMAN_TEAM;
      if (isPlayer || state.skaters.length > 1) {
        // Soft team-color ring so each mouse is easy to find at a glance:
        // solid teal = you, faint teal = your AI teammate, red = rivals.
        const rgb = isPlayer || isMate ? '63, 183, 166' : '190, 60, 45';
        ctx.fillStyle = `rgba(${rgb}, ${isMate ? 0.1 : 0.22})`;
        ctx.strokeStyle = `rgba(${rgb}, ${isMate ? 0.45 : 0.55})`;
        ctx.lineWidth = 1.5;
        if (isMate) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 2, sk.radius * 1.55, sk.radius * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (isPlayer && isTeamLayout(state.layout)) drawActiveChevron(ctx, pos, sk.radius, this.clock);
      if (sk.protectTimer > 0 && puck.carrierId === sk.id) {
        // Fresh possession: a pulsing white ring shows the puck cannot be stolen yet.
        const pulse = 0.5 + 0.5 * Math.sin(this.clock * 30);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + 0.45 * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, sk.radius * 1.9, 0, Math.PI * 2);
        ctx.stroke();
      }
      const look = TEAM_LOOKS[sk.team] ?? TEAM_LOOKS['beach-house'];
      if (sk.spinTimer > 0) {
        // Tail-hook spin: the mouse whirls once and its tail sweeps the reach circle.
        const progress = 1 - sk.spinTimer / Math.max(1e-6, tuning.contact.stealDuration);
        const spinAnim = { ...ax.anim, bodyAngle: ax.anim.bodyAngle + progress * Math.PI * 2, tailPhase: 0, turn: -6 };
        ctx.strokeStyle = 'rgba(217, 160, 160, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        const sweepStart = spinAnim.bodyAngle + Math.PI - 1.2;
        ctx.arc(pos.x, pos.y, tuning.contact.stealRange, sweepStart, sweepStart + 1.2);
        ctx.stroke();
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, tuning.contact.stealRange, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawMouse(ctx, pos.x, pos.y, sk.radius, spinAnim, 1, look, 'skater', 0.3);
      } else {
        drawStick(ctx, pos, blade, sk.stickAngle);
        drawMouse(ctx, pos.x, pos.y, sk.radius, ax.anim, Math.min(1, speed / tuning.skating.maxSpeed), look, 'skater', ax.squash);
      }
    }

    this.drawPassFeedback(state, alpha, time);
    if (!puckInNet && !puck.covered) drawPuck(ctx, puckPos, puck.radius);
    this.particles.draw(ctx);
    this.drawTexts(time);

    // Ghost Mouse hovering by the boards: near the goal line in single-goal modes, at center ice in 1v1.
    const refY = state.goals.length === 1 ? state.goal.lineY + 95 : 0;
    drawGhostMouse(ctx, state.rink.width / 2 - 34, refY, 46, this.refMood, this.clock);

    // Aim indicator and crosshair
    const player = state.skaters.find((p) => p.id === state.controlledId);
    const aim = pointerCss ? screenToWorld(v, pointerCss.x, pointerCss.y) : null;
    if (player && aim) {
      const hasPuck = puck.carrierId === player.id;
      if (hasPuck) {
        // Show where the puck will really go, including inherited skater momentum.
        const aimed = { ...player, aim };
        const rv = releaseVelocity(shotDirection({ ...puck, pos: puckPos }, aimed), tuning.shooting.shotSpeed, player.vel, tuning.shooting.momentumInheritance);
        drawAimIndicator(ctx, puckPos, rv, true, tuning.shooting.shotSpeed);
      } else {
        const origin = lerp(player.prevPos, player.pos, alpha);
        drawAimIndicator(ctx, origin, { x: aim.x - origin.x, y: aim.y - origin.y }, false, tuning.shooting.shotSpeed);
      }
      drawCrosshair(ctx, aim, hasPuck, v.scale);
    }

    if (this.debug) this.drawDebug(state, puckPos);
  }

  /**
   * Round 3 passing feedback (cosmetic): a fading dashed line for each recent pass, and while
   * the human carries the puck in 2v2, a dashed marker on the teammate E would pass to.
   */
  private drawPassFeedback(state: GameState, alpha: number, time: number): void {
    const { ctx } = this;
    this.passLines = this.passLines.filter((p) => time - p.t < 0.4);
    for (const p of this.passLines) {
      const target = state.skaters.find((k) => k.id === p.targetId);
      if (!target) continue;
      const to = lerp(target.prevPos, target.pos, alpha);
      const k = (time - p.t) / 0.4;
      ctx.strokeStyle = `rgba(150, 240, 210, ${0.7 * (1 - k)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p.from.x, p.from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!isTeamLayout(state.layout) || state.puck.carrierId !== state.controlledId) return;
    // Round 4: highlight only the teammate E would pass to right now (directional target).
    const me = state.skaters.find((k) => k.id === state.controlledId);
    if (!me) return;
    const p = state.tuning.passing;
    const target = directionalPassTarget(state.skaters, me, humanAimDirection(me, me.aim), p.aimConeDegrees, p.maxRange);
    if (!target) {
      // Nobody in the aim cone: a faint "no target" cross just beyond the stick.
      const a = Math.atan2(me.aim.y - me.pos.y, me.aim.x - me.pos.x);
      const mePos = lerp(me.prevPos, me.pos, alpha);
      const c = { x: mePos.x + Math.cos(a) * 48, y: mePos.y + Math.sin(a) * 48 };
      const flash = time - this.noTargetAt < 0.35 ? 0.95 : 0.4;
      ctx.strokeStyle = `rgba(255, 140, 120, ${flash})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x - 5, c.y - 5);
      ctx.lineTo(c.x + 5, c.y + 5);
      ctx.moveTo(c.x + 5, c.y - 5);
      ctx.lineTo(c.x - 5, c.y + 5);
      ctx.stroke();
      return;
    }
    for (const mate of [target]) {
      const pos = lerp(mate.prevPos, mate.pos, alpha);
      ctx.strokeStyle = 'rgba(150, 240, 210, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, mate.radius * 2.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(150, 240, 210, 0.95)';
      ctx.fillText('E', pos.x + mate.radius * 1.6, pos.y - mate.radius * 1.6);
    }
  }

  private animFor(id: string, angle: number): AnimExtra {
    let a = this.anims.get(id);
    if (!a) {
      a = { anim: createMouseAnim(angle), lastVel: { x: 0, y: 0 }, squash: 0 };
      this.anims.set(id, a);
    }
    return a;
  }

  /** Squash on hard pushes or stops, and spray ice on a hard stop. Purely cosmetic. */
  private updateSquashAndSpray(a: AnimExtra, vel: Vec2, pos: Vec2, r: number, dt: number): void {
    if (dt <= 0) return;
    const ax = (vel.x - a.lastVel.x) / dt;
    const ay = (vel.y - a.lastVel.y) / dt;
    const accel = Math.hypot(ax, ay);
    const speed = Math.hypot(vel.x, vel.y);
    const decelerating = ax * vel.x + ay * vel.y < 0;
    a.squash += (Math.min(1, accel / 2500) - a.squash) * Math.min(1, dt * 10);
    if (decelerating && accel > 1300 && speed > 90) {
      const dir = normalizeOrZero(vel);
      this.particles.spray({ x: pos.x + dir.x * r * 0.6, y: pos.y + dir.y * r * 0.6 }, dir, 2);
    }
    a.lastVel = { ...vel };
  }

  /** Short floating words ("HOOKED!", "CHECK!") that rise and fade. Cosmetic only. */
  private drawTexts(time: number): void {
    const { ctx } = this;
    this.texts = this.texts.filter((t) => time - t.t < 0.8);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px system-ui, sans-serif';
    for (const t of this.texts) {
      const k = (time - t.t) / 0.8;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(40, 30, 20, 0.6)';
      ctx.strokeText(t.text, t.pos.x, t.pos.y - 22 - k * 24);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.pos.x, t.pos.y - 22 - k * 24);
    }
    ctx.restore();
  }

  private drawGoalLamp(state: GameState): void {
    const since = this.clock - this.goalLampAt;
    if (since > GOAL_LAMP_SECONDS) return;
    const { ctx } = this;
    const pulse = 0.5 + 0.5 * Math.sin(since * 18);
    const fade = 1 - since / GOAL_LAMP_SECONDS;
    const lampGoal = state.goals[this.goalLampIndex] ?? state.goal;
    const c = { x: 0, y: lampGoal.backY - lampGoal.facing * 10 };
    const g = ctx.createRadialGradient(c.x, c.y, 5, c.x, c.y, 220);
    g.addColorStop(0, `rgba(255, 60, 40, ${0.55 * fade * (0.6 + 0.4 * pulse)})`);
    g.addColorStop(1, 'rgba(255, 60, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(c.x - 230, c.y - 230, 460, 460);
  }

  private drawDebug(state: GameState, puckPos: Vec2): void {
    const { ctx } = this;
    const { tuning, puck } = state;
    ctx.save();
    ctx.lineWidth = 1;
    for (const sk of state.skaters) {
      ctx.strokeStyle = 'rgba(255, 0, 120, 0.8)';
      ctx.beginPath();
      ctx.arc(sk.pos.x, sk.pos.y, sk.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = sk.pickupCooldown > 0 ? 'rgba(255, 80, 0, 0.8)' : 'rgba(0, 160, 80, 0.8)';
      ctx.beginPath();
      ctx.arc(sk.pos.x, sk.pos.y, tuning.possession.pickupRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      drawVector(ctx, sk.pos, sk.vel, 0.25, 'rgba(0, 90, 255, 0.9)');
    }
    // Goal colliders
    ctx.strokeStyle = 'rgba(255, 0, 120, 0.8)';
    for (const c of state.goals.flatMap((g) => g.colliders)) {
      ctx.lineWidth = Math.max(1, c.radius * 2);
      ctx.globalAlpha = c.kind === 'mouth' ? 0.4 : 0.6;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      ctx.lineTo(c.b.x + 0.01, c.b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    // Goalie zones, bodies, aim points, and what each goalie currently "sees"
    for (const goalie of state.goalies) {
      const z = goalieZoneWorld(state.goals[goalie.goalIndex], tuning.goalie);
      ctx.strokeStyle = 'rgba(255, 140, 0, 0.9)';
      ctx.fillStyle = 'rgba(255, 140, 0, 0.12)';
      ctx.beginPath();
      ctx.moveTo(z.a.x, z.a.y);
      ctx.lineTo(z.b.x, z.b.y);
      ctx.lineTo(z.c.x, z.c.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 0, 120, 0.8)';
      ctx.beginPath();
      ctx.arc(goalie.pos.x, goalie.pos.y, tuning.goalie.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 140, 0, 0.9)';
      ctx.beginPath();
      ctx.arc(goalie.aimPoint.x, goalie.aimPoint.y, 3, 0, Math.PI * 2);
      ctx.fill();
      const seen = goalie.memory[Math.max(0, goalie.memory.length - 1 - Math.round(tuning.goalie.reactionDelay * 120))];
      if (seen) {
        ctx.strokeStyle = 'rgba(255, 140, 0, 0.9)';
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.arc(seen.pos.x, seen.pos.y, puck.radius + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    // Tail-hook reach for every skater
    for (const sk of state.skaters) {
      ctx.strokeStyle = sk.stealCooldown > 0 ? 'rgba(160, 160, 160, 0.5)' : 'rgba(217, 120, 160, 0.7)';
      ctx.setLineDash([1, 4]);
      ctx.beginPath();
      ctx.arc(sk.pos.x, sk.pos.y, tuning.contact.stealRange, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(255, 0, 120, 0.8)';
    ctx.beginPath();
    ctx.arc(puck.pos.x, puck.pos.y, puck.radius, 0, Math.PI * 2);
    ctx.stroke();
    drawVector(ctx, puckPos, puck.vel, 0.12, 'rgba(220, 120, 0, 0.9)');
    ctx.restore();

    // Skater ids, roles, and AI target spots, drawn on the ice (Round 4), so the text panel stays short.
    for (const sk of state.skaters) {
      if (state.skaters.length < 3) break;
      const mark = this.debugMarks.find((m) => m.id === sk.id);
      ctx.save();
      ctx.font = '9px ui-monospace, Menlo, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(mark ? `${sk.id} ${mark.label}` : sk.id, sk.pos.x - 14, sk.pos.y - sk.radius - 12);
      if (mark?.target) {
        const t = mark.target;
        ctx.strokeStyle = sk.team === HUMAN_TEAM ? 'rgba(90, 220, 200, 0.85)' : 'rgba(240, 110, 90, 0.85)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(sk.pos.x, sk.pos.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(t.x - 5, t.y - 5);
        ctx.lineTo(t.x + 5, t.y + 5);
        ctx.moveTo(t.x + 5, t.y - 5);
        ctx.lineTo(t.x - 5, t.y + 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Text panel in screen space (bottom-right)
    const player = state.skaters.find((s) => s.id === state.controlledId) ?? state.skaters[0];
    const lines = [
      `fps ${this.fps.toFixed(0)}  sim 120 Hz`,
      `skater ${Math.hypot(player.vel.x, player.vel.y).toFixed(0)} u/s  at (${player.pos.x.toFixed(0)}, ${player.pos.y.toFixed(0)})`,
      `puck ${Math.hypot(puck.vel.x, puck.vel.y).toFixed(0)} u/s  ${puck.carrierId ?? (puck.covered ? 'covered' : puck.scored ? 'scored' : 'loose')}`,
      `pickup cooldown ${player.pickupCooldown.toFixed(2)} s  dist ${distance(player.pos, puck.pos).toFixed(0)} u`,
      ...state.goalies.map((g) => `${g.id} ${g.intent}  ${Math.hypot(g.vel.x, g.vel.y).toFixed(0)} u/s  cover ${g.coverTimer.toFixed(2)} s`),
      `steal cd ${player.stealCooldown.toFixed(2)} s  protect ${player.protectTimer.toFixed(2)} s`,
      `camera (${this.camera.center.x.toFixed(0)}, ${this.camera.center.y.toFixed(0)})  ${this.view.scale.toFixed(2)} px/u`,
      ...this.debugExtra,
    ];
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = this.cssSize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '12px ui-monospace, Menlo, monospace';
    const boxW = 380;
    const x = w - boxW - 10;
    const y = h - lines.length * 15 - 14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(x - 6, y - 14, boxW, lines.length * 15 + 10);
    ctx.fillStyle = '#fff';
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * 15));
  }
}

const lerp = (a: Vec2, b: Vec2, alpha: number): Vec2 => ({ x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha });

/** True when a point is past a goal line (inside or behind the net). */
const behindGoalLine = (p: Vec2, g: GoalGeometry): boolean => g.facing * (p.y - g.lineY) < 0;

/** Toothpick goal: red frame, white string mesh. Drawn live so a scored puck sits inside it. */
function drawNet(ctx: CanvasRenderingContext2D, goal: GoalGeometry, netThickness: number, postRadius: number): void {
  const { leftX, rightX, lineY, backY } = goal;
  ctx.save();
  // Mesh
  ctx.beginPath();
  ctx.rect(leftX, backY, rightX - leftX, lineY - backY);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 0.8;
  for (let d = -80; d < 140; d += 7) {
    ctx.beginPath();
    ctx.moveTo(leftX + d, backY);
    ctx.lineTo(leftX + d + 40, lineY);
    ctx.moveTo(rightX - d, backY);
    ctx.lineTo(rightX - d - 40, lineY);
    ctx.stroke();
  }
  ctx.restore();
  // Frame
  ctx.strokeStyle = '#d23a2a';
  ctx.lineCap = 'round';
  ctx.lineWidth = netThickness * 2;
  ctx.beginPath();
  ctx.moveTo(leftX, lineY);
  ctx.lineTo(leftX, backY);
  ctx.lineTo(rightX, backY);
  ctx.lineTo(rightX, lineY);
  ctx.stroke();
  ctx.fillStyle = '#e04a36';
  for (const x of [leftX, rightX]) {
    ctx.beginPath();
    ctx.arc(x, lineY, postRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawStick(ctx: CanvasRenderingContext2D, pos: Vec2, blade: Vec2, angle: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d8b878';
  ctx.lineWidth = 2.6;
  const start = { x: pos.x + Math.cos(angle) * 5, y: pos.y + Math.sin(angle) * 5 };
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(blade.x, blade.y);
  ctx.stroke();
  ctx.strokeStyle = '#7a5a32';
  ctx.lineWidth = 3.4;
  const bladeDir = angle + Math.PI / 2;
  ctx.beginPath();
  ctx.moveTo(blade.x, blade.y);
  ctx.lineTo(blade.x + Math.cos(bladeDir) * 6, blade.y + Math.sin(bladeDir) * 6);
  ctx.stroke();
  ctx.restore();
}

function drawPuck(ctx: CanvasRenderingContext2D, pos: Vec2, r: number): void {
  ctx.fillStyle = 'rgba(30, 50, 70, 0.25)';
  ctx.beginPath();
  ctx.arc(pos.x + 1.5, pos.y + 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1b20';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.beginPath();
  ctx.arc(pos.x - r * 0.3, pos.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Dashed line from the puck along the direction it will travel. Bold with an arrowhead
 * when you have the puck, faint (pointing at the cursor) when you do not.
 */
function drawAimIndicator(ctx: CanvasRenderingContext2D, origin: Vec2, direction: Vec2, hasPuck: boolean, shotSpeed: number): void {
  const dir = normalizeOrZero(direction);
  if (dir.x === 0 && dir.y === 0) return;
  const len = hasPuck ? Math.min(Math.max(90, shotSpeed * 0.16), 300) : 60;
  const end = { x: origin.x + dir.x * len, y: origin.y + dir.y * len };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash(hasPuck ? [10, 7] : [4, 6]);
  ctx.strokeStyle = hasPuck ? 'rgba(40, 30, 20, 0.35)' : 'rgba(40, 30, 20, 0.15)';
  ctx.lineWidth = hasPuck ? 5 : 3;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.strokeStyle = hasPuck ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = hasPuck ? 2.5 : 1.5;
  ctx.stroke();
  ctx.setLineDash([]);
  if (hasPuck) {
    const a = Math.atan2(dir.y, dir.x);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(end.x + Math.cos(a) * 9, end.y + Math.sin(a) * 9);
    ctx.lineTo(end.x + Math.cos(a + 2.5) * 9, end.y + Math.sin(a + 2.5) * 9);
    ctx.lineTo(end.x + Math.cos(a - 2.5) * 9, end.y + Math.sin(a - 2.5) * 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** Crosshair at the cursor. Sized in screen pixels so it stays the same size at any zoom. */
function drawCrosshair(ctx: CanvasRenderingContext2D, p: Vec2, active: boolean, scale: number): void {
  const k = 1 / scale;
  ctx.save();
  ctx.strokeStyle = active ? '#e8644a' : 'rgba(60, 40, 30, 0.8)';
  ctx.lineWidth = 2 * k;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 8 * k, 0, Math.PI * 2);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    ctx.moveTo(p.x + dx * 4 * k, p.y + dy * 4 * k);
    ctx.lineTo(p.x + dx * 13 * k, p.y + dy * 13 * k);
  }
  ctx.stroke();
  ctx.restore();
}

function drawVector(ctx: CanvasRenderingContext2D, from: Vec2, v: Vec2, k: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(from.x + v.x * k, from.y + v.y * k);
  ctx.stroke();
}

/** Round 3: a small bobbing chevron above the mouse the human controls in 2v2. */
function drawActiveChevron(ctx: CanvasRenderingContext2D, pos: Vec2, radius: number, clock: number): void {
  const y = pos.y - radius * 2.3 + Math.sin(clock * 5) * 1.5;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.strokeStyle = 'rgba(30, 90, 80, 0.9)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pos.x - 6, y - 5);
  ctx.lineTo(pos.x + 6, y - 5);
  ctx.lineTo(pos.x, y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
