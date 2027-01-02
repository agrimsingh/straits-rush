import { Vector3 } from 'three';
import type { Camera, Object3D, WebGLRenderTarget } from 'three';
import type { WorldContext } from '../../../core/world-types';
import { bootSave } from '../../../perf/mem/boot/gate';
import { fitTarget } from '../../../perf/mem/boot/idleTarget';
import { addGlobalHook, installSharedShaders, registerSharedTexture, setCoverage, setSlot, slotIndex } from '../shared';
import type { EnvState, RenderContext, RenderSystem } from '../shared';
import { ProbeCapture, makeAtlas } from './capture';
import { PROBE_CONFIG, PROBE_TIERS } from './config';
import type { ProbeConfig, ProbeTier } from './config';
import { COLS, MAX_PROBES, PROBE_DEBUG, PROBE_INDIRECT, ROWS, TILE, probePars } from './glsl';
import { cellKey, nearestCells, placeInCell } from './layout';
import type { Footprint, Site } from './layout';

export { PROBE_CONFIG, PROBE_TIERS } from './config';
export type { ProbeConfig } from './config';

type Ctx = RenderContext & { game?: WorldContext };
const S0 = slotIndex('probes', 0);
const SLOTS = 13;
const FADE_S = 0.8;

// Shared textures register once per page.
let atlas: WebGLRenderTarget | null = null;

export interface ProbeSystem extends RenderSystem {
  readonly config: ProbeConfig;
  /** `strength` scales the effect, `gain` the reflected radiance, `glass` lifts reflectance of dark glazing. */
  readonly tuning: { strength: number; gain: number; glass: number; debug: number };
  readonly stats: { probes: number; ready: number; captures: number; lastCaptureMs: number; drawsPerFace: number; gpuMB: number };
  /** World positions of the probes in use. */
  readonly positions: readonly Vector3[];
  /** Recapture every probe. */
  invalidate(): void;
}

interface Probe { key: string; pos: Vector3; weight: number; valid: boolean; want: boolean; sig: number; scale: number; used: number; redo: number }

/** Changes when streamed content appears or swaps detail. */
function contentOf(root: Object3D): number {
  let n = 0;
  const visit = (o: Object3D, d: number) => {
    const l = o.userData.perfLayer;
    if (!o.visible || l === 'traffic' || l === 'crowds' || l === 'vegetation') return;
    n += o.children.length + (o.id % 7);
    if (d < 3) for (const c of o.children) visit(c, d + 1);
  };
  visit(root, 0);
  return n + root.children.length * 1000;
}

const signature = (e: EnvState) => e.night * 2 + e.sunDir.x + e.sunDir.y * 2 + e.overcast + e.rain;

