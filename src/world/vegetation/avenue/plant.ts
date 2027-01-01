/** Lays rows of trees and the beds beneath them along one stretch. */
import { headingAlong, type ResolvedPlant } from '../core/api';
import { Rng } from '../core/build';
import { SPECIES, type SpeciesId } from '../core/catalog';
import { INFO, IS_TALL, type VegField } from '../runtime/field';
import type { Site, Spot } from './site';
import type { Band, Bed, BedKind, Row, Stretch } from './types';

export interface Standing { i: number; x: number; y: number; z: number; h: number; crown: number; s: number; e: number; side: number; tall: boolean; custom: boolean }
export interface Planted {
  plants: ResolvedPlant[]; gone: Set<number>; trees: { p: ResolvedPlant; s: number; e: number; side: number; h: number; beat?: number }[];
  /** Ground the beds cover or hide from the road. */
  ground: { ring: [number, number][]; y: number }[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Every drawn plant beside the stretch. */
export function standing(site: Site, f: VegField, s0: number, s1: number, reach: number): Standing[] {
  const out: Standing[] = [], d = f.d, B = site.box, len = site.t.data.length;
  const hint: { s: number; x: number; z: number }[] = [];
  for (let s = s0 - 30; s <= s1 + 30; s += 10) { const p = site.t.pointAt(0, s, 0); hint.push({ s, x: p.x, z: p.z }); }
  f.forCells(B[0], B[1], B[2], B[3], (c) => {
    const one = (i: number) => {
      if (!d.on[i] || (f.drawn && !f.drawn[d.sp[i]])) return;
      const x = d.x[i], z = d.z[i];
      if (x < B[0] || z < B[1] || x > B[2] || z > B[3]) return;
      let best = hint[0], bd = Infinity;
      for (const q of hint) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < bd) { bd = e; best = q; } }
      if (bd > (reach + 25) ** 2) return;
      const l = site.t.locateOn(0, x, d.y[i], z, best.s);
      const s = best.s + site.t.deltaS(((best.s % len) + len) % len, l.s);
      if (s < s0 - 30 || s > s1 + 30 || Math.abs(d.y[i] - l.y) > 8) return;
      const fr = site.frame(s), side = l.offset > 0 ? 1 : -1, e = Math.abs(l.offset) - (side > 0 ? fr.L : fr.R);
      if (e > reach) return;
      const info = INFO[d.sp[i]];
      out.push({ i, x, y: d.y[i], z, h: info.height * d.scale[i], crown: info.crown * d.scale[i] * d.spread[i], s, e, side, tall: IS_TALL[d.sp[i]], custom: !!d.custom[i] });
    };
    for (let i = c.start; i < c.end; i++) one(i);
    if (c.extra) for (const i of c.extra) one(i);
  });
  return out;
}

/** First and last offset of the first strip of ground in the band. */
function strip(site: Site, b: Band, s: number, ok: (q: Spot) => boolean, max: number): [number, number] | null {
  let a = -1, z = -1;
  for (let e = b.e[0]; e <= b.e[1] + (a >= 0 ? max : 0); e += 0.5) {
    const q = site.ground(b, s, e);
    if (q && ok(q)) { if (a < 0) a = e; z = e; if (z - a >= max) break; } else if (a >= 0) break;
  }
  return a < 0 ? null : [a, z];
}

function fit(id: SpeciesId, q: Spot, h: number, crown: number, variant: number, rng: Rng): ResolvedPlant {
  const info = SPECIES[id], scale = clamp(h / info.height, 0.55, 1.5);
  return { species: id, x: q.x, y: q.y - 0.05, z: q.z, heading: rng.range(0, Math.PI * 2), scale, spread: clamp(crown / (info.crown * scale), 0.7, 1.35), variant };
}

