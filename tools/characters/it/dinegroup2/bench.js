// Runs in a page opened by drive.ts. Compares the crowd without table groups, with them drawn as before, and with the savings.
// window.__bench(rounds) returns crowd GPU ms of each and how far the saved picture strays from the old one.
(async () => {
  const w = window, g = w.__game, ctx = g.ctx, R = ctx.renderer, H = w.__crowds.host, root = H.renderer.object;
  const src = await (await fetch('/src/characters/it/dinefit/shader.ts')).text();
  const T = await import(src.match(/"(\/node_modules\/.vite\/deps\/three\.js[^"]*)"/)[1]);
  const rt = new T.WebGLRenderTarget(1280, 720, { type: T.HalfFloatType }), hp = new Uint16Array(4);
  const med = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
  const iso = (fn) => {
    const hidden = ctx.scene.children.filter((c) => c.visible && !c.isLight);
    const parent = root.parent, bg = ctx.scene.background, prev = R.getRenderTarget(), au = R.shadowMap.autoUpdate;
    for (const c of hidden) c.visible = false;
    ctx.scene.add(root); ctx.scene.background = null; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false;
    try { return fn(); } finally {
      R.setRenderTarget(prev); root.visible = true; ctx.scene.background = bg; R.shadowMap.autoUpdate = au;
      if (parent) parent.add(root); else root.removeFromParent();
      for (const c of hidden) c.visible = true;
    }
  };
  const run = (n = 10) => {
    R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    const s = performance.now();
    for (let k = 0; k < n; k++) R.render(ctx.scene, ctx.camera);
    R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    return (performance.now() - s) / n;
  };
  const sides = {
    off: () => { w.__dinegroup2?.set(false); w.__dinegroup.set(null); w.__dinefit.set({}); H.draw(H.frame.time, 0); },
    old: () => { w.__dinegroup2?.set(false); w.__dinegroup.set('a'); w.__dinefit.set({}); H.draw(H.frame.time, 0); },
    new: () => { w.__dinegroup2?.set(true); w.__dinegroup.set('a'); w.__dinefit.set({}); H.draw(H.frame.time, 0); },
  };
  // Switching only the savings leaves every figure as it was.
  const flip = (on) => { w.__dinegroup2.set(on); H.draw(H.frame.time, 0); };
  const grab = () => iso(() => {
    const b = new Uint16Array(1280 * 720 * 4);
    R.setRenderTarget(rt); R.render(ctx.scene, ctx.camera); R.readRenderTargetPixels(rt, 0, 0, 1280, 720, b);
    return b;
  });
  const tm = (h) => { const x = Math.max(0, T.DataUtils.fromHalfFloat(h)); return Math.pow(x / (1 + x), 1 / 2.2) * 255; };
  w.__flip = flip;
  w.__bench = async (rounds = 12) => {
    for (const k in sides) { sides[k](); g.render(3); }
    await w.__side('a');
    const tris = {};
    flip(false); tris.old = H.renderer.stats().triangles; const A = grab();
    flip(true); tris.new = H.renderer.stats().triangles; const B = grab();
    let n = 0, sum = 0, big = 0, la = 0, lb = 0;
    for (let i = 0; i < A.length; i += 4) {
      if (!(A[i] | A[i + 1] | A[i + 2] | B[i] | B[i + 1] | B[i + 2])) continue;
      n++; let m = 0;
      for (let c = 0; c < 3; c++) { const x = tm(A[i + c]), y = tm(B[i + c]); m = Math.max(m, Math.abs(x - y)); la += x; lb += y; }
      sum += m; if (m > 12) big++;
    }
    const diff = { mean: +(sum / Math.max(1, n)).toFixed(2), over12: +(100 * big / Math.max(1, n)).toFixed(2), shift: +((lb - la) / Math.max(1, n) / 3).toFixed(2) };
    const o = { off: [], old: [], new: [], save: [], add: [], net: [] };
    sides.old(); iso(() => { const t = performance.now(); while (performance.now() - t < 500) run(); });
    const time = (k) => { sides[k](); return iso(() => { run(2); return run(); }); };
    for (let r = 0; r < rounds; r++) {
      const z = iso(() => { root.visible = false; return run(); });
      const a0 = time('off'), b0 = time('old');
      flip(true); const c = iso(() => { run(2); return run(); });
      flip(false); const b1 = iso(() => { run(2); return run(); });
      const a1 = time('off'), a = (a0 + a1) / 2, b = (b0 + b1) / 2;
      o.off.push(a - z); o.old.push(b - z); o.new.push(c - z); o.save.push(b - c); o.add.push(b - a); o.net.push(c - a);
    }
    flip(true);
    return { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +med(v).toFixed(3)])), tris, diff, warn: w.__warn.filter((x) => /dine|pedfit/.test(x)) };
  };
})();
