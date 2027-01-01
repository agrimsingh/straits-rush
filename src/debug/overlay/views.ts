/** 3D debug geometry, drawn over the finished frame so exposure and post effects leave it alone. */
import * as THREE from 'three';
import { TILE_SIZE, tileId } from '../../core/geo';
import type { Vec3 } from '../../core/math';
import type { FrameInfo, RaceSession, WorldContext } from '../../core/world-types';
import type { GroundHit, TrackRuntime, WallHit, ZoneShape } from '../../sim/trackTypes';
import type { ViewId } from './flags';

const SURF: Record<string, number> = { asphalt: 0x35d07f, road: 0x35d07f, concrete: 0x7fd1c0, pavement: 0x9fb3ff, wood: 0xd9a066, metal: 0xc0c8d0, grass: 0xa6d13a, sand: 0xe8d27a, dirt: 0xc08050, water: 0x2f8fff, boost: 0xffb21e, glide: 0xd070ff, ice: 0xaaf4ff };
const color = new THREE.Color();
function surf(s: string, off = 0) {
  let c = SURF[s];
  if (c === undefined) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; color.setHSL(((h >>> 0) % 360) / 360, 0.7, 0.55); } else color.setHex(c);
  if (off > 0.5 && (s === 'asphalt' || s === 'concrete')) color.setHex(0xe0c040);
  return color;
}

/** Accumulates coloured triangles and lines. */
class Batch {
  tp: number[] = []; tc: number[] = []; lp: number[] = []; lc: number[] = [];
  tri(a: Vec3, b: Vec3, c: Vec3, col: THREE.Color) { for (const p of [a, b, c]) { this.tp.push(p.x, p.y, p.z); this.tc.push(col.r, col.g, col.b); } }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: THREE.Color) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  seg(a: Vec3, b: Vec3, col: THREE.Color) { this.lp.push(a.x, a.y, a.z, b.x, b.y, b.z); this.lc.push(col.r, col.g, col.b, col.r, col.g, col.b); }
  poly(pts: Vec3[], col: THREE.Color, close = false) { for (let i = 1; i < pts.length; i++) this.seg(pts[i - 1], pts[i], col); if (close && pts.length > 2) this.seg(pts[pts.length - 1], pts[0], col); }
  wall(a: Vec3, b: Vec3, h: number, col: THREE.Color, post = true) {
    const A = up(a, h), B = up(b, h);
    this.quad(a, b, B, A, col); this.seg(a, b, col); this.seg(A, B, col); if (post) this.seg(a, A, col);
  }
  prism(base: Vec3[], h: number, col: THREE.Color) {
    for (let i = 0; i < base.length; i++) this.wall(base[i], base[(i + 1) % base.length], h, col);
    for (let i = 2; i < base.length; i++) { this.tri(base[0], base[i - 1], base[i], col); }
  }
  build(opacity = 0.3, lineAlpha = 0.95): THREE.Group {
    const g = new THREE.Group();
    const geo = (p: number[], c: number[]) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return b; };
    if (this.tp.length) g.add(new THREE.Mesh(geo(this.tp, this.tc), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, depthTest: false })));
    if (this.lp.length) { const l = new THREE.LineSegments(geo(this.lp, this.lc), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: lineAlpha, depthTest: false })); l.renderOrder = 1; g.add(l); }
    return g;
  }
}
const up = (p: Vec3, h: number): Vec3 => ({ x: p.x, y: p.y + h, z: p.z });
const C = (hex: number) => new THREE.Color(hex);
const side = (p: Vec3, heading: number, d: number): Vec3 => ({ x: p.x - Math.cos(heading) * d, y: p.y, z: p.z + Math.sin(heading) * d });

function dispose(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((n: any) => { n.geometry?.dispose(); const m = n.material; if (m) { m.map?.dispose(); m.dispose(); } });
}

function routes(t: TrackRuntime) { return [{ id: undefined as string | undefined, a: 0, b: t.length }, ...(t.def.shortcuts ?? []).map((s) => ({ id: s.id as string | undefined, a: s.sStart, b: s.sEnd }))]; }

