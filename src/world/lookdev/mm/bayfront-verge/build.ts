// Planting of the verges beside Bayfront Avenue past the link bridge: Hopea drawn with the floodlit bough
// models, royal palms from the circuit's palm rows, and beds in the material of the streetscape around them.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { Lent } from '../../../roads/iterate/bayfront-photo/hook';
import {
  COVER, GREEN, L, LOOSE, Pen, RED, Rng, STRIDE, TALL, WINE, bush, clump, grass, hedge, lerp, off, palm, planter, shrub, soil, stations,
  type Foliage, type St, type V,
} from '../../../roads/iterate/bayfront-photo/kit';
import { inRing, type Lamp } from '../../../roads/iterate/bayfront-photo/scene';
import type { XZ } from '../../../roads/iterate/bayfront-photo/layout';
import { denseWanted, rowsOnTrack } from '../../../vegetation/dense/gate';
import { runnerFor } from '../../../vegetation/dense';
import type { DenseHost } from '../../../vegetation/dense/host';
import { buildRoyalPalms } from '../../../vegetation/dense/palmstands';
import { addHandSet, type HandTree } from '../../../vegetation/nightbough/gate';
import type { VegDriver } from '../../../vegetation/runtime/driver';
import { INFO } from '../../../vegetation/runtime/field';
import { TRACK } from '../../trials/fixtures2/gate';
import { ID } from './gate';
import { PLAN, type Bed, type Plan } from './plan';

export interface Verge {
  stats: Record<string, unknown>;
  /** Settles once the palms stand. */ ready: Promise<void>;
  set(on: boolean): void;
  apply(plan: Partial<Plan>): Promise<Record<string, unknown>>;
  update(): void;
  dispose(): void;
}

const BOX: [number, number, number, number] = [700, -200, 900, 60];

const PALM_TRIS = 60e3;

