/**
 * Centralized gameplay tuning.
 *
 * Every adjustable gameplay number lives here. The live tuning panel edits the
 * active Tuning object while the game runs; export/apply and browser storage read
 * and write it as JSON. Units: world units (u), seconds (s).
 * See docs/configuration.md for guidance on each setting.
 */
export interface Tuning {
  skating: {
    acceleration: number;
    maxSpeed: number;
    friction: number;
    turnRate: number;
    brakeAccel: number;
    boardRestitution: number;
  };
  puck: {
    friction: number;
    stopDeceleration: number;
    boardRestitution: number;
    boardGrip: number;
  };
  shooting: {
    shotSpeed: number;
    momentumInheritance: number;
  };
  possession: {
    pickupRadius: number;
    releaseCooldown: number;
    carryDistance: number;
    stickSwingSpeed: number;
  };
  goalie: {
    speed: number;
    acceleration: number;
    reactionDelay: number;
    trackingSensitivity: number;
    challenge: number;
    zoneDepth: number;
    zoneHalfWidth: number;
    radius: number;
    restitution: number;
    knockSpeed: number;
    coverTime: number;
  };
  shootout: {
    attemptDuration: number;
    resultPause: number;
  };
  camera: {
    viewHeight: number;
    followSharpness: number;
    lookAhead: number;
    attackBias: number;
  };
  visuals: {
    trailDuration: number;
    trailMinSpeed: number;
  };
}

export type TuningGroup = keyof Tuning;

/** Goalie, shootout, and camera defaults shared by every named configuration. */
const newInCheckpoint2 = (): Pick<Tuning, 'goalie' | 'shootout' | 'camera'> => ({
  goalie: {
    speed: 240,
    acceleration: 1800,
    reactionDelay: 0.14,
    trackingSensitivity: 7,
    challenge: 0.22,
    zoneDepth: 85,
    zoneHalfWidth: 50,
    radius: 17,
    restitution: 0.35,
    knockSpeed: 240,
    coverTime: 0.6,
  },
  shootout: {
    attemptDuration: 10,
    resultPause: 1.8,
  },
  camera: {
    viewHeight: 700,
    followSharpness: 4,
    lookAhead: 0.3,
    attackBias: 120,
  },
});

/** Checkpoint 1 defaults, kept as "original defaults" so they can always be restored. */
export const ORIGINAL_DEFAULTS: Tuning = {
  skating: { acceleration: 900, maxSpeed: 330, friction: 0.9, turnRate: 5, brakeAccel: 1100, boardRestitution: 0.25 },
  puck: { friction: 0.45, stopDeceleration: 25, boardRestitution: 0.75, boardGrip: 0.92 },
  shooting: { shotSpeed: 950, momentumInheritance: 0 },
  possession: { pickupRadius: 24, releaseCooldown: 0.35, carryDistance: 20, stickSwingSpeed: 14 },
  ...newInCheckpoint2(),
  visuals: { trailDuration: 0.45, trailMinSpeed: 120 },
};

/** Jaysen and Sam's playtested configuration from Checkpoint 1. The starting point from Checkpoint 2 on. */
export const PLAYTESTED_V1: Tuning = {
  skating: { acceleration: 790, maxSpeed: 330, friction: 0.7, turnRate: 13.7, brakeAccel: 2090, boardRestitution: 1 },
  puck: { friction: 0.97, stopDeceleration: 92, boardRestitution: 0.55, boardGrip: 0.67 },
  shooting: { shotSpeed: 1510, momentumInheritance: 0.55 },
  possession: { pickupRadius: 37, releaseCooldown: 0.5, carryDistance: 28, stickSwingSpeed: 4 },
  ...newInCheckpoint2(),
  visuals: { trailDuration: 1.01, trailMinSpeed: 45 },
};

export interface NamedConfig {
  id: string;
  label: string;
  tuning: Tuning;
}

export const NAMED_CONFIGS: NamedConfig[] = [
  { id: 'playtested-v1', label: 'Playtested v1 (Checkpoint 1)', tuning: PLAYTESTED_V1 },
  { id: 'original', label: 'Original defaults', tuning: ORIGINAL_DEFAULTS },
];

