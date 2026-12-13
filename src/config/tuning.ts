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
  /** Round 2: skater contact, shot blocks, tail-hook steals, body checks. */
  contact: {
    skaterRestitution: number;
    catchMaxSpeed: number;
    shotBlockRestitution: number;
    stealRange: number;
    stealDuration: number;
    stealCooldown: number;
    stealMoveFactor: number;
    stealTapSpeed: number;
    possessionProtect: number;
    recoveryDelay: number;
    checkEnabled: number;
    checkMinSpeed: number;
    checkStrength: number;
    checkCooldown: number;
  };
  /** Round 2: opposing skater AI. */
  ai: {
    reactionTime: number;
    decisionInterval: number;
    aimError: number;
    decisionNoise: number;
    aggression: number;
    shootThreshold: number;
    maxShotDistance: number;
  };
  /** Round 2: 1v1 match rules. */
  match: {
    goalTarget: number;
    timeLimit: number;
    readyPause: number;
    goalPause: number;
    coverClearDelay: number;
  };
  /** Round 3: passing (shared by the player and every AI skater). */
  passing: {
    passSpeed: number;
    maxLeadTime: number;
    aiPassBias: number;
    aiLaneClearance: number;
    /** Round 4: half-angle of the forward cone a human pass looks for a teammate in. */
    aimConeDegrees: number;
    /** Round 4: farthest teammate a human pass will target. */
    maxRange: number;
  };
  /** Round 3: team roles and spacing for AI skaters (2v2). */
  team: {
    supportDepth: number;
    supportWidth: number;
    roleCommitment: number;
    roleMargin: number;
    /** Round 4: AI teammates keep at least this far from each other when picking spots. */
    minSpacing: number;
    /** Round 4: how far behind the carrier the 3v3 cover skater trails when attacking. */
    coverDepth: number;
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

/** Opponent difficulty presets. Each sets only these AI values (never physics, so the AI skates and shoots like the player). */
export const OPPONENT_DIFFICULTY = {
  easy: { reactionTime: 0.3, aimError: 0.12, decisionNoise: 0.15, aggression: 0.3, shootThreshold: 0.5 },
  normal: { reactionTime: 0.18, aimError: 0.06, decisionNoise: 0.08, aggression: 0.55, shootThreshold: 0.4 },
  hard: { reactionTime: 0.1, aimError: 0.03, decisionNoise: 0.04, aggression: 0.8, shootThreshold: 0.32 },
} as const;

/** Round 2 defaults (contact, AI, match) shared by every named configuration. */
const newInRound2 = (): Pick<Tuning, 'contact' | 'ai' | 'match'> => ({
  contact: {
    skaterRestitution: 0.5,
    catchMaxSpeed: 700,
    shotBlockRestitution: 0.3,
    stealRange: 36,
    stealDuration: 0.25,
    stealCooldown: 0.8,
    stealMoveFactor: 0.45,
    stealTapSpeed: 120,
    possessionProtect: 0.35,
    recoveryDelay: 0.6,
    checkEnabled: 0,
    checkMinSpeed: 260,
    checkStrength: 220,
    checkCooldown: 1,
  },
  ai: {
    ...OPPONENT_DIFFICULTY.normal,
    decisionInterval: 0.1,
    maxShotDistance: 460,
  },
  match: {
    goalTarget: 5,
    timeLimit: 0,
    readyPause: 1,
    goalPause: 2,
    coverClearDelay: 0.6,
  },
});

/** Round 3 defaults (passing, team) shared by every named configuration. */
const newInRound3 = (): Pick<Tuning, 'passing' | 'team'> => ({
  passing: {
    passSpeed: 600,
    maxLeadTime: 0.35,
    aiPassBias: 0.1,
    aiLaneClearance: 40,
    aimConeDegrees: 60,
    maxRange: 520,
  },
  team: {
    supportDepth: 120,
    supportWidth: 150,
    roleCommitment: 0.4,
    roleMargin: 40,
    minSpacing: 110,
    coverDepth: 260,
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
  ...newInRound2(),
  ...newInRound3(),
};

/** Jaysen and Sam's playtested configuration from Checkpoint 1. The starting point from Checkpoint 2 on. */
export const PLAYTESTED_V1: Tuning = {
  skating: { acceleration: 790, maxSpeed: 330, friction: 0.7, turnRate: 13.7, brakeAccel: 2090, boardRestitution: 1 },
  puck: { friction: 0.97, stopDeceleration: 92, boardRestitution: 0.55, boardGrip: 0.67 },
  shooting: { shotSpeed: 1510, momentumInheritance: 0.55 },
  possession: { pickupRadius: 37, releaseCooldown: 0.5, carryDistance: 28, stickSwingSpeed: 4 },
  ...newInCheckpoint2(),
  visuals: { trailDuration: 1.01, trailMinSpeed: 45 },
  ...newInRound2(),
  ...newInRound3(),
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

/** Which opponent preset the current AI values match, or 'custom'. */
export function currentOpponentDifficulty(t: Tuning): Difficulty | 'custom' {
  for (const [name, p] of Object.entries(OPPONENT_DIFFICULTY) as [Difficulty, Record<string, number>][]) {
    if (Object.entries(p).every(([k, v]) => (t.ai as Record<string, number>)[k] === v)) return name;
  }
  return 'custom';
}

export function applyOpponentDifficulty(t: Tuning, d: Difficulty): void {
  Object.assign(t.ai, OPPONENT_DIFFICULTY[d]);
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
  contact: {
    label: 'Contact and stealing',
    params: {
      skaterRestitution: p('Skater bump bounce', 0, 1, 0.01, '', 'How much two mice bounce off each other. Bumps alone never change possession.'),
      catchMaxSpeed: p('Catchable puck speed', 100, 2500, 10, 'u/s', "An opponent's loose puck faster than this bounces off a skater (shot block) instead of being picked up."),
      shotBlockRestitution: p('Shot block bounce', 0, 1, 0.01, '', 'How lively a puck comes off a blocking skater.'),
      stealRange: p('Tail-hook reach', 10, 80, 1, 'u', 'During a spin, the puck must come within this distance of the spinning mouse to be hooked.'),
      stealDuration: p('Spin duration', 0.05, 1, 0.01, 's', 'How long the tail-hook spin lasts (the window in which it can hook the puck).'),
      stealCooldown: p('Tail-hook cooldown', 0.1, 3, 0.05, 's', 'Time from the start of one spin until the next is allowed. Stops spamming.'),
      stealMoveFactor: p('Skating while spinning', 0, 1, 0.05, '', 'Share of normal acceleration while spinning. Lower = bigger commitment.'),
      stealTapSpeed: p('Hook tap speed', 0, 400, 5, 'u/s', 'Speed the hooked puck is tapped toward the stealer.'),
      possessionProtect: p('Possession protection', 0, 2, 0.05, 's', 'A skater who just gained the puck cannot be stolen from or checked for this long.'),
      recoveryDelay: p('Recovery delay', 0, 2, 0.05, 's', 'A skater who just lost the puck to a steal or check cannot pick it up again for this long.'),
      checkEnabled: p('Body checks on (1) / off (0)', 0, 1, 1, '', 'Speed-gated body checks. Off by default for the first 1v1 playtest.'),
      checkMinSpeed: p('Check speed threshold', 50, 600, 5, 'u/s', "Checker's speed toward the carrier needed to knock the puck loose. Below this it is just a bump."),
      checkStrength: p('Check strength', 0, 800, 10, 'u/s', 'Extra push given to a checked carrier.'),
      checkCooldown: p('Check cooldown', 0, 3, 0.05, 's', 'Time before the same skater can land another check.'),
    },
  },
  ai: {
    label: 'Rival AI',
    params: {
      reactionTime: p('Reaction time', 0, 0.6, 0.01, 's', 'The AI sees the puck and the player this far in the past. Part of the difficulty preset.'),
      decisionInterval: p('Decision interval', 0.02, 0.5, 0.01, 's', 'How often the AI reconsiders what it is doing.'),
      aimError: p('Aiming error', 0, 0.4, 0.005, 'rad', 'Largest random aim offset on a shot. Part of the difficulty preset.'),
      decisionNoise: p('Decision noise', 0, 0.5, 0.01, '', 'Random jitter added to behavior scores, so it sometimes picks a worse option. Part of the difficulty preset.'),
      aggression: p('Aggression', 0, 1, 0.01, '', 'How eagerly the AI challenges for the puck instead of holding a defensive gap. Part of the difficulty preset.'),
      shootThreshold: p('Shot threshold', 0.05, 1, 0.01, '', 'Minimum shot quality (0 to 1) before the AI shoots. Lower shoots sooner and from worse spots. Part of the difficulty preset.'),
      maxShotDistance: p('Max shot distance', 150, 900, 10, 'u', 'Beyond this distance from the net the AI rates a shot as worthless.'),
    },
  },
  match: {
    label: 'Match (1v1, 2v2)',
    params: {
      goalTarget: p('Goals to win', 1, 15, 1, '', 'First team to this many goals wins.'),
      timeLimit: p('Time limit (0 = off)', 0, 900, 15, 's', 'Optional match clock. If the score is tied when it runs out, next goal wins.'),
      readyPause: p('Ready pause', 0, 3, 0.1, 's', 'Input is frozen this long at the start and after each goal.'),
      goalPause: p('Pause after goal', 0.5, 5, 0.1, 's', 'How long the puck sits in the net before the restart.'),
      coverClearDelay: p('Goalie hold time', 0.1, 3, 0.05, 's', 'How long a goalie holds a covered puck before clearing it to a corner.'),
    },
  },
  passing: {
    label: 'Passing (2v2, 3v3)',
    params: {
      passSpeed: p('Pass speed', 200, 1500, 10, 'u/s', 'Puck speed of a pass. Keep it below Catchable puck speed (700) so opponents in the lane intercept it instead of deflecting it.'),
      maxLeadTime: p('Pass lead (max)', 0, 1, 0.01, 's', "Passes aim where a moving teammate will be, up to this far ahead. 0 = aim at the teammate's current spot."),
      aiPassBias: p('AI pass eagerness', -0.5, 0.5, 0.01, '', 'Added to the value of a pass when an AI carrier compares passing with carrying or shooting. Higher passes more.'),
      aiLaneClearance: p('AI open-lane clearance', 0, 120, 1, 'u', 'How far opponents must be from the pass path (beyond what they can reach in time) for the AI to call the lane open.'),
      aimConeDegrees: p('Pass aim cone', 10, 120, 1, '°', 'Your pass goes to the closest teammate within this many degrees either side of where you aim. Nobody inside: no pass.'),
      maxRange: p('Pass max range', 150, 900, 10, 'u', 'Teammates farther than this are never targeted by your pass.'),
    },
  },
  team: {
    label: 'Team AI (2v2, 3v3)',
    params: {
      supportDepth: p('Support depth', 0, 250, 5, 'u', 'How far behind the puck carrier the support skater trails. Higher = safer against breakaways, fewer forward passing options.'),
      supportWidth: p('Support width', 60, 260, 5, 'u', 'Sideways spacing between the support skater and the carrier.'),
      roleCommitment: p('Role commitment', 0, 2, 0.05, 's', 'A teammate must be the better puck chaser for this long before roles swap. Stops flip-flopping.'),
      roleMargin: p('Role swap margin', 0, 200, 5, 'u', 'How much closer to the puck a teammate must be before taking over the chase (also used for swapping support and cover in 3v3).'),
      minSpacing: p('Teammate spacing (3v3)', 40, 250, 5, 'u', 'AI teammates nudge their spots apart to stay at least this far from each other.'),
      coverDepth: p('Cover depth (3v3)', 100, 450, 10, 'u', 'When attacking, how far behind the puck carrier the cover skater hangs back as the safety.'),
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
