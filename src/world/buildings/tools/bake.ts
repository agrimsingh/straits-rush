// Offline bake: node tooling. Usage:
//   npm run headless -- src/world/buildings/tools/bake.ts <processed-dir> <out-file> [places.json|-] [farfield.json]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DISTRICTS, SOURCES, packRing, unpackRing } from '../core/data';
import type { CityFile, PackedBuilding, PackedPart } from '../core/data';
import { bbox, cleanRing, distToRing, distToSeg, orient, pointInPoly, area, simplify } from '../core/geom';
import type { District, NameSource, Names, Vec2 } from '../core/types';

const NAMED: Record<string, string> = { white: '#f0f0f0', beige: '#e8dcc0', brown: '#8a5a40', grey: '#888888', gray: '#888888', teal: '#3f8080', black: '#202020', lightblue: '#a8c8e0', lightgrey: '#c0c0c0', lightgray: '#c0c0c0', cyan: '#60c0c8', red: '#b04030', blue: '#4060a0', green: '#508050', yellow: '#d8c060', orange: '#d08040', pink: '#e0a0a8', cream: '#eee4c8', silver: '#b8bcc0', darkgrey: '#555555', darkgray: '#555555', tan: '#c8a888', gold: '#c0a050', maroon: '#702828', navy: '#283860', darkgreen: '#305030', darkblue: '#304080', ivory: '#f4f0e0', wheat: '#e8d8b0' };
const col = (c?: string | null) => { if (!c) return 0 as const; c = c.trim().toLowerCase(); return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(c) ? c : NAMED[c] ?? 0; };

function district(x: number, z: number): District {
  if (z > 1150) return 'other';
  if (x > 950 && z > -450) return 'gardens';
  if (z < -1550) return x > -300 ? 'bugis' : 'other';
  if (x > 200) return z < 100 ? 'marina-bay' : 'cbd';
  if (x > -60) return z < -620 ? 'civic' : z < 60 && x > 60 ? 'marina-bay' : 'cbd';
  if (x < -1500) return 'outram';
  // Singapore River runs from (-1300,-600) through (-650,-700) to (-250,-420)
  const rz = x < -650 ? -700 : -700 + (x + 650) * 0.7;
  if (Math.abs(z - rz) < (x > -600 ? 260 : 200) && x < -250) return 'river';
  if (z < rz) return x > -800 ? 'civic' : 'other';
  // CBD lies east of Amoy/Telok Ayer and Robinson Rd
  if (x > -480 - Math.max(0, z - 300) * 0.9 || (z > 0 && z < 100 && x > -600)) return 'cbd';
  return z > 420 ? 'tanjong-pagar' : 'chinatown';
}

