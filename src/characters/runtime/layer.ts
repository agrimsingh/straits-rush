import type { QualitySettings } from '../../core/quality';
import { budgetTier } from '../../perf/budgets';
import { prewarm, prewarmBlock } from '../../perf/precompile';
import type { OutputState } from '../../perf/precompile/glBackend';
import { env } from '../../render/lighting/shared';
import { CLIP, FLAG } from '../../world/crowds/shared/contract';
import type { Look } from '../../world/crowds/people/looks';
import { P } from '../../world/crowds/people/parts';
import type { CharacterDef, LodName } from '../shared/format';
import type { NearLayer, SeamFrame, SeamHost } from '../shared/seam';
import { assigner, type Assigner } from './assign';
import type { StageHook } from './config';
import { FootShadows } from './contact';
import { newState, type Resident } from './batch';
import { levelFor, Library, piecesOf, planTextures, resident, type Figure } from './library';
import { loadSet, type LoadedSet } from './loader';
import { inCrowd, lookTints, matchLook, ownTints, tintInto } from './match';
import { POSE_SIZE, PoseSolver } from './pose';
import { Pose } from '../../world/crowds/people/rig';
import { GRIP, propOf, type PropKind } from './props';
import { Secondary } from './secondary';
import { standInLook } from './standin';
import { STREAM, TIERS, type TierPlan } from './tiers';

const XFADE = 0.35, HAND = 0.5;
/** Least distance between two recoloured copies of one character. */
const APART = 6;
/** Updates out of view before an unassigned person counts as new. */
const AWAY = 240;
/** Beyond this a person is a few pixels tall, so a late manifest may still dress them. */
const LATE = 45;
const bindPose = new Pose();
interface Track { look: Look; fig: Figure | null; tint: Float32Array; sec: Secondary; lvl: number; from: Resident | null; cur: Resident | null; xf: number; seen: number; on: boolean; gen: number; propTint: Map<PropKind, Float32Array>;
  /** Weight of the baked figure across a hand-over. */
  mix: number;
  /** Colours the crowd figure wears for this character. */
  worn: Look | null; dressed: boolean; x: number; y: number; z: number; uid: number }

export interface CharLayer extends NearLayer {
  readonly ready: Promise<void>;
  readonly set: LoadedSet | null;
  enabled: boolean;
  stats(): Record<string, number | string>;
  /** Figures drawn last frame. */
  list(): { uid: number; id: string; x: number; y: number; z: number; mix: number }[];
  /** Debug: hold every figure on the crowd renderer while keeping its matched colours. */
  hold: boolean;
  /** Resolves when every character asked for so far has arrived. */
  idle(): Promise<void>;
  /** Debug: load every character of a streamed set that fits. */
  preload(): Promise<void>;
  /** Debug: skip hand-over fades. */
  snap: boolean;
}

