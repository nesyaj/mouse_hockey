import { exportTuning, importTuning } from './configIO';
import { cloneTuning, type Tuning } from './tuning';

/** Key in browser local storage. Bump the suffix only if old saves become meaningless. */
export const STORAGE_KEY = 'mouse-hockey.tuning.v1';

/** The subset of the Web Storage API we use, so tests can pass an in-memory fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Browser local storage, or null when unavailable (private mode, blocked cookies, tests). */
export function browserStore(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    const probe = '__mouse_hockey_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/**
 * Load saved tuning merged onto `defaults`.
 * New settings added in later versions keep their defaults; corrupt data is ignored.
 */
export function loadTuning(store: KeyValueStore | null, defaults: Tuning): { tuning: Tuning; fromStorage: boolean } {
  if (!store) return { tuning: cloneTuning(defaults), fromStorage: false };
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (!raw) return { tuning: cloneTuning(defaults), fromStorage: false };
  const result = importTuning(raw, defaults);
  return result.ok ? { tuning: result.tuning, fromStorage: true } : { tuning: cloneTuning(defaults), fromStorage: false };
}

export function saveTuning(store: KeyValueStore | null, t: Tuning): boolean {
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, exportTuning(t));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedTuning(store: KeyValueStore | null): void {
  try {
    store?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