/** What a fresh load (no saved settings) starts with. */
export const DEFAULT_TUNING: Tuning = PLAYTESTED_V1;

/** Goalie difficulty presets. Each sets only these five goalie values. */
export const GOALIE_DIFFICULTY = {
  easy: { speed: 170, acceleration: 1200, reactionDelay: 0.22, trackingSensitivity: 4, challenge: 0.12 },
  normal: { speed: 240, acceleration: 1800, reactionDelay: 0.14, trackingSensitivity: 7, challenge: 0.22 },
  hard: { speed: 320, acceleration: 2600, reactionDelay: 0.08, trackingSensitivity: 11, challenge: 0.3 },
} as const;
export type Difficulty = keyof typeof GOALIE_DIFFICULTY;

/** Which preset the current goalie values match, or 'custom'. */
export function currentDifficulty(t: Tuning): Difficulty | 'custom' {
  for (const [name, p] of Object.entries(GOALIE_DIFFICULTY) as [Difficulty, (typeof GOALIE_DIFFICULTY)[Difficulty]][]) {
    if (
      t.goalie.speed === p.speed &&
      t.goalie.acceleration === p.acceleration &&
      t.goalie.reactionDelay === p.reactionDelay &&
      t.goalie.trackingSensitivity === p.trackingSensitivity &&
      t.goalie.challenge === p.challenge
    ) {
      return name;
    }
  }
  return 'custom';
}

export function applyDifficulty(t: Tuning, d: Difficulty): void {
  Object.assign(t.goalie, GOALIE_DIFFICULTY[d]);
}

export interface ParamMeta {
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  description: string;
}

type MetaTable = {
  [G in TuningGroup]: { label: string; params: { [K in keyof Tuning[G]]: ParamMeta } };
};

const p = (label: string, min: number, max: number, step: number, unit: string, description: string): ParamMeta => ({
  label, min, max, step, unit, description,
});

