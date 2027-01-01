/** Base cartography: vector drawing and a rasterised tile pyramid for smooth panning. */
import type { Area, BaseLayer, Block, City } from './city';
import { bbox, clamp, overlaps, type Box, type Line } from './geom';
import type { Palette } from './palette';

export interface MapView { x: number; z: number; rotation: number; /** CSS px per metre. */ scale: number; w: number; h: number }

export function trace(p: Path2D, l: Line, close: boolean) {
  if (l.length < 4) return;
  p.moveTo(l[0], l[1]);
  for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]);
  if (close) p.closePath();
}
function areaPath(list: Area[]) { const p = new Path2D(); for (const a of list) for (const r of a.rings) trace(p, r, true); return p; }

const HEIGHTS = [16, 32, 60, 110, 170];
const bucket = (h: number) => { let i = 0; while (i < HEIGHTS.length && h > HEIGHTS[i]) i++; return i; };
/** Minimum stroke in CSS px per rank. */
const MIN_W = [0, 0.5, 0.9, 1.4, 1.9, 2.1, 2.4];

interface Chunk { b: Box; tiers: (Path2D | null)[]; tall: { b: Block; p: Path2D }[] }
interface Prepared { land: Path2D; water: Path2D | null; green: Path2D; roads: { rank: number; w: number; p: Path2D }[]; chunks: Chunk[]; coast: Path2D }

function prepare(L: BaseLayer, clip: Box): Prepared {
  const groups = new Map<number, { rank: number; w: number; p: Path2D }>();
  for (const r of L.roads) {
    const w = r.rank <= 1 ? 7 : Math.round(clamp(r.w, 5, 22) / 4) * 4, k = r.rank * 100 + w;
    let g = groups.get(k); if (!g) groups.set(k, (g = { rank: r.rank, w, p: new Path2D() }));
    trace(g.p, r.l, false);
  }
  const chunks = new Map<number, Chunk>(), S = 512;
  for (const b of L.blocks) {
    const k = Math.floor(b.b.x0 / S) * 1000 + Math.floor(b.b.z0 / S);
    let c = chunks.get(k); if (!c) chunks.set(k, (c = { b: bbox([]), tiers: HEIGHTS.concat(0).map(() => null), tall: [] }));
    bbox(b.rings[0], c.b);
    const t = bucket(b.h), p = (c.tiers[t] ??= new Path2D());
    for (const r of b.rings) trace(p, r, true);
    if (b.h >= 110) { const q = new Path2D(); trace(q, b.rings[0], true); c.tall.push({ b, p: q }); }
  }
  // Shoreline without the artificial edges along the coverage border.
  const coast = new Path2D();
  const edge = (ax: number, az: number, bx: number, bz: number) => ((Math.abs(ax - clip.x0) < 8 && Math.abs(bx - clip.x0) < 8) || (Math.abs(ax - clip.x1) < 8 && Math.abs(bx - clip.x1) < 8) || (Math.abs(az - clip.z0) < 8 && Math.abs(bz - clip.z0) < 8) || (Math.abs(az - clip.z1) < 8 && Math.abs(bz - clip.z1) < 8));
  for (const a of L.land) for (const r of a.rings) {
    let pen = false;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      if (edge(r[i], r[i + 1], r[j], r[j + 1])) { pen = false; continue; }
      if (!pen) { coast.moveTo(r[i], r[i + 1]); pen = true; }
      coast.lineTo(r[j], r[j + 1]);
    }
  }
  return { land: areaPath(L.land), water: L.water.length ? areaPath(L.water) : null, green: areaPath(L.green), roads: [...groups.values()].sort((a, b) => a.rank - b.rank), chunks: [...chunks.values()], coast };
}