class Grid<T> {
  m = new Map<number, T[]>();
  constructor(public s = 64) {}
  k(i: number, j: number) { return (i + 2000) * 5000 + j + 2000; }
  add(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let i = Math.floor(x0 / this.s); i <= Math.floor(x1 / this.s); i++) for (let j = Math.floor(z0 / this.s); j <= Math.floor(z1 / this.s); j++) {
      const k = this.k(i, j); const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  at(x: number, z: number): T[] { return this.m.get(this.k(Math.floor(x / this.s), Math.floor(z / this.s))) ?? []; }
  near(x: number, z: number, r: number): Set<T> {
    const o = new Set<T>();
    for (let i = Math.floor((x - r) / this.s); i <= Math.floor((x + r) / this.s); i++) for (let j = Math.floor((z - r) / this.s); j <= Math.floor((z + r) / this.s); j++) for (const v of this.m.get(this.k(i, j)) ?? []) o.add(v);
    return o;
  }
}

interface Seg { a: Vec2; b: Vec2; cls: number; hw: number; name: string | null }
export default function bake([inDir, outFile, placesFile, farFile]: string[]) {
const rd = (f: string) => JSON.parse(readFileSync(join(inDir, f), 'utf8'));
const src = rd('buildings.json');
// Fill in curated names, years and heights for single-building tower sites.
const v1 = src.release !== 'v0';
if (existsSync(join(inDir, 'landmarks.json'))) {
  const byId = new Map<string, any>(src.items.map((b: any) => [b.id, b]));
  const walk = (l: any) => {
    for (const s of l.subsites ?? []) walk(s);
    if (l.kind !== 'tower' || l.status !== 'built' || l.buildings?.length !== 1 || l.subsites?.length) return;
    const b = byId.get(l.buildings[0]); if (!b) return;
    if (v1) { b.name = b.name ?? l.name; return; }
    b.year = l.year ?? b.year; b.name = b.name ?? l.name; b.levels = b.levels ?? l.dimensions?.storeys;
    const H = l.dimensions?.height;
    if (H && l.dimensionSources?.height === 'published' && Math.abs(H - b.height) / H > 0.08 && b.height > H * 0.5) {
      const k = H / b.height;
      for (const p of b.parts) if (p.height > b.height * 0.6) p.height *= k;
      b.height = H;
    }
  };
  for (const l of rd('landmarks.json').items) walk(l);
}

const segs = new Grid<Seg>(64);
const addLine = (pts: Vec2[], cls: number, hw: number, name: string | null) => {
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; segs.add(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), { a, b, cls, hw, name }); }
};
for (const e of rd('roads.json').edges) {
  if (e.tunnel || e.class.startsWith('motorway') || (e.layer ?? 0) !== 0) continue;
  const cls = e.class === 'service' ? (e.name ? 3 : 1) : /primary|secondary|tertiary|trunk/.test(e.class) ? 4 : 3;
  addLine(e.points, cls, (e.width ?? 6) / 2, e.name ?? null);
}
if (existsSync(join(inDir, 'walks.json'))) for (const e of rd('walks.json').edges) {
  if (e.tunnel || e.bridge || (e.layer ?? 0) !== 0 || e.passage || e.subtype) continue;
  if (e.class === 'pedestrian') addLine(e.points, 3, 3, e.name ?? null);
  else if (e.class === 'footway' && !e.covered) addLine(e.points, 2, 1, e.name ?? null);
}
for (const w of rd('water.json').items) if ((w.kind === 'river' || w.kind === 'reservoir') && w.areaM2 > 50000) addLine([...w.footprint, w.footprint[0]], 5, 0, null);

