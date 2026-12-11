import { TUNING_META, cloneTuning, type Tuning, type TuningGroup } from './tuning';

/** Bump if the shape of Tuning changes in a way old exports cannot express. */
export const CONFIG_FORMAT_VERSION = 1;

export function exportTuning(t: Tuning): string {
  return JSON.stringify({ format: 'mouse-hockey-tuning', version: CONFIG_FORMAT_VERSION, tuning: t }, null, 2);
}

export interface ImportResult {
  ok: boolean;
  tuning: Tuning;
  /** Human-readable notes: unknown keys, clamped values, rejected values. */
  warnings: string[];
  error?: string;
}

/**
 * Parse an exported configuration and merge it onto `base`.
 *
 * - Accepts the full export wrapper or a bare tuning object.
 * - Keys missing from the import keep their value from `base`.
 * - Unknown keys are ignored with a warning (forward/backward compatibility).
 * - Values outside the slider range are clamped with a warning.
 */
export function importTuning(json: string, base: Tuning): ImportResult {
  const result = cloneTuning(base);
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, tuning: result, warnings, error: 'That text is not valid JSON.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, tuning: result, warnings, error: 'Expected a JSON object.' };
  }
  const source = isRecord(parsed.tuning) ? parsed.tuning : parsed;

  for (const [groupKey, groupValue] of Object.entries(source)) {
    if (!(groupKey in TUNING_META)) {
      if (groupKey !== 'format' && groupKey !== 'version') warnings.push(`Ignored unknown group "${groupKey}".`);
      continue;
    }
    const group = groupKey as TuningGroup;
    if (!isRecord(groupValue)) {
      warnings.push(`Ignored "${group}" because it is not an object.`);
      continue;
    }
    const metaParams = TUNING_META[group].params as Record<string, { min: number; max: number }>;
    const target = result[group] as Record<string, number>;
    for (const [key, value] of Object.entries(groupValue)) {
      const meta = metaParams[key];
      if (!meta) {
        warnings.push(`Ignored unknown setting "${group}.${key}".`);
        continue;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        warnings.push(`Ignored "${group}.${key}" because it is not a number.`);
        continue;
      }
      const clamped = Math.min(meta.max, Math.max(meta.min, value));
      if (clamped !== value) warnings.push(`Clamped "${group}.${key}" from ${value} to ${clamped}.`);
      target[key] = clamped;
    }
  }
  return { ok: true, tuning: result, warnings };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
