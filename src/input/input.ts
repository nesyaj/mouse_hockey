import type { PlayerCommand } from '../core/commands';
import type { HumanInput } from '../core/control';
import type { Vec2 } from '../core/vec2';
import { screenToWorld, type ViewTransform } from '../rendering/camera';

/**
 * Turns keyboard and pointer input into PlayerCommands.
 *
 * Uses physical key codes (KeyW etc.) so the WASD layout works on any keyboard layout.
 * Pointer position is stored in screen space (CSS pixels) and converted to world coordinates
 * on every simulation step using the camera transform of the frame the player is looking at.
 * So a stationary cursor still aims at the right spot while the camera glides, and the
 * result stays correct on window resize and high-DPI (Retina) screens.
 */
export class InputController {
  private keys = new Set<string>();
  private pointerCss: Vec2 = { x: 0, y: 0 };
  private pointerSeen = false;
  private shootQueued = false;
  private stealQueued = false;
  private actionQueued = false;
  private switchQueued = false;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return; // let the settings dialog receive W/A/S/D
      if (isMoveKey(e.code)) {
        this.keys.add(e.code);
        e.preventDefault();
      } else if (e.code === 'Space') {
        // Alternate tail-hook key (approved Decision 1). Ignore auto-repeat so holding it does not spam.
        if (!e.repeat) this.stealQueued = true;
        e.preventDefault();
      } else if (e.code === 'KeyE') {
        // Round 4 context action: pass when carrying, tail-hook when not (resolved per step in core/control.ts).
        if (!e.repeat) this.actionQueued = true;
        e.preventDefault();
      } else if (e.code === 'KeyQ') {
        // Switch skater (Round 3). Edge-triggered; auto-repeat ignored.
        if (!e.repeat) this.switchQueued = true;
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Avoid stuck keys when the window loses focus mid-press.
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (e) => this.setPointer(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.setPointer(e);
      // Right button (or Ctrl+click on a Mac trackpad) = tail-hook steal; left button = shoot.
      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) this.stealQueued = true;
      else if (e.button === 0) this.shootQueued = true;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private setPointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerCss = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    this.pointerSeen = true;
  }

  /** Pointer position in CSS pixels, or null before the pointer has entered the canvas. */
  get pointer(): Vec2 | null {
    return this.pointerSeen ? this.pointerCss : null;
  }

  /**
   * Build the command for the next simulation step.
   * A queued click (shoot or steal) is consumed by exactly one step, even if several steps run this frame.
   */
  command(view: ViewTransform, fallbackAim: Vec2): PlayerCommand {
    const move = {
      x: (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0),
      y: (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') ? 1 : 0),
    };
    const aim = this.pointerSeen ? screenToWorld(view, this.pointerCss.x, this.pointerCss.y) : fallbackAim;
    const shoot = this.shootQueued;
    const steal = this.stealQueued;
    this.shootQueued = false;
    this.stealQueued = false;
    return { move, aim, shoot, steal };
  }

  /** Command plus the team-level switch request for the next step. Each queued key press is consumed by exactly one step. */
  humanInput(view: ViewTransform, fallbackAim: Vec2): HumanInput {
    const cmd = this.command(view, fallbackAim);
    const switchPressed = this.switchQueued;
    const action = this.actionQueued;
    this.switchQueued = false;
    this.actionQueued = false;
    return { cmd, switchPressed, action };
  }
}

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

function isMoveKey(code: string): boolean {
  return code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD';
}
