/** In-page measurement harness. Loaded only by the benchmark build. */
import * as THREE from 'three';
import { BUDGETS, budgetTier, frameTarget } from '../budgets';
import { pairedCost, stallCleared } from './ablation';
import { cpuAcc, cpuFrame, installHooks, installs, loadPace, lookupOwner, paceLoad, owner, owners, setTiming, wrapMethod, wrapSystem, type Owner } from './hooks';
import { layerFromName } from './layers';
import { gpuIdle } from './pace';
import { drainAfterJump, finishCaptures } from './warmup';

type V3 = [number, number, number];
export interface RouteSpec {
  id: string; kind: 'race' | 'roam';
  points?: V3[]; closed?: boolean; speed?: number; height?: number;
  seconds: number; segments: number; settleEach?: boolean;
  /** Race only: sample between these two world points instead of over the whole lap. */
  span?: [V3, V3];
  /** Fixed views, one per segment. */
  views?: { id: string; cam: any }[];
  /** Report each segment separately. */
  perSegment?: boolean;
}

const W = window as any;
const now = () => performance.now();
const ch = new MessageChannel(); const q: (() => void)[] = [];
ch.port1.onmessage = () => q.shift()?.();
const tickTask = () => new Promise<void>((r) => { q.push(r); ch.port2.postMessage(0); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const MB = 1048576;

const app = () => W.__game.app;
const ctx = () => W.__game.ctx;

const cpuTop = () => { let best = '', v = 8; for (const [o, ms] of cpuFrame.map) if (ms > v) { v = ms; best = `${o.id} ${Math.round(ms)} ms VM`; } return best || undefined; };

// ---------- GPU sync and timers ----------
let gl: WebGL2RenderingContext;
const px = new Uint8Array(4);
function sync() {
  const r = ctx().renderer; const prev = r.getRenderTarget();
  if (prev) r.setRenderTarget(null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  if (prev) r.setRenderTarget(prev);
}
let tq: any = null;
let useQueries = false;
interface Q { q: WebGLQuery; i: number }
let pendingQ: Q[] = [];
function qBegin() { const qq = gl.createQuery()!; gl.beginQuery(tq.TIME_ELAPSED_EXT, qq); return qq; }
async function qCollect(out: number[], wait = 200) {
  const t0 = now();
  while (pendingQ.length) {
    const { q: qq, i } = pendingQ[0];
    if (!gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) { if (now() - t0 > wait) break; await sleep(4); continue; }
    out[i] = gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(qq); pendingQ.shift();
  }
}

// ---------- attribution ----------
const cache = new WeakMap<THREE.Object3D, Owner>();
const OTHER = owner('unattributed', 'other');
const RENDER = owner('passes', 'render');

function refreshOwners() {
  const a = app(), st = a.streamer;
  for (const c of st.cells?.values?.() ?? []) {
    const o = c.handle?.object; if (!o) continue;
    const t = cellTimers.get(c);
    const who = lookupOwner(o)?.path ? lookupOwner(o)! : owner(c.layer.id, layerFromName(c.layer.slot) ?? layerFromName(c.layer.id) ?? 'other');
    owners.set(o, who);
    if (!t || t !== c.handle) { wrapMethod(c.handle, 'update', who); cellTimers.set(c, c.handle); }
  }
  for (const e of a.landmarks.entries ?? []) {
    const o = e.i?.object; if (!o) continue;
    const who = owner(`landmark:${e.m.id}`, 'landmarks'); owners.set(o, who);
    if (!cellTimers.has(e.i)) { wrapMethod(e.i, 'update', who); cellTimers.set(e.i, 1); }
  }
  for (const e of a.ents?.values?.() ?? []) if (!lookupOwner(e.o)) owners.set(e.o, owner('entities', 'vehicles'));
}
const cellTimers = new WeakMap<object, any>();

function resolve(o: THREE.Object3D | null): Owner {
  if (!o) return OTHER;
  const hit = cache.get(o); if (hit) return hit;
  const a = app(), c = ctx();
  let res: Owner | undefined;
  const tag = o.userData?.perfLayer;
  if (typeof tag === 'string') res = owner(o.userData.perfId ?? (o.name || tag), tag);
  else if (o === c.scene || o === c.cityRoot || o === a.streamer.root) res = OTHER;
  else if (o === a.landmarks.root) res = owner('landmarks', 'landmarks');
  else {
    const parent = resolve(o.parent);
    const mine = owners.get(o) ?? lookupOwner(o);
    const atRoot = !o.parent || o.parent === c.scene || o.parent === c.cityRoot || o.parent === a.streamer.root || o.parent === a.landmarks.root || o.parent === c.race?.root;
    if (o === c.race?.root) res = owner('track', 'tracks');
    else if (owners.get(o)) res = owners.get(o);
    else if (atRoot) {
      const byName = layerFromName(o.name);
      if (mine) res = mine;
      else if (byName && o.parent !== a.landmarks.root) res = owner(o.name.split(':')[0], byName);
      else res = parent;
    } else res = parent !== OTHER ? parent : mine;
    if (o.parent === c.race?.root && mine && !owners.get(o)) res = mine;
    if (o.parent === a.landmarks.root) res = owner(mine?.id ?? `landmark:${o.name}`, 'landmarks');
  }
  res ??= OTHER;
  if (res !== OTHER) cache.set(o, res);
  return res;
}

// ---------- draw accounting ----------
interface DrawAcc { draws: number; tris: number; otherDraws: number; otherTris: number }
let rec: { by: Map<Owner, DrawAcc>; meshes: Map<THREE.Object3D, DrawAcc> | null } | null = null;
let hideLayer: string | null = null;
const blank = (): DrawAcc => ({ draws: 0, tris: 0, otherDraws: 0, otherTris: 0 });
let mainDraws = 0, mainTris = 0, countMain = false;

function hookDraws() {
  const r = ctx().renderer, orig = r.renderBufferDirect.bind(r);
  let mainTarget: any = undefined, mainSeen = false;
  r.renderBufferDirect = (camera: any, scene: any, geo: any, mat: any, obj: any, group: any) => {
    if (mat?.name === 'occlusion-probe') return orig(camera, scene, geo, mat, obj, group);
    if (lateWatch) {
      const n0 = W.__glmem?.programs, t0 = now(); count(camera, scene, geo, mat, obj, group); const dm = now() - t0;
      if (dm > slowMs) { slowMs = dm; const w = resolve(obj), own = obj.material ?? mat; slowDraw = `${w.layer}/${w.id} draw ${own.name || obj.name || mat.type} ${Math.round(dm)} ms VM`; }
      if (W.__glmem?.programs !== n0) { const w = resolve(obj); const own = (Array.isArray(obj.material) ? obj.material[0] : obj.material) ?? mat; lateFrame = `${w.layer}/${w.id}:${own.name || own.type}${own !== mat ? ' (shadow)' : ''}`; if (lateWatch.length < 40) lateWatch.push(lateFrame); }
      return;
    }
    count(camera, scene, geo, mat, obj, group);
  };
  const count = (camera: any, scene: any, geo: any, mat: any, obj: any, group: any) => {
    if (hideLayer) {
      const who = scene === ctx().scene ? resolve(obj).layer : 'render';
      if (who === hideLayer && !isFullscreen(obj, scene)) return;
    }
    if (!rec && !countMain) return orig(camera, scene, geo, mat, obj, group);
    const info = r.info.render, c0 = info.calls, t0 = info.triangles;
    orig(camera, scene, geo, mat, obj, group);
    const d = info.calls - c0, t = info.triangles - t0;
    // Main pass: the view camera, in the first target that draws the scene with it.
    let main = camera === ctx().camera && !(mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial) && !scene?.overrideMaterial;
    if (main) { const tgt = r.getRenderTarget(); if (!mainSeen) { mainTarget = tgt; mainSeen = true; } else if (tgt !== mainTarget) main = false; }
    if (main) { mainDraws += d; mainTris += t; }
    if (!rec) return;
    const who = isFullscreen(obj, scene) ? RENDER : resolve(obj);
    const acc = rec.by.get(who) ?? blank(); rec.by.set(who, acc);
    if (main) { acc.draws += d; acc.tris += t; } else { acc.otherDraws += d; acc.otherTris += t; }
    if (rec.meshes) { const m = rec.meshes.get(obj) ?? blank(); rec.meshes.set(obj, m); if (main) { m.draws += d; m.tris += t; } else { m.otherDraws += d; m.otherTris += t; } }
  };
  resetMain = () => { mainDraws = 0; mainTris = 0; mainSeen = false; };
}
let resetMain = () => {};
let lateWatch: string[] | null = null, lateFrame = '', slowDraw = '', slowMs = 8;
function isFullscreen(obj: any, scene: any) {
  if (scene === ctx().scene) return false;
  return !!obj?.material && (obj.geometry?.attributes?.position?.count ?? 0) <= 4;
}

function sampleDraws(meshes = false) {
  refreshOwners();
  rec = { by: new Map(), meshes: meshes ? new Map() : null };
  resetMain();
  draw();
  const out = rec; rec = null;
  return out;
}
const draw = (dt = 0) => ctx().services.get('pipeline').render(dt, ctx().views, app().frame.time);

// ---------- memory estimate ----------
function texBytes(t: any): number {
  const im = Array.isArray(t.image) ? t.image[0] : t.image; if (!im) return 0;
  const w = im.width ?? im.videoWidth ?? 0, h = im.height ?? 0, d = (im.depth ?? 1) * (Array.isArray(t.image) ? t.image.length : 1);
  let b: number;
  if (t.isCompressedTexture) {
    const sum = (t.mipmaps ?? []).reduce((n: number, m: any) => n + (m.data?.byteLength ?? 0), 0);
    if (sum) return sum;
    b = 1;
  }
  else {
    const chN = ({ [THREE.RedFormat]: 1, [THREE.RGFormat]: 2, [THREE.AlphaFormat]: 1, [THREE.RedIntegerFormat]: 1 } as any)[t.format] ?? 4;
    const s = t.type === THREE.FloatType || t.type === THREE.UnsignedIntType || t.type === THREE.IntType ? 4 : t.type === THREE.HalfFloatType || t.type === THREE.ShortType || t.type === THREE.UnsignedShortType ? 2 : 1;
    b = t.isDepthTexture ? 4 : chN * s;
  }
  return w * h * d * b * ((t.generateMipmaps || t.mipmaps?.length > 1) && !t.isRenderTargetTexture ? 1.33 : 1);
}
function memoryByLayer() {
  refreshOwners();
  const seenG = new Set<any>(), seenT = new Set<any>(), out: Record<string, { texMB: number; geoMB: number; objects: number; materials: number }> = {};
  const mats = new Map<string, Set<any>>();
  const addTex = (t: any, L: string, shared: boolean) => {
    if (!t?.isTexture || seenT.has(t.source ?? t)) return; seenT.add(t.source ?? t);
    const l = (out[shared ? 'render' : L] ??= { texMB: 0, geoMB: 0, objects: 0, materials: 0 });
    l.texMB += texBytes(t) / MB;
  };
  ctx().scene.traverse((o: any) => {
    if (!o.geometry && !o.material) return;
    const L = resolve(o).layer, l = (out[L] ??= { texMB: 0, geoMB: 0, objects: 0, materials: 0 });
    l.objects++;
    const g = o.geometry;
    const attr = (a: any) => { const arr = a?.data?.array ?? a?.array; if (arr && !seenG.has(arr)) { seenG.add(arr); l.geoMB += arr.byteLength / MB; } };
    if (g) { for (const k in g.attributes) attr(g.attributes[k]); attr(g.index); }
    attr(o.instanceMatrix); attr(o.instanceColor);
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      let s = mats.get(L); if (!s) mats.set(L, (s = new Set())); if (s.has(m)) continue; s.add(m);
      for (const k in m) { const v = m[k]; if (v?.isTexture) addTex(v, L, false); }
      const u = m.uniforms ?? ctx().renderer.properties.get(m)?.uniforms;
      if (u) for (const k in u) { const v = u[k]?.value; if (v?.isTexture) addTex(v, L, k.startsWith('sr') || k === 'pbrAlbedo' || k === 'pbrData' || v.isRenderTargetTexture || v.isDepthTexture); }
    }
  });
  for (const [L, s] of mats) out[L].materials = s.size;
  for (const k in out) { out[k].texMB = r2(out[k].texMB); out[k].geoMB = r2(out[k].geoMB); }
  return out;
}
const glmem = () => { const m = W.__glmem ?? {}; return { bufferMB: r2((m.buffer ?? 0) / MB), textureMB: r2((m.texture ?? 0) / MB), rbMB: r2((m.renderbuffer ?? 0) / MB), totalMB: r2(((m.buffer ?? 0) + (m.texture ?? 0) + (m.renderbuffer ?? 0)) / MB), peakMB: r2((m.peak ?? 0) / MB) }; };

// ---------- frame stepping ----------
let simMs = 0;
function instrument() {
  installHooks();
  const a = app();
  gl = ctx().renderer.getContext();
  tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  for (const s of a.systems) if (!s.update?.__perf && !s.init?.__perf) wrapSystem(s);
  wrapMethod(a, 'syncEnts', owner('entities', 'engine'));
  wrapMethod(a.streamer, 'update', owner('streamer', 'engine'));
  const st = a.simStep;
  if (typeof st === 'function') a.simStep = () => { const t = now(); st(); simMs += now() - t; };
  paceLoad(ctx().renderer);
  hookDraws();
  loadPace?.host();
  a.manual = true;
  makeRef();
}
function frame(dt: number) { app().advance(dt); }

/** Finish loading that a jump set off, keeping the karts where the warm-up left them. */
async function drain(dt: number, tiles: () => number) {
  const a = app(), c = ctx(), r = c.renderer, renv = c.services.get('render')?.env;
  const svc = (k: string) => c.services.get(k);
  await drainAfterJump({
    settle: async (ms) => {
      if (renv) renv.capture = true;
      try {
        await a.settle(ms);
        await svc('buildingsRuntime')?.settle?.(ms, true);
        await svc('perfPrewarm')?.idle?.(Math.min(ms, 1500));
      } finally { if (renv) renv.capture = false; }
    },
    hold: () => { if (typeof a.stepFrame === 'function') a.stepFrame(dt, false); else a.renderNow(1); },
    busy: () => {
      const w = svc('perfPrewarm')?.stats?.(), cr = W.__crowds?.host;
      return !!(a.tracked?.size || c.assets?.pending || a.streamer.stats?.().pending || svc('buildingsRuntime')?.stats?.pending || svc('buildingsRuntime')?.mats?.textJobs?.length || w?.queued || w?.inflight
        || cr?.loading || cr?.stream?.pending?.size || svc('roadsView')?.world?.dirty?.size);
    },
    stamp: () => `${r.info.memory.geometries}/${r.info.memory.textures}/${r.info.programs?.length}/${tiles()}`,
    yieldTask: tickTask, pause: async (ms) => { await sleep(ms); }, now,
  });
  refreshOwners();
}

// ---------- routes ----------
function pathSampler(pts: V3[], closed: boolean) {
  const P = closed ? [...pts, pts[0]] : pts; const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const L = acc[acc.length - 1];
  const at = (s: number): V3 => {
    s = closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s));
    let i = 1; while (i < acc.length - 1 && acc[i] < s) i++;
    const f = (s - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]); const A = P[i - 1], B = P[i];
    return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
  };
  return { at, L };
}
function ground(p: V3, lift: number) {
  // Keep authored heights for elevated and water sections; follow terrain for street level.
  if (Math.abs(p[1] - 4) > 0.5 && lift < 20) return p[1] + lift;
  let g = 4; try { const h = ctx().world.groundHeight?.(p[0], p[2]); if (Number.isFinite(h)) g = h; } catch { /* no terrain */ }
  return (lift >= 20 ? Math.max(g, p[1]) : g) + lift;
}