function surfaceOf(t: TrackRuntime, data: any): Batch {
  const B = new Batch(), tint = new THREE.Color();
  const grid = (rows: Vec3[][], cols: THREE.Color[], gaps: boolean[]) => {
    for (let i = 0; i + 1 < rows.length; i++) {
      if (gaps[i]) continue;
      const r0 = rows[i], r1 = rows[i + 1];
      for (let j = 0; j + 1 < r0.length; j++) {
        tint.copy(cols[i]).multiplyScalar((i + j) % 2 ? 0.75 : 1);
        B.quad(r0[j], r0[j + 1], r1[j + 1], r1[j], tint);
        B.seg(r0[j], r1[j], cols[i]);
      }
      B.seg(r0[r0.length - 1], r1[r1.length - 1], cols[i]);
      B.poly(r0, cols[i]);
    }
  };
  if (data?.paths) {
    for (const p of data.paths) {
      const stride = Math.max(1, Math.round(5 / (p.spacing || 2.5)));
      const rows: Vec3[][] = [], cols: THREE.Color[] = [], gaps: boolean[] = [];
      const n = p.samples.length;
      for (let i = 0; i <= n; i += stride) {
        const k = p.closed ? i % n : Math.min(i, n - 1), s = p.samples[k];
        const at = (d: number) => up({ x: s.pos.x + s.left.x * d, y: s.pos.y + s.left.y * d, z: s.pos.z + s.left.z * d }, 0.06);
        const w = s.halfWidth;
        rows.push([at(w + (s.shoulderL ?? 0)), at(w), at(w / 3), at(-w / 3), at(-w), at(-w - (s.shoulderR ?? 0))]);
        cols.push((s.mode && s.mode !== 'road' && s.mode !== 'water' ? C(s.mode === 'glide' ? 0xd070ff : 0xff70b0) : surf(s.surface).clone()));
        gaps.push(s.solid === false && s.mode === 'road');
        if (!p.closed && i < n - 1 && i + stride >= n) i = n - 1 - stride;
      }
      grid(rows, cols, gaps);
    }
    return B;
  }
  const cache = (p: Vec3) => ({ x: p.x, y: p.y + 0.06, z: p.z });
  for (const r of routes(t)) {
    const step = Math.max(4, (r.b - r.a) / 900), n = Math.max(1, Math.ceil((r.b - r.a) / step));
    const rows: Vec3[][] = [], cols: THREE.Color[] = [];
    for (let i = 0; i <= n; i++) {
      const s = r.a + ((r.b - r.a) * i) / n, m = t.sampleAt(s, r.id), w = m.halfWidth;
      rows.push([1, 0.5, 0, -0.5, -1].map((f) => cache(t.pointAt(s, f * w, r.id))));
      cols.push(surf(m.surface).clone());
    }
    grid(rows, cols, []);
  }
  return B;
}

function wallsOf(t: TrackRuntime, data: any): Batch {
  const B = new Batch(), red = C(0xff4a3d), ride = C(0x30e0ff), ghost = C(0x8a70c0);
  if (data?.walls) {
    for (const w of data.walls) {
      const col = w.rideable ? ride : w.invisible ? ghost : red, h = Math.min(Math.max(w.height || 1.2, 1), 3);
      for (let i = 1; i < w.points.length; i++) { if (w.invisible) B.seg(w.points[i - 1], w.points[i], col); else B.wall(w.points[i - 1], w.points[i], h, col, i % 4 === 1); }
    }
    return B;
  }
  for (const r of routes(t)) {
    const step = Math.max(4, (r.b - r.a) / 800);
    for (const sg of [1, -1]) {
      let prev: Vec3 | null = null;
      for (let s = r.a; s <= r.b + 0.01; s += step) {
        const m = t.sampleAt(Math.min(s, r.b), r.id), e = sg > 0 ? m.left : m.right;
        let hit: WallHit | null = null;
        const edge = (e?.halfWidth ?? m.halfWidth) + (e?.runoff ?? 0);
        for (const d of [0, 2, 5, 9]) { const p = t.pointAt(m.s, sg * (edge + d), r.id); hit = t.wallAt(up(p, 0.3), 2.5); if (hit) break; }
        const q = hit ? { ...hit.point } : null;
        if (q && prev && Math.hypot(q.x - prev.x, q.z - prev.z) < step * 2.5) B.wall(prev, q, 1.4, hit!.rideZone ? ride : red, false);
        prev = q;
      }
    }
  }
  return B;
}