function plantRow(site: Site, row: Row, near: Standing[], out: Planted, rng: Rng) {
  const keep = row.keep ?? 2, wallK = row.wall ?? 0.22, clear = row.fixed ? 2.5 : Math.max(3, row.gap * (row.clear ?? 0.6)), loose = row.loose ?? 0.12;
  let last = -1, lastE = NaN, n = 0;
  const pickV = (sp: SpeciesId) => {
    const nv = Math.max(2, SPECIES[sp].variants);
    let v = rng.int(nv);
    if (v === last) v = (v + 1) % nv;
    return (last = v);
  };
  const others = near.filter((k) => k.tall && k.h > 4.5 && k.s > row.s0 - 25 && k.s < row.s1 + 25);
  const count = Math.max(1, Math.round((row.s1 - row.s0) / row.gap) + 1), step = count > 1 ? (row.s1 - row.s0) / (count - 1) : 0;
  for (let j = 0; j < count; j++) {
    const s = row.s0 + j * step + (count > 1 ? rng.range(-loose, loose) * step : 0);
    const id = row.species[n % row.species.length];
    const h = rng.range(...row.h), crown = rng.range(...row.crown), jit = rng.range(0, 0.6);
    let done = false;
    for (const ds of row.fixed ? [0] : [0, 1.5, -1.5, 3, -3, 4.5]) {
      if (done || Math.abs(ds) > row.gap * 0.45) continue;
      const u = s + ds;
      if (u < row.s0 - 3 || u > row.s1 + 3) continue;
      const cands: number[] = [];
      if (row.fixed) cands.push(row.e[0]);
      else {
        const st = strip(site, row, u, (q) => !site.wall(q.x, q.z, q.y, 0.6), 8);
        if (!st) continue;
        const first = Math.min(st[0] + jit, (st[0] + st[1]) / 2);
        for (let e = first; e <= st[1] + 0.01; e += 0.6) cands.push(e);
        // Hold the line of the row where the ground allows.
        if (lastE === lastE && Math.abs(lastE - first) < 3) cands.sort((a, b) => Math.abs(a - (lastE * 0.5 + first * 0.5)) - Math.abs(b - (lastE * 0.5 + first * 0.5)));
      }
      for (const e of cands) {
        const q = site.ground(row, u, e);
        if (!q) continue;
        const taken = (x: number, y: number, z: number) => Math.abs(y - q.y) < 5 && (x - q.x) ** 2 + (z - q.z) ** 2 < clear * clear;
        if (others.some((k) => taken(k.x, k.y, k.z))) { done = true; break; }
        if (out.trees.some((k) => taken(k.p.x, k.p.y, k.p.z))) continue;
        if (row.lamp && !site.unlit(q, row.lamp)) continue;
        let hh = h, cw = crown;
        if (row.fixed) q.y += row.lift ?? 0;
        else if (!site.fits(row, q, hh, Math.max(0.9, cw * wallK), keep)) {
          // Squeeze a narrower crown in before giving up the spot.
          cw = crown * 0.8; hh = h * 0.93;
          if (!site.fits(row, q, hh, Math.max(0.8, cw * wallK * 0.8), keep)) continue;
        }
        lastE = e; n++;
        const p = fit(id, q, hh, cw, pickV(id), rng);
        if (row.variant !== undefined) p.variant = row.variant;
        if (row.heading !== undefined) p.heading = row.heading;
        out.plants.push(p); out.trees.push({ p, s: u, e, side: row.side, h: hh, ...(row.beat !== undefined ? { beat: row.beat } : {}) });
        done = true; break;
      }
    }
  }
}

/** One run of segments in a bed. `tall` is the model's true height where it differs from the catalog. */
interface Layer { seg: SpeciesId; v: number | number[]; tall?: number; at: number; k: number }

const BEDS: Record<BedKind, Layer[]> = {
  tall: [{ seg: 'hedge-tall', v: [0, 1], at: 0.55, k: 1 }, { seg: 'hedge-tall', v: [0, 1], at: 1.4, k: 1.08 }],
  kerb: [{ seg: 'hero-hedge', v: 0, at: 0.5, k: 1 }, { seg: 'hero-bed', v: [0, 2], at: 1.7, k: 1.15 }],
  podium: [{ seg: 'hero-hedge', v: 0, at: 0.55, k: 1 }, { seg: 'hero-bed', v: [0, 2], at: 2.0, k: 1.15 }, { seg: 'bed-layered', v: 4, tall: 0.72, at: 3.6, k: 1.25 }],
};

