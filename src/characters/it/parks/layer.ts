/** Draws people at leisure in parks by day as closed 3D bodies fitted to generated people. */
import { freePack } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { env } from '../../../render/lighting/shared';
import { crowdFocusFade, crowdFocusOn } from '../../../world/crowds/people/focus';
import { isLocomotion, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../world/crowds/shared/contract';
import type { City } from '../../../world/crowds/sim/city';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { tileKey, type Edge } from '../../../world/crowds/sim/network';
import { plantedIn } from '../../../world/crowds/sim/planting';
import { GREEN } from '../../../world/crowds/sim/raster';
import { Contact } from '../pedfit/contact';
import type { Manifest as RigManifest } from '../pedfit/format';
import { hosts, type Host, type Visitor } from '../pedfit/visitors';
import { load as decode, type Manifest as Coded } from '../promenade/data';
import { loadAtlas } from '../../trial/r2/textures';
import { ACT, Cast, hash, riggedBody, type Manifest } from './data';
import { form, stride } from './forms';
import { Joggers, jogOn, runnable } from './joggers';
import { CELL, CHI_CELL, Layout, Parks, pastime, type Cover, type Fig, type Group } from './layout';
import { loadRigged, Resting, Rigged } from './rigged';

export const PACK = 'characters/it-parks/parks.pack.bin';

export interface Look { gain: number; shade: number; busy: number; chi: number; jog: number; motion: number; clock: number; hour: number }
export const LOOK: Look = { gain: 1, shade: 0.85, busy: 1, chi: 1, jog: 1, motion: 1, clock: -1, hour: -1 };

const REACH = [10, 22, 45], MOST = [14, 50, 160, 300], FAR = 90, BENCH_FAR = 60, CAST = 24, CAST_FAR = 20, BUDGET = 110000;
const SOFT = new Set(['none', 'lawn', 'shade']);

interface Prop { x: number; z: number }
interface RoadsView { propsNear?(x: number, z: number, r: number, f?: { targets: string[] }): Prop[] }
interface Veg { coverClassAt?(x: number, z: number): string; canopyAt?(x: number, z: number): number }
interface Live extends Group { fade: number; cover: number; off: boolean; visit: Visitor[] }

export async function loadLayer(ctx: WorldContext) {
  const pk = await assetIO.pack(PACK, { mode: 'whole' });
  const M: Manifest = await pk.json('bodies.json');
  const [g, t, im, rm, rb, ra, rk] = await Promise.all([pk.read('bodies.bin'), pk.read('topo.bin'), pk.read('bodies.webp'), pk.json('pedfit.json'), pk.read('pedfit.bin'), pk.read('pedfit.webp'), pk.read('mask.webp')]);
  const [D, atlas, RG] = await Promise.all([decode(M as unknown as Coded, g, t), loadAtlas(ctx.renderer, im, true, false, 1, false, true), loadRigged(ctx.renderer, rm as RigManifest, rb, ra, rk)]);
  freePack(pk, 'parks');
  const bodies = [...M.bodies, ...RG.M.people.map(riggedBody)];

  return (inner: CrowdRenderer) => {
    const group = new THREE.Group(); group.name = 'parks'; group.matrixAutoUpdate = false; group.userData.perfLayer = 'crowds';
    const kq = [0.5, 1, 1.5, 2][ctx.quality.level] ?? 1;
    const cascades = !!ctx.services?.get<{ pipeline?: { systems?: { name: string }[] } }>('render')?.pipeline?.systems?.some((x) => x.name === 'sun');
    const caps = MOST.map((c) => Math.ceil(c * kq)), used = [0, 0, 0, 0], mostCasts = Math.ceil(CAST * kq);
    const contact = new Contact(250); contact.mesh.name = 'parks-contact';
    const resting = new Resting(M, D, atlas.tex, group, cascades, Math.ceil(400 * kq), Math.ceil(BUDGET * 1.4 * kq));
    const rig = new Rigged(RG, group, cascades, kq, contact);
    rig.shadows = !!ctx.quality.shadows;
    group.add(contact.mesh);
    inner.object.add(group);

    const svc = <T>(n: string) => (ctx.services.get<T>(n) ?? ctx.world?.services?.get(n)) as T | undefined;
    const cast = new Cast(bodies);
    const cells = new Map<number, Live[]>(), classes = new Map<number, Live | null>();
    let layout: Layout | null = null, joggers: Joggers | null = null, city: City | null = null, parks: Parks | null = null;
    let planted: (x: number, y: number, z: number) => boolean = () => false, paths: Edge[] = [], runs: Edge[] = [], furniture: Prop[] = [];
    let look = { ...LOOK }, on = true, fresh = true, scan = 0, last: [CrowdBuffer, CrowdRenderFrame] | null = null, stage: Fig[] | null = null;
    const st = { figures: 0, props: 0, joggers: 0, guests: 0, triangles: 0, draws: 0, perLod: [0, 0, 0, 0], cpuMs: 0, failed: '' };
    const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(), cam = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0);
    const others = new Float32Array(512), still: number[] = [];
    let host: Host | undefined, time = 0, check = 0;
    let castN = 0, casts = false, focus = false;

    const setup = (c: City) => {
      const cover = svc<{ data?: { cover?: Cover[] } }>('roads')?.data?.cover;
      if (!cover) return false;
      city = c; parks = new Parks(cover);
      const sim = crowdHosts.get(ctx)!.sim, veg = svc<Veg>('vegetation'), P = parks;
      layout = new Layout(cast, P, M.cloth, {
        floor: (x, z) => c.floor(x, z),
        grass: (x, z) => {
          if (c.cell(x, z) !== GREEN) return false;
          const y = c.floor(x, z);
          if (c.src.surface && c.src.surface(x, y, z) !== 'grass') return false;
          return SOFT.has(veg?.coverClassAt?.(x, z) ?? 'none') && !planted(x, y, z) && !sim.blocked(x, y, z);
        },
        shade: (x, z) => veg?.canopyAt?.(x, z) ?? 0,
        path: (x, z, max) => {
          let d = max;
          for (const e of paths) for (let i = 0; i < e.n; i++) { const q = Math.abs(e.x[i]! - x) + Math.abs(e.z[i]! - z); if (q < d * 1.4) d = Math.min(d, Math.hypot(e.x[i]! - x, e.z[i]! - z)); }
          return d;
        },
        verges: (x0, z0, size) => {
          const out: { x: number; y: number; z: number; face: number }[] = [];
          for (const e of paths) {
            if (!runnable(e) || e.deck) continue;
            for (let s = 6; s < e.len - 6; s += 4) {
              const a = e.at(s);
              if (a.x < x0 - 6 || a.x > x0 + size + 6 || a.z < z0 - 6 || a.z > z0 + size + 6) continue;
              const ax = a.x, ay = a.y, az = a.z, tx = a.tx, tz = a.tz, wl = a.wl, wr = a.wr, surf = c.src.surface;
              if (surf && !jogOn(surf(ax, ay, az))) continue;
              for (const sd of [1, -1]) {
                // Where the drawn path gives way to grass.
                let o = sd > 0 ? wl : wr;
                if (surf) {
                  const on = (q: number) => { const k = surf(ax + tz * sd * q, ay, az - tx * sd * q); return !!k && k !== 'grass'; };
                  let q = Math.max(0.4, o - 1.5);
                  if (!on(q)) continue;
                  while (q < o + 2.5 && on(q)) q += 0.25;
                  if (on(q)) continue;
                  o = q;
                }
                const x = ax + tz * sd * o, z = az - tx * sd * o;
                if (x >= x0 && x < x0 + size && z >= z0 && z < z0 + size) out.push({ x, y: ay, z, face: Math.atan2(-tz * sd, tx * sd) });
              }
            }
          }
          return out;
        },
      }, M.seat, M.apron);
      joggers = new Joggers(cast, c.src.graph, (i) => c.edge(i), (x, z) => P.at(x, z) > 0, (x, y, z) => jogOn(c.src.surface?.(x, y, z)));
      return true;
    };

    const seen = (x: number, y: number, z: number, r: number) => { ball.center.set(x, y + 0.6, z); ball.radius = r; return fr.intersectsSphere(ball); };
    const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
    const live = (g: Group): Live => ({ ...g, fade: fresh || !seen(g.x, g.y, g.z, g.r + 1) ? 1 : 0, off: false, visit: (g.guests ?? []).map((q) => ({ ...q, fade: 1 })), cover: Math.round(15 * Math.min(1, Math.max(0, layout!.G.shade(g.x, g.z)))) / 15 });

    /** Lays out what has come within reach, nearest first. */
    const gather = (budgetMs: number) => {
      const c = city!, L = layout!, t0 = performance.now(), R = FAR + CELL;
      const todo: [number, number, number][] = [];
      for (let i = Math.floor((cam.x - R) / CELL); i <= Math.floor((cam.x + R) / CELL); i++) for (let j = Math.floor((cam.z - R) / CELL); j <= Math.floor((cam.z + R) / CELL); j++) {
        if (cells.has(key(i, j))) continue;
        const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, d = Math.hypot(x - cam.x, z - cam.z);
        if (d < R && c.tileAt(x, z)) todo.push([d, i, j]);
      }
      const blocks: [number, number][] = [];
      for (let i = Math.floor((cam.x - FAR) / CHI_CELL); i <= Math.floor((cam.x + FAR) / CHI_CELL); i++) for (let j = Math.floor((cam.z - FAR) / CHI_CELL); j <= Math.floor((cam.z + FAR) / CHI_CELL); j++)
        if (!classes.has(key(i, j)) && c.tileAt(i * CHI_CELL, j * CHI_CELL) && c.tileAt((i + 1) * CHI_CELL - 1, (j + 1) * CHI_CELL - 1) && c.tileAt(i * CHI_CELL, (j + 1) * CHI_CELL - 1) && c.tileAt((i + 1) * CHI_CELL - 1, j * CHI_CELL)) blocks.push([i, j]);
      if (!todo.length && !blocks.length) return;
      todo.sort((a, b) => a[0] - b[0]);
      const set = new Set<Edge>();
      for (let tx = Math.floor((cam.x - 200) / 256); tx <= Math.floor((cam.x + 200) / 256); tx++) for (let tz = Math.floor((cam.z - 200) / 256); tz <= Math.floor((cam.z + 200) / 256); tz++)
        for (const e of c.tiles.get(tileKey(tx, tz))?.edges ?? []) if (e.group < 0) set.add(e);
      const all = [...set];
      const around = (x0: number, z0: number, s: number) => {
        planted = c.src.plants ? plantedIn(c.src.plants, x0 - 6, z0 - 6, x0 + s + 6, z0 + s + 6) : () => false;
        paths = all.filter((e) => { for (let i = 0; i < e.n; i += 2) if (e.x[i]! > x0 - 30 && e.x[i]! < x0 + s + 30 && e.z[i]! > z0 - 30 && e.z[i]! < z0 + s + 30) return true; return false; });
      };
      for (const [i, j] of blocks) {
        around(i * CHI_CELL, j * CHI_CELL, CHI_CELL);
        const g = L.chi(i, j);
        classes.set(key(i, j), g && live(g));
        if (performance.now() - t0 > budgetMs) return;
      }
      for (const [, i, j] of todo) {
        let gs: Group[] = [];
        if (parks!.at((i + 0.5) * CELL, (j + 0.5) * CELL)) { around(i * CELL, j * CELL, CELL); gs = L.cell(i, j); }
        cells.set(key(i, j), gs.map(live));
        if (performance.now() - t0 > budgetMs) return;
      }
    };

    const survey = () => {
      const c = city!, view = svc<RoadsView>('roadsView');
      furniture = view?.propsNear?.(cam.x, cam.z, BENCH_FAR + 12, { targets: ['furniture'] }) ?? [];
      const set = new Set<Edge>();
      for (let tx = Math.floor((cam.x - FAR) / 256); tx <= Math.floor((cam.x + FAR) / 256); tx++) for (let tz = Math.floor((cam.z - FAR) / 256); tz <= Math.floor((cam.z + FAR) / 256); tz++)
        for (const e of c.tiles.get(tileKey(tx, tz))?.edges ?? []) {
          const m = e.n >> 1;
          if (runnable(e) && e.len > 12 && Math.hypot(e.x[m]! - cam.x, e.z[m]! - cam.z) < FAR + e.len / 2 && parks!.at(e.x[m]!, e.z[m]!)) set.add(e);
        }
      runs = [...set].sort((p, q) => p.src - q.src);
      if (cells.size > 1500) { cells.clear(); classes.clear(); cast.clear(); }
    };

    const blob = (x: number, y: number, z: number, a: number, w: number, l: number, k: number, sx = 0, sz = 0, pull = 0.9) => contact.patch(x, y, z, a, w, l, k, sx, sz, pull);

    const put = (k: number, x: number, y: number, z: number, face: number, scale: number, seed: number, fade: number, sx: number, sz: number, bright: number, turn: number, id: number, who: object, cover = 0) => {
      const B = M.bodies[k]!, prop = B.act === ACT.prop, d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (d > FAR || !seen(x, y, z, 1.6)) return false;
      if (focus && !prop) fade *= crowdFocusFade(x, y, z, false, id);
      if (fade < 0.02) return false;
      let l = 0;
      const dd = prop ? d * 1.2 : d;
      while (l < 3 && (dd > REACH[l]! || used[l]! >= caps[l]! || st.triangles > BUDGET * kq)) l++;
      if (used[l]! >= caps[l]!) return false;
      const flat = prop && B.box[2] <= 0, cast = !flat && casts && d < CAST_FAR && castN < mostCasts && fade > 0.5;
      const n = resting.put(k, l, cast, time, seed, look.motion, turn, x, y, z, face, scale, fade, bright * look.gain, sx, sz, look.shade * (1 - 0.15 * cover), who);
      if (!n) return false;
      used[l]!++; st.triangles += n;
      if (cast) castN++;
      if (prop) st.props++; else { st.figures++; st.perLod[l]!++; }
      if (flat) return true;
      if (d < 35) {
        const [x0, z0, x1, z1] = B.box, ox = (x0 + x1) / 2, oz = (z0 + z1) / 2, c = Math.cos(face), s = Math.sin(face);
        const px = ox * c + oz * s, pz = -ox * s + oz * c;
        const k = fade * Math.min(1, (35 - d) / 10);
        blob(x + px, y + px * sx + pz * sz + 0.01, z + pz, face, Math.max(0.4, (x1 - x0) * 0.75), Math.max(0.4, (z1 - z0) * 0.75), 0.7 * k, sx, sz, prop ? 0.4 : 0.9);
        // A tighter, darker patch where the body bears on the ground.
        if (!prop && d < 20) blob(x, y + 0.012, z, face, 0.36, 0.36, 0.75 * k, sx, sz);
      }
      return true;
    };

    /** Draws a rigged person. */
    const move = (k: number, b: Parameters<Rigged['put']>[1], t: number, x: number, y: number, z: number, face: number, scale: number, fade: number, bright: number, id: number, who: object) => {
      const d = Math.hypot(x - cam.x, y + 0.9 - cam.y, z - cam.z);
      if (d > FAR || !seen(x, y, z, 1.8)) return false;
      if (focus) fade *= crowdFocusFade(x, y, z, false, id);
      if (fade < 0.02) return false;
      const B = bodies[k]!, n = rig.put(B.rig!, b, t, x, y, z, face, (scale * B.h) / 1.7, fade, bright * look.gain, d, who);
      if (!n) return false;
      st.figures++; st.triangles += n;
      return true;
    };
    const strides = new Map<number, ReturnType<typeof stride>>();

    /** Gives way to anyone else standing or sitting where a group would be. */
    const yieldTo = (b: CrowdBuffer) => {
      still.length = 0;
      for (let i = 0; i < b.count; i++) if (Math.abs(b.x[i]! - cam.x) < FAR && Math.abs(b.z[i]! - cam.z) < FAR && b.fade[i]! > 0.5 && !isLocomotion(b.clip[i]!)) still.push(b.x[i]!, b.z[i]!);
      if (host?.gather) for (const p of host.gather.parties.values()) if (p.on) for (const q of p.guests) still.push(q.x, q.z);
      const G = host?.gather?.guests ?? [];
      for (let i = 0; i + 2 < G.length; i += 3) still.push(G[i]!, G[i + 2]!);
      const test = (g: Live | null) => {
        if (!g || Math.abs(g.x - cam.x) > FAR || Math.abs(g.z - cam.z) > FAR) return;
        let hit = false;
        const R = g.r + 0.4;
        for (let i = 0; i < still.length && !hit; i += 2) hit = Math.abs(still[i]! - g.x) < R && Math.abs(still[i + 1]! - g.z) < R && Math.hypot(still[i]! - g.x, still[i + 1]! - g.z) < R;
        if (hit === g.off) return;
        if (fresh) { g.off = hit; return; }
        // Nobody vanishes or appears in plain view.
        if (!seen(g.x, g.y, g.z, g.r + 1.5)) { g.off = hit; g.fade = 1; }
      };
      for (const gs of cells.values()) for (const g of gs) test(g);
      for (const g of classes.values()) test(g);
    };

    const order: Live[] = [];
    /** True where street furniture stands near one of our benches. */
    const furnished = (g: Live) => { for (const o of furniture) if (Math.abs(o.x - g.x) < 12 && Math.abs(o.z - g.z) < 12) return true; return false; };
    const draw = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      used.fill(0); castN = 0; contact.begin();
      st.figures = st.props = st.joggers = st.guests = st.triangles = st.draws = 0; st.perLod.fill(0);
      host = hosts.get(ctx);
      if (host) host.list.length = 0;
      f.camera.updateMatrixWorld(); cam.setFromMatrixPosition(f.camera.matrixWorld);
      // Once a frame, or every figure loses the row it had.
      rig.begin(cam.x, cam.y, cam.z); resting.begin(cam.x, cam.y, cam.z);
      if (on && (rig.batch.broken || resting.batch.broken)) { st.failed = 'shader failed'; on = false; console.warn('[characters-parks] off:', st.failed); }
      const dt = Math.max(0, f.dt), c = crowdHosts.get(ctx)?.sim.city;
      const hour = look.hour >= 0 ? look.hour : env.hours, when = pastime(hour);
      if (on && c && ctx.inCity && ctx.surfaceVisible !== false && !f.race && f.indoor < 0.5 && f.rain < 0.4 && when.rest > 0.01 && (city === c || setup(c))) {
        time = look.clock >= 0 ? look.clock : f.time % 3600;
        fr.setFromProjectionMatrix(m4.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
        casts = !!ctx.quality.shadows && env.night < 0.5; focus = crowdFocusOn();
        if (stage) for (const q of stage) put(q.k, q.x, q.y, q.z, q.face, q.scale, q.seed, 1, 0, 0, q.bright, q.look, 0, q);
        else if (parks!.near(cam.x, cam.z, FAR) && cam.y - c.floor(cam.x, cam.z) < 60) {
          const J = joggers!;
          if (cam.distanceTo(was) > 40) { fresh = true; J.clear(); }
          was.copy(cam);
          if (fresh || (scan -= dt) <= 0) { scan = 1; gather(fresh ? 400 : 3); survey(); }
          if (fresh || (check -= dt) <= 0) { check = 0.7; yieldTo(b); }
          const hostFar = host?.ready() ? host.reach() : 0;
          const chi = when.chi * look.chi;
          order.length = 0;
          const offer = (g: Live | null, share: number, far = FAR) => {
            if (!g || g.off || g.rank >= share || Math.abs(g.x - cam.x) > far + g.r || Math.hypot(g.x - cam.x, g.z - cam.z) > far + g.r) return;
            if (!seen(g.x, g.y, g.z, g.r + 1.5)) { g.fade = 1; return; }
            g.fade = Math.min(1, g.fade + dt * 1.5);
            order.push(g);
          };
          const open: Live[] = [];
          for (const g of classes.values()) if (g && g.rank < chi) { open.push(g); offer(g, chi); }
          for (const gs of cells.values()) for (const g of gs) {
            if (Math.abs(g.x - cam.x) > FAR + g.r || Math.abs(g.z - cam.z) > FAR + g.r) continue;
            if (open.some((o) => Math.hypot(o.x - g.x, o.z - g.z) < o.r + g.r + 2)) continue;
            if (g.visit.length) {
              if (hostFar && (g.kind !== 'bench' || !furnished(g))) offer(g, (g.kind === 'bench' ? when.bench : when.rest) * look.busy, hostFar);
              continue;
            }
            offer(g, (g.kind === 'stretch' ? when.jog : when.rest) * look.busy);
          }
          order.sort((p, q) => Math.hypot(p.x - cam.x, p.z - cam.z) - Math.hypot(q.x - cam.x, q.z - cam.z));

          let n = 0;
          for (let i = 0; i < b.count; i++) {
            const x = b.x[i]!, z = b.z[i]!;
            if (n < 256 && Math.abs(x - cam.x) < FAR && Math.abs(z - cam.z) < FAR) { others[n * 2] = x; others[n * 2 + 1] = z; n++; }
          }
          const want = Math.round(Math.min(10, runs.reduce((s, e) => s + e.len, 0) / 80) * when.jog * look.jog);
          if (J.list.length < want) {
            if (fresh) for (let i = 0; i < want && J.list.length < want; i++) J.spawn(runs, cam.x, cam.z, 6, FAR * 0.6, () => true, 1);
            else if (dt > 0) J.spawn(runs, cam.x, cam.z, 25, FAR, (x, y, z) => Math.hypot(x - cam.x, z - cam.z) > 60 || !seen(x, y, z, 2), 0);
          }
          J.step(dt, cam.x, cam.z, FAR + 10, others, n);
          if (strides.size > 200) strides.clear();
          for (const r of J.list) {
            let s = strides.get(r.id);
            if (!s) strides.set(r.id, (s = stride(r.pace, bodies[r.k]!.h / 1.7)));
            const lead = r.mate && strides.get(r.mate.id);
            if (move(r.k, s.baked, lead ? r.travel / lead.length + 0.3 : r.travel / s.length, r.x, r.y, r.z, r.face, 1, r.fade * Math.min(1, (FAR - Math.hypot(r.x - cam.x, r.z - cam.z)) / 10), 1, r.id, r)) st.joggers++;
          }

          for (const g of order) {
            const far = g.visit.length ? hostFar : FAR, fade = g.fade * Math.min(1, Math.max(0, (far - Math.hypot(g.x - cam.x, g.z - cam.z)) / 8));
            for (const v of g.visit) { v.fade = fade; host!.list.push(v); st.guests++; st.figures++; }
            g.figs.forEach((q, i) => {
              if (q.form) move(q.k, form(q.form, q.flip), time * look.motion + q.phase, q.x, q.y, q.z, q.face, q.scale, fade, q.bright, hash(g.id + i), q);
              else put(q.k, q.x, q.y, q.z, q.face, q.scale, q.seed, fade, q.sx, q.sz, q.bright, q.look, hash(g.id + i), q, g.cover);
            });
          }
          fresh = false;
        }
      }
      st.draws += resting.end() + rig.end() + contact.end();
    };

    const draw0 = inner.update, stats0 = inner.stats, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
    let gone = false;
    const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      // Another layer may still wrap this one after it is disposed.
      if (gone) return draw0.call(inner, b, f);
      last = [b, f];
      const t0 = performance.now(); draw(b, f); st.cpuMs += (performance.now() - t0 - st.cpuMs) * 0.1;
      draw0.call(inner, b, f);
    };
    inner.update = update;
    inner.stats = () => {
      const s = stats0.call(inner);
      if (gone) return s;
      sum.visible = s.visible + st.figures - st.guests; sum.draws = s.draws + st.draws; sum.triangles = s.triangles + st.triangles; sum.perLod = s.perLod;
      return sum;
    };
    const redraw = () => { if (last) update(last[0], { ...last[1], dt: 0 }); };
    const info = {
      /** null switches the layer off. */
      set(o: Partial<Look> | null) { on = !!o && !st.failed; if (o) look = { ...LOOK, ...o }; redraw(); },
      /** Lays everything out again at once, as after a cut. */
      reset() { cells.clear(); classes.clear(); cast.clear(); strides.clear(); joggers?.clear(); fresh = true; redraw(); },
      stats: () => ({ ...st, cpuMs: +st.cpuMs.toFixed(2), bodies: bodies.length, textureMB: +((atlas.bytes + RG.A.bytes + RG.K.bytes) / 1048576).toFixed(1), geometryMB: +((resting.batch.bytes + rig.batch.bytes) / 1048576).toFixed(1) }),
      groups: () => [...[...cells.values()].flat(), ...classes.values()].filter((g): g is Live => !!g).map((g) => ({ kind: g.kind, x: g.x, y: g.y, z: g.z, n: g.figs.length + g.visit.length, rank: g.rank, off: g.off, face: g.figs[0]?.face ?? g.visit[0]!.yaw + Math.PI })),
      runners: () => joggers?.list.map((r) => ({ x: r.x, y: r.y, z: r.z, face: r.face })) ?? [],
      bodies: () => M.bodies.map((q, k) => ({ k, person: q.person, pose: q.pose })),
      /** Bodies placed by hand for inspection. */
      stage(list: Partial<Fig>[] | null) { stage = list && list.map((q) => ({ k: 0, x: 0, y: 0, z: 0, face: 0, scale: 1, seed: 0.3, phase: 0, sx: 0, sz: 0, bright: 1, look: 0, ...q })); redraw(); },
    };
    const W = globalThis as { __parks?: typeof info };
    W.__parks = info;
    return {
      dispose() {
        gone = true; last = null; if (host) host.list.length = 0;
        if (inner.update === update) { inner.update = draw0; inner.stats = stats0; }
        group.removeFromParent();
        for (const r of [contact, resting, atlas.tex, rig, RG.A.tex, RG.K.tex]) r.dispose();
        if (W.__parks === info) delete W.__parks;
      },
    };
  };
}