function linesOf(t: TrackRuntime): Batch {
  const B = new Batch(), col = new THREE.Color();
  const all = t.racingLines.flatMap((l) => l.points.map((p) => p.speed ?? 0)).filter(Boolean);
  const lo = Math.min(...all), hi = Math.max(...all);
  t.racingLines.filter((l, i) => i === 0 || l.shortcut).slice(0, 8).forEach((l, li) => {
    const pts = l.points.map((p) => up(p, 0.35));
    if (t.loop && !l.shortcut && pts.length > 2) pts.push(pts[0]);
    for (let i = 1; i < pts.length; i++) {
      const v = l.points[i - 1].speed;
      if (v && hi > lo) col.setHSL(0.36 * ((v - lo) / (hi - lo)), 1, 0.5); else col.setHex(li ? 0x40c8ff : 0xff40d0);
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, w = (li ? 0.08 : 0.12) / L;
      B.quad({ x: a.x - dz * w, y: a.y, z: a.z + dx * w }, { x: a.x + dz * w, y: a.y, z: a.z - dx * w }, { x: b.x + dz * w, y: b.y, z: b.z - dx * w }, { x: b.x - dz * w, y: b.y, z: b.z + dx * w }, col);
      B.seg(a, b, col);
    }
  });
  return B;
}

function tag(text: string, p: Vec3, hex = '#ffffff', k = 1): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 128; c.height = 48;
  const g = c.getContext('2d')!; g.fillStyle = 'rgba(8,16,20,.75)'; g.fillRect(0, 0, 128, 48);
  g.font = '600 26px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = hex; g.fillText(text, 64, 25);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true }));
  s.scale.set(0.064 * k, 0.024 * k, 1); s.position.set(p.x, p.y, p.z);
  return s;
}

function checkpointsOf(t: TrackRuntime, data: any): THREE.Group {
  const B = new Batch(), tags: THREE.Sprite[] = [], start = C(0xffffff), gate = C(0xffc21e);
  const add = (i: number, p: Vec3, h: number, w: number, main: boolean) => {
    const a = side(p, h, w), b = side(p, h, -w), col = i === 0 ? start : gate;
    B.wall(a, b, 5, col); B.seg(b, up(b, 5), col);
    if (main && tags.length < 80) tags.push(tag(`CP${i}`, up(p, 6.5), i ? '#ffc21e' : '#fff'));
  };
  if (data?.checkpoints?.[0]?.gates) for (const c of data.checkpoints) c.gates.forEach((g: any, k: number) => add(c.index, g.pos, g.heading, g.halfWidth, k === 0));
  else t.checkpoints.forEach((c, i) => add(c.index ?? i, c.pos, c.heading, c.halfWidth, true));
  const g = B.build(0.06); for (const s of tags) g.add(s);
  return g;
}

