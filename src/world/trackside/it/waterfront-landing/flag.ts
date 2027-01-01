// The waterfront landing on skyline-glide, cleared of its event set pieces. `?it.waterfront-landing=0` restores them,
// `=<variant>` picks another build and `=dev` keeps every build switchable.
import type * as THREE from 'three';

/** `steps` paves the jump and lines the walk with planted beds and low stone steps for spectators; `lawn` stands them on the lawn behind the beds;
 * `stone` only paves the jump; `drop` keeps the timber jump. */
export const LOOKS = ['steps', 'lawn', 'stone', 'drop'] as const;
export type Look = (typeof LOOKS)[number];
export const FLAG = 'it.waterfront-landing';
export const TRACK = 'skyline-glide', RAMP = 'plaza-hop';

export function lookOf(track: string, q: URLSearchParams | null = typeof location === 'undefined' ? null : new URLSearchParams(location.search)): Look | 'dev' | null {
  if (track !== TRACK || !q) return null;
  const v = q.get(FLAG);
  // An explicit choice in either stunt layer keeps that layer in charge.
  if (v === '0' || v === 'off' || (v === null && (q.has('it.stunts') || q.has('it.stunts-c')))) return null;
  return v === 'dev' ? 'dev' : LOOKS.find((l) => l === v) ?? LOOKS[0];
}
export const firstLook = (m: Look | 'dev' | null): Look | null => (m === 'dev' ? LOOKS[0] : m);
export const paved = (l: Look | null) => !!l && l !== 'drop';

/** In dev mode each layer this changes registers how to switch builds. */
export const switches = new Map<string, (l: Look | null) => Record<string, unknown>>();
export function expose() {
  const show = (v: string | null) => {
    const l = LOOKS.find((x) => x === v) ?? null, out: Record<string, unknown> = { look: l };
    for (const [k, fn] of switches) out[k] = fn(l);
    return out;
  };
  (window as unknown as Record<string, unknown>).__waterfrontLanding = { show, set: (on: boolean) => show(on ? LOOKS[0] : null) };
}
export function unexpose(k: string) {
  switches.delete(k);
  if (!switches.size) delete (window as unknown as Record<string, unknown>).__waterfrontLanding;
}

/** The promenade's paving material, lent by the track's own dressing. */
export const paving: { material: THREE.Material | null; lend(m: THREE.Material | null): void } = { material: null, lend: (m) => { paving.material = m; } };