export function buildVerge(ctx: WorldContext, d: VegDriver, H: Lent): Verge {
  const { st, S } = H, P = S.plan, f = d.field;
  let plan = PLAN, on = true, mesh: THREE.Mesh | null = null, undo: (() => void)[] = [];
  const stats: Record<string, unknown> = {};
  const raw = ctx.params.raw, royals = denseWanted(raw) && rowsOnTrack(TRACK, raw);
  let rows: DenseHost | null = null, rowsKey = '', loading: Promise<void> = Promise.resolve(), dead = false;

  const clear = () => {
    for (const u of undo.splice(0).reverse()) u();
    if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh = null; }
  };

  const drop = () => { if (rows) runnerFor(d).release(rows); rows = null; };
  const grow = (list: number[][]) => {
    const key = JSON.stringify(list);
    if (key === rowsKey) { rows?.setActive(on); return; }
    rowsKey = key; drop();
    if (!list.length) { loading = Promise.resolve(); return; }
    loading = buildRoyalPalms(ctx, d, TRACK, list, PALM_TRIS).then((h) => {
      if (dead || key !== rowsKey || !h.count) { h.dispose(); return; }
      runnerFor(d).adopt(h); rows = h; h.setActive(on);
    }).catch((e) => console.warn(`[${ID}] palms unavailable`, String(e?.stack ?? e)));
  };

  const build = () => {
    clear();
    const t0 = performance.now(), K = plan, r = new Rng(2870);

    const trees: HandTree[] = [];
    for (const [model, x, z, height, clearH, crown, light, face, mirror] of K.trees) {
      const rise = st.inside(x, z, ['bed']) ? 0.3 : 0;
      trees.push({ model, x, y: st.ground(x, z) + rise, z, height: height * K.size, clear: clearH, crown: crown * K.wide, light: light * K.light, face: face + K.turn, mirror: !!mirror });
    }

    const D = () => f.d;
    const dropped = (i: number) => {
      const F = D();
      if (F.y[i] > 8 || INFO[F.sp[i]].kind !== 'tree' || INFO[F.sp[i]].height * F.scale[i] < 6) return false;
      for (let k = 0; k < K.drop.length; k += 2) if ((K.drop[k] - F.x[i]) ** 2 + (K.drop[k + 1] - F.z[i]) ** 2 < 1) return true;
      return false;
    };

    // Beds and palms.
    const g = new Pen(), lamps: Lamp[] = [...st.lamps], rings: XZ[][] = [];
    const free = (x: number, z: number, rad: number) => !st.blocked(x, z, rad * 0.6);
    g.fill = [K.fill, K.fill * 0.97, K.fill * 0.93]; g.recv = K.recv;

    const bed = (B: Bed) => {
      const line: V[] = [], ws: number[] = [];
      for (let i = 0; i < B.pts.length; i += 3) { line.push([B.pts[i], 0, B.pts[i + 1]]); ws.push(B.pts[i + 2]); }
      const all = stations(line, ws, 1.0), up = B.raise ?? 0.4;
      for (const s of all) s.p[1] = st.ground(s.p[0], s.p[2]) + up;
      const mid = all[all.length >> 1], lm = P.loc(mid.p[0], mid.p[2]);
      const to = lm && st.out(mid.p[0] + mid.n[0], mid.p[2] + mid.n[2]) < lm.out ? 1 : -1;
      const runs: St[][] = []; let cur: St[] = [];
      for (const s of all) { if (free(s.p[0], s.p[2], s.w * 0.4)) cur.push(s); else { if (cur.length > 2) runs.push(cur); cur = []; } }
      if (cur.length > 2) runs.push(cur);
      for (const run of runs) {
        if (up > 0) planter(g, run, up);
        soil(g, run);
        rings.push([...run.map((s) => off(s, -s.w / 2)), ...[...run].reverse().map((s) => off(s, s.w / 2))].map((p) => [p[0], p[2]] as XZ));
        const N = run.length - 1, W = run.reduce((a, s) => a + s.w, 0) / N, T = (B.tall ?? 1) * K.tall;
        const E = (dd: number) => to * (W / 2 - dd);
        const seg = (u0: number, u1: number, o: number, w: number, h: number, fo: Foliage, rough = 0.08) => hedge(g, run.slice(Math.round(u0), Math.min(N, Math.round(u1)) + 1), fo, o, w, h * T, r, rough);
        const spot = (u: number, o: number): V => { const i = Math.max(0, Math.min(N - 1, Math.floor(u))); return lerp(off(run[i], o), off(run[i + 1], o), Math.min(1, u - i)); };
        const scatter = (u0: number, u1: number, o0: number, o1: number, gap: number, fn: (p: V, t: number) => void) => {
          for (let u = u0 + r.r(0.2, gap * 0.7); u < u1 - 0.2; u += gap * r.r(0.8, 1.2)) {
            const rows = Math.max(1, Math.round(Math.abs(o1 - o0) / gap));
            for (let k = 0; k < rows; k++) { const t = (k + r.r(0.2, 0.8)) / rows; fn(spot(u, o0 + (o1 - o0) * t), t); }
          }
        };
        let k = B.phase ?? 0;
        for (let u = 0; u < N - 1; k++) {
          let ln = Math.min(N - u, r.r(5, 9)); if (N - u - ln < 3) ln = N - u;
          const Wl = run[Math.round(u + ln / 2)].w, F = (dd: number) => to * (Wl / 2 - dd);
          if (B.style === 'deep') {
            seg(u, u + ln, F(0.9), 1.6, k % 2 ? 0.85 : 1.0, k % 2 ? GREEN : RED);
            seg(u, u + ln, F(2.7), 2.2, 1.0, k % 2 ? RED : LOOSE, 0.14);
            if (Wl > 5) seg(u, u + ln, F((Wl + 3.6) / 2), Wl - 3.8, 1.15, k % 2 ? LOOSE : GREEN, 0.16);
            scatter(u, u + ln, F(1.8), F(Wl - 0.6), 2.1, (p, t) => {
              const v = r.next(), h = (1.2 + t * 0.7) * T;
              if (v < 0.18) bush(g, p, 1.7, h * 1.1, L.heliconia, r, 3);
              else if (v < 0.36) clump(g, p, h * 1.2, 'ti', r);
              else if (v < 0.5) bush(g, p, 2.1, h * 1.5, L.areca, r);
              else shrub(g, p, r.r(1.8, 2.4), h, v < 0.7 ? LOOSE : v < 0.85 ? TALL : WINE, r, false);
            });
          } else {
            const front = Math.min(0.9, Wl * 0.4), back = Wl - front * 0.8;
            seg(u, u + ln, F(front / 2 + 0.1), front, 0.55, k % 2 ? GREEN : COVER, 0.1);
            if (k % 2 === 0) seg(u, u + ln, F(Wl - back / 2 - 0.1), back, r.r(1.0, 1.2), RED);
            else {
              seg(u, u + ln, F(Wl - back / 2 - 0.1), back, 0.85, k % 4 === 1 ? GREEN : LOOSE, 0.14);
              scatter(u, u + ln, F(front + 0.3), F(Wl - 0.5), 1.4, (p, t) => {
                const v = r.next();
                if (v < 0.2) clump(g, p, r.r(1.1, 1.4) * T, 'ti', r);
                else if (v < 0.38) bush(g, p, 1.4, r.r(1.1, 1.4) * T, L.heliconia, r, 3);
                else if (v < 0.5) grass(g, p, r.r(1.0, 1.2) * T, r);
                else shrub(g, p, r.r(1.3, 1.7), (0.95 + t * 0.4) * T, v < 0.7 ? LOOSE : v < 0.85 ? TALL : WINE, r, false);
              });
            }
            scatter(u, u + ln, F(Wl - 0.6), F(Wl - 0.6), 4.5, (p) => bush(g, p, r.r(1.8, 2.3), r.r(1.9, 2.5) * T, L.areca, r));
          }
          u += ln;
        }
        if (B.glow) for (let i = 2; i < N; i += 6) lamps.push({ p: off(run[i], E(W + 2.5), 2.6), c: B.glow, k: K.glow, r: 8 });
      }
    };
    K.beds.forEach(bed);

    let palms = 0;
    const tall: number[][] = [];
    for (const [kind, x, z, h, size, lit = 0] of K.palms) {
      if (!free(x, z, 0.3)) continue;
      const p: V = [x, st.ground(x, z) + (st.inside(x, z, ['bed']) || rings.some((q) => inRing(x, z, q)) ? 0.35 : 0), z];
      palms++;
      if (kind === 0) {
        const l = P.loc(x, z); if (!l) continue;
        const c = P.st[l.i].p;
        tall.push([0, x, p[1], z, h, size, (x * 7.3 + z * 3.1) % 6.28, 0, 0, lit * K.uplight, Math.atan2(c[2] - z, c[0] - x), l.out]);
        continue;
      }
      const n0 = g.b.n;
      if (kind === 1) palm(g, p, h, size, r);
      else bush(g, p, size, h, kind === 2 ? L.areca : L.fanPalm, r, 5);
      if (lit) {
        // A lamp at the foot washes the crown.
        const a = g.b.a, w = lit * K.uplight;
        for (let i = n0 * STRIDE; i < g.b.n * STRIDE; i += STRIDE) { a[i + 16] += w; a[i + 17] += w * 0.8; a[i + 18] += w * 0.55; }
      }
    }
    grow(royals ? tall : []);

    if (g.b.n) {
      H.bake(g.b, lamps);
      mesh = new THREE.Mesh(g.b.geometry(), H.material);
      mesh.name = ID; mesh.matrixAutoUpdate = false; mesh.userData.noReflection = true;
      H.root.add(mesh);
    }

    let peek = false;
    const took = (i: number) => { if (!dropped(i)) return false; peek = true; const other = f.hiddenBy(i); peek = false; return !other; };
    undo.push(addHandSet({ trees, took, shade: K.shade ?? undefined }));
    const under = (i: number) => { const F = D(); return F.y[i] < 8 && INFO[F.sp[i]].kind !== 'tree' && INFO[F.sp[i]].kind !== 'palm' && rings.some((q) => inRing(F.x[i], F.z[i], q)); };
    undo.push(f.hide({ bounds: BOX, plant: (i) => !peek && (dropped(i) || under(i)) }));
    f.sync(); d.view?.snap();
    Object.assign(stats, { trees: trees.length, palms, beds: rings.length, tris: g.b.tris, ms: Math.round(performance.now() - t0) });
  };

  build();
  return {
    stats, ready: loading,
    set(v) { if (v === on) return; on = v; if (v) build(); else { clear(); rows?.setActive(false); d.view?.snap(); } },
    async apply(p) { plan = { ...PLAN, ...p }; on = true; build(); await loading; return stats; },
    update() {
      if (mesh) { const b = mesh.geometry.boundingSphere!; mesh.visible = b.center.distanceTo(ctx.camera.position) - b.radius < 300; }
    },
    dispose() { on = false; dead = true; clear(); drop(); d.view?.snap(); },
  };
}