export function createLayer(host: SeamHost, name: string, hook: StageHook | null, early?: Promise<LoadedSet | null>): CharLayer {
  const { ctx } = host;
  const capture = !!ctx.params?.manual || !!hook;
  const raw = ctx.params?.raw;
  const loose = raw?.get('charmatch') === 'any';
  const tier0 = ctx.quality ? budgetTier(ctx.quality) : 'medium', pool = STREAM[tier0];
  let plan: TierPlan = TIERS[tier0];
  /** Set for streamed sets. */
  let who: Assigner | null = null, warmState = 'off', props: Promise<unknown> = Promise.resolve();
  /** Per figure and entry of plan.lods: the level to fetch and its triangle count. */
  const levels = new Map<Figure, { lod: LodName; tris: number; scale: number }[]>();
  const solver = new PoseSolver(host.bank), pose = new Float32Array(POSE_SIZE), S = newState();
  let feet: FootShadows | null = null;
  let lib: Library | null = null, set: LoadedSet | null = null, live = false, gone = false;
  const figs: Figure[] = [], defs: CharacterDef[] = [];
  const tracks = new Map<number, Track>();
  /** When each unassigned person was last in view. */
  const viewed = new Map<number, number>();
  /** The one figure each unrecoloured character is bound to. */
  const owner = new Map<Figure, Track>();
  let shown: Track[] = [], last: Track[] = [];
  let F: SeamFrame, frame = 0, spent = 0, allow = 0, count = 0, reachK = 1, gen = 0;
  const per = [0, 0, 0, 0];
  let manifestMs = 0;
  let loadMs = 0, worst = 0, booting = false, open = false, camX = NaN, camZ = NaN;

  const choose = (all: CharacterDef[]) => {
    if (hook) return all;
    const c = all.filter(inCrowd);
    // Keep the authored order but spread across sex and age first.
    const seen = new Set<string>(), first: CharacterDef[] = [], rest: CharacterDef[] = [];
    for (const d of c) { const k = d.sex + d.age + d.group; (seen.has(k) ? rest : first).push(d); seen.add(k); }
    return [...first, ...rest].slice(0, plan.chars);
  };

  /** Compile and draw the program off screen before the probe shows it, so the first draw doesn't stall a frame. */
  const warm = async (L: Library, wait: boolean) => {
    if (capture || !ctx.params?.raw || prewarmBlock(ctx)) return;
    const b = L.batch;
    b.warming = true;
    const job = (async () => {
      let r = await prewarm(b.mesh, { timeoutMs: 4000 });
      for (let i = 0; i < 100 && r.status === 'queued' && !gone; i++) { await new Promise((k) => setTimeout(k, 50)); r = await prewarm(b.mesh, { timeoutMs: 4000 }); }
      warmState = r.status;
      // The warmer knows the format of the target the scene is drawn into.
      const out = (ctx.services?.get('perfPrewarm') as { gl?: { output?: OutputState } } | undefined)?.gl?.output;
      if (r.status === 'done' && !gone && out?.offscreen && ctx.renderer && await b.warmDraw(ctx.renderer, ctx.scene, ctx.views?.[0]?.camera ?? ctx.camera, out)) warmState = 'drawn';
    })().catch(() => { warmState = 'error'; }).finally(() => { b.warming = false; });
    // Startup may absorb this, within the cap on the startup wait.
    if (wait) await job;
  };

  const attach = (L: Library) => {
    if (ctx.renderer) L.batch.guard = ctx.renderer;
    L.batch.mesh.matrixAutoUpdate = false; host.root.add(L.batch.mesh);
    feet = new FootShadows(hook ? 96 : 48); feet.mesh.matrixAutoUpdate = false; host.root.add(feet.mesh);
    live = true;
  };

  const planLevels = () => {
    levels.clear();
    for (const f of figs) levels.set(f, plan.lods.map((w, k) => {
      const lod = levelFor(set!, f.def, w) ?? w;
      const tris = piecesOf(set!, f.def, lod).reduce((a, p) => a + (p.part.prop ? 0 : (p.l.tris || 1000) * (set!.set.textures[p.l.tex]?.doubleSided ? 2 : 1)), 0);
      // Footprints follow the pool the layer was built with.
      const i = TIERS[tier0].lods.indexOf(w);
      return { lod, tris, scale: pool.scale[i >= 0 ? i : Math.min(k, pool.scale.length - 1)]! };
    }));
  };
  const fetchLevel = (f: Figure, k: number, limit = 3) => {
    const l = levels.get(f)?.[k];
    if (l && lib!.pending < limit && lib!.canStream(f, l.lod)) void lib!.stream(f, l.lod, l.scale);
  };

  /** Streamed set: only the manifest is needed before people can be assigned. */
  const openStream = async (s: LoadedSet, t0: number) => {
    const items = plan.max.reduce((a, b) => a + b, 0) * 3;
    const L = (lib = new Library(s, { size: pool.size, surfSize: pool.surf, layers: pool.layers, items, verts: pool.verts, indices: 3 * (plan.extra + 160000 * (plan.rich ? 2 : 1)), rich: plan.rich, aniso: plan.aniso, evict: true, sharedScale: pool.shared, extraProps: true }, !capture));
    for (const c of s.set.characters) { figs.push(L.shell(c)); defs.push(c); }
    planLevels();
    who = assigner(s.set, loose);
    manifestMs = performance.now() - t0;
    const warmed = warm(L, true);
    attach(L);
    props = L.loadProps('near', true).catch(() => null);
    await (capture ? props : warmed);
  };

  const load = async () => {
    const t0 = performance.now();
    set = await (early ?? loadSet(name));
    if (!set || gone) return;
    if (set.set.stream && !hook) {
      if (set.set.characters.some(inCrowd)) await openStream(set, t0);
      loadMs = Math.max(1, performance.now() - t0);
      return;
    }
    const chars = choose(set.set.characters);
    if (!chars.length) return;
    const lods: LodName[] = hook ? (hook.lod ? [hook.lod] : ['hero', 'near', 'mid', 'far']) : plan.lods;
    const keys = new Set<string>(); let tris = 0;
    for (const c of chars) for (const l of new Set(lods.map((w) => levelFor(set!, c, w)))) if (l) for (const p of piecesOf(set, c, l)) { keys.add(p.l.tex); tris += p.l.tris || 2000; }
    const items = hook ? 96 : plan.max.reduce((a, b) => a + b, 0) * 3;
    const opts = hook
      ? { size: 2048, surfSize: 1024, layers: Math.min(16, Math.max(2, Math.ceil(keys.size * (keys.size > 12 ? 0.25 : 1)) + 1)), scales: planTextures(set, chars, lods, Math.min(16, keys.size + 1)), items, verts: Math.min(2.5e6, Math.max(50000, tris * 2.2)), indices: 3e6, rich: raw?.get('rich') !== '0', castShadow: true, aniso: 8 }
      : { size: plan.size, surfSize: plan.surf, layers: Math.min(plan.layers, keys.size + 1), scales: planTextures(set, chars, lods, Math.min(plan.layers, keys.size + 1)), items, verts: plan.verts, indices: 3 * (plan.extra + 160000 * (plan.rich ? 2 : 1)), rich: plan.rich, aniso: plan.aniso };
    const L = (lib = new Library(set, { ...opts, extraProps: true }, !capture));
    await L.loadProps();
    await warm(L, (globalThis as { __game?: { isReady?: boolean } }).__game?.isReady !== false);
    if (gone) return;
    attach(L);
    for (const c of chars) {
      const f = await L.figure(c, lods);
      if (gone) return;
      if (f) { figs.push(f); defs.push(c); gen++; }
      if (!capture) await new Promise((r) => setTimeout(r, 30));
    }
    set.forget();
    loadMs = performance.now() - t0;
  };

  const track = (g: { uid: number; look: Look }): Track => {
    let t = tracks.get(g.uid);
    if (!t) { t = { look: g.look, fig: null, tint: new Float32Array(24).fill(1), sec: new Secondary((g.uid % 997) / 997), lvl: -1, from: null, cur: null, xf: 1, seen: -9, on: false, gen: -1, propTint: new Map(), mix: 0, worn: null, dressed: false, x: 0, y: 0, z: 0, uid: g.uid }; tracks.set(g.uid, t); }
    if (t.look !== g.look || t.gen < 0 || (!t.fig && t.gen !== gen)) {
      t.look = g.look; t.gen = gen;
      if (hook) { const id = hook.pin.get(g.uid); t.fig = figs.find((f) => f.def.id === id) ?? null; }
      else { bind(t, -1, false); t.on = false; return t; }
      if (t.fig) {
        tintInto(t.tint, t.fig.base, { ...ownTints(t.fig.def), ...hook!.tints });
      }
      t.propTint.clear(); t.lvl = -1; t.cur = t.from = null; t.mix = 0;
    }
    return t;
  };

  const unique = (f: Figure) => !f.def.recolor || f.base.top === undefined;
  const release = (t: Track) => { if (t.fig && owner.get(t.fig) === t) owner.delete(t.fig); };
  const bind = (t: Track, i: number, now: boolean) => {
    release(t);
    t.fig = i >= 0 ? figs[i]! : null; t.worn = null; t.dressed = false; t.lvl = -1; t.cur = t.from = null; t.mix = 0; t.propTint.clear();
    if (!t.fig) return;
    const d = t.fig.def;
    if (unique(t.fig)) { owner.set(t.fig, t); t.worn = standInLook(d, t.look, t.fig.cut ?? null); t.dressed = now; }
    tintInto(t.tint, t.fig.base, { ...ownTints(d), ...(d.recolor ? lookTints(d, t.look) : null) }, !!d.recolor);
  };
  const reach = () => plan.dist[plan.dist.length - 1]! * reachK;
  const taken = (i: number) => owner.has(figs[i]!);
  const crowded = (t: Track) => {
    for (const list of [shown, last]) for (const o of list) if (o !== t && o.fig === t.fig && o.on && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < APART * APART) return true;
    return false;
  };

  const near = () => Math.max(reach() * 1.3, 18);
  const reset = () => { tracks.clear(); owner.clear(); viewed.clear(); };
  const settle = (t: Track, dist: number) => {
    if (t.look.fan || lib!.batch.failed) return;
    const i = matchLook(defs, t.look, loose, taken, true);
    if (i < 0) return;
    // Keep characters for people who are likely to come near.
    if (dist > near()) return;
    bind(t, i, true);
  };

  /** The track of a person in a streamed set, made on first need. */
  const follow = (uid: number, look: Look): Track | undefined => {
    let t = tracks.get(uid);
    if (t && t.look === look) return t;
    const a = who!.assign(look);
    if (!a) { if (t) tracks.delete(uid); return undefined; }
    t = { look, fig: null, tint: new Float32Array(24).fill(1), sec: new Secondary((uid % 997) / 997), lvl: -1, from: null, cur: null, xf: 1, seen: -9, on: false, gen, propTint: new Map(), mix: 0, worn: null, dressed: false, x: 0, y: 0, z: 0, uid };
    tracks.set(uid, t);
    const f = (t.fig = figs[a.index]!), d = f.def;
    t.worn = who!.dress(look); t.dressed = true;
    tintInto(t.tint, f.base, { ...ownTints(d), ...(d.recolor ? lookTints(d, look) : null) }, !!d.recolor);
    return t;
  };
  /** One copy of a character that can't be recoloured at a time. */
  const twin = (t: Track) => {
    for (const list of [shown, last]) for (const o of list) if (o !== t && o.fig === t.fig && o.on) return true;
    return false;
  };

  const prop = (t: Track, k: PropKind) => {
    const p = lib!.propFor(t.fig!, k);
    if (!p) return;
    let tint = t.propTint.get(k);
    if (!tint) {
      tint = new Float32Array(24);
      const c = k === 'umbrella' ? t.look.umbrella : t.look.bag;
      tintInto(tint, p.base, { bag: c, accent: c, top: c });
      t.propTint.set(k, tint);
    }
    const keep = S.tint; S.tint = tint; lib!.batch.push(p.r, pose, S); S.tint = keep;
    spent += p.r.b.tris;
  };

  const self: CharLayer = {
    assign: (look) => who?.assign(look) ?? null,
    idle: async () => { await props; await lib?.idle(); },
    preload: async () => {
      await props;
      for (let k = plan.lods.length - 1; k >= 0; k--) await Promise.all(figs.map((f) => { const l = levels.get(f)?.[k]; return l && inCrowd(f.def) ? lib!.stream(f, l.lod, l.scale) : null; }));
    },
    ready: Promise.resolve(), get set() { return set; }, enabled: true, hold: false, snap: false, ownShadow: !!hook, get maxLod() { return hook || plan.reach ? 2 : 1; },
    stats: () => ({ set: name, loaded: figs.length, figures: count, triangles: spent, allowance: Math.round(allow), draws: (lib && lib.batch.n ? 1 : 0) + (feet?.n ? 1 : 0), gpuMB: lib ? +(lib.batch.bytes / 1048576).toFixed(1) : 0, texMB: lib ? +(lib.tex.bytes / 1048576).toFixed(1) : 0, downloadMB: set ? +(set.bytes / 1048576).toFixed(2) : 0, loadMs: Math.round(loadMs), manifestMs: Math.round(manifestMs), worstMs: +worst.toFixed(2), l0: per[0]!, l1: per[1]!, l2: per[2]!, drawable: lib?.batch.drawable ? 1 : 0, resident: lib?.resident ?? 0, pending: lib?.pending ?? 0, texFill: lib ? +lib.tex.fill.toFixed(2) : 0, vertFill: lib ? +lib.batch.fill.toFixed(2) : 0, buildMs: +(lib?.worstBuild ?? 0).toFixed(1), warm: warmState }),
    list: () => [...tracks.values()].filter((t) => t.fig && t.seen === frame && (t.mix > 0 || (self.hold && t.dressed))).map((t) => ({ uid: t.uid, id: t.fig!.def.id, x: t.x, y: t.y, z: t.z, mix: t.mix })),
    begin(f) {
      F = f; frame++; spent = 0; count = 0; per.fill(0);
      const sw = last; last = shown; shown = sw; shown.length = 0;
      if (!live) return;
      lib!.batch.begin(); feet?.begin(); lib!.now = frame;
      if (f.focus) lib!.batch.prepareSoft(capture || prewarmBlock(ctx) ? null : (o) => prewarm(o, { timeoutMs: 4000 }));
      allow = f.budget * plan.share + plan.extra * (f.race ? 0.4 : 1);
      if (f.race) allow *= 0.6;
      reachK = (f.race ? 0.7 : 1) * (1 + 0.4 * f.frame.indoor);
      const w = globalThis as { __game?: { isReady?: boolean } };
      booting = !!w.__game && w.__game.isReady === false;
      const e = f.frame.camera.matrixWorld.elements, cx = e[12]!, cz = e[14]!;
      // A teleport starts over.
      if (Math.hypot(cx - camX, cz - camZ) > 40) { reset(); open = true; }
      camX = cx; camZ = cz;
      // So does a repopulated crowd.
      if (!hook && self.enabled && owner.size && F.frame.dt === 0) {
        let kept = false; const ids = new Set<number>(); for (const t of owner.values()) ids.add(t.uid);
        for (let i = 0; i < f.buf.count && !kept; i++) kept = ids.has(f.buf.uid[i]!);
        if (!kept) { reset(); open = true; }
      }
      if (who) {
        // Fetch the coarse level of people about to come into range, in view or not.
        if (self.enabled && f.lookAt && !f.race && (frame & 15) === 0 && lib!.pending < 2) {
          const b = f.buf, R = reach() * 1.5, k = plan.lods.length - 1;
          for (let i = 0; i < b.count && lib!.pending < 2; i++) {
            const dx = b.x[i]! - cx, dz = b.z[i]! - cz;
            if (dx * dx + dz * dz > R * R || frame - (viewed.get(b.uid[i]!) ?? -1e9) <= AWAY) continue;
            const a = who.assign(f.lookAt(i));
            if (!a) continue;
            const g = figs[a.index]!, l = levels.get(g)![k]!;
            if (g.lods[l.lod]) lib!.touch(g.lods[l.lod]); else fetchLevel(g, k, 2);
          }
        }
      } else if (self.enabled && !hook && figs.length && (frame & 31) === 0) {
        const b = f.buf, R = near(), alive = new Set<number>(), cand: number[] = [];
        for (let i = 0; i < b.count; i++) {
          const u = b.uid[i]!, d = Math.hypot(b.x[i]! - cx, b.z[i]! - cz), t = tracks.get(u);
          alive.add(u);
          if (t && t.fig && ((d > R * 2 && frame - t.seen > 120) || frame - t.seen > 600)) { release(t); tracks.delete(u); }
          else if (d < R && d > 4 && Math.abs(b.speed[i]!) > 0.3 && (!t || (!t.fig && frame - t.seen > 60)) && frame - (viewed.get(u) ?? -1e9) > 60) {
            // Only walkers heading this way.
            const h = b.heading[i]!;
            if ((-Math.sin(h) * (cx - b.x[i]!) - Math.cos(h) * (cz - b.z[i]!)) / d > 0.5) cand.push(i);
          }
        }
        for (const t of owner.values()) if (!alive.has(t.uid)) { release(t); tracks.delete(t.uid); }
        // Choose among people out of view, nearest first.
        if (f.lookAt && !f.race && !open && !booting && owner.size < figs.length) {
          const d2 = (i: number) => (b.x[i]! - cx) ** 2 + (b.z[i]! - cz) ** 2;
          cand.sort((i, j) => d2(i) - d2(j));
          for (const i of cand.slice(0, 40)) {
            if (owner.size >= figs.length) break;
            const u = b.uid[i]!;
            const look = f.lookAt(i);
            if (matchLook(defs, look, loose, taken, true) < 0) continue;
            const t = track({ uid: u, look }); t.seen = frame - 100;
            settle(t, Math.sqrt(d2(i)));
          }
        }
      }
      if ((frame & 255) === 0) for (const [k, t] of tracks) if (frame - t.seen > 1800) { release(t); tracks.delete(k); }
      if ((frame & 255) === 0) for (const [k, s] of viewed) if (frame - s > AWAY) viewed.delete(k);
    },
    adjust: hook ? (g) => hook.adjust?.(g, host.bank) : undefined,
    dress(uid, look, dist, fresh) {
      if (!live || !figs.length) { viewed.set(uid, frame); return null; }
      if (who) {
        if (!self.enabled) return null;
        const v = viewed.get(uid);
        if (v !== undefined) {
          // Seen before the manifest arrived: keep that look until they have been away.
          if (!open && !booting && dist < LATE && frame - v <= AWAY) { viewed.set(uid, frame); return null; }
          viewed.delete(uid);
        }
        return who.dress(look);
      }
      let t = tracks.get(uid);
      if (!self.enabled) { if (t) t.seen = frame; else if (viewed.has(uid)) viewed.set(uid, frame); return null; }
      if (open && t && !t.fig) { tracks.delete(uid); t = undefined; }
      if (t && t.look === look) {
        if (fresh) { t.mix = 0; t.on = false; }
        // Someone who left view for a while may be chosen on return.
        const again = !t.fig && fresh && frame - t.seen > AWAY;
        t.seen = frame;
        if (again) settle(t, dist);
        return t.dressed ? t.worn : null;
      }
      // A person's character is settled before they are seen and then kept, so clothes never change in view.
      const known = frame - (viewed.get(uid) ?? -1e9) <= AWAY;
      viewed.set(uid, frame);
      if (!(open || booting || (fresh && !known)) || dist > near()) return null;
      if (t) { release(t); tracks.delete(uid); }
      t = track({ uid, look });
      t.seen = frame;
      settle(t, dist);
      return t.dressed ? t.worn : null;
    },
    offer(g) {
      if (!live || !self.enabled || !figs.length || hook?.off) return -1;
      const t0 = performance.now();
      const forced = F.forceLod >= 0;
      const t = hook ? track(g) : who ? (viewed.has(g.uid) ? undefined : follow(g.uid, g.look)) : tracks.get(g.uid);
      if (!t || !t.fig) return -1;
      const fresh = g.fresh || frame - t.seen > 2 || F.frame.dt > 1;
      t.seen = frame;
      t.x = g.inst[g.at]!; t.y = g.inst[g.at + 1]!; t.z = g.inst[g.at + 2]!;
      let r: Resident | undefined, lvl = 0;
      if (hook) r = resident(t.fig, hook.lod ?? 'hero');
      else if (who) {
        const f = t.fig, ls = levels.get(f)!, n = ls.length;
        if (!self.hold && lib!.batch.drawable && (g.lod <= 1 || plan.reach) && (t.on || !(unique(f) ? twin(t) : crowded(t)))) {
          lvl = forced ? Math.min(n - 1, F.forceLod + (plan.lods[0] === 'hero' ? 1 : 0)) : 0;
          for (; lvl < n; lvl++) {
            const l = ls[lvl]!, held = t.on && !fresh && t.lvl <= lvl ? 1.12 : 1;
            if (!forced && !(g.dist < plan.dist[lvl]! * reachK * held && per[lvl]! < plan.max[lvl]! && spent + (f.lods[l.lod]?.b.tris ?? l.tris) <= allow * (held > 1 ? 1.1 : 1))) continue;
            r = f.lods[l.lod];
            if (!r) {
              fetchLevel(f, lvl);
              // Meanwhile draw whatever level is here, the coarser first.
              for (let k = lvl + 1; k < n && !r; k++) r = f.lods[ls[k]!.lod];
              for (let k = lvl - 1; k >= 0 && !r; k--) { const q = f.lods[ls[k]!.lod]; if (q && spent + q.b.tris <= allow) r = q; }
              if (!r && lvl < n - 1) fetchLevel(f, n - 1, 4);
            }
            break;
          }
        }
        lib!.touch(r); lib!.touch(t.cur ?? undefined); lib!.touch(t.from ?? undefined);
        if (t.cur?.gone) t.cur = null;
        if (t.from?.gone) { t.from = null; t.xf = 1; }
      }
      else if (!self.hold && lib!.batch.drawable && (g.lod <= 1 || plan.reach) && (unique(t.fig) ? owner.get(t.fig) === t : t.on || !crowded(t))) {
        const n = plan.lods.length;
        lvl = forced ? Math.min(n - 1, F.forceLod + (plan.lods[0] === 'hero' ? 1 : 0)) : 0;
        for (; lvl < n; lvl++) {
          r = resident(t.fig, plan.lods[lvl]!);
          if (!r) return -1;
          if (forced) break;
          const held = t.on && !fresh && t.lvl <= lvl ? 1.12 : 1;
          if (g.dist < plan.dist[lvl]! * reachK * held && per[lvl]! < plan.max[lvl]! && spent + r.b.tris <= allow * (held > 1 ? 1.1 : 1)) break;
          r = undefined;
        }
      }
      const dt = F.frame.dt, A = g.inst, a = g.at;
      const snap = fresh || !!hook || forced || self.snap || !lib!.batch.drawable;
      if (r) { t.mix = snap ? 1 : Math.min(1, t.mix + dt / HAND); t.on = true; }
      else {
        t.on = false;
        t.mix = snap ? 0 : Math.max(0, t.mix - dt / HAND);
        if (t.mix <= 0 || !t.cur) {
          t.mix = 0; t.cur = t.from = null;
          return -1;
        }
        r = t.cur; lvl = t.lvl;
      }
      if (snap) { t.from = null; t.xf = 1; t.sec.reset(); }
      else if (t.mix < 1) { t.from = null; t.xf = 1; if (!t.cur) t.sec.reset(); }
      else if (t.cur && t.cur !== r) { t.from = t.cur; t.xf = 0; }
      if (t.from && (t.xf += dt / XFADE) >= 1) { t.from = null; t.xf = 1; }
      t.cur = r; t.lvl = lvl;

      if (hook?.bind) solver.fromPose(bindPose, pose); else solver.solve(A, a, pose);
      const mask = A[a + 6]!, carry = (mask & (1 << P.bag)) !== 0;
      const Z = F.buf.zones[A[a + 24]!] ?? F.buf.zones[0]!;
      S.x = A[a]!; S.y = A[a + 1]!; S.z = A[a + 2]!; S.heading = A[a + 3]!; S.scale = A[a + 4]!; S.fade = A[a + 7]!;
      S.lean = A[a + 17]!; S.slope = A[a + 18]!; S.stoop = A[a + 19]!; S.dy = A[a + 15]!;
      S.r = Z.r; S.g = Z.g; S.b = Z.b; S.indoor = Z.indoor; S.skyVis = Z.skyVis;
      const w = A[a + 25]!;
      S.wet = w > 1 ? 1 : Math.min(1, w) * Math.min(1, F.frame.rain * 1.5) * 0.6;
      S.headScale = hook ? 1 : A[a + 26]!;
      S.seed = t.sec.seed; S.detail = 1; S.tint = t.tint;
      S.seat = g.seated && g.clip !== CLIP.kneel ? (F.buf.seat[g.slot]! || 0.45) / S.scale : 0;
      const out = (F.buf.flags[g.slot]! & FLAG.sheltered) || Z.indoor > 0.5 ? 0 : 1;
      t.sec.update(pose, S.x, S.y, S.z, S.heading, S.scale, F.frame.time, dt, env.wind[0] * out, env.wind[1] * out, g.clip === CLIP.talk);
      const D = t.sec.drive;
      const held = g.umbrella ? 'umbrella' : propOf(g.prop);
      // Empty hands rest with a slight curl.
      const rest = hook?.bind ? 0 : 0.3;
      D.curlR = held ? GRIP[held] : rest; D.curlL = carry ? 1 : rest;
      if (hook?.still || hook?.bind) { D.blink = 0; D.eyeYaw = 0; D.eyePitch = 0; D.jaw = 0; }
      S.sway = t.sec.sway;
      solver.helpers(pose, r.b.helpers | (t.from?.b.helpers ?? 0), D, r.b.pivots);
      const before = spent;
      S.soft = !!g.veil && t.mix >= 1;
      if (S.soft) { t.from = null; t.xf = 1; }
      S.xfade = t.mix < 1 ? Math.max(0.02, Math.min(0.98, t.mix)) : t.from ? Math.max(0.02, Math.min(0.98, t.xf)) : 0;
      const hidden = S.soft && S.fade < 0.01;
      if (!hidden && !lib!.batch.push(r, pose, S)) { t.on = false; t.mix = 0; S.xfade = 0; S.soft = false; return -1; }
      if (t.mix < 1) g.handover = -S.xfade;
      spent += r.b.tris;
      if (t.from) { S.xfade = -S.xfade; if (lib!.batch.push(t.from, pose, S)) spent += t.from.b.tris; S.xfade = 0; }
      if (held && !hidden) prop(t, held);
      if (carry && !hidden) prop(t, 'bag');
      S.xfade = 0; S.soft = false;
      // Roofed but open halls report low sky visibility with little enclosure.
      const roof = Math.max(S.indoor, Math.min(1, (1 - S.skyVis) * 1.5)), shade = hook || plan.rich ? 1 : roof;
      if (feet && shade > 0.05 && Math.abs(S.slope) < 0.08 && g.dist < 14) feet.add(pose, S.x, S.y, S.z, S.heading, S.scale, S.fade * t.mix * shade, roof > 0.5, roof);
      if (t.on) { per[lvl]!++; shown.push(t); }
      count++;
      if (frame > 5) worst = Math.max(worst, performance.now() - t0);
      // Triangles granted on top of the crowd allowance don't displace other figures.
      const used = spent - before;
      return plan.extra && !hook ? Math.round(used * (1 - (plan.extra * (F.race ? 0.24 : 1)) / Math.max(1, allow))) : used;
    },
    end() { if (live && figs.length && F.buf.count > 0) open = false; return live ? lib!.batch.end() + (feet?.end() ?? 0) : 0; },
    setQuality(q: QualitySettings) { plan = TIERS[budgetTier(q)]; if (who) planLevels(); },
    dispose() { gone = true; live = false; who = null; lib?.dispose(); lib = null; feet?.dispose(); feet = null; tracks.clear(); owner.clear(); },
  };
  if (hook) { delete self.dress; delete self.assign; }
  (self as { ready: Promise<void> }).ready = load().catch(() => { live = false; });
  if (hook) hook.layer = self;
  (globalThis as { __characters?: unknown }).__characters = self;
  return self;
}
