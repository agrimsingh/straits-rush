// Live dusk lighting for chinatown-sprint: every lit surface takes a cool sky fill and the light of
// the lamps, shopfronts and lanterns around it, evaluated per pixel under a fixed exposure.
import { Vector3 } from 'three';
import type { DataTexture } from 'three';
import type { LightStore } from '../../city/grid';
import { PROFILE } from '../../city/presets';
import { setSlot, sharedSlotData } from '../../shared';
import type { RenderContext } from '../../shared';
import { fieldGrade } from '../night-field/api';
import { DUSK_TRACK, duskLive } from './api';
import type { DuskRoute } from './api';
import { DUSK_SLOT, KARTS, KART_BOX, KART_SLOT, D_CELL, D_G0, D_HEAD, D_L0, D_LIGHTS, D_N, D_PER } from './glsl';

export const duskTune = {
  on: true,
  /** Peak light on the ground under a street lamp, before a shopfront and under lanterns. */
  street: 1.6, shop: 1.3, lantern: 0.9,
  /** Half-strength radii in metres. */
  pool: 8, spill: 6, glow: 4.5,
  /** Least spacing between street pools and between shop spills. */
  gap: 17, shopGap: 10,
  streetTint: [1.36, 0.97, 0.58], lanternTint: [1.5, 0.93, 0.58],
  dome: 2.2, domeCool: 0.4,
};

interface Src { x: number; y: number; z: number; range: number; r: number; g: number; b: number; gy: number; ax: number; az: number; dx: number; dz: number; ia: number; ib: number; one: number; h: number; w: number }
interface GameLike { race?: { focus: number; track: { def: { id: string } }; sim?: { karts: readonly { groundY?: number }[] }; pose(i: number): { pos: { x: number; y: number; z: number }; heading: number } } | null }

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Whether a source adds anything visible inside a cell, at the widest spread the shader uses. */
function reaches(s: Src, cx: number, cz: number) {
  const peak = lum(s.r, s.g, s.b);
  for (let j = 0; j <= 3; j++) for (let i = 0; i <= 3; i++) {
    const x = cx + (i * D_CELL) / 3, z = cz + (j * D_CELL) / 3;
    const q = ((x - s.x) ** 2 + (z - s.z) ** 2) / (s.range * s.range);
    if (q >= 1) continue;
    const rx = x - s.ax, rz = z - s.az;
    let a = ((rx * s.dx + rz * s.dz) * s.ia) / 1.3; const b = ((rz * s.dx - rx * s.dz) * s.ib) / 1.3;
    if (s.one && a < 0) a *= 4;
    const m = a * a + b * b;
    if ((peak * (1 - q) ** 2) / (1 + m * (1 + 0.6 * m)) > 0.012) return true;
  }
  return false;
}

export class DuskLive {
  private srcs: Src[] = [];
  private key = '';
  private gx = NaN; private gz = NaN; private since = 1e9;
  private cam = new Vector3(); private fwd = new Vector3();
  private order: { i: number; d: number }[] = [];
  private lent = false;
  private top = -1e4;
  count = 0;
  stats = { street: 0, shop: 0, lantern: 0, stretch: 0 };

  constructor(private data: Float32Array, private tex: DataTexture) {
    duskLive.live = true;
    if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__duskLive = { sys: this, tune: duskTune, state: duskLive, rebuild: () => { this.key = ''; this.since = 1e9; } };
  }

