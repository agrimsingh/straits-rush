// Runs an earlier and the current version of the fitted pedestrians and commuters in one page, on the same people and camera.
// Open the page with ?pedfitSwap=1&commuters=0 after `old.sh`.
const w = window, g = w.__game, ctx = g.ctx, H = w.__crowds.host, R = H.renderer, inner = R.update;
const S = {};
let shown = '';
const med = (a) => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(3);
const draw = (dt = 0) => H.draw(H.frame.time, dt);

async function attach(name, suffix) {
  const dir = '/src/characters/it/';
  const [{ createPedfit }, { attach: commute }] = await Promise.all([
    import(/* @vite-ignore */ `${dir}pedfit${suffix}/layer.ts`), import(/* @vite-ignore */ `${dir}commuters${suffix}/layer.ts`)]);
  // Acts take their seed in the order they are first used, so both sides meet them in one order.
  const A = await import(/* @vite-ignore */ `${dir}commuters${suffix}/acts.ts`);
  for (const n of Object.keys(A.COMMUTE)) { A.bakeCommute(n, false, 0.45); A.bakeCommute(n, true, 0.45); }
  const W = w.__pedfitSwap, host = W.host, group = new host.root.constructor();
  host.root.add(group);
  const q = host.ctx.params.raw, was = q.get('commuters');
  q.delete('commuters');
  const t0 = performance.now();
  const side = { group, lay: 0 };
  side.layer = await createPedfit({ ...host, root: group }, async () => null);
  if (was !== null) q.set('commuters', was);
  side.loadMs = Math.round(performance.now() - t0);
  side.F = w.__pedfit;
  const P = Object.create(R);
  let spent = 0;
  P.update = (b, f) => { const a = performance.now(); inner.call(R, b, f); spent = performance.now() - a; };
  commute(ctx, P);
  side.C = w.__commuters;
  side.run = (b, f) => { const a = performance.now(); P.update(b, f); const all = performance.now() - a; side.all = all; side.lay = all - spent; };
  S[name] = side;
}

export async function start() {
  await g.ready; await g.settle();
  for (let i = 0; i < 300 && !w.__pedfitSwap; i++) { await new Promise((r) => setTimeout(r, 100)); if (i % 10 === 9) g.step(1 / 30); }
  w.__pedfit.enabled = false; draw();
  await attach('old', 'old'); await attach('new', '');
  R.update = (b, f) => S[shown].run(b, f);
  use('new');
  return { old: S.old.loadMs, new: S.new.loadMs };
}

export function use(name) {
  if (shown && shown !== name) { S[shown].F.enabled = false; draw(); }
  shown = name; w.__pedfitSwap.use(S[name].layer); S[name].F.enabled = true; S[name].F.snap = true;
  w.__pedfit = S[name].F;
}

/** Lays both sides out afresh. */
export function fresh() {
  for (const k in S) { use(k); S[k].C.reset(); S[k].F.reset(); for (let i = 0; i < 6; i++) { draw(); g.render(1); } }
}

export function show(name) {
  use(name); draw();
  try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
  g.render(10);
  const s = S[name].F.stats(), c = S[name].C.stats();
  return { img: ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23), figures: s.figures, triangles: s.triangles, textureMB: s.textureMB, geometryMB: s.geometryMB, format: s.format, commuters: c.figures, draws: R.stats().draws };
}

/** Median CPU ms per draw of the whole crowd and of the commuters' layout, and GPU ms of the crowd. */
export function cost(rounds = 10, n = 60) {
  const o = { old: { cpu: [], lay: [], gpu: [] }, new: { cpu: [], lay: [], gpu: [] } };
  let clock = H.frame.time;
  for (const k in S) { use(k); S[k].F.snap = false; for (let i = 0; i < 60; i++) draw(1 / 60); }
  for (let r = 0; r < rounds; r++) for (const k of r % 2 ? ['new', 'old'] : ['old', 'new']) {
    use(k); S[k].F.snap = false;
    for (let i = 0; i < 8; i++) draw(1 / 60);
    let all = 0, lay = 0;
    for (let i = 0; i < n; i++) { H.draw((clock += 1 / 60), 1 / 60); all += S[k].all; lay += S[k].lay; }
    o[k].cpu.push(all / n); o[k].lay.push(lay / n);
    if (r < 5) o[k].gpu.push(R.debug.gpuMs());
  }
  const out = {};
  for (const m of ['cpu', 'lay', 'gpu']) out[m] = [med(o.old[m]), med(o.new[m])];
  return out;
}
/** A frame of each side after both have run for a while with time passing, as in play. */
export function played(n = 40) {
  const o = {}, t0 = H.frame.time;
  for (const k in S) {
    use(k); S[k].F.snap = false;
    for (let i = 1; i <= n; i++) H.draw(t0 + i / 60, 1 / 60);
    try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
    g.render(10);
    o[k] = ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23);
  }
  return o;
}
export function spin(name, n = 500) { use(name); S[name].F.snap = false; for (let i = 0; i < n; i++) draw(1 / 60); }