// ---------- ablation ----------
function cost(n = 6) {
  draw(1 / 60); sync();
  const t = now();
  for (let i = 0; i < n; i++) draw(1 / 60);
  sync();
  return (now() - t) / n;
}

// Fixed shader workload in its own context. Its drift over a run reveals contention on the host GPU.
let refRun: (() => number) | null = null;
function makeRef() {
  const g = new OffscreenCanvas(8, 8).getContext('webgl2') as WebGL2RenderingContext | null;
  if (!g || !g.getExtension('EXT_color_buffer_float')) return;
  const sh = (t: number, src: string) => { const o = g.createShader(t)!; g.shaderSource(o, '#version 300 es\nprecision highp float;\n' + src); g.compileShader(o); return o; };
  const pr = g.createProgram()!;
  g.attachShader(pr, sh(g.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}'));
  g.attachShader(pr, sh(g.FRAGMENT_SHADER, 'uniform sampler2D s; uniform int n; out vec4 o; void main(){vec4 v=texelFetch(s,ivec2(gl_FragCoord.xy),0)+vec4(gl_FragCoord.xy*.001,.3,.1);vec4 w=v;for(int i=0;i<n;i++){w=sin(w*1.1+v);v=v*.98+w*.02;}o=v;}'));
  g.linkProgram(pr); g.useProgram(pr); g.uniform1i(g.getUniformLocation(pr, 'n'), 48);
  const T = [0, 1].map(() => { const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA16F, 1280, 720); const f = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f }; });
  g.viewport(0, 0, 1280, 720); const pxr = new Float32Array(4);
  const go = (n: number) => { const t = now(); for (let i = 0; i < n; i++) { g.bindFramebuffer(g.FRAMEBUFFER, T[i & 1].f); g.bindTexture(g.TEXTURE_2D, T[(i + 1) & 1].t); g.drawArrays(g.TRIANGLES, 0, 3); } g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, pxr); return (now() - t) / n; };
  go(4);
  refRun = () => pct([go(8), go(8), go(8)], 50);
}
/** GPU time of `n` frames from one timer query. Wall time on heavy frames is too noisy to resolve a layer. */
async function gpuCost(n: number): Promise<number | null> {
  const qq = qBegin();
  for (let i = 0; i < n; i++) draw(1 / 60);
  gl.endQuery(tq.TIME_ELAPSED_EXT); sync();
  const t0 = now();
  while (!gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) {
    if (now() - t0 > 200 || gl.isContextLost()) { gl.deleteQuery(qq); return null; }
    await sleep(1);
  }
  const ms = gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6 / n; gl.deleteQuery(qq);
  return ms > 0 ? ms : null;
}

