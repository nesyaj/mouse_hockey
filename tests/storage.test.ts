import { describe, expect, it } from 'vitest';
import { clearSavedTuning, loadTuning, saveTuning, STORAGE_KEY, type KeyValueStore } from '../src/config/storage';
import { DEFAULT_TUNING } from '../src/config/tuning';
import { freshTuning } from './helpers';

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('persistent tuning (local storage)', () => {
  it('starts from the playtested defaults when nothing is saved', () => {
    const r = loadTuning(memoryStore(), DEFAULT_TUNING);
    expect(r.fromStorage).toBe(false);
    expect(r.tuning).toEqual(DEFAULT_TUNING);
  });

  it('save then load round-trips', () => {
    const store = memoryStore();
    const t = freshTuning();
    t.skating.maxSpeed = 401;
    t.camera.viewHeight = 900;
    expect(saveTuning(store, t)).toBe(true);
    const r = loadTuning(store, DEFAULT_TUNING);
    expect(r.fromStorage).toBe(true);
    expect(r.tuning).toEqual(t);
  });

  it('settings added later keep their defaults when loading an older save', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ tuning: { skating: { maxSpeed: 300 } } }));
    const r = loadTuning(store, DEFAULT_TUNING);
    expect(r.tuning.skating.maxSpeed).toBe(300);
    expect(r.tuning.goalie).toEqual(DEFAULT_TUNING.goalie);
  });

  it('ignores corrupt saved data', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, '{not json');
    const r = loadTuning(store, DEFAULT_TUNING);
    expect(r.fromStorage).toBe(false);
    expect(r.tuning).toEqual(DEFAULT_TUNING);
  });

  it('works (as a no-op) when storage is unavailable or throws', () => {
    expect(loadTuning(null, DEFAULT_TUNING).tuning).toEqual(DEFAULT_TUNING);
    expect(saveTuning(null, freshTuning())).toBe(false);
    const throwing: KeyValueStore = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(loadTuning(throwing, DEFAULT_TUNING).fromStorage).toBe(false);
    expect(saveTuning(throwing, freshTuning())).toBe(false);
    expect(() => clearSavedTuning(throwing)).not.toThrow();
  });

  it('forgetting removes the saved settings', () => {
    const store = memoryStore();
    saveTuning(store, freshTuning());
    clearSavedTuning(store);
    expect(store.data.has(STORAGE_KEY)).toBe(false);
  });
});
