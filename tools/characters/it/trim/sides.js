// In-page comparison of two versions of a crowd layer that wraps the crowd renderer.
// Each side gets its own proxy renderer, so both see the same people and camera.
const w = window, g = w.__game, H = w.__crowds.host, R = H.renderer, inner = R.update, stats0 = R.stats;
const S = {};
let shown = '', frame = 0;

/** `make(proxy)` attaches one side and returns { live, info }. */
export async function attach(name, make) {
  const P = Object.create(R);
  const side = { P, ms: 0, n: 0, worst: 0, inner: 0, group: new R.object.constructor() };
  P.object = side.group; R.object.add(side.group);
  P.update = (b, f) => { if (shown === name) { const t = performance.now(); inner.call(R, b, f); side.inner += performance.now() - t; } };
  P.stats = () => stats0.call(R);
  Object.assign(side, await make(P));
  S[name] = side;
}

export function start(first) {
  shown = first;
  R.update = (b, f) => {
    const names = Object.keys(S);
    for (let k = 0; k < names.length; k++) {
      const s = S[names[(k + frame) % names.length]];
      s.inner = 0;
      const t = performance.now();
      s.P.update(b, f);
      const d = performance.now() - t - s.inner;
      s.ms += d; s.n++; if (d > s.worst) s.worst = d;
    }
    frame++;
  };
  g.ctx.services.get('render')?.pipeline?.systems?.push({ name: 'trim-pair', init() {}, update() {}, preRender: () => { for (const k in S) S[k].live.expose(); } });
  show(first);
}

export function show(name, redraw = true) {
  shown = name;
  for (const k in S) S[k].group.visible = k === name;
  if (redraw) H.draw(H.frame.time, 0);
  S[name].live.expose();
}

export function reset() { for (const k in S) Object.assign(S[k], { ms: 0, n: 0, worst: 0 }); }
const counts = (i) => { const c = i.stats ? i.stats() : i; return { visible: c.visible, triangles: c.triangles, draws: c.draws, perLod: [...c.perLod], geometryMB: c.geometryMB }; };
export function report() {
  const o = {};
  for (const k in S) { const s = S[k]; o[k] = { ms: +(s.ms / Math.max(1, s.n)).toFixed(3), worst: +s.worst.toFixed(1), n: s.n, ...counts(s.info) }; }
  return o;
}
/** Median GPU time of the whole crowd with each side shown, taken in turns. */
export function gpu(rounds = 5) {
  const was = shown, o = {}, out = {};
  for (let r = 0; r < rounds; r++) for (const k in S) { show(k); (o[k] ??= []).push(R.debug.gpuMs()); }
  show(was);
  for (const k in o) out[k] = o[k].sort((a, b) => a - b)[rounds >> 1];
  return out;
}
/** Median milliseconds to draw each side's own meshes alone, in short alternating runs. Passes run outside drawing are left out. */
export function alone(rounds = 15, n = 20) {
  const ctx = g.ctx, r = ctx.renderer, set = r.setRenderTarget;
  let like = null;
  r.setRenderTarget = function (t, ...a) { if (t && !like) like = t; return set.call(this, t, ...a); };
  try { g.render(1); } finally { r.setRenderTarget = set; }
  if (!like) return gpu();
  const rt = new like.constructor(1280, 720, { type: 1016 /* HalfFloatType */ }), px = new Uint16Array(4);
  const hidden = ctx.scene.children.filter((c) => c.visible && !c.isLight), bg = ctx.scene.background, prev = r.getRenderTarget();
  const was = shown, o = {}, out = {}, scene = new R.object.constructor();
  for (const k in S) { show(k); scene.add(S[k].group); }
  for (const c of hidden) c.visible = false;
  ctx.scene.background = null; ctx.scene.add(scene);
  const run = (k) => {
    for (const j in S) S[j].group.visible = j === k;
    r.setRenderTarget(rt); r.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
    const t = performance.now();
    for (let i = 0; i < n; i++) r.render(ctx.scene, ctx.camera);
    r.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
    return (performance.now() - t) / n;
  };
  for (const k in S) run(k);
  for (let i = 0; i < rounds; i++) { const b = run(''); for (const k in S) (o[k] ??= []).push(run(k) - b); }
  r.setRenderTarget(prev); ctx.scene.remove(scene); ctx.scene.background = bg;
  for (const c of hidden) c.visible = true;
  for (const k in S) { R.object.add(S[k].group); out[k] = +o[k].sort((a, b) => a - b)[rounds >> 1].toFixed(3); }
  rt.dispose(); show(was);
  return out;
}
export const side = (k) => S[k];
export { g };

/**
 * Loads `layer` ('promenade', 'nightwalk' or 'stands') from each folder in `dirs` ({ side: folder }).
 * Open the page with that layer switched off.
 */
export async function pair(layer, dirs) {
  const ctx = g.ctx;
  for (const name in dirs) {
    if (layer === 'stands') {
      const { loadStands } = await import(/* @vite-ignore */ dirs[name] + '/host.ts');
      const make = await loadStands(ctx, ctx.race, 'mass');
      await attach(name, (P) => ({ live: make(P, H.sim), info: w.__stands }));
    } else {
      const { loadLayer } = await import(/* @vite-ignore */ dirs[name] + '/layer.ts');
      const make = await loadLayer(ctx);
      await attach(name, (P) => ({ live: make(P), info: w['__' + layer] }));
    }
  }
  start(Object.keys(dirs)[0]);
}