function paint(g: CanvasRenderingContext2D, P: Prepared, pal: Palette, view: Box, scale: number, sites: Path2D | null, coarse: boolean) {
  const px = 1 / scale;
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = pal.water; g.fillRect(view.x0 - 50, view.z0 - 50, view.x1 - view.x0 + 100, view.z1 - view.z0 + 100);
  // Shallows.
  g.strokeStyle = pal.shore;
  const sh = clamp(90 * scale, 14, 60) * px;
  for (const f of [1, 0.62, 0.36, 0.18]) { g.lineWidth = sh * f; g.stroke(P.coast); }
  g.fillStyle = pal.land; g.fill(P.land, 'evenodd');
  if (P.water) { g.fillStyle = pal.water; g.fill(P.water, 'evenodd'); }
  g.strokeStyle = pal.coast; g.lineWidth = 1.3 * px; g.stroke(P.coast);

  g.fillStyle = pal.park; g.fill(P.green, 'evenodd');
  if (scale > 0.3 && !coarse) { g.strokeStyle = pal.parkEdge; g.lineWidth = 1 * px; g.stroke(P.green); }

  const near = { x0: view.x0 - 200, z0: view.z0 - 200, x1: view.x1 + 200, z1: view.z1 + 200 };
  const chunks = P.chunks.filter((c) => overlaps(c.b, near));
  // Cast shadows toward the south-east.
  if (scale > 0.2) {
    g.fillStyle = pal.shadow;
    for (const c of chunks) for (let t = 1; t < 6; t++) {
      const p = c.tiers[t]; if (!p) continue;
      const d = (4 + t * t * 2.6) * clamp(scale, 0.5, 1.4) / Math.max(scale, 0.5) * 0.8;
      g.translate(d, d); g.fill(p); g.translate(-d, -d);
    }
  }
  for (const c of chunks) for (let t = 0; t < 6; t++) {
    const p = c.tiers[t]; if (!p) continue;
    g.fillStyle = pal.blocks[t]; g.fill(p, 'evenodd');
  }
  if (scale > 0.45) { g.strokeStyle = pal.blockEdge; g.lineWidth = 0.8 * px; for (const c of chunks) for (const p of c.tiers) if (p) g.stroke(p); }
  if (sites) { g.fillStyle = pal.siteFill; g.globalAlpha = 0.75; g.fill(sites); g.globalAlpha = 1; }

  const k = clamp(scale / 0.5, 0.55, 1.2);
  const width = (r: { rank: number; w: number }) => Math.max(r.w, MIN_W[r.rank] * k * px);
  const roads = scale < 0.16 && !coarse ? P.roads.filter((r) => r.rank > 1) : P.roads;
  if (scale > 0.22 || coarse) {
    g.strokeStyle = pal.casing;
    for (const r of roads) { if (r.rank < 2 && scale < 0.6) continue; g.lineWidth = width(r) + 2.2 * px; g.stroke(r.p); }
  }
  for (const r of roads) { g.strokeStyle = pal.roads[r.rank] ?? pal.roads[1]; g.lineWidth = width(r); g.stroke(r.p); }

  // Lift tall towers slightly so the skyline reads from above.
  if (scale > 0.3) {
    const lift = 0.1;
    for (const c of chunks) for (const { b, p } of c.tall) {
      if (!overlaps(b.b, near)) continue;
      const t = bucket(b.h), d = Math.min(b.h, 300) * lift;
      g.fillStyle = pal.blockSide[t];
      g.beginPath();
      const r = b.rings[0];
      for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; g.moveTo(r[i], r[i + 1]); g.lineTo(r[j], r[j + 1]); g.lineTo(r[j] - d * 0.5, r[j + 1] - d); g.lineTo(r[i] - d * 0.5, r[i + 1] - d); g.closePath(); }
      g.fill('nonzero');
      g.translate(-d * 0.5, -d);
      g.fillStyle = pal.blocks[5]; g.fill(p);
      g.strokeStyle = pal.siteFill; g.lineWidth = 0.7 * px; g.globalAlpha = 0.5; g.stroke(p); g.globalAlpha = 1;
      g.translate(d * 0.5, d);
    }
  }
}

const TILE = 256; // css px
const S0 = 1 / 16; // scale at level 0
const MAX_TILES = 220;