function zoneOf(B: Batch, t: TrackRuntime, z: ZoneShape | undefined, h: number, col: THREE.Color) {
  if (!z) return;
  const P = (p: Vec3) => ({ x: p.x, y: p.y, z: p.z });
  if (z.box) {
    const { center: c, half, heading = 0 } = z.box, f = (a: number, b: number) => { const q = side(c, heading, a); return { x: q.x - Math.sin(heading) * b, y: c.y - half.y, z: q.z - Math.cos(heading) * b }; };
    B.prism([f(half.x, half.z), f(-half.x, half.z), f(-half.x, -half.z), f(half.x, -half.z)], half.y * 2, col);
  } else if (z.polygon?.length) {
    const [x0, z0] = z.polygon[0], y = z.minY ?? (t.groundAt({ x: x0, y: 500, z: z0 })?.y ?? 0);
    const base = z.polygon.map(([x, zz]) => ({ x, y, z: zz }));
    const hh = z.maxY !== undefined ? Math.min(z.maxY - y, 30) : h;
    for (let i = 0; i < base.length; i++) B.wall(base[i], base[(i + 1) % base.length], hh, col, i % 3 === 0);
  } else if (z.sStart !== undefined && z.sEnd !== undefined) {
    let len = z.sEnd - z.sStart; if (len < 0 && t.loop) len += t.length;
    const n = Math.max(1, Math.min(200, Math.ceil(len / 4))), L: Vec3[] = [], R: Vec3[] = [];
    for (let i = 0; i <= n; i++) {
      const s = z.sStart + (len * i) / n, route = z.route && z.route !== t.def.main.id && z.route !== 'main' ? z.route : undefined;
      const m = t.sampleAt(s, route);
      L.push(up(P(t.pointAt(s, z.lateralMax ?? m.halfWidth, route)), 0.1)); R.push(up(P(t.pointAt(s, z.lateralMin ?? -m.halfWidth, route)), 0.1));
    }
    for (let i = 0; i < n; i++) { B.quad(L[i], R[i], R[i + 1], L[i + 1], col); B.wall(L[i], L[i + 1], h, col, i % 5 === 0); B.wall(R[i], R[i + 1], h, col, i % 5 === 0); }
    B.wall(L[0], R[0], h, col); B.wall(L[n], R[n], h, col);
  }
}

function zonesOf(t: TrackRuntime, data: any): Batch {
  const B = new Batch(), d = t.def;
  const each = (list: { shape: ZoneShape }[] | undefined, hex: number, h: number) => { const c = C(hex); for (const z of list ?? []) try { zoneOf(B, t, z.shape, h, c); } catch { /* skip malformed */ } };
  each(d.boostPads, 0xff9a1e, 0.8); each(d.ramps, 0x3d8bff, 2); each(d.hazards, 0xff2a2a, 2.5); each(d.water, 0x1e6bff, 0.5);
  each(d.glideZones, 0xc060ff, 6); each(d.wallRides, 0x30e0ff, 4);
  for (const hz of d.hazards ?? []) if (hz.path) B.poly(hz.path, C(0xff7070), true);
  for (const r of d.rails ?? []) B.poly(r.points, C(0xff50e0));
  for (const m of data?.markers ?? []) if (m.pos && m.radius) {
    const base: Vec3[] = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; base.push({ x: m.pos.x + Math.cos(a) * m.radius, y: m.pos.y, z: m.pos.z + Math.sin(a) * m.radius }); }
    B.prism(base, 3, C(0xffffff));
  }
  return B;
}