interface PB { id: string; own: string; poly: Vec2[]; holes: Vec2[][]; y0: number; y1: number; raw: any; bb: number[] }
const pg = new Grid<PB>(64);
const all: { raw: any; parts: PB[] }[] = [];
for (const b of src.items) {
  // OSM layer -1 on a tall mapped building only orders drawing; keep real above-ground masses
  if (b.hidden || ((b.layer ?? 0) < 0 && (b.height < 10 || b.heightSource === 'estimated'))) continue;
  const parts: PB[] = [];
  for (const p of b.parts) {
    if (!p.footprint || p.footprint.length < 3) continue;
    const poly = unpackRing(packRing(orient(cleanRing((p.height ?? 0) > 20 && p.footprint.length > 12 ? simplify(p.footprint, 0.5) : p.footprint, 0.25))));
    const A = area(poly); if (A < 3) continue;
    const holes = (p.holes ?? []).filter((h: Vec2[]) => h.length >= 3 && area(h) > 6).map((h: Vec2[]) => unpackRing(packRing(orient(cleanRing(h, 0.3), true))));
    let y1 = p.height ?? b.height, y0 = Math.max(0, p.minHeight ?? 0);
    const lv = p.levels ?? (b.parts.length === 1 ? b.levels : null);
    // repair implausible heights
    if (b.construction && !b.underConstruction) b.construction = null;
    // storey counts outrank heights stamped over whole districts
    if (b.parts.length === 1 && !y0 && lv >= 1 && lv <= 6 && b.kit === 'shophouse' && !String(b.heightRef ?? '').includes('publish')) {
      const per = y1 / lv; if (per < 4.2 || per > 5.6) y1 = lv * 4.0 + 1.8;
    }
    // MRT entrances stay as stand-ins until transit replaces them; keep them low and off the road
    const station = !b.underConstruction && (b.typology === 'station' || b.type === 'train_station') && A < 800;
    if (station && (b.zoning === 'ROAD' || y0 > 0)) continue;
    if (station) y1 = Math.min(y1, 6);
    if ((b.type === 'kiosk' || b.type === 'toilets' || (b.typology === 'utility' && b.kit === 'utility' && A < 300)) && (b.heightEstimated || b.type === 'kiosk') && !y0) y1 = Math.min(y1, 4.5);
    if (!v1 && lv && lv >= 1 && y1 < lv * 2.4 && !y0 && b.type !== 'roof') y1 = lv * 3.6;
    if (y1 < 3.2 && A > 60 && !(v1 && y1 > 2.4) && b.type !== 'roof' && !b.underConstruction && !y0) y1 = b.year && b.year < 1950 ? 8 : 4;
    if (b.type === 'roof' && y0 === 0) y1 = Math.max(y1, 3);
    if (y1 - y0 < 0.5) continue;
    const pb: PB = { id: p.id, own: b.id, poly, holes, y0, y1, raw: p, bb: bbox(poly) };
    // small structures mapped on top of a carriageway
    if (A < 500 && (b.kit === 'utility' || b.type === 'roof') && !y0 && !b.underConstruction) {
      const c = p.footprint.reduce((m: Vec2, q: Vec2) => [m[0] + q[0] / p.footprint.length, m[1] + q[1] / p.footprint.length], [0, 0]);
      if ([...segs.near(c[0], c[1], 10)].some((s) => s.cls >= 3 && s.hw > 3 && distToSeg(c[0], c[1], s.a[0], s.a[1], s.b[0], s.b[1]) < s.hw)) continue;
    }
    parts.push(pb);
    if (b.type !== 'roof') pg.add(pb.bb[0], pb.bb[1], pb.bb[2], pb.bb[3], pb);
  }
  if (parts.length) all.push({ raw: b, parts });
}

const strs = ['']; const sidx = new Map<string, number>();
const S = (s?: string | null) => { if (!s) return 0; let i = sidx.get(s); if (!i) { i = strs.length; strs.push(s); sidx.set(s, i); } return i; };

const hitPart = (x: number, z: number, self: PB) => pg.at(x, z).filter((o) => o !== self && x >= o.bb[0] && x <= o.bb[2] && z >= o.bb[1] && z <= o.bb[3] && pointInPoly(x, z, o.poly, o.holes));

function edgeCtx(p: PB): number[] {
  const out: number[] = [], n = p.poly.length;
  for (let i = 0; i < n; i++) {
    const a = p.poly[i], b = p.poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    let abut = Infinity;
    for (const t of l > 6 ? [0.25, 0.5, 0.75] : [0.5]) {
      const x = a[0] + (b[0] - a[0]) * t + nx * 0.8, z = a[1] + (b[1] - a[1]) * t + nz * 0.8;
      let top = 0; for (const o of hitPart(x, z, p)) if (o.y0 <= p.y0 + 1 && o.y1 > p.y0) top = Math.max(top, o.y1);
      abut = Math.min(abut, top);
    }
    let road = 99, cls = 0, name: string | null = null;
    if (p.y0 < 2 && abut < 2) {
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      let best = Infinity;
      for (const s of segs.near(mx, mz, 60)) {
        // closest point
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((mx - s.a[0]) * dx + (mz - s.a[1]) * dz) / L));
        const cx = s.a[0] + dx * t - mx, cz = s.a[1] + dz * t - mz, d = Math.hypot(cx, cz), out2 = cx * nx + cz * nz;
        if (out2 < -0.5 || out2 < d * 0.6) continue;
        const par = Math.abs((dx * nx + dz * nz) / Math.sqrt(L));
        if (par > 0.7) continue;
        const de = Math.max(0, d - s.hw); if (de > 60) continue;
        const score = de + [0, 10, 6, 0, -6, 4][s.cls];
        if (score >= best) continue;
        let blocked = false;
        for (let k = 3; k < d - 1 && !blocked; k += 4) if (hitPart(mx + (cx / d) * k, mz + (cz / d) * k, p).some((o) => o.y0 < 2)) blocked = true;
        if (blocked) continue;
        best = score; road = Math.round(de); cls = s.cls; name = s.name;
      }
    }
    out.push(Math.round(abut === Infinity ? 0 : abut), road, cls, S(name));
  }
  return out;
}