export class BaseMap {
  private ver = -1;
  private prep!: Prepared; private ctxPrep: Prepared | null = null; private sites: Path2D | null = null;
  private tiles = new Map<string, HTMLCanvasElement>();
  private pool: HTMLCanvasElement[] = [];
  dpr = 1;
  /** Tiles left unpainted by the last draw. */
  missing = 0;

  constructor(readonly city: City, public pal: Palette) {}

  setPalette(p: Palette) { this.pal = p; this.clear(); }
  private clear() { for (const t of this.tiles.values()) this.recycle(t); this.tiles.clear(); }
  private recycle(c: HTMLCanvasElement) { if (this.pool.length < 24) this.pool.push(c); else c.width = c.height = 0; }
  private sync() {
    const v = this.stamp();
    if (v === this.ver) return;
    this.ver = v; this.clear();
    const c = this.city;
    this.prep = prepare(c.base, c.context ? c.bounds : c.outer);
    this.ctxPrep = c.context ? prepare(c.context, c.outer) : null;
    const feet = c.landmarks.filter((l) => l.foot && (l.kind === 'landmark' && !c.base.blocks.some((b) => overlaps(b.b, l.foot!.b) && b.h > 20))).map((l) => l.foot!);
    this.sites = feet.length ? areaPath(feet) : null;
  }
  private lastBase: unknown; private lastLm: unknown; private n = 0;
  private stamp() { if (this.lastBase !== this.city.base || this.lastLm !== this.city.landmarks) { this.lastBase = this.city.base; this.lastLm = this.city.landmarks; this.n++; } return this.n; }

  /** Paint vectors into a context whose transform maps metres to pixels. */
  paint(g: CanvasRenderingContext2D, view: Box, scale: number) {
    this.sync();
    const B = this.city.bounds, pal = this.pal;
       const inside = view.x0 >= B.x0 && view.z0 >= B.z0 && view.x1 <= B.x1 && view.z1 <= B.z1;
    if (!inside) {
      paint(g, this.ctxPrep ?? this.prep, pal, view, scale, null, true);
      // North of the sketch everything is land.
      const O = this.city.outer;
      g.fillStyle = pal.land;
      if (view.z0 < O.z0) g.fillRect(view.x0 - 50, view.z0 - 50, view.x1 - view.x0 + 100, O.z0 - view.z0 + 60);
      g.fillStyle = pal.fade; g.fillRect(view.x0 - 50, view.z0 - 50, view.x1 - view.x0 + 100, view.z1 - view.z0 + 100);
      if (!overlaps(view, B)) return;
      g.save(); g.beginPath(); g.rect(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0); g.clip();
    }
    paint(g, this.prep, pal, view, scale, this.sites, !this.ctxPrep);
    if (!inside) g.restore();
    // Soften the border of the mapped area.
    const f = 260, solid = `rgba(${pal.fadeSolid},0.5)`, none = `rgba(${pal.fadeSolid},0)`;
    if (view.x0 < B.x0 + f || view.z0 < B.z0 + f || view.x1 > B.x1 - f || view.z1 > B.z1 - f) {
      for (const [x0, z0, x1, z1, rx, rz, rw, rh] of [[B.x0, 0, B.x0 + f, 0, B.x0, B.z0, f, B.z1 - B.z0], [B.x1, 0, B.x1 - f, 0, B.x1 - f, B.z0, f, B.z1 - B.z0], [0, B.z0, 0, B.z0 + f, B.x0, B.z0, B.x1 - B.x0, f], [0, B.z1, 0, B.z1 - f, B.x0, B.z1 - f, B.x1 - B.x0, f]]) {
        const gr = g.createLinearGradient(x0, z0, x1, z1); gr.addColorStop(0, solid); gr.addColorStop(1, none);
        g.fillStyle = gr; g.fillRect(rx, rz, rw, rh);
      }
    }
  }