async function ablate(): Promise<Record<string, number>> {
  const present = new Set<string>();
  for (const [o, a] of sampleDraws().by) if (o.layer !== 'render' && (a.draws || a.otherDraws)) present.add(o.layer);
  const cases: [string, () => () => void][] = [];
  const r = ctx().renderer;
  for (const L of present) cases.push([L, () => { hideLayer = L; return () => { hideLayer = null; }; }]);
  if (r.shadowMap.enabled && r.shadowMap.autoUpdate) cases.push(['render:shadows', () => { r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; return () => { r.shadowMap.autoUpdate = true; }; }]);
  const pipe = ctx().services.get('render')?.pipeline;
  // Reflection probes cost mostly in the materials that sample them, which pausing preRender leaves on.
  const probes = ctx().quality.level >= 2 ? (pipe?.systems ?? []).find((s: any) => s.name === 'probes' && s.preRender && typeof s.tuning?.strength === 'number') : undefined;
  const probesPre = probes?.preRender;
  if (probes) probes.preRender = undefined; // captures would land in one side of a pair
  for (const s of pipe?.systems ?? []) if (s.preRender) cases.push([`render:${s.name}`, () => { const f = s.preRender; s.preRender = undefined; return () => { s.preRender = f; }; }]);
  if (probes) cases.push(['render:probes', () => {
    const was = probes.tuning.strength, set = (v: number) => { probes.tuning.strength = v; probesPre.call(probes, pipe.ctx); };
    set(0); return () => set(was);
  }]);
  const post = pipe?.post;
  if (post?.setOptions && post.getOptions && 'enabled' in post.getOptions()) cases.push(['render:post', () => { const was = post.getOptions().enabled; post.setOptions({ enabled: false }); return () => post.setOptions({ enabled: was }); }]);
  else if (pipe?.post) cases.push(['render:post', () => { const p = pipe.post; pipe.post = null; const tm = r.toneMapping; return () => { pipe.post = p; r.toneMapping = tm; r.setRenderTarget(null); }; }]);
  const out: Record<string, number> = {};
  const full = cost(4), unit = Math.max(3, Math.min(12, Math.round(40 / Math.max(1, full))));
  const timed = useQueries && ctx().quality.level >= 2;
  // Warm every variant first so a compile never lands between paired samples.
  if (timed) for (const [, off] of cases) { try { const restore = off(); try { draw(0); } finally { restore(); } } catch { /* skipped below */ } }
  let carry: { last: number | null } = { last: null }, carried = '';
  for (const [L, off] of cases) {
    // Warm any programs the change needs, then interleave with and without.
    if (!timed) try { const restore = off(); try { draw(0); } finally { restore(); } } catch { continue; }
    // Content budgets exclude shadow casting.
    const auto = r.shadowMap.autoUpdate; if (!L.startsWith('render')) r.shadowMap.autoUpdate = false;
    // ...and reflections, which belong to the water row.
    const paused = L.startsWith('render') ? [] : (pipe?.systems ?? []).filter((s: any) => s.name === 'water' && s.preRender).map((s: any) => { const f = s.preRender; s.preRender = undefined; return () => { s.preRender = f; }; });
    if (timed) {
      const kind = L.startsWith('render') ? 'render' : 'content';
      if (kind !== carried) { carry = { last: null }; carried = kind; }
      try { out[L] = r2(await pairedCost({ sample: gpuCost }, off, carry)); } catch { carry = { last: null }; }
      r.shadowMap.autoUpdate = auto; for (const f of paused) f();
      continue;
    }
    // Host stalls only ever add time, so compare the fastest samples of many interleaved rounds.
    const on: number[] = [], offT: number[] = [], n = unit;
    for (let k = 0; k < 6; k++) {
      if (k % 2 === 0) on.push(cost(n));
      const restore = off();
      try { offT.push(cost(n)); } finally { restore(); }
      if (k % 2 === 1) on.push(cost(n));
    }
    r.shadowMap.autoUpdate = auto; for (const f of paused) f();
    const lo = (v: number[]) => (pct(v, 0) + pct(v, 20)) / 2;
    out[L] = r2(Math.max(0, lo(on) - lo(offT)));
  }
  if (probes) probes.preRender = probesPre;
  sync();
  // Hiding anything can clear a stall in the full frame, which then shows up in every layer. Such a set says nothing.
  const content = Object.keys(out).filter((L) => !L.startsWith('render')).map((L) => out[L]);
  if (stallCleared(content, full)) for (const L in out) delete out[L];
  return out;
}

