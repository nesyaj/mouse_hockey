/**
 * Rink geometry in world units.
 *
 * World units are independent of screen pixels; the renderer scales the whole
 * scene to fit the window. For reference, a skater mouse is about 28 units wide
 * and the rink is 1000 units long.
 *
 * The rink is centered on (0, 0). +x points right, +y points down (screen convention),
 * so W moves toward -y.
 */
export interface RinkConfig {
  /** Inside length of the boards (x axis). */
  width: number;
  /** Inside width of the boards (y axis). */
  height: number;
  /** Radius of the rounded corners. */
  cornerRadius: number;
}

export const DEFAULT_RINK: RinkConfig = {
  width: 1000,
  height: 500,
  cornerRadius: 90,
};

/** Simulation rate. Fixed by approved decision D-005 (120 Hz). */
export const SIM_HZ = 120;