/** Samples the live collision queries around the focus, a few rows per frame. */
class Probe {
  private static N = 72; private static STEP = 1.5;
  private cx = NaN; private cz = NaN; private row = Probe.N; private cells: (GroundHit | null)[] = [];
  private batch = new Batch();
  obj: THREE.Group | null = null;
  constructor(private t: TrackRuntime, private kind: 'ground' | 'walls', private host: THREE.Object3D) {}
  private y = 0;
  step(f: Vec3, budget: number) {
    const N = Probe.N, S = Probe.STEP, size = N * S;
    if (this.row >= N && !(Math.hypot(f.x - this.cx, f.z - this.cz) < size * 0.2 && Math.abs(f.y - this.y) < 6)) {
      this.cx = Math.round(f.x / S) * S; this.cz = Math.round(f.z / S) * S; this.y = f.y; this.row = 0; this.cells = []; this.batch = new Batch();
    }
    const end = performance.now() + budget;
    const red = C(0xff4a3d), tmp = { x: 0, y: 0, z: 0 }, seen = new Set<number>();
    while (this.row < N && performance.now() < end) {
      const j = this.row++;
      for (let i = 0; i < N; i++) {
        tmp.x = this.cx + (i - N / 2) * S; tmp.z = this.cz + (j - N / 2) * S; tmp.y = this.y + 0.5;
        if (this.kind === 'ground') {
          const h = this.t.groundAt(tmp, 3);
          this.cells.push(h ? { ...h } : null);
          const k = j * N + i, a = this.cells[k - N - 1], b = this.cells[k - N], c = this.cells[k], d = this.cells[k - 1];
          if (i && j && a && b && c && d && Math.max(a.y, b.y, c.y, d.y) - Math.min(a.y, b.y, c.y, d.y) < 2.2) {
            const P = (hh: GroundHit, dx: number, dz: number) => ({ x: tmp.x + dx, y: hh.y + 0.08, z: tmp.z + dz });
            const col = surf(c.surface, c.offroad), A = P(a, -S, -S), Bb = P(b, 0, -S), Cc = P(c, 0, 0), D = P(d, -S, 0);
            this.batch.quad(A, Bb, Cc, D, col); this.batch.seg(D, Cc, col); this.batch.seg(Bb, Cc, col);
          }
        } else {
          const g = this.t.groundAt(tmp, 3); if (g) tmp.y = g.y + 0.3;
          const hits = this.t.wallsAt ? this.t.wallsAt(tmp, S * 0.8) : [this.t.wallAt(tmp, S * 0.8)];
          for (const w of hits) {
            // Probes deep inside solids all report the same far face.
            if (!w || Math.hypot(w.point.x - tmp.x, w.point.z - tmp.z) > S * 1.6) continue;
            const key = Math.round(w.point.x * 1.2) * 100000 + Math.round(w.point.z * 1.2);
            if (seen.has(key)) continue; seen.add(key);
            const L = Math.hypot(w.normal.x, w.normal.z) || 1, tx = (-w.normal.z / L) * S * 0.6, tz = (w.normal.x / L) * S * 0.6, y = tmp.y - 0.3;
            this.batch.wall({ x: w.point.x - tx, y, z: w.point.z - tz }, { x: w.point.x + tx, y, z: w.point.z + tz }, 1.8, red, false);
          }
        }
      }
      if (this.row === N) { if (this.obj) dispose(this.obj); this.obj = this.batch.build(this.kind === 'ground' ? 0.14 : 0.2, 0.55); this.host.add(this.obj); }
    }
    return this.row < N;
  }
  clear() { if (this.obj) dispose(this.obj); this.obj = null; }
}

function ringGeo(): THREE.BufferGeometry {
  const B = new Batch(), w = C(0xffffff), lo: Vec3[] = [], hi: Vec3[] = [];
  for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2; lo.push({ x: Math.cos(a), y: 0.05, z: Math.sin(a) }); hi.push(up(lo[i], 1)); if (i % 7 === 0) B.seg(lo[i], hi[i], w); }
  B.poly(lo, w); B.poly(hi, w);
  const o = { x: 0, y: 0.6, z: 0 }, n = { x: 0, y: 0.6, z: -2 };
  B.seg(o, n, w); B.seg(n, { x: 0.3, y: 0.6, z: -1.5 }, w); B.seg(n, { x: -0.3, y: 0.6, z: -1.5 }, w);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(B.lp, 3));
}

export class DebugViews {
  readonly scene = new THREE.Scene();
  private on = new Set<ViewId>();
  private built = new Map<ViewId, THREE.Object3D>();
  private probes = new Map<ViewId, Probe>();
  errors: string[] = [];
  private race: RaceSession | null = null;
  private ring: THREE.BufferGeometry | null = null;
  private bodies: THREE.LineSegments[] = [];
  private wire = new Map<any, boolean>();
  private cellKey = ''; private slow = 0;

  constructor(private ctx: WorldContext) {}