function plantBed(site: Site, bed: Bed, near: Standing[], out: Planted, rng: Rng) {
  const { h: H, depth } = bed, keep = bed.keep ?? 0.9;
  const low = near.filter((k) => !k.tall && !k.custom && k.s > bed.s0 - 5 && k.s < bed.s1 + 5 && k.side === bed.side);
  // Follow the near edge of the ground.
  type St = { s: number; e: number; w: number };
  const runs: St[][] = [];
  let run: St[] = [];
  const flush = () => { if (run.length >= Math.max(2, bed.least ?? 3)) runs.push(run); run = []; };
  for (let s = bed.s0; s <= bed.s1; s += 2) {
    const st = strip(site, bed, s, (q) => site.fitsLow(bed, q, 0.35, keep), depth + 1);
    if (!st || st[1] - st[0] < 0.5) { flush(); continue; }
    const prev = run[run.length - 1];
    if (prev && Math.abs(prev.e - st[0]) > 2.5) flush();
    run.push({ s, e: st[0], w: Math.min(depth, st[1] - st[0] + 0.4) });
  }
  flush();
  for (const r of runs) {
    const sm = r.map((q, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)]; return { s: q.s, e: Math.max(q.e - 0.3, (a.e + 2 * q.e + b.e) / 4), w: Math.min(q.w, (a.w + q.w + b.w) / 3) }; });
    const at = (s: number) => { const u = clamp((s - sm[0].s) / 2, 0, sm.length - 1.001), i = Math.floor(u), t = u - i; return { e: sm[i].e + (sm[i + 1].e - sm[i].e) * t, w: sm[i].w + (sm[i + 1].w - sm[i].w) * t }; };
    const a0 = sm[0].s, a1 = sm[sm.length - 1].s;
    const edge = (s: number, e: number): [number, number] => { const p = site.at(s, bed.side, e); return [p.x, p.z]; };
    const ring = sm.map((q, i) => edge(i ? q.s : q.s - 0.5, Math.max(0, q.e - 0.5)));
    for (let i = sm.length - 1; i >= 0; i--) ring.push(edge(i < sm.length - 1 ? sm[i].s : sm[i].s + 0.5, sm[i].e + sm[i].w + 4));
    out.ground.push({ ring, y: site.at(a0, bed.side, 0).y });
    for (const k of low) if (k.s >= a0 - 1 && k.s <= a1 + 1) { const q = at(k.s); if (k.e > q.e - 1.5 && k.e < q.e + q.w + 1) out.gone.add(k.i); }
    BEDS[bed.kind].forEach((L, li) => {
      if (li > 0 && L.at > depth) return;
      const info = SPECIES[L.seg], tall = L.tall ?? info.height;
      const n = Math.max(1, Math.round((a1 - a0) / (info.length * clamp(H * L.k / tall, 0.8, 1.15)))), step = (a1 - a0) / n;
      for (let j = 0; j < n; j++) {
        const s = a0 + (j + 0.5) * step, c = at(s);
        const off = li ? L.at : Math.min(L.at, Math.max(0.4, c.w / 2));
        if (li > 0 && off > c.w + 0.2) continue;
        const q = site.ground(bed, s, c.e + off);
        if (!q) continue;
        const A = site.at(s - step / 2, bed.side, at(s - step / 2).e + off), B = site.at(s + step / 2, bed.side, at(s + step / 2).e + off);
        const len = Math.hypot(B.x - A.x, B.z - A.z), up = clamp((H * L.k * rng.range(0.96, 1.04)) / tall, 0.6, 1.75);
        // The front of a segment faces left of its run.
        const heading = headingAlong(B.x - A.x, B.z - A.z) + (bed.side > 0 ? Math.PI : 0);
        out.plants.push({ species: L.seg, x: q.x, y: q.y - 0.03, z: q.z, heading, scale: up, spread: clamp((len * 1.04) / (info.length * up), 0.6, 1.6), variant: Array.isArray(L.v) ? rng.pick(L.v) : L.v });
      }
    });
  }
}

export function plantStretch(site: Site, st: Stretch, near: Standing[]): Planted {
  const out: Planted = { plants: [], gone: new Set(), trees: [], ground: [] };
  st.rows.forEach((r, i) => plantRow(site, r, near, out, new Rng(`avenue:${st.id}:${i}`)));
  (st.beds ?? []).forEach((b, i) => plantBed(site, b, near, out, new Rng(`avenue:${st.id}:bed${i}`)));
  return out;
}