// places
interface RawPlace { x: number; z: number; name: string; names?: Names; cat?: string; category?: string; level?: number | string | null; src?: string; source?: string; kind?: string; buildingId?: string | null; cuisine?: string | null; brand?: string | null }
const placesFor = new Map<string, PackedBuilding['pl']>();
let matched = 0;
if (placesFile && placesFile !== '-' && existsSync(placesFile)) {
  const pj = JSON.parse(readFileSync(placesFile, 'utf8'));
  const list: RawPlace[] = (Array.isArray(pj) ? pj : pj.items ?? pj.places ?? []).slice();
  const pri = (p: RawPlace) => (String(p.level) === '0' ? 0 : 2) + (String(p.source ?? p.src ?? 'osm').includes('overture') ? 1 : 0);
  list.sort((a, b) => pri(a) - pri(b));
  const known = new Set(all.map((a) => a.raw.id));
  for (const pl of list) {
    const lvl = pl.level == null ? 0 : parseFloat(String(pl.level));
    if (!pl.name || pl.kind === 'lobby' || (Number.isFinite(lvl) && lvl !== 0)) continue;
    let own = pl.buildingId && known.has(pl.buildingId) ? pl.buildingId : '', bd = 12;
    if (!own) for (const o of pg.near(pl.x, pl.z, 12)) {
      if (o.y0 > 2) continue;
      const d = pointInPoly(pl.x, pl.z, o.poly) ? 0 : distToRing(pl.x, pl.z, o.poly);
      if (d < bd) { bd = d; own = o.own; if (!d) break; }
    }
    if (!own) continue;
    const sname = String(pl.src ?? pl.source ?? 'osm').toLowerCase();
    const si = Math.max(1, SOURCES.findIndex((s: NameSource) => sname.includes(s)));
    const l = placesFor.get(own) ?? [];
    const key = pl.name.toLowerCase();
    if (l.some((q) => q[2].toLowerCase() === key && Math.hypot(q[0] / 10 - pl.x, q[1] / 10 - pl.z) < 80)) continue;
    if (l.length > 80) continue;
    const nm: Names = {}; for (const k of ['en', 'zh', 'ms', 'ta'] as const) if (pl.names?.[k] && pl.names[k] !== pl.name) nm[k] = pl.names[k]!.slice(0, 60);
    const rec: NonNullable<PackedBuilding['pl']>[number] = [Math.round(pl.x * 10), Math.round(pl.z * 10), pl.name.slice(0, 60), S(pl.cat ?? pl.category ?? 'shop'), si, Object.keys(nm).length ? nm : 0, (pl.kind === 'food' ? 1 : 0) | (pl.brand ? 2 : 0), pl.cuisine ? S(pl.cuisine) : 0];
    l.push(rec); placesFor.set(own, l); matched++;
  }
}

const app = (a: any) => { const r = [col(a?.colour), a?.material ?? 0, col(a?.roofColour), a?.roofMaterial ?? 0]; return r.some(Boolean) ? r : undefined; };

