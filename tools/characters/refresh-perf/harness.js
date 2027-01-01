// In-page A/B harness: the stock crowd, the baseline relief renderer and the working one on the same people and camera.
import * as THREE from 'three';
import { buildRenderer } from '/src/world/crowds/people/renderer.ts';
import { generate } from '/src/world/crowds/people/generate.ts';
import { withTrialFans as now } from '/src/characters/trial/index.ts';
import { withTrialFans as old } from '/src/characters/trial-base/index.ts';
import * as nowCrowd from '/src/characters/trial/r2/crowd.ts';
import * as oldCrowd from '/src/characters/trial-base/r2/crowd.ts';

const g = window.__game, ctx = g.ctx, R = ctx.renderer, host = __crowds.host, buf = __crowds.sim.buf;
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const r3 = (x) => +x.toFixed(3);
const S = {};
let showing = 'after';

export async function setup() {
  if (S.after) return;
  const gen = generate(), cap = buf.capacity, parent = host.renderer.object.parent;
  // Both are built here, so they cast the same people in the same order.
  const bodies = !!window.__volume;
  const make = async (wrap) => {
    delete window.__volume;
    const r = await wrap(ctx, buildRenderer(ctx, gen, cap), cap), info = window.__trial;
    // Solid bodies arrive after the renderer.
    for (let i = 0; bodies && !window.__volume && i < 300; i++) await new Promise((ok) => setTimeout(ok, 100));
    return { r, info, body: window.__volume, upd: r.update.bind(r) };
  };
  S.before = await make(old); S.after = await make(now);
  const s = buildRenderer(ctx, gen, cap);
  S.stock = { r: s, info: null, upd: s.update.bind(s) };
  host.renderer.object.visible = false;
  for (const k in S) { parent.add(S[k].r.object); S[k].r.object.visible = k === 'after'; }
  host.renderer.update = (bb, f) => { for (const k in S) S[k].upd(bb, f); };
  for (let i = 0; i < 30; i++) host.renderer.update(buf, { ...host.frame, dt: 1 / 30 });
}

export function show(k) {
  showing = k;
  for (const n in S) S[n].r.object.visible = n === k;
}

export function shot(k) {
  show(k);
  try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
  g.render(12);
}

const gl = R.getContext(), px = new Uint8Array(4);
const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);

/** Whole-frame time, shadows included, with each renderer in turn. `control` is the stock crowd again and shows the noise. */
export function frames(rounds = 16, n = 10) {
  const names = ['stock', 'control', 'before', 'after'], t = Object.fromEntries(names.map((k) => [k, []])), was = showing;
  const run = (k) => { show(k === 'control' ? 'stock' : k); g.render(2); sync(); const s = performance.now(); for (let i = 0; i < n; i++) g.render(1); sync(); return (performance.now() - s) / n; };
  for (const k of names) run(k);
  for (let i = 0; i < rounds; i++) for (let j = 0; j < 4; j++) { const k = names[(i + (i & 4 ? 3 - j : j)) % 4]; t[k].push(run(k)); }
  show(was);
  return Object.fromEntries(names.map((k) => [k, { ms: r3(med(t[k])), delta: r3(med(t[k].map((v, i) => v - t.stock[i]))) }]));
}