  private tile(z: number, i: number, j: number, make: boolean): HTMLCanvasElement | undefined {
    const key = `${z}/${i}/${j}`;
    let c = this.tiles.get(key);
    if (c) { this.tiles.delete(key); this.tiles.set(key, c); return c; }
    if (!make) return undefined;
    const n = Math.round(TILE * this.dpr);
    c = this.pool.pop() ?? document.createElement('canvas');
    if (c.width !== n) c.width = c.height = n;
    const g = c.getContext('2d', { alpha: false })!;
    const s = S0 * 2 ** z, m = TILE / s, k = n / m;
    g.setTransform(k, 0, 0, k, -i * n, -j * n);
    this.paint(g, { x0: i * m, z0: j * m, x1: (i + 1) * m, z1: (j + 1) * m }, s);
    this.tiles.set(key, c);
    if (this.tiles.size > MAX_TILES) for (const [kk, cc] of this.tiles) { if (kk.startsWith('2/')) continue; this.tiles.delete(kk); this.recycle(cc); break; }
    return c;
  }

  /**
   * Draw the base for `v`. `g`'s current transform is expected to be device pixels × dpr-free; pass dpr.
   * `budget` caps milliseconds spent painting new tiles.
   */
  draw(g: CanvasRenderingContext2D, v: MapView, dpr = 1, budget = 12, ox = v.w / 2, oy = v.h / 2) {
    const d = clamp(Math.round(dpr * 2) / 2, 1, 2);
    if (d !== this.dpr) { this.dpr = d; this.clear(); }
    this.sync();
    const z = clamp(Math.ceil(Math.log2(v.scale / S0) - 0.3), 0, 7), s = S0 * 2 ** z, m = TILE / s;
    const cs = Math.cos(v.rotation), sn = Math.sin(v.rotation);
    // Visible world box.
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [qx, qy] of [[0, 0], [v.w, 0], [0, v.h], [v.w, v.h]]) {
      const dx = (qx - ox) / v.scale, dy = (qy - oy) / v.scale, wx = v.x + dx * cs + dy * sn, wz = v.z - dx * sn + dy * cs;
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = this.pal.water; g.fillRect(0, 0, v.w, v.h);
    const K = v.scale * dpr;
    g.setTransform(K * cs, K * sn, -K * sn, K * cs, ox * dpr - K * (v.x * cs - v.z * sn), oy * dpr - K * (v.x * sn + v.z * cs));
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
    const t0 = performance.now(); this.missing = 0;
    const seam = v.rotation ? 0.8 / v.scale : 0.5 / v.scale;
    // Centre-out so the important tiles arrive first.
    const list: [number, number, number][] = [];
    for (let i = Math.floor(x0 / m); i <= Math.floor(x1 / m); i++) for (let j = Math.floor(z0 / m); j <= Math.floor(z1 / m); j++) list.push([i, j, Math.hypot((i + 0.5) * m - v.x, (j + 0.5) * m - v.z)]);
    list.sort((a, b) => a[2] - b[2]);
    for (const [i, j] of list) {
      const c = this.tile(z, i, j, performance.now() - t0 < budget || budget === Infinity);
      if (c) { g.drawImage(c, i * m, j * m, m + seam, m + seam); continue; }
      this.missing++;
      for (let up = 1; up <= 4 && z - up >= 0; up++) {
        const f = 2 ** up, pi = Math.floor(i / f), pj = Math.floor(j / f), p = this.tile(z - up, pi, pj, false);
        if (!p) continue;
        const n = p.width / f;
        g.drawImage(p, (i - pi * f) * n, (j - pj * f) * n, n, n, i * m, j * m, m + seam, m + seam);
        break;
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Paint a few coarse tiles ahead of time. */
  warm(): boolean {
    this.sync();
    const z = 2, m = (TILE / S0) / 4, B = this.city.bounds;
    for (let i = Math.floor((B.x0 - 600) / m); i <= Math.floor((B.x1 + 600) / m); i++) for (let j = Math.floor((B.z0 - 400) / m); j <= Math.floor((B.z1 + 400) / m); j++)
      if (!this.tiles.has(`${z}/${i}/${j}`)) { if (this.dpr !== warmDpr()) { this.dpr = warmDpr(); this.clear(); } this.tile(z, i, j, true); return true; }
    return false;
  }
}
export const warmDpr = () => clamp(Math.round((globalThis.devicePixelRatio || 1) * 2) / 2, 1, 2);