const out: PackedBuilding[] = [];
const r1 = (v: number) => Math.round(v * 10) / 10;
for (const { raw: b, parts } of all) {
  const m: PackedPart[] = parts.map((p) => {
    const q: PackedPart = { p: packRing(p.poly), y: [r1(p.y0), r1(p.y1)], e: edgeCtx(p) };
    if (p.id !== b.id || parts.length > 1) q.i = p.id;
    if (!p.y0 && b.frontEdges?.length) {
      const fp: Vec2[] = b.footprint, fe: number[] = [];
      for (const k of b.frontEdges) {
        const a = fp[k], c = fp[(k + 1) % fp.length]; if (!a || !c) continue;
        const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
        p.poly.forEach((s, i) => { const t = p.poly[(i + 1) % p.poly.length]; if (distToSeg(mx, mz, s[0], s[1], t[0], t[1]) < 0.6 && !fe.includes(i)) fe.push(i); });
      }
      if (fe.length) q.fe = fe;
    }
    if (p.holes.length) q.o = p.holes.map(packRing);
    if (p.raw.levels) q.l = Math.round(p.raw.levels);
    if (p.raw.roof?.shape && p.raw.roof.shape !== 'flat') { q.rs = p.raw.roof.shape; if (p.raw.roof.height) q.rh = r1(p.raw.roof.height); const rd2 = parseFloat(p.raw.roof.direction); if (Number.isFinite(rd2)) q.rd = rd2; const ro = p.raw.roof.orientation; if (ro === 'along' || ro === 'across') q.ra = ro === 'along' ? 1 : 0; }
    const a = app(p.raw.appearance); if (a && parts.length > 1) q.a = a;
    if (p.raw.name && p.raw.name !== b.name) q.n = p.raw.name;
    if (p.raw.kit && p.raw.kit !== b.kit) q.kit = p.raw.kit;
    return q;
  });
  const q: PackedBuilding = { i: b.id, c: [Math.round(b.centroid[0] * 10), Math.round(b.centroid[1] * 10)], m, h: r1(Math.max(...parts.map((p) => p.y1))), q: b.heightSource === 'estimated' || b.heightEstimated ? 2 : b.heightSource === 'osm-levels' ? 1 : 0, d: DISTRICTS.indexOf(district(b.centroid[0], b.centroid[1])), g: 4 };
  if (parts.length > 1) { q.p = packRing(orient(cleanRing(b.footprint, 0.5))); if (b.holes?.length) q.o = b.holes.map((h: Vec2[]) => packRing(orient(h, true))); }
  if (b.type && b.type !== 'yes') q.t = b.type;
  if (b.levels) q.l = Math.round(b.levels);
  if (b.name) q.n = b.name;
  if (b.names && Object.keys(b.names).length) q.ns = b.names;
  if (b.use) q.u = b.use; if (b.landuse) q.lu = b.landuse; if (b.site) q.s = b.site; if (typeof b.year === 'number') q.y = b.year;
  if (b.address) { if (b.address.houseNumber) q.no = String(b.address.houseNumber); const si = S(b.address.street); if (si) q.st = si; if (b.address.text) q.ad = b.address.text; }
  if ((b.underConstruction || b.type === 'construction') && !(b.construction?.progress >= 1)) q.k = 1;
  if (q.k && b.construction?.progress != null) q.pr = b.construction.progress;
  if (b.kit) q.kit = b.typology === 'industrial' && b.areaM2 > 400 ? 'concrete' : b.kit;
  if (b.typology) q.ty = b.typology;
  if (b.conserved) q.cv = 1;
  if (b.conservationArea) q.ca = S(b.conservationArea);
  if (b.era) q.er = S(b.era);
  if (b.fiveFootWay != null) q.ff = b.fiveFootWay ? 1 : 0;
  if (b.hdbBlock) q.no = String(b.hdbBlock);
  if (!q.l && b.storeys && !b.storeysEstimated) q.l = b.storeys;
  if (b.layer) q.ly = b.layer;
  const a = app(b.appearance); if (a) q.a = a;
  const pl = placesFor.get(b.id); if (pl) q.pl = pl;
  out.push(q);
}
const cv = src.coverage;
const file: CityFile = { v: 1, release: src.release, bounds: [cv.minX, cv.minZ, cv.maxX, cv.maxZ], strs, b: out };
if (farFile && existsSync(farFile)) file.far = JSON.parse(readFileSync(farFile, 'utf8'));
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(file));
console.log(`baked ${out.length} buildings, ${matched} places -> ${outFile}`);
}