  private gather(route: DuskRoute, store: LightStore) {
    const T = duskTune, out: Src[] = [];
    const pts = route.paths.flatMap((p) => p.samples.filter((_, i) => i % 2 === 0));
    const near = (x: number, z: number) => {
      let best = pts[0]!, bd = 1e18;
      for (const q of pts) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = q; } }
      return { q: best, d: Math.sqrt(bd) };
    };
    const taken = new Map<number, Src[]>();
    const ck = (x: number, z: number) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
    const dup = (x: number, z: number, r: number, kind: number) => {
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (taken.get(ck(x, z) + i * 4096 + j)?.some((o) => o.w === kind && Math.hypot(o.ax - x, o.az - z) < r)) return true;
      return false;
    };
    const push = (s: Src) => { out.push(s); const k = ck(s.ax, s.az); const l = taken.get(k); if (l) l.push(s); else taken.set(k, [s]); };
    const tint = (c: readonly number[], t: readonly number[], mixTo: number, I: number) => {
      const l = lum(c[0]!, c[1]!, c[2]!) || 1, tl = lum(t[0]!, t[1]!, t[2]!);
      return [0, 1, 2].map((i) => ((c[i]! / l) * (1 - mixTo) + (t[i]! / tl) * mixTo) * I);
    };
    const hash = (x: number, z: number) => { const v = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233) * 43758.5453; return v - Math.floor(v); };
    this.stats = { street: 0, shop: 0, lantern: 0, stretch: 0 };
    const add = (x: number, y: number, z: number, c: readonly number[], kind: 'street' | 'shop' | 'lantern', k: number) => {
      const { q, d } = near(x, z);
      const h = y - q.y;
      if (d > 40 || h < 0.8 || h > 22) return false;
      const fx = -Math.sin(q.heading), fz = -Math.cos(q.heading);
      // Toward the carriageway, square to the route.
      let nx = q.x - x, nz = q.z - z; const al = nx * fx + nz * fz; nx -= fx * al; nz -= fz * al;
      const lat = Math.hypot(nx, nz); if (lat > 1e-3) { nx /= lat; nz /= lat; } else { nx = -fz; nz = fx; }
      const v = hash(x, z);
      let s: Src;
      if (kind === 'street') {
        const lean = Math.min(lat, Math.max(0, lat - q.half * 0.4) + 1.5);
        const ax = x + nx * lean, az = z + nz * lean;
        if (dup(ax, az, T.gap, 3)) return false;
        const [r, g, b] = tint(c, T.streetTint, 0.85, T.street * k * (0.85 + 0.3 * v));
        const L = T.pool * (0.9 + 0.2 * v), W = T.pool * 0.8;
        s = { x, y: q.y + Math.max(h, 6), z, range: L * 3 + lean, r: r!, g: g!, b: b!, gy: q.y, ax, az, dx: fx, dz: fz, ia: 1 / L, ib: 1 / W, one: 0, h: Math.max(h, 6), w: 3 };
      } else if (kind === 'shop' && lat > q.half * 0.6) {
        // Spill starts at the kerb side of the frontage so it reaches the road.
        const back = Math.max(0, lat - (q.half + 3));
        const ax = x + nx * back, az = z + nz * back;
        if (dup(ax, az, T.shopGap, 2)) return false;
        const hi = Math.max(c[0]!, c[1]!, c[2]!), sat = 1 - Math.min(c[0]!, c[1]!, c[2]!) / (hi || 1);
        const [r, g, b] = tint(c, T.streetTint, sat > 0.75 ? 0.4 : 0.8, T.shop * k * (0.6 + 0.7 * v));
        const L = T.spill * (0.8 + 0.4 * hash(z, x));
        s = { x: ax, y: q.y + Math.min(Math.max(h, 2.2), 3.5), z: az, range: L * 3, r: r!, g: g!, b: b!, gy: q.y, ax, az, dx: nx, dz: nz, ia: 1 / L, ib: 1 / 3.2, one: 1, h: 3.5, w: 2 };
      } else {
        if (dup(x, z, 11, 1)) return false;
        const [r, g, b] = tint(c, T.lanternTint, 0.8, T.lantern * k * (0.7 + 0.6 * v));
        s = { x, y, z, range: T.glow * 3.5, r: r!, g: g!, b: b!, gy: q.y, ax: x, az: z, dx: fx, dz: fz, ia: 1 / (T.glow * 0.8), ib: 1 / (T.glow * 1.3), one: 0, h: Math.max(h, 4), w: 1 };
      }
      push(s); this.stats[kind]++;
      return true;
    };

    // Authored lamps of the stretches first; the city's stand-ins beside them give way.
    const authored = [...duskLive.lamps].flatMap((l) => [...l]).sort((a, b) => b.k - a.k);
    const boxes = [...duskLive.lamps].filter((l) => l.length > 4).map((l) => {
      const xs = l.map((m) => m.p[0]), zs = l.map((m) => m.p[2]);
      return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const;
    });
    const inBox = (x: number, z: number) => boxes.some((b) => x > b[0] && z > b[1] && x < b[2] && z < b[3]);
    for (const l of authored) {
      const [x, y, z] = l.p, { q, d } = near(x, z), h = y - q.y;
      const red = l.c[0] > l.c[1] * 2.5;
      // Bakes often hang a street lamp's source below its head.
      let ok = false;
      if (!red && !l.dir && ((h > 5.5 && l.k >= 20) || (h > 4 && l.k >= 60 && l.r >= 18))) ok = add(x, y, z, l.c, 'street', 1);
      else if (l.k >= 4) {
        const over = !l.dir && h > 3.8 && d < q.half;
        ok = add(x, y, z, l.c, red || over ? 'lantern' : 'shop', Math.min(1.15, Math.max(0.6, Math.sqrt(l.k / 16))));
      }
      if (ok) this.stats.stretch++;
    }
    for (const f of route.fixtures) {
      if (inBox(f.p[0], f.p[2])) continue;
      const tall = f.p[1] - f.to[1] > 5;
      add(f.p[0], f.p[1], f.p[2], f.color, tall ? 'street' : 'shop', tall ? 1.25 : 1.1);
    }
    const live = [...store.all()].filter((e) => e.light.outdoor && e.light.profile !== PROFILE.beam && e.light.preset !== 'interior' && e.light.preset !== 'fx').sort((a, b) => b.light.power - a.light.power);
    for (const { light: l, desc } of live) {
      if (inBox(l.x, l.z)) continue;
      const c = [l.r, l.g, l.b];
      if (l.preset === 'street' || l.profile === PROFILE.road) { if (!desc?.ownerBaked) add(l.x, l.y, l.z, c, 'street', l.intensity > 30 ? 1.25 : 0.9); }
      else if (l.preset === 'flood') { if (!desc?.ownerBaked) add(l.x, l.y, l.z, c, l.range > 20 ? 'street' : 'shop', 0.7); }
      else add(l.x, l.y, l.z, c, 'shop', l.preset === 'window' ? 0.8 : 1.1);
    }
    this.srcs = out;
  }

  private fill(gx: number, gz: number) {
    const d = this.data, span = D_N * D_CELL;
    d.fill(0, D_G0 * 4, (D_G0 + D_N * D_N * (D_PER / 4)) * 4);
    const cells = new Map<number, [number, number, Src][]>();
    this.top = -1e4;
    let n = 0;
    for (const s of this.srcs) {
      if (n >= D_LIGHTS) break;
      if (s.x + s.range < gx || s.z + s.range < gz || s.x - s.range > gx + span || s.z - s.range > gz + span) continue;
      const id = D_L0 + n++ * 4;
      this.top = Math.max(this.top, s.gy + s.h * 1.8 + 2);
      d.set([s.x, s.y, s.z, 1 / (s.range * s.range), s.r, s.g, s.b, s.gy, s.ax, s.az, s.dx, s.dz, s.ia, s.ib, s.one, s.h], id * 4);
      const i0 = Math.max(0, Math.floor((s.x - s.range - gx) / D_CELL)), i1 = Math.min(D_N - 1, Math.floor((s.x + s.range - gx) / D_CELL));
      const j0 = Math.max(0, Math.floor((s.z - s.range - gz) / D_CELL)), j1 = Math.min(D_N - 1, Math.floor((s.z + s.range - gz) / D_CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = gx + (i + 0.5) * D_CELL - s.x, dz = gz + (j + 0.5) * D_CELL - s.z, d2 = dx * dx + dz * dz;
        if (d2 > (s.range + 4) ** 2) continue;
        const k = j * D_N + i, e: [number, number, Src] = [s.w / (d2 + 60), id, s];
        const l = cells.get(k); if (l) l.push(e); else cells.set(k, [e]);
      }
    }
    for (const [k, l] of cells) {
      l.sort((a, b) => b[0] - a[0]);
      const cx = gx + (k % D_N) * D_CELL, cz = gz + Math.floor(k / D_N) * D_CELL;
      let m = 0;
      for (let i = 0; i < Math.min(D_PER, l.length); i++) if (reaches(l[i]![2], cx, cz)) d[D_G0 * 4 + k * D_PER + m++] = l[i]![1];
    }
    this.count = n; this.gx = gx; this.gz = gz; this.tex.needsUpdate = true;
  }

  update(dt: number, ctx: RenderContext, store: LightStore) {
    const T = duskTune, env = ctx.env, race = (ctx as RenderContext & { game?: GameLike }).game?.race, route = duskLive.route;
    const y = env.sunDir.y;
    const w = T.on && route && race?.track?.def?.id === DUSK_TRACK && env.quality !== 'low' ? sm(0.06, 0.0, y) * sm(-0.16, -0.1, y) * (1 - sm(0.3, 0.8, env.indoor || 0)) : 0;
    duskLive.weight = w;
    if (w <= 0 || !route || !race) { setSlot(DUSK_SLOT, 0, 0, 1, 0); this.unlend(); return; }
    fieldGrade.weight *= 1 - w;
    this.since += dt;
    const key = `${store.version}:${duskLive.version}`;
    if (key !== this.key && (env.capture || this.since > (this.key ? 4 : 0))) { this.key = key; this.since = 0; this.gather(route, store); this.gx = NaN; }
    ctx.camera.getWorldPosition(this.cam); ctx.camera.getWorldDirection(this.fwd);
    const fl = Math.hypot(this.fwd.x, this.fwd.z) || 1, half = (D_N * D_CELL) / 2;
    const gx = Math.round((this.cam.x + (this.fwd.x / fl) * 90) / 48) * 48 - half, gz = Math.round((this.cam.z + (this.fwd.z / fl) * 90) / 48) * 48 - half;
    if (gx !== this.gx || gz !== this.gz) this.fill(gx, gz);
    this.karts(race);
    setSlot(DUSK_SLOT, gx, gz, 1 / Math.max(env.baseExposure, 1e-3), w);
    setSlot(DUSK_SLOT + 1, T.dome, T.domeCool, this.top, race.pose(race.focus).pos.y);
  }

  /** Fill the kart slots when the night field has left them empty. */
  private karts(race: NonNullable<GameLike['race']>) {
    const env = sharedSlotData();
    if (env[(KART_SLOT - 1) * 4 + 3]! > 0) { this.lent = false; return; }
    const list = race.sim?.karts ?? [];
    this.order.length = 0;
    for (let i = 0; i < list.length; i++) { const p = race.pose(i).pos, d = Math.hypot(p.x - this.cam.x, p.z - this.cam.z); if (d < 60) this.order.push({ i, d }); }
    this.order.sort((a, b) => a.d - b.d);
    let n = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const { i } of this.order) {
      if (n >= KARTS) break;
      const p = race.pose(i), gy = list[i]!.groundY, y = gy !== undefined && Math.abs(gy - p.pos.y) < 3 ? gy : p.pos.y;
      if (p.pos.y - y > 1.5) continue;
      setSlot(KART_SLOT + 1 + n++, p.pos.x, y, p.pos.z, p.heading);
      x0 = Math.min(x0, p.pos.x); z0 = Math.min(z0, p.pos.z); x1 = Math.max(x1, p.pos.x); z1 = Math.max(z1, p.pos.z);
    }
    setSlot(KART_BOX, x0 - 3, z0 - 3, x1 + 3, z1 + 3);
    setSlot(KART_SLOT, 1, n, 0, 0);
    this.lent = true;
  }

  private unlend() {
    if (this.lent && sharedSlotData()[(KART_SLOT - 1) * 4 + 3]! <= 0) setSlot(KART_SLOT, 1, 0, 0, 0);
    this.lent = false;
  }

  dispose() { duskLive.weight = 0; duskLive.live = false; setSlot(DUSK_SLOT, 0, 0, 1, 0); this.unlend(); }
}