/** Crowd-only GPU time and update cost. */
export function cost(rounds = 11, n = 30) {
  const names = Object.keys(S), was = showing, f = { ...host.frame, dt: 1 / 60 };
  const hidden = ctx.scene.children.filter((c) => c.visible && !c.isLight), bg = ctx.scene.background, prev = R.getRenderTarget();
  const parent = S.after.r.object.parent, casters = [];
  for (const c of hidden) c.visible = false;
  ctx.scene.background = null;
  for (const k of names) {
    ctx.scene.add(S[k].r.object); S[k].r.object.visible = false;
    S[k].r.object.traverse((o) => { if (o.castShadow) { casters.push(o); o.castShadow = false; } });
  }
  const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType }), hp = new Uint16Array(4);
  const run = (k) => {
    if (k) S[k].r.object.visible = true;
    R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    const s = performance.now();
    for (let i = 0; i < n; i++) R.render(ctx.scene, ctx.camera);
    R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    if (k) S[k].r.object.visible = false;
    return (performance.now() - s) / n;
  };
  const G = {}, C = {};
  for (const k of names) { G[k] = []; C[k] = []; run(k); }
  run(null);
  for (let i = 0; i < rounds; i++) {
    const off = run(null);
    for (let j = 0; j < names.length; j++) {
      const k = names[(i + j) % names.length];
      G[k].push(run(k) - off);
      const s = performance.now();
      for (let q = 0; q < 60; q++) S[k].upd(buf, f);
      C[k].push((performance.now() - s) / 60);
    }
  }
  const out = {};
  for (const k of names) {
    const st = S[k].r.stats(), I = S[k].info;
    out[k] = { gpuMs: r3(med(G[k])), cpuMs: r3(med(C[k])), visible: st.visible, triangles: st.triangles, draws: st.draws, ...(I ? { perTier: [...I.perTier], casters: I.casters, textureMB: I.textureMB, downloadKB: I.downloadKB } : {}) };
    parent.add(S[k].r.object);
  }
  for (const o of casters) o.castShadow = true;
  R.setRenderTarget(prev); ctx.scene.background = bg; rt.dispose();
  for (const c of hidden) c.visible = true;
  show(was);
  return out;
}

export const side = (k) => S[k];
export const info = () => ({ ...S.after.info, tune: undefined, list: undefined, slots: undefined, ...(S.after.body ? { bodyMB: { before: S.before.body?.textureMB, after: S.after.body.textureMB } } : {}) });

/** Times fetching, decoding and compressing the atlases, each build in turn. */
export async function loading(runs = 5) {
  const t = { before: [], after: [] }, keep = ctx.params.raw.get('trialRoster');
  ctx.params.raw.set('trialRoster', '0');
  for (let i = 0; i <= runs; i++) for (const [k, C] of i & 1 ? [['after', nowCrowd], ['before', oldCrowd]] : [['before', oldCrowd], ['after', nowCrowd]]) {
    const s = performance.now(), a = await C.loadTrial2(ctx);
    if (i) t[k].push(performance.now() - s);
    a.A_.tex.dispose(); a.R_.tex.dispose();
  }
  if (keep === null) ctx.params.raw.delete('trialRoster'); else ctx.params.raw.set('trialRoster', keep);
  return { beforeMs: Math.round(med(t.before)), afterMs: Math.round(med(t.after)), before: t.before.map(Math.round), after: t.after.map(Math.round) };
}
export const detail = () => S.after.r.debug.detail();

/**
 * Pulls both tier boundaries in at once and measures how much the crowd's pixels change per frame.
 * `keep` also returns the frames as data URLs.
 */
export function crossing(k, keep = false) {
  const I = S[k].info, r = S[k].r, parent = r.object.parent, was = showing, reach0 = [...I.reach];
  const hidden = ctx.scene.children.filter((c) => c.visible && !c.isLight), bg = ctx.scene.background, prev = R.getRenderTarget();
  for (const c of hidden) c.visible = false;
  ctx.scene.background = new THREE.Color(0x303030); ctx.scene.add(r.object); r.object.visible = true;
  const W = 960, H = 540, rt = new THREE.WebGLRenderTarget(W, H), a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4);
  const f = { ...host.frame, dt: 1 / 30 };
  const grab = (o) => { R.setRenderTarget(rt); R.render(ctx.scene, ctx.camera); R.readRenderTargetPixels(rt, 0, 0, W, H, o); };
  for (let i = 0; i < 40; i++) S[k].upd(buf, f);
  grab(a);
  const shots = [];
  const save = (o) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), im = x.createImageData(W, H);
    for (let y = 0; y < H; y++) im.data.set(o.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    x.putImageData(im, 0, 0); shots.push(c.toDataURL('image/png'));
  };
  if (keep) save(a);
  I.reach[0] = reach0[0] * 0.4; I.reach[1] = reach0[1] * 0.5;
  const steps = [];
  for (let i = 0; i < 12; i++) {
    S[k].upd(buf, f); grab(b);
    if (keep && i === 4) save(b);
    let d = 0;
    for (let p = 0; p < a.length; p += 4) d += Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]);
    steps.push(d / (W * H)); a.set(b);
  }
  if (keep) save(a);
  I.reach[0] = reach0[0]; I.reach[1] = reach0[1];
  parent.add(r.object); R.setRenderTarget(prev); ctx.scene.background = bg; rt.dispose();
  for (const c of hidden) c.visible = true;
  S[k].upd(buf, { ...host.frame, dt: 2 });
  for (let i = 0; i < 20; i++) S[k].upd(buf, f);
  show(was);
  return { worstStep: r3(Math.max(...steps)), ...(keep ? { shots } : {}) };
}