  get active() { return this.on.size > 0; }
  has(v: ViewId) { return this.on.has(v); }
  set(v: ViewId, on: boolean) {
    if (this.on.has(v) === on) return;
    if (on) { this.on.add(v); this.race = this.ctx.race; this.make(v); } else { this.on.delete(v); this.drop(v); }
  }
  private drop(v: ViewId) {
    const o = this.built.get(v);
    if (v === 'colliders' && o) { o.removeFromParent(); this.bodies.forEach((b) => (b.material as THREE.Material).dispose()); this.ring?.dispose(); this.ring = null; this.bodies = []; }
    else if (o) dispose(o);
    this.built.delete(v);
    this.probes.get(v)?.clear(); this.probes.delete(v);
    if (v === 'wireframe') { for (const [m, w] of this.wire) m.wireframe = w; this.wire.clear(); }
    if (v === 'tiles') this.cellKey = '';
  }
  private add(v: ViewId, o: THREE.Object3D) { o.name = `debug:${v}`; this.built.set(v, o); this.scene.add(o); }

  private make(v: ViewId) {
    try {
      if (v === 'wireframe') { this.applyWire(); return; }
      if (v === 'tiles') { this.tiles(this.ctx.camera.position); return; }
      const r = this.ctx.race; if (!r) return;
      const t = r.track, data = (t as any).track?.data, open = t.def.layout === 'open';
      switch (v) {
        case 'collision': if (open) this.probes.set(v, new Probe(t, 'ground', this.scene)); else this.add(v, surfaceOf(t, data).build(0.16, 0.6)); break;
        case 'walls': if (open) this.probes.set(v, new Probe(t, 'walls', this.scene)); else this.add(v, wallsOf(t, data).build(0.22)); break;
        case 'line': if (!open) this.add(v, linesOf(t).build(0.75)); break;
        case 'checkpoints': if (!open) this.add(v, checkpointsOf(t, data)); break;
        case 'zones': this.add(v, zonesOf(t, data).build(0.18)); break;
        case 'colliders': this.ring = ringGeo(); this.add(v, new THREE.Group()); break;
      }
    } catch (e) { this.errors.push(`${v}: ${(e as Error)?.message ?? e}`); console.warn('[debug]', v, e); }
  }
  reset(r: RaceSession | null) {
    for (const v of this.on) if (v !== 'wireframe') this.drop(v);
    this.race = r;
    // Rebuilt on the first frame, once every system has started.
    this.pending = !!r;
    this.cellKey = '';
  }
  private pending = false;

