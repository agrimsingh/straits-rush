/**
 * Floodlit bough trees for the night circuit. Broadleaf trees along the route are redrawn with crowns of
 * modelled boughs, each carrying baked floodlight and occlusion. The stock trees stay in the field, hidden.
 */
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { AssetPack, assetIO } from '../../../core/assets-io';
import { Tone, type PostLike } from '../../../render/lighting/photo/shade/tone';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { refittedIn } from '../fit/placed';
import { leanMemory } from '../gpumem/flags';
import { holdAtlas, leanFor, type Lean } from './atlas';
import type { VegDriver } from '../runtime/driver';
import { hash01, INFO } from '../runtime/field';
import { alternate, alternateRows, fitForm, fitTurn } from './fitted';
import { beatKey, handSets, heldBeats, type HandShade, type HandTree, type NightTrees } from './gate';
import { LOOKS, nightMaterial, type NightLook } from './material';
import { Rig } from './rig';

const PACK = 'vegetation/nightbough.pack.bin';
const DEFAULT = 'deep';
/** Metres beyond the track edge within which trees are replaced. */
const REACH = 55;
/** Distances at which the coarser levels take over, and the last at which trees draw. */
const LOD_AT = [55, 140, 420];
const NEAR_TRIS = 80000;

const CAST: Record<string, string> = {
  'rain-tree': 'rain-tree', banyan: 'rain-tree', angsana: 'angsana', 'hero-spreading-tree': 'angsana', mahogany: 'mahogany',
  hopea: 'hopea', 'hero-street-tree': 'hopea', tembusu: 'tembusu', 'sea-almond': 'sea-almond', 'yellow-flame': 'yellow-flame',
  'young-street-tree': 'young-street-tree', 'hero-small-tree': 'young-street-tree', gelam: 'gelam',
};

interface Lod { p: number; u: number; l: number; r: number; n: number; i: number; ni: number }
interface Model { form: string; v: number; h: number; w: number; clear: number; ext: number; lods: Lod[] }
interface Tree { own: boolean; light?: number; i: number; x: number; y: number; z: number; m: number; s: number; spread: number; lift: number; r: number; h: number; cos: number; sin: number; gap: number; block: number; beat: number; seed: number; tx: number; tz: number; lit: number; top: number; sx: number; sy: number; sz: number; turn: number; fx: number; fz: number; at: number; tone: number; hue: number; ph: number; held?: number; hand?: boolean; pool?: number }

const { clamp, smoothstep } = THREE.MathUtils;

async function load(file: string, lean: Lean | null) {
  const pack = await AssetPack.fromBuffer(await assetIO.read(file), file);
  const [doc, buf] = await Promise.all([pack.text('trees.json').then((t) => JSON.parse(t) as { models: Model[] }), pack.read('trees.bin')]);
  return { models: doc.models, buf, atlas: await holdAtlas(file, pack, lean) };
}

