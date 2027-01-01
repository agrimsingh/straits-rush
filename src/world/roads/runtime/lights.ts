// Thins the night lights that layers emit before they reach the renderer.
import type { LampThrow, LightEmitter, Lod, Quality } from '../kit/layer';

export interface CityLight { position: { x: number; y: number; z: number }; range: number; preset: string; intensity?: number; gain?: number; color?: number; halo?: number; roadThrow?: LampThrow }

/** Preset intensity and range of the renderer's city lights (render/lighting/city/presets.ts). */
const PRESET: Record<string, [number, number]> = { street: [56, 26], arcade: [10, 12], interior: [40, 18], flood: [500, 70] };

interface Budget {
  /** clustering distance as a share of the light's radius */
  street: number; small: number;
  /** lights under this radius are weak */
  weak: number;
  /** radius scale for lights that stand alone */
  shrink: number;
  /** cap per 256 m tile */
  cap: number;
}
const BUDGET: Partial<Record<Quality, Budget>> = {
  low: { street: 0.9, small: 2, weak: 8, shrink: 0.8, cap: 24 },
  medium: { street: 0.75, small: 1.6, weak: 8, shrink: 0.85, cap: 60 },
};

/** Intensity the renderer derives when only a range is given. */
export function autoIntensity(kind: string, r: number) {
  const [i, base] = PRESET[kind] ?? PRESET.street, s = Math.min(2, Math.max(0.5, r / base));
  return i * s * s;
}

/** Colour, halo and pool shape a lamp asks of the renderer. */
function look(e: LightEmitter, l: CityLight): CityLight {
  const { throw: t, tint, halo } = e.lamp!;
  if (t) l.roadThrow = t;
  if (tint !== undefined) l.color = tint;
  if (halo !== undefined) l.halo = halo;
  return l;
}

const plain = (e: LightEmitter): CityLight => {
  const position = { x: e.x, y: e.y, z: e.z }, preset = e.kind ?? 'street';
  if (!e.lamp) return { position, range: e.radius, preset };
  const { gain, trim, range } = e.lamp;
  if (range !== undefined) return look(e, { position, range: range * trim, preset, intensity: autoIntensity(preset, e.radius) * gain });
  if (trim >= 1) return look(e, { position, range: e.radius, preset, gain });
  // a shorter throw keeps the output the full range would have had
  return look(e, { position, range: e.radius * trim, preset, intensity: autoIntensity(preset, e.radius) * gain });
};
/**
 * Cheaper lamps for medium: each keeps its own light but throws it about 30% less far, a little less
 * among neighbours, and gains output to make up part of what the shorter throw loses.
 */
function lean(e: LightEmitter): CityLight {
  const preset = e.kind ?? 'street', { gain, trim } = e.lamp!;
  const k = 0.72 - (1 - trim) * 0.4, lift = 1 + 3.5 * (1 - k) ** 2;
  return look(e, { position: { x: e.x, y: e.y, z: e.z }, range: (e.lamp!.range ?? e.radius) * k, preset, intensity: autoIntensity(preset, e.radius) * gain * lift });
}
/** Whether medium uses the cheaper lamps unless `?roadLights=full|lean` says otherwise. */
export const LEAN_LIGHTS = false;

const major = (e: LightEmitter) => (e.kind ?? 'street') !== 'arcade' && e.radius >= 18;

/**
 * At low and medium, merge nearby lights of a kind into one brighter light, drop weak ones that a
 * stronger neighbour already covers, and trim ranges while holding brightness. Deterministic.
 * At medium every visible lamp keeps its own light; only low thins those.
 */
export function budgetLights(list: LightEmitter[], quality: Quality, lod: Lod = 0, cheap = LEAN_LIGHTS): CityLight[] {
  const B = BUDGET[quality];
  if (!B) return list.map(plain);
  const own = quality === 'low' ? [] : list.filter((e) => e.lamp);
  const order = (own.length ? list.filter((e) => !e.lamp) : list).map((e) => ({ e, p: autoIntensity(e.kind ?? 'street', e.radius) * (e.lamp?.gain ?? 1) }))
    .sort((a, b) => b.p - a.p || a.e.x - b.e.x || a.e.z - b.e.z || a.e.y - b.e.y);
  const used = new Uint8Array(order.length), out: CityLight[] = [], kept: LightEmitter[] = [...own];
  for (let i = 0; i < order.length && out.length < B.cap; i++) {
    if (used[i]) continue;
    const { e, p } = order[i], kind = e.kind ?? 'street', big = major(e);
    if (e.radius < B.weak && kept.some((k) => Math.abs(k.y - e.y) < 12 && Math.hypot(k.x - e.x, k.z - e.z) < k.radius * 0.75)) continue;
    const reach = Math.max(e.radius * (big ? B.street : B.small), e.radius < B.weak ? 18 : 0) * (lod > 0 ? 1.3 : 1);
    let x = e.x * p, y = e.y * p, z = e.z * p, w = p, n = 1, spread = 0;
    for (let j = i + 1; j < order.length; j++) {
      const o = order[j].e;
      if (used[j] || (o.kind ?? 'street') !== kind || major(o) !== big || Math.abs(o.y - e.y) > 4) continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d > reach) continue;
      used[j] = 1; n++;
      const q = order[j].p;
      x += o.x * q; y += o.y * q; z += o.z * q; w += q; spread = Math.max(spread, d);
    }
    // Stay close to the leading fixture so its halo remains near a real lamp.
    const pull = big ? 0.35 : 1;
    const cx = e.x + (x / w - e.x) * pull, cy = e.y + (y / w - e.y) * pull, cz = e.z + (z / w - e.z) * pull;
    kept.push({ ...e, x: cx, y: cy, z: cz });
    const gain = Math.min(big ? 1.5 : 2, 1 + 0.6 * (w / p - 1));
    const range = n > 1 ? Math.min(e.radius * 1.15, e.radius * B.shrink + spread * 0.4) : e.radius * B.shrink;
    out.push({ position: { x: cx, y: cy, z: cz }, range, preset: kind, intensity: p * gain });
  }
  return own.length ? own.map(cheap ? lean : plain).concat(out) : out;
}