  private applyWire() {
    this.ctx.scene.traverse((o: any) => {
      if (!o.isMesh || !o.material || /sky|cloud/i.test(o.name)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if ('wireframe' in m && !this.wire.has(m)) { this.wire.set(m, m.wireframe); m.wireframe = true; }
    });
  }

  private tiles(f: Vec3) {
    const fx = Math.floor(f.x / TILE_SIZE), fz = Math.floor(f.z / TILE_SIZE);
    const cells: Map<string, any> | undefined = (this.ctx.streamer as any).cells;
    let sig = `${fx},${fz}|`;
    if (cells instanceof Map) for (const c of cells.values()) sig += c.lod;
    if (sig === this.cellKey) return;
    this.drop('tiles'); this.cellKey = sig;
    const B = new Batch(), LODS = [0x40e080, 0x40b0ff, 0xa080ff, 0x909090].map(C), wait = C(0xffb21e), here = C(0xff40d0);
    const ground = (x: number, z: number) => { try { return this.ctx.world.groundHeight(x, z); } catch { return f.y; } };
    const box = (x0: number, z0: number, s: number, col: THREE.Color, inset = 0, lift = 0.5, post = 0) => {
      const a = x0 + inset, b = z0 + inset, c = x0 + s - inset, d = z0 + s - inset, out: Vec3[] = [];
      const N = 8;
      for (const [px, pz, qx, qz] of [[a, b, c, b], [c, b, c, d], [c, d, a, d], [a, d, a, b]]) for (let i = 0; i < N; i++) { const x = px + ((qx - px) * i) / N, z = pz + ((qz - pz) * i) / N; out.push({ x, y: ground(x, z) + lift, z }); }
      B.poly(out, col, true);
      if (post) for (let i = 0; i < 4 * N; i += N) B.seg(out[i], up(out[i], post), col);
    };
    const seen = new Map<string, number>();
    if (cells instanceof Map && cells.size) for (const c of cells.values()) {
      const b = c.tile?.bounds; if (!b) continue;
      const k = seen.get(c.tile.id) ?? 0; seen.set(c.tile.id, k + 1);
      if (Math.abs(b.minX - f.x) > 1500 || Math.abs(b.minZ - f.z) > 1500) continue;
      box(b.minX, b.minZ, b.maxX - b.minX, c.lod < 0 || c.lod !== c.want ? wait : LODS[Math.min(3, c.lod)], k * 3, 0.5 + k * 0.4, k ? 0 : 25);
    }
    else for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) box((fx + i) * TILE_SIZE, (fz + j) * TILE_SIZE, TILE_SIZE, LODS[1], 0, 0.5, 25);
    box(fx * TILE_SIZE, fz * TILE_SIZE, TILE_SIZE, here, 1.5, 1.2, 60);
    const g = B.build();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const x = (fx + i + 0.5) * TILE_SIZE, z = (fz + j + 0.5) * TILE_SIZE, s = tag(tileId(fx + i, fz + j), { x, y: ground(x, z) + 30, z }, '#fff', 1.2); g.add(s); }
    this.add('tiles', g);
  }

  frame(f: FrameInfo) {
    if (this.pending) { this.pending = false; for (const v of this.on) if (v !== 'wireframe' && v !== 'tiles') this.make(v); }
    const manual = (this.ctx.game as any).manual || this.ctx.params.manual;
    let first = true;
    for (const p of this.probes.values()) { if (first) first = !p.step(f.focus, manual && !p.obj ? 400 : p.obj ? 1.5 : 8); }
    this.slow -= 1;
    if (this.slow <= 0) { this.slow = 30; if (this.on.has('wireframe')) this.applyWire(); if (this.on.has('tiles')) this.tiles(f.focus); }
    const g = this.built.get('colliders'), r = this.ctx.race;
    if (g && this.ring && r && r === this.race) {
      let n = 0;
      const put = (p: Vec3, rad: number, h: number, yaw: number, hex: number) => {
        let b = this.bodies[n];
        if (!b) { b = this.bodies[n] = new THREE.LineSegments(this.ring!, new THREE.LineBasicMaterial({ depthTest: false, transparent: true })); g.add(b); }
        n++; b.visible = true; b.position.set(p.x, p.y, p.z); b.scale.set(rad, h, rad); b.rotation.y = yaw; (b.material as THREE.LineBasicMaterial).color.setHex(hex);
      };
      r.sim.karts.forEach((k, i) => { const p = r.pose(i); put(p.pos, k.radius || 1, 1.1, p.heading, k.airborne ? 0xff60e0 : i === r.focus ? 0xffd21e : 0x40e0ff); });
      for (const e of r.sim.entities) { if (!e.alive || !e.active || n > 160) continue; if (Math.abs(e.pos.x - f.focus.x) + Math.abs(e.pos.z - f.focus.z) > 160) continue; put(up(e.pos, -e.radius * 0.5), e.radius || 0.8, (e.radius || 0.8) * 1.5, e.heading || 0, 0xb0ff60); }
      const tr = this.ctx.game.traversal; if (tr) put(tr.focus, 0.28, 1.75, 0, 0xffffff);
      for (let i = n; i < this.bodies.length; i++) this.bodies[i].visible = false;
    }
  }

  render(camera: THREE.Camera) {
    if (!this.scene.children.length) return;
    const cp = this.built.get('checkpoints');
    if (cp) { camera.getWorldPosition(this.cam); for (const c of cp.children) if ((c as THREE.Sprite).isSprite) c.visible = c.position.distanceToSquared(this.cam) < 350 * 350; }
    this.ctx.renderer.render(this.scene, camera);
  }
  private cam = new THREE.Vector3();
  clear() { for (const v of [...this.on]) this.drop(v); this.on.clear(); }
}