export async function buildNightTrees(d: VegDriver, track: TrackRuntime, file = PACK): Promise<NightTrees> {
  const { ctx, field } = d, view = d.view!, q = ctx.params.raw;
  const kit = await load(file, leanMemory(q) ? leanFor(ctx.renderer, ctx.quality.level) : null);
  const pipe = ctx.services.get<{ pipeline?: { post?: unknown } }>('render')?.pipeline;
  const tone = new Tone(pipe?.post as PostLike | undefined);
  tone.update();
  const mat = nightMaterial(kit.atlas.map, kit.atlas.width, kit.atlas.height, tone, kit.atlas.more);
  const named = q.get('nightbough') ?? '';
  let look: NightLook = { ...LOOKS[Object.hasOwn(LOOKS, named) ? named : DEFAULT] };
  mat.set(look);

  // Coarse route samples find candidates cheaply.
  const line: { x: number; z: number; s: number }[] = [];
  for (let s = 0; s < track.length; s += 12) { const m = track.sampleAt(s); line.push({ x: m.center.x, z: m.center.z, s }); }
  const box: [number, number, number, number] = [Math.min(...line.map((p) => p.x)) - 90, Math.min(...line.map((p) => p.z)) - 90, Math.max(...line.map((p) => p.x)) + 90, Math.max(...line.map((p) => p.z)) + 90];
  const byForm = new Map<string, number[]>();
  kit.models.forEach((m, i) => byForm.set(m.form, [...(byForm.get(m.form) ?? []), i]));

  const known = new Map<string, Tree | null>();
  const place = (i: number): Tree | null => {
    const D = field.d, info = INFO[D.sp[i]], form = CAST[info.id], fit = D.custom[i] ? refittedIn(field)?.sizes.get(i) : undefined;
    if ((!form && !fit) || D.indoor[i]) return null;
    const x = D.x[i], y = D.y[i], z = D.z[i], key = `${info.id}:${x}:${y}:${z}:${D.scale[i]}:${fit ? `${fit.height}:${fit.crown}:${fit.light}` : ''}`;
    const had = known.get(key);
    if (had !== undefined) return had && { ...had, i };
    let best = 1e9, hint = 0;
    for (const p of line) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < best) { best = e; hint = p.s; } }
    let t: Tree | null = null;
    if (best < 100 * 100) {
      const m = track.project({ x, y, z }, hint);
      const gap = Math.abs(m.lateral) - ((m.lateral > 0 ? m.left?.halfWidth : m.right?.halfWidth) ?? m.halfWidth);
      const rise = y - m.center.y;
      if (gap < REACH && gap > -1 && Math.abs(rise) < 12) {
        const H = info.height * D.scale[i], W = info.crown * D.scale[i] * D.spread[i];
        const u = (k: number) => hash01(x + k * 3.1, z - k * 1.7);
        // Refitted trees keep the size their plan gives them.
        const own = fit ? fitForm(kit.models, info.id, fit.height, fit.crown, u(1)) : null;
        if (!own && !form) { known.set(key, null); return null; }
        const list = own ? [own.m] : byForm.get(H < 10.5 && W < 6.5 ? 'young-street-tree' : H < 12.5 && W < 11 && form !== 'gelam' ? 'street-tree' : form === 'rain-tree' && W < H * 1.15 ? 'angsana' : form)!;
        const mi = list[Math.floor(u(1) * list.length)], M = kit.models[mi];
        const s = own ? own.s : clamp((H * (form === 'mahogany' ? 0.9 : 0.96) * (0.93 + 0.1 * u(8))) / M.h, 0.5, 1.8), spread = own ? own.spread : clamp((W * (0.82 + 0.12 * u(9))) / (M.w * s), 0.78, 1.2), r = (M.w * s * spread) / 2;
        // Keep crowns over the racing surface above 5 m.
        const lift = gap < r * 0.8 ? clamp(5.2 - rise - M.clear * s, 0, 2.5) : own ? 0 : clamp(5.4 - M.clear * s, 0, 1.2);
        // Without a rig nearby, light is taken to come from over the track, turned a little along the route.
        const along = (u(2) - 0.5) * 1.0, tx = m.center.x - x, tz = m.center.z - z, tl = Math.hypot(tx, tz) || 1;
        const lx = tx / tl + m.tangent.x * along, lz = tz / tl + m.tangent.z * along, ll = Math.hypot(lx, lz) || 1;
        t = { own: !!own, light: own ? fit?.light : undefined, i, x, y, z, m: mi, s, spread, lift, r, h: M.h * s + lift, cos: lx / ll, sin: lz / ll,
          gap: gap - r * 0.5, block: 0, tx: lx / ll, tz: lz / ll, lit: -1, top: 12 - rise, sx: 0, sy: 0, sz: 0, turn: own ? fitTurn(u(11)) : -0.25 + 0.7 * u(11), fx: m.tangent.x, fz: m.tangent.z, at: m.lateral > 0 ? m.s : m.s + 1e5,
          beat: u(3), seed: u(3),
          tone: 0.85 + 0.3 * u(4), hue: (u(5) - 0.5) * 1.6, ph: (0.05 + 0.95 * u(6)) * (u(7) < 0.5 ? -1 : 1) };
      }
    }
    known.set(key, t);
    return t && { ...t };
  };

  const byHand = (q: HandTree, sh?: HandShade): Tree | null => {
    const mi = kit.models.findIndex((m) => `${m.form}:${m.v}` === q.model);
    if (mi < 0) return null;
    const M = kit.models[mi], s = clamp((q.height - q.clear) / (M.h - M.clear), 0.5, 1.8), spread = clamp(q.crown / (M.w * s), 0.7, 1.3);
    const lift = q.height - M.h * s, r = (M.w * s * spread) / 2, cos = Math.cos(q.face), sin = Math.sin(q.face);
    const u = (k: number) => hash01(q.x + k * 3.1, q.z - k * 1.7), low = M.clear * s + lift;
    const vary = sh?.vary ?? 1;
    return { own: true, hand: true, pool: sh ? -r * sh.pool : undefined, held: 0.5, light: q.light, i: -1, x: q.x, y: q.y, z: q.z, m: mi, s, spread, lift, r, h: q.height, cos, sin,
      gap: 0, block: 0, tx: cos, tz: sin, lit: 1, top: 12, sx: q.x + cos * r, sy: q.y + clamp(12, low + (q.height - low) * 0.2, low + (q.height - low) * 0.65), sz: q.z + sin * r,
      turn: 0, fx: 0, fz: 0, at: 0, beat: 0.5, seed: u(3), tone: 1 + (u(4) - 0.5) * 0.24 * vary, hue: (u(5) - 0.5) * 1.4 * vary, ph: (0.05 + 0.95 * u(6)) * (q.mirror ? -1 : 1) };
  };

  const root = new THREE.Group(); root.name = 'nightbough-trees'; root.matrixAutoUpdate = false;
  const times = kit.models.map(() => ({ value: new THREE.Vector4() }));
  const mats = kit.models.map((m, i) => mat.make(m.ext, m.clear, times[i], [m.w / 2, m.h]));
  const CAP = 256;
  const layers = kit.models.map((m, mi) => m.lods.map((l, k) => {
    const g = new THREE.InstancedBufferGeometry(), b = kit.buf;
    g.setAttribute('nfP', new THREE.BufferAttribute(new Int16Array(b, l.p, l.n * 4), 4, true));
    g.setAttribute('nfU', new THREE.BufferAttribute(new Uint16Array(b, l.u, l.n * 2), 2, true));
    g.setAttribute('nfL', new THREE.BufferAttribute(new Uint8Array(b, l.l, l.n * 4), 4, true));
    g.setAttribute('nfR', new THREE.BufferAttribute(new Int8Array(b, l.r, l.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, l.i, l.ni), 1));
    const inst = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP * 16), 16).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('nfA', new THREE.InterleavedBufferAttribute(inst, 4, 0));
    g.setAttribute('nfB', new THREE.InterleavedBufferAttribute(inst, 4, 4));
    g.setAttribute('nfC', new THREE.InterleavedBufferAttribute(inst, 4, 8));
    g.setAttribute('nfD', new THREE.InterleavedBufferAttribute(inst, 4, 12));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mats[mi]);
    mesh.name = `nightbough-${m.form}-${m.v}-${k}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.renderOrder = -5 + k;
    mesh.userData.noMerge = true; mesh.userData.noCull = true; mesh.userData.noReflection = true; mesh.userData.reflection = false;
    root.add(mesh);
    return { g, inst, mesh, n: 0, tris: l.ni / 3 };
  }));

  const rig = new Rig(ctx.scene, line);
  // Turn each tree's lit side to the floods that reach it.
  const aim = () => {
    const got = trees.map((t) => rig.at(t.x, t.y + Math.min(t.h * 0.65, 11), t.z, t.r));
    trees.forEach((t, i) => {
      if (t.hand) return;
      const q = got[i];
      // Partly measured against the best-lit neighbour, so every stretch has lit and shaded crowns.
      let most = q.e;
      trees.forEach((o, j) => { if ((o.held === undefined || t.held !== undefined) && Math.abs(o.x - t.x) < 45 && Math.abs(o.z - t.z) < 45) most = Math.max(most, got[j].e); });
      t.lit = rig.count ? 0.75 * (q.e / 0.5) + 0.25 * (q.e / Math.max(most, 0.5)) : -1;
      if (q.e > 0) t.top = clamp(q.y - t.y, 6, 16);
      const w = smoothstep(t.lit, 0.05, 0.3) * 2, ax = t.tx + q.dx * w, az = t.tz + q.dz * w, l = Math.hypot(ax, az) || 1;
      // Light crosses the row from the lamps, shifted a little along it per tree, so drivers see the lit side at an angle.
      let cx = ax / l, cz = az / l;
      const f0 = cx * t.fx + cz * t.fz;
      cx -= t.fx * f0; cz -= t.fz * f0;
      let cl = Math.hypot(cx, cz);
      if (cl < 0.3) { const f1 = t.tx * t.fx + t.tz * t.fz; cx = t.tx - t.fx * f1; cz = t.tz - t.fz * f1; cl = Math.hypot(cx, cz) || 1; }
      const bx = cx / cl + t.fx * t.turn, bz = cz / cl + t.fz * t.turn, bl = Math.hypot(bx, bz);
      t.cos = bx / bl; t.sin = bz / bl;
      // The brightest patch sits on the crown's edge toward that lamp, near lamp height.
      const M = kit.models[t.m], low = M.clear * t.s + t.lift;
      t.sx = t.x + t.cos * t.r; t.sz = t.z + t.sin * t.r;
      t.sy = t.y + clamp(t.top, low + (t.h - low) * 0.2, low + (t.h - low) * 0.65);
    });
    // Neighbouring crowns along a side alternate between catching the light and sitting back in shade.
    // Trees a refit left alone keep their turn, so the rest of the lap is lit as before.
    alternate([...trees.filter((t) => !t.own && t.held === undefined), ...gone]);
    for (const t of trees) if (t.held !== undefined) t.beat = t.held;
    alternateRows(trees.filter((t) => t.own && !t.hand));
    // Crowns between a tree and its light take some of it.
    for (const t of trees) {
      let b = 0;
      for (const o of trees) {
        const dx = o.x - t.x, dz = o.z - t.z;
        if (o === t || o.hand || Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
        const along = dx * t.cos + dz * t.sin, side = Math.abs(dx * t.sin - dz * t.cos);
        if (along > 2 && along < 35 && o.h > t.h * 0.6) b = Math.max(b, 1 - smoothstep(side, o.r * 0.4, o.r + t.r * 0.4));
      }
      t.block = b;
    }
  };
  let trees: Tree[] = [], gone: Tree[] = [], unhide: (() => void) | null = null, seen = -1, masks = -1, on = false, sig = '', masking = true;
  const collect = () => {
    field.sync();
    const D = field.d, next: Tree[] = [], took: Tree[] = [], fit = refittedIn(field);
    // Look past our own mask, so trees that others hide later are given up too.
    masking = false;
    field.forCells(box[0], box[1], box[2], box[3], (c) => {
      if (c.tall <= 0) return;
      const one = (i: number) => {
        if ((!CAST[INFO[D.sp[i]].id] && !fit?.sizes.has(i)) || !field.present(i)) return;
        const hid = !!D.hidden[i] && field.hiddenBy(i);
        if (hid && !fit?.took(i) && !(handSets.list.size && [...handSets.list].some((h) => h.took(i)))) return;
        const t = place(i); if (t && heldBeats.size && D.custom[i]) t.held = heldBeats.get(beatKey(t.x, t.z));
        if (t) (hid ? took : next).push(t);
      };
      for (let i = c.start; i < c.end; i++) one(i);
      c.extra?.forEach(one);
    });
    masking = true;
    for (const h of handSets.list) {
      if (h.shade) mat.hand(h.shade.sat, h.shade.falloff, h.shade.stray, h.shade.core);
      for (const q of h.trees) { const t = byHand(q, h.shade); if (t) next.push(t); }
    }
    const s = next.map((t) => `${t.i}@${t.x.toFixed(1)},${t.y.toFixed(1)}${t.own ? `,${t.m},${t.s.toFixed(2)},${t.spread.toFixed(2)},${t.light}` : ''}`).join(';') + (took.length ? `|${took.map((t) => t.i).join()}` : '') + (handSets.version ? `#${handSets.version}` : '');
    if (s === sig) return;
    sig = s; trees = next; gone = took;
    rig.sync(); aim();
    apply(on, true);
  };
  const apply = (want: boolean, force = false) => {
    if (want === on && !force) return;
    on = want; unhide?.(); unhide = null;
    if (on && trees.length) {
      const set = new Map(trees.filter((t) => !t.hand).map((t) => [t.i, t])), D = field.d;
      unhide = field.hide({ bounds: box, plant: (i) => { const t = masking ? set.get(i) : undefined; return !!t && t.x === D.x[i] && t.z === D.z[i]; } });
    }
    root.visible = on; last.x = 1e9; seen = field.version; masks = field.maskVersion;
    view.snap();
  };

  let wide = false;
  const fr = new THREE.Frustum(), M4 = new THREE.Matrix4(), eye = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(), lastF = new THREE.Vector3(), sph = new THREE.Sphere();
  const order: number[] = [], dist: number[] = [];
  const rich = ctx.quality.level > 1 ? 1.4 : 1;
  const select = (cam: THREE.Camera) => {
    if (!on) return;
    tone.update();
    const now = ctx.params.manual ? 0 : performance.now() / 1000;
    for (const t of times) t.value.z = now % 1000;
    cam.updateMatrixWorld();
    eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(fwd);
    if (wide === view.omni && eye.distanceToSquared(last) < 4 && fwd.dot(lastF) > 0.995) return;
    last.copy(eye); lastF.copy(fwd); wide = view.omni;
    fr.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    for (const l of layers) for (const k of l) k.n = 0;
    order.length = 0;
    trees.forEach((t, i) => {
      const e = (dist[i] = Math.hypot(t.x - eye.x, t.z - eye.z));
      if (e > LOD_AT[2]) return;
      sph.center.set(t.x, t.y + t.h / 2, t.z); sph.radius = Math.max(t.r, t.h / 2) + 5 + e * 0.1;
      if (view.omni || fr.intersectsSphere(sph)) order.push(i);
    });
    order.sort((a, b) => dist[a] - dist[b]);
    let spent = 0;
    const lod = rich * view.rangeScale;
    for (const i of order) {
      const t = trees[i], e = dist[i] - t.r * 0.5, L = layers[t.m];
      let k = e < LOD_AT[0] * lod ? 0 : e < LOD_AT[1] * lod ? 1 : 2;
      if (k === 0) { if (spent > NEAR_TRIS * lod) k = 1; else spent += L[0].tris; }
      const l = L[k];
      if (l.n >= CAP) continue;
      const near = 1 - smoothstep(t.gap, 0, look.reach);
      // Capped beside the lamps so crowns keep detail, with a little light left on those behind.
      const got = (t.lit < 0 ? near : Math.min(1.2, t.lit) * (0.25 + 0.75 * near)) ** look.spread;
      const flood = t.light ?? (look.far + (1 - look.far) * got) * (1 - 0.6 * t.block) * 2 ** (look.beat * (t.beat - 0.5) * 2);
      (l.inst.array as Float32Array).set([t.x, t.y, t.z, t.s, t.cos, t.sin, t.spread, t.lift, flood, t.tone, t.hue, t.ph, t.sx, t.sy, t.sz, t.pool ?? Math.max(3.5, t.r * 1.1)], l.n++ * 16);
    }
    for (const L of layers) for (const l of L) {
      l.g.instanceCount = l.n; l.mesh.visible = l.n > 0;
      if (l.n) { l.inst.clearUpdateRanges(); l.inst.addUpdateRange(0, l.n * 16); l.inst.needsUpdate = true; }
    }
  };

  let enabled = true, wait = 0, dead = false, hands = handSets.version;
  const dark = () => enabled && ctx.env.night > 0.5;
  collect();
  if (view.prewarm && !ctx.params.manual) {
    const probe = layers[0][0]; probe.mesh.visible = true; probe.g.instanceCount = 1;
    await view.prewarm(root).catch(() => null);
    probe.mesh.visible = false; probe.g.instanceCount = 0;
  }
  view.root.add(root);
  apply(dark(), true);
  const wF = wrap(view, 'onFrame'), prev = wF.below;
  const hook = (cam: THREE.Camera) => { prev?.(cam); if (dead) return; if (hands !== handSets.version) { hands = handSets.version; collect(); } if (dark() !== on) apply(dark()); select(cam); };
  wF.set(hook);
  select(ctx.camera);

  const stats = () => {
    let tris = 0, draws = 0; const per = [0, 0, 0];
    for (const L of layers) L.forEach((l, k) => { tris += l.n * l.tris; draws += l.n ? 1 : 0; per[k] += l.n; });
    return { trees: trees.length, lamps: rig.count, tris, draws, per, texMB: +(kit.atlas.bytes / 1048576).toFixed(1) };
  };
  const w = window as unknown as Record<string, unknown>;
  const api = {
    stats, looks: LOOKS, trees: () => trees,
    set(l: string | Partial<NightLook>) { look = { ...LOOKS[DEFAULT], ...(typeof l === 'string' ? LOOKS[l] : l) }; mat.set(look); last.x = 1e9; select(ctx.camera); },
    show(v: boolean) { enabled = v; apply(dark()); select(ctx.camera); },
  };
  if (q.has('vegdebug')) w.__nightbough = api;
  return {
    update() {
      if (--wait > 0 && !ctx.params.manual && hands === handSets.version) return;
      wait = 30;
      if (field.version !== seen || field.maskVersion !== masks || hands !== handSets.version) { hands = handSets.version; collect(); seen = field.version; masks = field.maskVersion; }
      const n = rig.count;
      if (rig.sync() && rig.count !== n) { aim(); last.x = 1e9; }
    },
    dispose() {
      dead = true;
      wF.off();
      unhide?.(); root.removeFromParent();
      for (const L of layers) for (const l of L) l.g.dispose();
      mats.forEach((m) => m.dispose()); kit.atlas.release();
      if (w.__nightbough === api) delete w.__nightbough;
    },
  };
}