/** Labels, slider ranges, and plain-language descriptions. Drives the tuning panel and import validation. */
export const TUNING_META: MetaTable = {
  skating: {
    label: 'Skating',
    params: {
      acceleration: p('Acceleration', 100, 3000, 10, 'u/s²', 'How quickly the mouse builds speed while a direction key is held.'),
      maxSpeed: p('Max speed', 80, 800, 5, 'u/s', 'Top skating speed. Applies equally in all directions, including diagonals.'),
      friction: p('Ice friction', 0, 5, 0.05, '1/s', 'How fast the mouse coasts to a stop. Lower means longer glides.'),
      turnRate: p('Turn responsiveness', 0, 20, 0.1, 'rad/s', 'How quickly momentum carves toward a new direction without losing speed.'),
      brakeAccel: p('Braking (hockey stop)', 0, 4000, 10, 'u/s²', 'Extra stopping power when steering against current motion.'),
      boardRestitution: p('Skater board bounce', 0, 1, 0.01, '', 'How much a mouse bounces off the boards. 0 = thud, 1 = fully elastic.'),
    },
  },
  puck: {
    label: 'Puck',
    params: {
      friction: p('Puck friction', 0, 3, 0.01, '1/s', 'Proportional slowdown. Lower means the puck glides farther.'),
      stopDeceleration: p('Puck stop drag', 0, 300, 1, 'u/s²', 'Constant slowdown that brings a slow puck to a full stop instead of creeping forever.'),
      boardRestitution: p('Board restitution', 0, 1, 0.01, '', 'Share of speed kept (into/away from the boards) on a rebound.'),
      boardGrip: p('Board grip', 0.5, 1, 0.01, '', 'Share of speed kept along the boards on a rebound. 1 = frictionless boards.'),
    },
  },
  shooting: {
    label: 'Shooting',
    params: {
      shotSpeed: p('Shot velocity', 200, 2500, 10, 'u/s', 'Puck speed at release.'),
      momentumInheritance: p('Momentum inheritance', 0, 1, 0.05, '', "Share of the skater's velocity added to a shot. The aim line shows the resulting direction."),
    },
  },
  possession: {
    label: 'Possession',
    params: {
      pickupRadius: p('Pickup radius', 5, 80, 1, 'u', 'How close (center to center) a skater must be to collect a loose puck.'),
      releaseCooldown: p('Post-release cooldown', 0, 2, 0.01, 's', 'After shooting or being poke-checked, the skater cannot collect the puck for this long.'),
      carryDistance: p('Stick reach', 10, 40, 1, 'u', 'Distance from mouse center to the carried puck.'),
      stickSwingSpeed: p('Stick swing speed', 1, 40, 0.5, 'rad/s', 'How fast the stick (and carried puck) swings around to follow the cursor.'),
    },
  },
  goalie: {
    label: 'Goalie',
    params: {
      speed: p('Movement speed', 50, 600, 5, 'u/s', 'Top speed of the goalie. Part of the difficulty preset.'),
      acceleration: p('Acceleration', 200, 6000, 50, 'u/s²', 'How quickly the goalie gets moving or changes direction. Part of the difficulty preset.'),
      reactionDelay: p('Reaction delay', 0, 0.6, 0.01, 's', 'The goalie sees the puck this far in the past. Part of the difficulty preset.'),
      trackingSensitivity: p('Tracking sensitivity', 0.5, 25, 0.5, '1/s', 'How eagerly the goalie re-positions as the puck moves. Part of the difficulty preset.'),
      challenge: p('Angle challenge', 0, 0.6, 0.01, '', 'How far the goalie comes out to cut the angle, as a share of the distance to the puck. Part of the difficulty preset.'),
      zoneDepth: p('Zone depth', 20, 200, 1, 'u', 'How far out from the goal line the triangular zone reaches (the apex).'),
      zoneHalfWidth: p('Zone half width', 20, 120, 1, 'u', 'Half the width of the zone along the goal line. Posts are 42 u from center.'),
      radius: p('Collision radius', 8, 35, 0.5, 'u', 'Size of the goalie body for saves and collisions.'),
      restitution: p('Pad bounce', 0, 1, 0.01, '', 'How lively rebounds off the goalie are.'),
      knockSpeed: p('Poke-check strength', 0, 800, 10, 'u/s', 'Speed a carried puck pops away at when it touches the goalie.'),
      coverTime: p('Cover time', 0.1, 3, 0.05, 's', 'How long a slow puck must sit against the goalie before he covers it.'),
    },
  },
  shootout: {
    label: 'Shootout',
    params: {
      attemptDuration: p('Attempt duration', 3, 30, 0.5, 's', 'Time limit for each shootout attempt. To be set through playtesting.'),
      resultPause: p('Pause between attempts', 0.5, 5, 0.1, 's', 'How long the result is shown before the next attempt starts.'),
    },
  },
  camera: {
    label: 'Camera',
    params: {
      viewHeight: p('Zoom (visible height)', 400, 1700, 10, 'u', 'World units visible top to bottom. The rink is 1400 u long, so 700 shows half. Lower zooms in.'),
      followSharpness: p('Tracking responsiveness', 0.5, 20, 0.1, '1/s', 'How quickly the camera catches up with the player. Lower is smoother and lazier.'),
      lookAhead: p('Look-ahead', 0, 1, 0.01, 's', 'The camera leads the player by this much of their velocity.'),
      attackBias: p('Attack bias', 0, 300, 5, 'u', 'Shifts the view toward the attacking end so more ice is visible ahead of the player.'),
    },
  },
  visuals: {
    label: 'Visuals',
    params: {
      trailDuration: p('Puck trail duration', 0, 2, 0.01, 's', 'How long the cheese-scent trail lingers. Cosmetic only.'),
      trailMinSpeed: p('Trail min speed', 0, 600, 5, 'u/s', 'The trail only appears when the loose puck is faster than this. Cosmetic only.'),
    },
  },
};

/** Deep copy so callers can mutate freely without touching the named configurations. */
export function cloneTuning(t: Tuning): Tuning {
  return JSON.parse(JSON.stringify(t)) as Tuning;
}

/** Overwrite every value in `target` with the value from `source`, keeping object identity. */
export function assignTuning(target: Tuning, source: Tuning): void {
  for (const group of Object.keys(target) as TuningGroup[]) {
    Object.assign(target[group], source[group]);
  }
}