export function createProbeSystem(config: ProbeConfig = PROBE_CONFIG): ProbeSystem {
  const tuning = { strength: 1, gain: 1.1, glass: 1, debug: 0 };
  const stats = { probes: 0, ready: 0, captures: 0, lastCaptureMs: 0, drawsPerFace: 0, gpuMB: 0 };
  let tier: ProbeTier | null = null;
  let off = true;
  let cap: ProbeCapture | null = null;
  const pool: (Probe | null)[] = new Array(MAX_PROBES).fill(null);
  const sites = new Map<string, Site | null>();
  let held = new Set<string>();
  let job: { i: number; face: number; ms: number; sig: number } | null = null;
  let fade: { i: number; k: number } | null = null;
  let sinceJump = 0, ground = 4, dtAcc = 0, tick = 0, settle = 0, race: unknown = null, content = 0, events = 0, stale = false, open = 1;
  let unsub = () => {};
  const cam = new Vector3(), focus = new Vector3(), dir = new Vector3(), last = new Vector3(NaN, 0, 0), shot = new Vector3(NaN, 0, 0);
  const scales = new Array<number>(MAX_PROBES).fill(1);

  const heightAt = (c: Ctx, x: number, z: number) => {
    const g = c.game, water = g?.city?.waterY ?? 1;
    let h = 4;
    try { if (g?.world?.groundHeight) h = g.world.groundHeight(x, z); } catch { /* keep the default */ }
    return Number.isFinite(h) ? Math.max(h, water) : water;
  };

  function reset() { pool.fill(null); held = new Set(); job = null; fade = null; settle = 0; }

  function clear() {
    setCoverage('probe', [0, 0, 0, 0], 0, config.fade);
    for (let i = 0; i < SLOTS; i++) setSlot(S0 + i, 0, 0, 0, 0);
    stats.ready = 0;
  }

  function publish() {
    if (!tier) { clear(); return; }
    let live = 0, n = 0, want = 0;
    pool.forEach((p, i) => {
      scales[i] = p?.scale ?? 1;
      if (p) {
        setSlot(S0 + 2 + i, p.pos.x, p.pos.y, p.pos.z, p.weight);
        live += p.weight; if (p.want) { want++; if (p.valid) n++; }
      } else setSlot(S0 + 2 + i, 0, 0, 0, 0);
    });
    stats.probes = want; stats.ready = n;
    const r = config.reach, w = Math.min(live, 1) * tuning.strength * open;
    setCoverage('probe', [focus.x - r, focus.z - r, focus.x + r, focus.z + r], w, config.fade);
    setSlot(S0, w > 0 ? 1 : 0, tuning.gain, tier.maxRough, tier.steps);
    setSlot(S0 + 1, ground, tuning.debug, config.cell * 0.45, tuning.glass);
    setSlot(S0 + 11, scales[0]!, scales[1]!, scales[2]!, scales[3]!);
    setSlot(S0 + 12, scales[4]!, scales[5]!, scales[6]!, scales[7]!);
  }

  function site(c: Ctx, i: number, j: number): Site | null {
    const key = cellKey(i, j);
    const known = sites.get(key);
    if (known !== undefined) return known;
    const g = c.game, C = config.cell;
    if (!g?.city?.query) { const s = placeInCell(i, j, C, []); sites.set(key, s); return s; }
    if (sites.size > 4000) sites.clear();
    sites.set(key, null);
    const m = 70;
    const p = Promise.resolve()
      .then(() => g.city.query<Footprint>('buildings', { minX: i * C - m, minZ: j * C - m, maxX: (i + 1) * C + m, maxZ: (j + 1) * C + m }))
      .catch(() => [] as Footprint[])
      .then((r) => { sites.set(key, placeInCell(i, j, C, r ?? [])); });
    g.track?.(p);
    return null;
  }

  /** Mark the probes wanted around the focus and give new ones a slot. */
  function select(c: Ctx, instant: boolean) {
    const cells = nearestCells(focus.x, focus.z, config.cell, tier!.count, instant ? undefined : held);
    held = new Set(cells.map(([i, j]) => cellKey(i, j)));
    for (const p of pool) if (p) { p.want = held.has(p.key); if (p.want) p.used = tick; }
    for (const [i, j] of cells) {
      const key = cellKey(i, j);
      if (pool.some((p) => p?.key === key)) continue;
      const s = site(c, i, j);
      if (!s) continue;
      let slot = pool.indexOf(null);
      if (slot < 0) {
        let old = Infinity;
        pool.forEach((p, k) => { if (p && !p.want && (instant || p.weight <= 0) && p.used < old) { old = p.used; slot = k; } });
      }
      if (slot < 0) continue;
      if (job?.i === slot) job = null;
      if (fade?.i === slot) fade = null;
      pool[slot] = { key, pos: new Vector3(s.x, heightAt(c, s.x, s.z) + s.up, s.z), weight: 0, valid: false, want: true, sig: 0, scale: 1, used: tick, redo: 0 };
    }
  }

  function start(c: Ctx, i: number) {
    cap ??= new ProbeCapture(atlas!);
    if (fade) { cap.blend(c.renderer, fade.i, 1); fade = null; }
    cap.scan(c.scene);
    const p = pool[i]!.pos;
    cap.begin(p.x, p.y, p.z);
    job = { i, face: 0, ms: 0, sig: signature(c.env) };
  }

  function step(c: Ctx) {
    const j = job!, t = performance.now();
    if (j.face < 6) cap!.face(c.renderer, c.scene, c.camera, j.face++);
    j.ms += performance.now() - t;
    if (j.face < 6) return;
    const p = pool[j.i]!;
    // A refresh of a visible probe dissolves in over a few steps.
    const want = 1 / Math.max(c.env.baseExposure, 0.05);
    const soft = p.valid && p.weight > 0 && !c.env.capture && Math.abs(Math.log2(want / p.scale)) < 1;
    if (!soft) p.scale = want;
    cap!.finish(c.renderer, j.i, p.scale, c.env.night, soft ? 0.25 : 1);
    if (soft) fade = { i: j.i, k: 1 };
    // Probes taken just after a cut are refreshed once nearby detail has streamed in.
    p.redo = !p.valid && !c.env.capture && sinceJump < 1.5 ? 3 : 0;
    p.valid = true; p.sig = j.sig;
    stats.captures++; stats.drawsPerFace = cap!.draws; stats.lastCaptureMs = j.ms;
    job = null;
  }

  /** Draw with view-culled content (trees) selected all around the probe. */
  function around(c: Ctx, draw: () => void) {
    const veg = c.game?.services?.get<{ around?: (cam: Camera, draw: () => void) => void }>('vegetation');
    if (veg?.around && cap) veg.around(cap.aimAt(c.camera, 4), draw); else draw();
  }

  function captureNow(c: Ctx, test: (p: Probe) => boolean) {
    shot.copy(cam);
    job = null;
    pool.forEach((p, i) => {
      if (!p) return;
      if (!p.want) { p.weight = 0; return; }
      if (test(p)) { start(c, i); around(c, () => { while (job) step(c); }); }
      p.weight = 1;
    });
  }

  function nearest(test: (p: Probe) => boolean): number {
    let bi = -1, bd = Infinity;
    pool.forEach((p, i) => {
      if (!p?.want || !test(p)) return;
      const d = p.pos.distanceToSquared(focus);
      if (d < bd) { bd = d; bi = i; }
    });
    return bi;
  }

  const sys: ProbeSystem = {
    name: 'probes',
    config, tuning, stats,
    get positions() { return pool.filter((p): p is Probe => !!p?.want).map((p) => p.pos); },
    invalidate() { reset(); },
    init(c: Ctx) {
      const g = c.game;
      off = !c.renderer?.capabilities || !c.renderer.extensions?.has('EXT_color_buffer_float')
        || g?.params?.raw?.get('probes') === '0' || !!g?.sandbox;
      if (off) return;
      g?.services?.provide?.('probes', sys);
      installSharedShaders();
      atlas ??= makeAtlas();
      if (bootSave()) fitTarget(atlas, !!PROBE_TIERS[c.env.quality], TILE * COLS, TILE * ROWS);
      c.renderer.initRenderTarget(atlas);
      registerSharedTexture('srProbeMap', atlas.texture, 'highp sampler2D');
      addGlobalHook('indirect', 'probes', probePars(S0), PROBE_INDIRECT, { order: 20 });
      if (g?.params?.raw?.has('probedebug')) { tuning.debug = 1; addGlobalHook('output', 'probes-debug', '', PROBE_DEBUG, { order: 50 }); }
      tier = PROBE_TIERS[c.env.quality];
      stats.gpuMB = Math.round((TILE * TILE * COLS * ROWS * 4 * 1.34) / 1e5) / 10;
      unsub = g?.events?.on('tile:loaded', () => { events++; }) ?? unsub;
      clear();
    },
    update(dt) { dtAcc += Math.min(Math.max(dt, 0), 0.25); },
    preRender(c: Ctx) {
      if (off || !tier) return;
      const e = c.env, g = c.game;
      if ((g && (!g.inCity || g.surfaceVisible === false)) || e.indoor > 0.98) { clear(); return; }
      if ((g?.race ?? null) !== race) { race = g?.race ?? null; reset(); }
      cam.setFromMatrixPosition(c.camera.matrixWorld);
      ground = heightAt(c, cam.x, cam.z);
      const [lo, hi] = config.ceiling;
      open = 1 - Math.min(1, Math.max(0, (cam.y - ground - lo) / (hi - lo)));
      if (open <= 0) { dtAcc = 0; clear(); return; }
      c.camera.getWorldDirection(dir);
      const l = Math.hypot(dir.x, dir.z) || 1;
      focus.set(cam.x + (dir.x / l) * config.lead, cam.y, cam.z + (dir.z / l) * config.lead);

      const sig = signature(e);
      const moved = (p: Probe) => Math.abs(p.sig - sig) > 0.15;
      const jump = !(cam.distanceTo(last) < 60);
      sinceJump = jump ? 0 : sinceJump + dtAcc;
      tick++;

      if (e.capture && dtAcc === 0) {
        // Stills: everything at once, refreshed when streamed content arrives.
        select(c, true);
        if (jump) { settle = 0; if (!(cam.distanceTo(shot) < 80)) stale = true; }
        settle++;
        const now = contentOf(g?.cityRoot ?? c.scene) + events * 7919;
        if (now !== content) { content = now; stale = true; }
        const redo = stale && (settle === 8 || settle === 18 || settle % 60 === 0);
        if (redo) stale = false;
        captureNow(c, (p) => redo || !p.valid || moved(p));
      } else {
        select(c, jump);
        if (jump && e.capture) captureNow(c, (p) => !p.valid || moved(p));
        const k = dtAcc / FADE_S;
        // Outgoing probes hold on until a replacement is showing.
        const ready = pool.some((p) => p?.want && p.valid);
        for (const p of pool) {
          if (!p) continue;
          if (p.redo > 0) p.redo = Math.max(-1, p.redo - dtAcc) || -1;
          if (p.want && p.valid) p.weight = Math.min(1, p.weight + k);
          else if (!p.want && (ready || jump)) p.weight = jump ? 0 : Math.max(0, p.weight - k);
        }
        if (fade && tick % 6 === 0) {
          cap!.blend(c.renderer, fade.i, 1 / (4 - fade.k));
          if (++fade.k >= 4) fade = null;
        }
        if (job && !pool[job.i]?.want) job = null;
        if (!job && !fade) {
          let i = nearest((p) => !p.valid);
          if (i < 0) i = nearest((p) => moved(p) || p.redo < 0);
          if (i >= 0) start(c, i);
        }
        // Two faces at a time share the fixed cost of a capture step.
        if (job && tick % tier.every === 0 && !sys.holdCaptures) around(c, () => { step(c); if (job) step(c); });
      }
      dtAcc = 0;
      last.copy(cam);
      publish();
    },
    setQuality(t, c) {
      if (off || PROBE_TIERS[t] === tier) return;
      tier = PROBE_TIERS[t];
      if (atlas && bootSave()) fitTarget(atlas, !!tier, TILE * COLS, TILE * ROWS, c?.renderer);
      reset();
      clear();
    },
    dispose() { unsub(); clear(); cap?.dispose(); cap = null; reset(); },
  };
  return sys;
}
