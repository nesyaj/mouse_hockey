/**
 * Rink and goal geometry in world units.
 *
 * World units are independent of screen pixels; the camera decides how many are visible.
 * A skater mouse is about 28 u wide.
 *
 * The rink is vertical and centered on (0, 0). +x points right, +y points down
 * (screen convention). The player attacks toward the top, so the goal sits at negative y.
 *
 * Proportions follow a regulation rink (200 ft x 85 ft, about 7 u per ft) rotated
 * vertically. The goal is wider than true scale (about 12 ft) because mice are
 * proportionally larger than human players; see decision G-013.
 */
export interface GoalConfig {
  /** Inside width of the goal mouth, post center to post center. */
  width: number;
  /** How far the net extends behind the goal line. */
  depth: number;
  postRadius: number;
  /** Collision thickness (radius) of the net frame and mesh. */
  netThickness: number;
  /** Share of into-surface speed kept when the puck hits a post. */
  postRestitution: number;
  /** Share of into-surface speed kept when the puck hits the net mesh (soft). */
  netRestitution: number;
  /** Share of along-surface speed kept when the puck hits the net mesh. */
  netGrip: number;
}

export interface RinkConfig {
  /** Inside width of the boards (x axis). */
  width: number;
  /** Inside length of the boards (y axis). */
  height: number;
  cornerRadius: number;
  /** Distance from the top end boards to the goal line. */
  goalLineOffset: number;
  /** Distance from center ice to each blue line. */
  blueLineOffset: number;
  goal: GoalConfig;
}

export const DEFAULT_RINK: RinkConfig = {
  width: 600,
  height: 1400,
  cornerRadius: 150,
  goalLineOffset: 77,
  blueLineOffset: 175,
  goal: {
    width: 84,
    depth: 34,
    postRadius: 4,
    netThickness: 2.5,
    postRestitution: 0.7,
    netRestitution: 0.15,
    netGrip: 0.6,
  },
};

/** World y of the attacking goal line (top of the rink). */
export const goalLineY = (rink: RinkConfig): number => -rink.height / 2 + rink.goalLineOffset;

/** Which end of the rink a goal sits at. The player always attacks the top goal. */
export type RinkEnd = 'top' | 'bottom';

/** World y of the goal line at either end (the bottom end mirrors the top). */
export const goalLineYAt = (rink: RinkConfig, end: RinkEnd): number => (end === 'top' ? goalLineY(rink) : -goalLineY(rink));

/** Simulation rate. Fixed by approved decision D-005 (120 Hz). */
export const SIM_HZ = 120;

/** Restitution for a skater hitting the net or the goal-mouth barrier (always soft). */
export const SKATER_NET_RESTITUTION = 0.2;