/**
 * Times the first updates of fresh relief renderers, when every visible person has to be cast.
 * `turnMs` is the first update after looking the other way for four seconds; `aheadMs` is an update while looking away.
 */
export async function burst(runs = 5, n = 60) {
  const stub = () => ({ object: new THREE.Group(), update() {}, setQuality() {}, stats: () => ({ visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0] }), dispose() {} });
  const f = { ...host.frame, dt: 1 / 60 }, keep = window.__trial, out = {};
  const raw = ctx.params.raw, flags = { trialWarm: '0', trialPace: '1' }, had = Object.keys(flags).map((k) => [k, raw.get(k)]);
  for (const k in flags) raw.set(k, flags[k]);
  // The same camera turned around, to let people be cast before they are seen.
  const away = host.frame.camera.clone();
  host.frame.camera.matrixWorld.decompose(away.position, away.quaternion, away.scale);
  away.rotateY(Math.PI); away.updateMatrixWorld(true);
  const g = { ...f, camera: away };
  const acc = { before: [], after: [] }, turn = { before: [], after: [] };
  for (let k = 0; k <= runs; k++) for (const [name, wrap] of [['before', old], ['after', now]]) {
    const r = await wrap(ctx, stub(), buf.capacity), ms = [], seen = [];
    for (let i = 0; i < n; i++) { const t = performance.now(); r.update(buf, f); ms.push(performance.now() - t); seen.push(window.__trial.figures); }
    r.dispose();
    const r2 = await wrap(ctx, stub(), buf.capacity), pre = [];
    for (let i = 0; i < 240; i++) { const t = performance.now(); r2.update(buf, g); pre.push(performance.now() - t); }
    const t = performance.now(); r2.update(buf, f); const cut = performance.now() - t;
    if (k) { acc[name].push({ ms, seen }); turn[name].push({ cut, first: window.__trial.figures, pre: med(pre.slice(1, 60)) }); }
    r2.dispose();
  }
  for (const [k, v] of had) if (v === null) raw.delete(k); else raw.set(k, v);
  window.__trial = keep;
  for (const name in acc) {
    const A = acc[name], m = (fn, L = A) => r3(med(L.map(fn))), full = (a) => a.seen.indexOf(a.seen[a.seen.length - 1]) + 1;
    out[name] = {
      firstMs: m((a) => a.ms[0]), worstMs: m((a) => Math.max(...a.ms)), totalMs: m((a) => a.ms.reduce((x, y) => x + y, 0)), steadyMs: m((a) => med(a.ms.slice(-10))),
      figures: m((a) => a.seen[a.seen.length - 1]), firstFigures: m((a) => a.seen[0]), framesToFull: m(full),
      turnMs: m((a) => a.cut, turn[name]), turnFigures: m((a) => a.first, turn[name]), aheadMs: m((a) => a.pre, turn[name]),
      series: A[0].ms.slice(0, 20).map((_, i) => m((a) => a.ms[i])),
    };
  }
  return out;
}
