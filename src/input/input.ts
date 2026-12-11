import type { PlayerCommand } from '../core/commands';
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

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return; // let the settings dialog receive W/A/S/D
      if (isMoveKey(e.code)) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Avoid stuck keys when the window loses focus mid-press.
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (e) => this.setPointer(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.setPointer(e);
      if (e.button === 0) this.shootQueued = true;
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
   * A queued click is consumed by exactly one step, even if several steps run this frame.
   */
  command(view: ViewTransform, fallbackAim: Vec2): PlayerCommand {
    const move = {
      x: (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0),
      y: (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') ? 1 : 0),
    };
    const aim = this.pointerSeen ? screenToWorld(view, this.pointerCss.x, this.pointerCss.y) : fallbackAim;
    const shoot = this.shootQueued;
    this.shootQueued = false;
    return { move, aim, shoot };
  }
}

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

function isMoveKey(code: string): boolean {
  return code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD';
}
