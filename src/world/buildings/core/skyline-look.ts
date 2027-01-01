// Per-tower appearance shared by every LOD, so value, material and crown lighting hold steady across switches.
import { hasTower } from '../sky/registry';
import { withPrior } from './calib-priors';
import type { FacadeSpec } from './facade';
import type { Kit } from './kit';
import { Rng, clamp, hashStr, hexToRgb, mixHex, shadeHex } from './geom';
import type { Building, GlowMode, Hex, KitId, Override, Params } from './types';

const TOWER_KITS: ReadonlySet<KitId> = new Set<KitId>(['glass', 'concrete', 'condo', 'hdb']);
const ACCENT: ReadonlySet<GlowMode> = new Set<GlowMode>(['crown', 'edges', 'bands']);

// Curtain-wall families seen in the CBD: [glass, wall, frame, trim, reflect]
const GLASS: [Hex, Hex, Hex, Hex, number][] = [
  ['#2c3238', '#262a2e', '#4a4e52', '#55595d', 0.7],  // near black
  ['#8c949a', '#7c8286', '#c2c6c8', '#b4b8ba', 1.5],  // silver
  ['#2f5a9a', '#2c4468', '#7c8ea4', '#8c98a6', 1.2],  // saturated blue
  ['#3d6a62', '#34504c', '#9aa6a2', '#8e9894', 1.0],  // green
  ['#6e604e', '#54493c', '#9c8a70', '#8a7a64', 1.0],  // bronze
  ['#46525e', '#3a424a', '#b0b4b6', '#a4a8aa', 0.85], // slate
  ['#5a7ea0', '#4a6076', '#c8ccd0', '#bcc0c4', 1.35], // pale blue
];
// Masonry and cladding families: [wall, trim]
const SOLID: [Hex, Hex][] = [
  ['#b8a48a', '#c8b69c'], ['#cfcbc2', '#d8d5ce'], ['#6a6662', '#7c7874'], ['#a58a7c', '#b49a8c'],
  ['#8e8c88', '#a2a09c'], ['#c2b49a', '#a89880'], ['#56585a', '#707274'], ['#a9a49a', '#c0bbb2'],
];

export interface SkylineLook {
  b: Building;
  /** Adjusts a facade spec before it is registered. */
  spec(s: FacadeSpec): FacadeSpec;
}

const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (r * 0.3 + g * 0.59 + b * 0.11); };
const has = (o: Override | undefined, k: keyof Params) => o?.[k] !== undefined;

/** Crown and accent lighting stays only where a fitter chose it. */
export function glowFitted(b: Building, partId?: string): boolean {
  const o = b.override, po = partId ? o?.parts?.[partId] : undefined;
  return has(po, 'glowMode') || has(po, 'glow') || has(o, 'glowMode') || has(o, 'glow');
}

const cache = new WeakMap<Building, SkylineLook | null>();

type Kits = Partial<Record<KitId, Kit>>;

/** Null leaves the building exactly as its kits draw it. */
export function skylineLook(b: Building, kits: Kits): SkylineLook | null {
  let l = cache.get(b);
  if (l === undefined) { l = make(b, kits); cache.set(b, l); }
  return l;
}

function make(b: Building, kits: Kits): SkylineLook | null {
  if (b.h < 30 || hasTower(b.id) || !b.parts.some((q) => TOWER_KITS.has(q.p.kit))) return null;
  if (kits[b.p.kit]?.curated?.(b) || b.parts.some((q) => q.p.kit !== b.p.kit && kits[q.p.kit]?.curated?.(b))) return null;
  // estates keep one identity
  const r = new Rng((b.src.site ? hashStr(b.src.site) : b.seed) ^ 0x51f15e);
  const gi = r.int(0, GLASS.length - 1), si = r.int(0, SOLID.length - 1), value = r.range(-1, 1), refl = r.range(0.75, 1.25), vary = r.range(0.15, 0.35);
  const run = r.int(2, 4), zone = r.int(3, 6);
  const anyGlow = glowFitted(b) || b.parts.some((q) => glowFitted(b, q.id));

  const tone = (p: Params, po?: Override): Params => {
    if (!TOWER_KITS.has(p.kit)) return p;
    const o = b.override, fixed = (k: keyof Params) => has(o, k) || has(po, k);
    const q: Params = { ...p };
    if (ACCENT.has(p.glowMode) && !(fixed('glowMode') || fixed('glow'))) q.glowMode = 'none';
    const set = (t: Partial<Params>) => {
      for (const k of Object.keys(t) as (keyof Params)[]) if (!fixed(k)) (q as any)[k] = t[k];
    };
    if (b.fitted || fixed('wall') || fixed('glass')) return q;
    if (b.src.color) return q;
    const curtain = p.mat === 'glass' && p.win[0] * p.win[1] > 0.7;
    if (curtain) {
      const [g, w, f, t] = GLASS[gi], k = p.kit === 'glass' ? 0.75 : 0.5;
      set({ glass: mixHex(p.glass, g, k), wall: mixHex(p.wall, w, k), frame: mixHex(p.frame, f, k * 0.8), trim: mixHex(p.trim, t, k * 0.7) });
    } else {
      const [w, t] = SOLID[si], k = p.kit === 'hdb' ? 0.25 : 0.5;
      // pull toward the family, then spread values
      const s = 1 + value * 0.1, cap = (c: Hex) => (lum(c) > 205 ? shadeHex(c, 205 / lum(c)) : c);
      set({ wall: cap(shadeHex(mixHex(p.wall, w, k), s)), trim: cap(shadeHex(mixHex(p.trim, t, k), s)) });
      if (!o) { const d = withPrior(q, b.src, b.seed); set({ wall: d.wall, trim: d.trim }); }
    }
    return q;
  };

  const out: Building = { ...b, p: tone(b.p), parts: b.parts.map((q) => ({ ...q, p: tone(q.p, b.override?.parts?.[q.id]) })) };
  const reflect = b.fitted ? 1 + (refl - 1) * 0.6 : b.p.mat === 'glass' ? GLASS[gi][4] : refl;

  return {
    b: out,
    spec(s) {
      const t: FacadeSpec = { ...s };
      if (!anyGlow && ACCENT.has(t.glowMode)) t.glowMode = 'none';
      if (t.interior !== 'office' && t.interior !== 'home' && t.interior !== 'hotel' && t.interior !== 'civic') return t;
      if (t.pattern === 'blank' || t.pattern === 'louvre' || t.open) return t;
      t.reflect = clamp((s.reflect ?? 1) * reflect, 0.4, 2.6);
      if (t.interior === 'office') {
        t.panelVar ??= vary;
        if (!t.floorRun) t.floorRun = run;
        if (t.zone === undefined) t.zone = zone;
      }
      return t;
    },
  };
}