async function validateQueries() {
  if (!tq) return false;
  // Loading can leave seconds of pipeline building queued on the GPU, which would outlast the wait below.
  pace(true); draw(1 / 60); pace(false); await gpuIdle(gl);
  for (let n = 0; n < 2 && !gl.isContextLost(); n++) {
    const out: number[] = [];
    for (let i = 0; i < 8; i++) { const qq = qBegin(); draw(1 / 60); gl.endQuery(tq.TIME_ELAPSED_EXT); pendingQ.push({ q: qq, i }); }
    await gpuIdle(gl, 5000); await qCollect(out, 500 + n * 1000);
    for (const { q } of pendingQ) gl.deleteQuery(q);
    pendingQ = [];
    if (out.filter((v) => v > 0).length >= 6) return true;
  }
  return false;
}
const pace = (on: boolean) => loadPace?.set(on);

const medianSpread = (v: number[]) => { const out: number[] = []; for (let i = 0; i + 5 <= v.length; i += 5) { const b = v.slice(i, i + 5); out.push(pct(b, 50) / Math.max(0.05, Math.min(...b))); } return mean(out); };

// ---------- route run ----------
async function runRoute(spec: RouteSpec, opts: { ablate?: boolean; live?: number; vmGpu?: number; vmCpu?: number } = {}) {
  const a = app(), c = ctx();
  const fps = 60, dt = 1 / fps, segs = Math.max(1, spec.views?.length || spec.segments);
  const perSeg = Math.round((spec.seconds * fps) / segs);
  const wall: number[] = [], cpu: number[] = [], sim: number[] = [], upd: number[] = [], sub: number[] = [], gpu: number[] = [], thr: number[] = [], overs: number[] = [];
  const calls: number[] = [], tris: number[] = [], mCalls: number[] = [], mTris: number[] = [];
  const events: { i: number; pos: number[]; progs: number; geos: number; tex: number; tiles: number; top?: string }[] = [];
  const layers: Record<string, { draws: number[]; tris: number[]; otherDraws: number[]; otherTris: number[]; gpu: number[] }> = {};
  const parts: Record<string, DrawAcc> = {};
  const heavy = new Map<string, any>();
  let samples = 0, tilesLoaded = 0, settleS = 0, probeFaces = 0;
  const off = c.events.on('tile:loaded', () => tilesLoaded++);
  cpuAcc.clear();
  const gp = W.__glmem ?? { programs: 0 };
  const prog0 = gp.programs;
  let path: ReturnType<typeof pathSampler> | null = spec.points ? pathSampler(spec.points, !!spec.closed) : null;
  const focus = { x: 0, y: 0, z: 0 };
  if (spec.kind === 'roam' && c.race) a.setTraversal({ id: 'perf-bench', focus, update() {} });
  const lift = spec.height ?? 2.6, speed = spec.speed ?? 30;
  const place = (s: number) => {
    const p = path!.at(s), t = path!.at(s + 25), b = path!.at(s - 6);
    let ty = ground(t, lift) - 0.6; const y = ground(p, lift);
    let tx = t[0], tz = t[2];
    if (Math.hypot(tx - p[0], tz - p[2]) < 1) { tx = p[0] + (p[0] - b[0]) * 4; tz = p[2] + (p[2] - b[2]) * 4; }
    if (lift >= 20) ty = y - 25 * 0.22;
    focus.x = p[0]; focus.y = y; focus.z = p[2];
    a.camOverride = { pos: { x: p[0], y, z: p[2] }, target: { x: tx, y: ty, z: tz }, fov: 62 };
  };
  const trackLen = c.race?.track?.length ?? 0;
  let span: [number, number] | null = null;
  if (spec.span && trackLen > 0) {
    const [s1, s2] = spec.span.map(([x, y, z]) => c.race.track.project({ x, y, z }).s as number);
    span = [s1, ((s2 - s1) % trackLen + trackLen) % trackLen];
  }
  const segInfo: { id: string; from: number; to: number; m0: number; m1: number; l0: number; l1: number }[] = [];
  const late: string[] = [];
  let pacedSeen = 0; const pacedNow = () => loadPace?.stats.programs ?? 0;
  let total = 0; const refs: number[] = [], steady: number[] = [];
  for (let k = 0; k < segs; k++) {
    const f0 = k / segs;
    let s0 = 0;
    const m0 = mCalls.length, l0s = samples;
    if (spec.views?.length) {
      await W.__game.setCamera(spec.views[k].cam, false);
      const p = a.camOverride?.pos; if (!p) throw new Error(`bad camera ${spec.views[k].id}`);
      focus.x = p.x; focus.y = p.y; focus.z = p.z;
    } else if (path) { s0 = (spec.closed ? f0 : (k / Math.max(1, segs)) * Math.max(0, 1 - (speed * spec.seconds) / segs / path.L)) * path.L; place(s0); }
    else if (span) {
      const ks = c.race.sim.karts, at = span[0] + (span[1] * k) / segs;
      for (let i = 0; i < ks.length; i++) { try { a.teleport(i, { s: (at + (ks.length - i) * 5) % trackLen }); } catch { /* unsupported */ } }
    } else if (c.race && k > 0 && trackLen > 0) {
      const ks = c.race.sim.karts;
      for (let i = 0; i < ks.length; i++) { try { a.teleport(i, { s: Math.min(trackLen - 1, f0 * trackLen + (ks.length - i) * 5) }); } catch { /* unsupported */ } }
    }
    const renv = c.services.get('render')?.env; if (renv) renv.capture = true;
    pace(true);
    const ts = now(); await a.settle(15000); settleS += (now() - ts) / 1000;
    refreshOwners();
    const jumped = !path && !spec.views?.length && !!c.race && trackLen > 0 && (k > 0 || !!span);
    for (let i = 0; i < 20; i++) { frame(dt); if (jumped && i % 4 === 3) await tickTask(); }
    if (renv) renv.capture = false;
    if (jumped) { const td = now(); await drain(dt, () => tilesLoaded); settleS += (now() - td) / 1000; }
    const faces = () => c.services.get('buildingsRuntime')?.hero?.reflections?.stats?.faces ?? 0;
    const settleProbes = async () => {
      const tp = now();
      try { await finishCaptures(c.services.get('buildingsRuntime')?.hero?.reflections, { hold: () => { if (typeof a.stepFrame === 'function') a.stepFrame(dt, false); else a.renderNow(1); }, sync, yieldTask: tickTask, now }); } catch (e) { console.warn('[perf] probes', e); }
      settleS += (now() - tp) / 1000;
    };
    await settleProbes();
    const faces0 = faces();
    pace(false); sync();
    const paced0 = pacedNow();
    if (refRun) refs.push(refRun());
    // Steady throughput for this segment.
    const segStart = wall.length; let bStart = 0, bCpu = 0;

    for (let i = 0; i < perSeg; i++) {
      const idx = wall.length;
      if (path) place(s0 + ((i * speed) / fps));
      const info = c.renderer.info, g0 = info.memory.geometries, x0 = info.memory.textures, p0 = gp.programs, l0 = tilesLoaded;
      simMs = 0; lateFrame = ''; slowDraw = ''; slowMs = 8; resetMain(); countMain = i % 10 === 0; setTiming(true); lateWatch = late;
      // Frames run pipelined in small batches; one sync closes each batch.
      const slot = idx - segStart, B = 4, last = slot % B === B - 1 || i === perSeg - 1;
      if (slot % B === 0) { bStart = now(); bCpu = 0; }
      const qq = useQueries ? qBegin() : null;
      const t = now(); frame(dt); const cm = now() - t;
      if (qq) { gl.endQuery(tq.TIME_ELAPSED_EXT); pendingQ.push({ q: qq, i: idx }); }
      cpu.push(cm); wall.push(cm); bCpu += cm;
      if (last) {
        sync(); const bw = now() - bStart, n = (slot % B) + 1;
        // Share GPU wait evenly, keep each frame's own CPU spike on that frame.
        const share = Math.max(0, bw - bCpu) / n;
        for (let j = idx - n + 1; j <= idx; j++) wall[j] = cpu[j] + share;
      }
      setTiming(false); lateWatch = null;
      sim.push(simMs); upd.push(a.perf.updateMs); sub.push(a.perf.renderMs);
      calls.push(a.perf.drawCalls); tris.push(a.perf.triangles);
      if (countMain) { mCalls.push(mainDraws); mTris.push(mainTris); }
      countMain = false;
      const pos = c.camera.position;
      events.push({ i: idx, pos: [Math.round(pos.x), Math.round(pos.y), Math.round(pos.z)], progs: gp.programs - p0, geos: info.memory.geometries - g0, tex: info.memory.textures - x0, tiles: tilesLoaded - l0, top: lateFrame || (slowMs > 8 ? slowDraw : cpuTop()) || (cpu[idx] > 20 && W.__glmem ? `sim ${Math.round(simMs)} upd ${Math.round(upd[idx])} submit ${Math.round(sub[idx])} ms VM` : undefined) }); cpuFrame.map.clear();
      total++;
      if (!last) continue;
      await tickTask();
      if (refRun && i % 120 === 119 && i < perSeg - 1) refs.push(refRun());
      if (useQueries && pendingQ.length > 24) await qCollect(gpu, 0);
      if (i % 120 === 63 || i === perSeg - 1) {
        const withMesh = i !== 63;
        const r = sampleDraws(withMesh); samples++;
        const agg: Record<string, DrawAcc> = {};
        for (const [o, d] of r.by) {
          const g = (agg[o.layer] ??= blank()); g.draws += d.draws; g.tris += d.tris; g.otherDraws += d.otherDraws; g.otherTris += d.otherTris;
          const key = `${o.layer}/${o.id}`; const p = parts[key]; if (!p || d.tris + d.draws * 2000 > p.tris + p.draws * 2000) parts[key] = { ...d };
        }
        for (const L in agg) layers[L] ??= { draws: Array(samples - 1).fill(0), tris: Array(samples - 1).fill(0), otherDraws: Array(samples - 1).fill(0), otherTris: Array(samples - 1).fill(0), gpu: [] };
        for (const L in layers) { const g = agg[L] ?? blank(); layers[L].draws.push(g.draws); layers[L].tris.push(g.tris); layers[L].otherDraws.push(g.otherDraws); layers[L].otherTris.push(g.otherTris); }
        if (r.meshes) for (const [o, d] of [...r.meshes].sort((x, y) => y[1].tris - x[1].tris).slice(0, 5)) {
          const w = resolve(o), m: any = (o as any).material; const name = `${w.id}/${o.name || o.parent?.name || o.type}`;
          if (!heavy.has(name) || heavy.get(name).tris < d.tris) heavy.set(name, { layer: w.layer, name, tris: d.tris, shadowTris: d.otherTris, material: (Array.isArray(m) ? m[0] : m)?.name || '', instances: (o as any).count ?? 1 });
        }
      }
    }
    probeFaces += faces() - faces0;
    await settleProbes();
    segInfo.push({ id: spec.views?.[k]?.id ?? String(k), from: segStart, to: wall.length, m0, m1: mCalls.length, l0: l0s, l1: samples });
    // Slow-motion throughput at the segment's end; its spread between batches shows host noise.
    const batch: number[] = [];
    for (let b = 0; b < 5; b++) { const t = now(); for (let i = 0; i < 6; i++) frame(dt / 6); sync(); batch.push((now() - t) / 6); }
    steady.push(Math.min(...batch));
    thr.push(...batch);
    for (let i = segStart; i < wall.length; i++) overs[i] = Math.min(0.4, Math.max(0, pct(wall.slice(segStart), 50) - pct(batch, 50)));
    if (opts.ablate && (k === 0 || k === Math.floor(segs / 2))) { const ab = await ablate(); for (const L in ab) { (layers[L] ??= { draws: [], tris: [], otherDraws: [], otherTris: [], gpu: [] }).gpu.push(ab[L]); } }
    pacedSeen += pacedNow() - paced0;
  }
  if (useQueries) { gl.flush(); await qCollect(gpu, 1000); pendingQ = []; }
  const pacedLive = pacedNow();
  off?.();

  // Real-time pass with the engine's own loop.
  let live: any = null;
  if (opts.live && !path) {
    const t0 = W.__longtasks?.length ?? 0; const d: number[] = [];
    W.__game.setManual(false);
    await new Promise<void>((res) => { let last = 0; const end = now() + opts.live! * 1000; const f = (t: number) => { if (last) d.push(t - last); last = t; if (now() < end) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    W.__game.setManual(true);
    const lt = (W.__longtasks ?? []).slice(t0).map((e: number[]) => e[1]);
    const l = d.slice(5);
    live = { frames: l.length, fps: r2(1000 / Math.max(1, mean(l))), p50: r2(pct(l, 50)), p99: r2(pct(l, 99)), max: r2(Math.max(0, ...l)), over33: l.filter((v) => v > 34).length, longTasks: lt.length, longestTask: r2(Math.max(0, ...lt)) };
  }

  const cpuBy: Record<string, number> = {}, sysBy: Record<string, number> = {};
  let simAttr = 0;
  for (const [o, ms] of cpuAcc) { const v = ms / Math.max(1, total); cpuBy[o.layer] = (cpuBy[o.layer] ?? 0) + v; sysBy[`${o.layer}/${o.id}`] = v; if (o.id.startsWith('sim:')) simAttr += v; }
  const rest = Math.max(0, mean(sim) - simAttr);
  if (rest > 0.01) cpuBy['sim-other'] = rest;
  cpuBy.engine = (cpuBy.engine ?? 0) + mean(sub);

  // Remove fixed sync overhead, estimated as the gap between synced and pipelined frames.
  const piped = pct(thr, 50), overhead = pct(overs, 50);
  const adj = wall.map((w, i) => Math.max(cpu[i], w - overs[i]));
  // Timer queries on Metal can include idle gaps; bound them by the measured throughput.
  const gpuEst = adj.map((w, i) => { const bound = Math.max(0.01, w - 0.5 * (sim[i] + upd[i])); return useQueries && gpu[i] > 0 ? Math.min(gpu[i], bound) : bound; });
  // On heavy frames Metal queries can miss part of the work. When frames clearly wait on the GPU, trust throughput.
  if (c.quality.level >= 2) for (const g of segInfo) {
    const cut = (v: number[]) => pct(v.slice(g.from, g.to), 50);
    const thru = Math.min(cut(adj), steady[segInfo.indexOf(g)] ?? Infinity), c50 = cut(cpu), q50 = cut(gpuEst);
    if (thru > c50 * 2.5 && q50 < thru * 0.8) for (let i = g.from; i < g.to; i++) gpuEst[i] = Math.min(adj[i], gpuEst[i] * ((thru * 0.9) / Math.max(0.01, q50)) );
  }
  const vmGpu = opts.vmGpu ?? BUDGETS.conversion.vmGpu, vmCpu = opts.vmCpu ?? BUDGETS.conversion.vmCpu;
  const est = adj.map((_, i) => Math.max(gpuEst[i] * vmGpu, cpu[i] * vmCpu));
  const S = (v: number[]) => ({ p50: r2(pct(v, 50)), p95: r2(pct(v, 95)), p99: r2(pct(v, 99)), max: r2(Math.max(0, ...v)), mean: r2(mean(v)) });
  const med = pct(est, 50), FT = frameTarget(budgetTier(c.quality));
  const hitches = events.filter((e) => est[e.i] > FT.hitchMs || (est[e.i] > FT.p99Ms && est[e.i] > med * 3)).sort((x, y) => est[y.i] - est[x.i]).slice(0, 400)
    .map((e) => ({ ...e, ms: r2(est[e.i]), rawMs: r2(adj[e.i]), cpuMs: r2(cpu[e.i]), cause: (e.progs ? `${e.progs} shader(s) compiled` : e.tex > 0 ? `${e.tex} new texture(s)` : e.geos > 0 ? `${e.geos} new geometries` : e.tiles ? 'tile load' : cpu[e.i] > adj[e.i] * 0.7 ? 'cpu' : 'gpu/other') + (e.top ? ` (${e.top})` : '') }));
  const L: Record<string, any> = {};
  for (const k of new Set([...Object.keys(layers), ...Object.keys(cpuBy)])) {
    const l = layers[k] ?? { draws: [], tris: [], otherDraws: [], otherTris: [], gpu: [] };
    L[k] = { draws: pct(l.draws, 95), tris: pct(l.tris, 95), otherDraws: pct(l.otherDraws, 95), otherTris: pct(l.otherTris, 95), cpuMs: r2(cpuBy[k] ?? 0), gpuMs: l.gpu.length ? r2(mean(l.gpu)) : null };
  }
  const step = Math.max(1, Math.ceil(est.length / 240));
  const mem = memoryByLayer();
  const res = {
    refMs: r2(pct(refs, 50)), spread: r2(medianSpread(thr)),
    id: spec.id, kind: spec.kind, frames: total, settleS: r2(settleS), probeFaces, heroes: c.services.get('buildingsRuntime')?.hero?.stats?.buildings ?? 0, occlusion: c.services.get('perfOcclusion')?.stats?.(), timer: useQueries ? 'query' : 'sync', pacedInMeasure: pacedSeen + pacedNow() - pacedLive, syncOverhead: r2(overhead), pipelinedMs: r2(piped),
    frame: S(adj), cpu: S(cpu), gpu: S(gpuEst), est: S(est), sim: S(sim), update: S(upd), submit: S(sub),
    draws: { p50: pct(calls, 50), p95: pct(calls, 95), max: Math.max(0, ...calls) }, tris: { p50: pct(tris, 50), p95: pct(tris, 95), max: Math.max(0, ...tris) },
    mainDraws: { p50: pct(mCalls, 50), p95: pct(mCalls, 95) }, mainTris: { p50: pct(mTris, 50), p95: pct(mTris, 95) },
    hitchCount: est.filter((v) => v > FT.hitchMs).length, hitches: hitches.slice(0, 8),
    latePrograms: gp.programs - prog0, late: [...new Set(late)].slice(0, 15), prewarm: c.services.get('perfPrewarm')?.stats?.(), glTop: W.__glmem?.top?.() ?? [], tilesLoaded, layers: L, mem,
    systems: Object.entries(sysBy).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([id, ms]) => ({ id, ms: r2(ms) })),
    parts: Object.entries(parts).sort((x, y) => y[1].tris + y[1].draws * 3000 - x[1].tris - x[1].draws * 3000).slice(0, 12).map(([id, d]) => ({ id, ...d })),
    heavy: [...heavy.values()].sort((x, y) => y.tris - x.tris).slice(0, 8),
    gl: glmem(), heapMB: r2(((performance as any).memory?.usedJSHeapSize ?? 0) / MB), info: { ...c.renderer.info.memory, programs: c.renderer.info.programs?.length ?? 0 },
    series: est.filter((_, i) => i % step === 0).map((v, j) => r2(Math.max(v, ...est.slice(j * step, j * step + step)))).slice(0, 300),
    seriesMed: est.filter((_, i) => i % step === 0).map((_, j) => r2(pct(est.slice(j * step, j * step + step), 50))).slice(0, 300),
    live, errors: a.errors.slice(0, 10),
    segments: segInfo.map((g) => ({ id: g.id, pos: events[g.from]?.pos, layers: Object.fromEntries(Object.entries(layers).filter(([, l]) => l.draws.length).map(([n, l]) => [n, [pct(l.draws.slice(g.l0, g.l1), 95), pct(l.tris.slice(g.l0, g.l1), 95)]])), p50: r2(pct(est.slice(g.from, g.to), 50)), p95: r2(pct(est.slice(g.from, g.to), 95)), draws: pct(mCalls.slice(g.m0, g.m1), 95), tris: pct(mTris.slice(g.m0, g.m1), 95) })), perSegment: !!spec.perSegment,
  };
  if (path || spec.views?.length) { c.camera.up.set(0, 1, 0); a.camOverride = null; if (c.race) a.setTraversal(null); }
  path = null;
  return res;
}

async function init() {
  await W.__game.ready;
  const readyMs = now();
  instrument();
  useQueries = W.__perfNoQuery ? false : await validateQueries();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const res = performance.getEntriesByType('resource').map((e: any) => ({ url: new URL(e.name).pathname, bytes: e.decodedBodySize || e.encodedBodySize || e.transferSize || 0 }));
  const a = app();
  return {
    readyMs: Math.round(readyMs), renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '', timer: useQueries ? 'query' : 'sync', hasQuery: !!tq, lost: gl.isContextLost(), pace: loadPace ? { ...loadPace.stats } : null, wrapped: installs.wrapped,
    size: [ctx().renderer.domElement.width, ctx().renderer.domElement.height], res,
    tracks: a.tracks.map((t: any) => ({ id: t.id, layout: t.layout, inCity: !!t.inCity, stub: !!t.stub, time: t.env?.timeOfDay })),
    systems: a.systems.map((s: any) => ({ id: s.id, slot: s.slot, stub: !!s.stub })),
    renderSystems: (ctx().services.get('render')?.pipeline?.systems ?? []).map((s: any) => s.name), post: !!ctx().services.get('render')?.pipeline?.post,
    landmarks: a.landmarks.loaded?.length ?? 0,
  };
}

/** Synthetic load for checking that measurements find the right culprit. */
function injectLoad(layer = 'buildings', n = 400) {
  const g = new THREE.Group(); g.userData.perfLayer = layer; g.name = 'synthetic';
  const geo = new THREE.SphereGeometry(3, 48, 32);
  const c = ctx().camera.position;
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / n, 0.6, 0.5) })); const ang = i * 2.4; m.position.set(c.x + Math.cos(ang) * (40 + (i % 20) * 5), c.y + 5 + (i % 9) * 4, c.z + Math.sin(ang) * (40 + (i % 20) * 5)); m.castShadow = true; g.add(m); }
  ctx().scene.add(g);
}

const guarded: typeof runRoute = async (s, o) => { try { return await runRoute(s, o); } finally { pace(false); } };
W.__perf = { init, runRoute: guarded, injectLoad, ablate, memoryByLayer };
