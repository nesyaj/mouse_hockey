/**
 * Shared helpers for platform-keyed golden recordings (D-041).
 * Kept in its own file so a golden test can be copied onto an older commit to record a baseline.
 */

/**
 * Fingerprint of this machine's floating-point Math results (the functions the simulation uses).
 * Any rounding difference at these sample points changes it.
 */
export function mathFingerprint(): string {
  const buf = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    buf.setFloat64(0, v);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ buf.getUint8(i), 0x01000193) >>> 0;
  };
  for (let i = 0; i < 4000; i++) {
    const x = (i - 2000) * 0.0157 + 1e-3 * (i % 7);
    mix(Math.sin(x));
    mix(Math.cos(x));
    mix(Math.exp(-Math.abs(x) * 0.37));
    mix(Math.atan2(x, 1.3 + (i % 11) - 5));
    mix(Math.hypot(x, 3.7 - (i % 5)));
  }
  return h.toString(16).padStart(8, '0');
}
