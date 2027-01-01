// Page helpers shared by the relief spectator evidence and coverage tools.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export async function install() {
  const g = window.__game;
  await g.ready; await g.settle();
  const H = window.__crowds.host, b = H.sim.buf, rt = g.ctx.race.track;
  const THREE = await import('/node_modules/.vite/deps/three.js');
  const quiet = (n) => {
    const sv = g.ctx.services, pipe = sv.get('pipeline');
    if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
    try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
  };
  const W = (s) => (rt.loop ? (s + rt.length) % rt.length : Math.max(0, Math.min(rt.length, s)));
  const fan = (i) => (b.uid[i] >= 0x40000000 || b.style[i] === 7) && b.fade[i] > 0.5;
  const edge = (m, side) => (side > 0 ? m.left : m.right)?.halfWidth ?? m.halfWidth;
  const E = (window.E = { quiet });
  E.env = async (time) => { await g.setEnv({ time, weather: 'clear' }); quiet(3); await g.settle(); };
  E.goto = async (x, z, time) => {
    const q = rt.project({ x, y: 5, z }), s = W(q.s - 30);
    g.clearCamera(); await g.setEnv({ time, weather: 'clear' });
    await g.teleport({ s }); g.setInput({});
    const R = g.ctx.race;
    for (let k = 0; k < R.sim.karts.length; k++) if (k !== R.focus) { await g.teleport({ s: W(s - 80 - k * 6) }, k, false); g.setInput({}, k); }
    quiet(3); await g.settle(); window.__crowds.rewarm(); quiet(40);
    let best = -1, bs = 1e9;
    for (let i = 0; i < b.count; i++) { if (!fan(i) || b.speed[i] > 0) continue; const d = Math.hypot(b.x[i] - x, b.z[i] - z); if (d < bs) { bs = d; best = i; } }
    E.G = { x: b.x[best], y: b.y[best], z: b.z[best], h: b.heading[best] };
    return E.G;
  };
  // Camera `deg` around the group from straight in front.
  E.cam = (deg, r, up = 2) => { const G = E.G, a = G.h + (deg * Math.PI) / 180; return [G.x - Math.sin(a) * r, G.y + up, G.z - Math.cos(a) * r, G.x, G.y + 1, G.z]; };
  E.shot = () => g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
  E.still = async (c, fov) => {
    await g.setCamera(c, true, fov);
    for (let i = 0; i < 3; i++) g.step(1 / 30);
    try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
    g.render(12);
    return E.shot();
  };
  E.excite = () => H.sim.fans.excite(E.G.x, E.G.z, 1.4, 60, 4);
  // An unseen slab between the sun and the group, so shade is compared at the same hour.
  E.shade = (on, shift = 0) => {
    E.slab?.removeFromParent(); E.slab = null;
    if (!on) return;
    const s = g.ctx.env.sunDir, G = E.G;
    const m = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 12), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    m.castShadow = true; m.userData.shadowAlways = true; m.userData.noReflection = true;
    m.position.set(G.x + s.x * 14 + Math.cos(G.h) * shift, G.y + 1 + s.y * 14, G.z + s.z * 14 - Math.sin(G.h) * shift);
    g.ctx.scene.add(m); m.updateMatrixWorld(); E.slab = m;
  };
  const grab = () => { const c = g.ctx.renderer.domElement, o = (E.o ??= document.createElement('canvas')); o.width = 320; o.height = 180; const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 320, 180); return x.getImageData(0, 0, 320, 180).data; };
  // Mean displayed colour of the pixels the relief figures cover.
  E.figMean = () => {
    const grp = H.renderer.object.getObjectByName('trial-fans');
    if (!grp) return null;
    const ks = grp.children.filter((k) => /near|mid|far/.test(k.name));
    g.render(3); const A = grab();
    ks.forEach((k) => grp.remove(k)); g.render(1); const B = grab();
    ks.forEach((k) => grp.add(k)); g.render(3);
    let r = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 40) { r += A[i]; gg += A[i + 1]; bb += A[i + 2]; n++; }
    return n ? [r, gg, bb].map((v) => Math.round(v / n)) : null;
  };
  // Driving with the live chase camera.
  const lane = (s, side, inset) => { s = W(s); const m = rt.sampleAt(s); return { p: rt.pointAt(s, side * (edge(m, side) - inset)), h: m.heading }; };
  E.reset = () => { E.D = { min: 1e9, ds: [], hist: [0, 0, 0, 0, 0, 0], nearHist: [0, 0, 0, 0, 0, 0] }; };
  E.start = async (s, side, inset = 1) => {
    E.lane = side ? { side, inset } : null;
    g.clearCamera();
    if (side) { const { p, h } = lane(s, side, inset); await g.teleport({ x: p.x, y: p.y, z: p.z, heading: h }); g.setInput({}); } else { g.setInput(null); await g.teleport({ s: W(s) }); }
    g.ctx.services.get('cameraRig')?.setMode?.('reset');
    quiet(3); await g.settle(); window.__crowds.rewarm(); quiet(30);
  };
  E.steer = () => {
    if (!E.lane) return;
    const R = g.ctx.race, k = R.pose(R.focus), q = rt.project(k.pos), t = lane(q.s + 10, E.lane.side, E.lane.inset).p;
    const e = Math.atan2(-(t.x - k.pos.x), -(t.z - k.pos.z)) - k.heading;
    g.setInput({ throttle: 1, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 3)) });
  };
  const v = new THREE.Vector3();
  E.sample = () => {
    const cam = g.ctx.camera, D = E.D; let near = 1e9;
    for (let i = 0; i < b.count; i++) {
      if (!fan(i)) continue;
      const dx = cam.position.x - b.x[i], dz = cam.position.z - b.z[i], d = Math.hypot(dx, dz);
      if (d > 30) continue;
      v.set(b.x[i], b.y[i] + 1.2, b.z[i]).project(cam);
      if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) continue;
      const a = (Math.acos(Math.max(-1, Math.min(1, (-dx * Math.sin(b.heading[i]) - dz * Math.cos(b.heading[i])) / d))) * 180) / Math.PI, k = Math.min(5, Math.floor(a / 30));
      D.hist[k]++; if (d < 8) D.nearHist[k]++;
      D.ds.push(d); near = Math.min(near, d);
      if (d < D.min) { D.min = d; D.at = [b.x[i], b.z[i]]; }
    }
    return near;
  };
  E.report = () => {
    const D = E.D, ds = D.ds.sort((x, y) => x - y), q = (p) => (ds.length ? +ds[Math.floor(ds.length * p)].toFixed(1) : null);
    const pc = (h) => { const n = h.reduce((x, y) => x + y, 0) || 1; return h.map((x) => +((100 * x) / n).toFixed(1)); };
    return { samples: ds.length, minM: q(0), p1M: q(0.01), p5M: q(0.05), medianM: q(0.5), anglePct: pc(D.hist), anglePctUnder8m: pc(D.nearHist) };
  };
  E.clear = async (s) => { const R = g.ctx.race; for (let k = 0; k < R.sim.karts.length; k++) if (k !== R.focus) { const t = s - 60 - k * 6; await g.teleport({ s: rt.loop || t > 5 ? W(t) : W(s + 400 + k * 6) }, k, false); g.setInput({}, k); } };
  E.survey = async (side) => {
    E.reset();
    for (let k = 0; k < 8; k++) { await E.start((rt.length * (k + 0.05)) / 8, side); for (let f = 0; f < 120; f++) { E.steer(); quiet(1); if (f > 10 && f % 3 === 0) E.sample(); } }
    return E.report();
  };
  // The stretch of wall with the most spectators close to it.
  E.busiest = async () => {
    let best = { n: 0, s: 0, side: 1 };
    for (let k = 0; k < 8; k++) {
      g.clearCamera(); await g.teleport({ s: (rt.length * (k + 0.05)) / 8 }); quiet(3); window.__crowds.rewarm(); quiet(10);
      const bins = new Map();
      for (let i = 0; i < b.count; i++) {
        if (!fan(i)) continue;
        const q = rt.project({ x: b.x[i], y: b.y[i], z: b.z[i] }), side = Math.sign(q.lateral) || 1;
        if (Math.abs(q.lateral) - edge(q, side) > 3.5 || Math.abs(q.center.y - b.y[i]) > 2) continue;
        const key = Math.floor(q.s / 40) * 4 + side + 1, n = (bins.get(key) ?? 0) + 1; bins.set(key, n);
        if (n > best.n) best = { n, s: Math.floor(q.s / 40) * 40 - 15, side };
      }
    }
    return best;
  };
  quiet(10);
}

/** `body` runs in the page before each frame with i and n in scope. */
export async function clip(p, out, name, frames, body, keep = []) {
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'fast', '-movflags', '+faststart', join(out, name + '.mp4')]);
  const done = new Promise((r) => ff.on('close', r));
  await p.evaluate(`window.E.fn = async (i, n) => { const E = window.E; ${body} }`);
  for (let i = 0; i < frames; i += 10) {
    const arr = await p.evaluate(async ([i, n]) => { const o = []; for (let k = i; k < Math.min(n, i + 10); k++) { await window.E.fn(k, n); window.__game.step(1 / 30); o.push(window.E.shot()); } return o; }, [i, frames]);
    arr.forEach((d, k) => { ff.stdin.write(Buffer.from(d, 'base64')); if (keep.includes(i + k)) writeFileSync(join(out, `${name}-${String(i + k).padStart(3, '0')}.jpg`), Buffer.from(d, 'base64')); });
  }
  ff.stdin.end(); await done;
  console.log('clip', name);
}

/** Labelled contact sheet drawn in the browser. */
export async function sheet(browser, out, name, cols, items) {
  const p = await browser.newPage();
  const data = items.map(([f, label]) => ['data:image/jpeg;base64,' + readFileSync(join(out, f + '.jpg')).toString('base64'), label]);
  writeFileSync(join(out, name + '.jpg'), Buffer.from(await p.evaluate(async ([data, cols]) => {
    const w = 800, h = 450, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(data.length / cols);
    const x = c.getContext('2d'); x.font = '600 22px sans-serif';
    for (let k = 0; k < data.length; k++) {
      const im = new Image(); im.src = data[k][0]; await im.decode();
      const X = (k % cols) * w, Y = Math.floor(k / cols) * h;
      x.drawImage(im, X, Y, w, h); x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(X, Y, x.measureText(data[k][1]).width + 20, 34); x.fillStyle = '#fff'; x.fillText(data[k][1], X + 10, Y + 25);
    }
    return c.toDataURL('image/jpeg', 0.9).slice(23);
  }, [data, cols]), 'base64'));
  await p.close();
}


/**
 * Compares who is drawn with the relief renderer off and on, under live frame timing. The stock renderer keeps
 * distant figures in a margin outside the view, so only figures inside the frame are compared.
 */
export function compareCounts() {
  const g = window.__game, H = window.__crowds.host, b = H.sim.buf, cam = g.ctx.camera, v = cam.position.clone(), T = window.__trial;
  if (!T?.list) return null;
  const inFrame = (i) => [0.2, 1, 1.7].some((dy) => { v.set(b.x[i], b.y[i] + dy, b.z[i]).project(cam); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1; });
  const drawn = (on) => {
    T.on = on;
    for (let k = 0; k < 6; k++) H.draw(H.time, 1 / 60);
    let top = 0;
    for (let i = 0; i < b.count; i++) top = Math.max(top, H.renderer.debug.trackOf(b.uid[i])?.seen ?? 0);
    const relief = new Set(on ? T.list().map((p) => p.uid) : []), s = new Set();
    for (let i = 0; i < b.count; i++) if (relief.has(b.uid[i]) || (top && H.renderer.debug.trackOf(b.uid[i])?.seen === top)) s.add(i);
    return { s, n: H.renderer.stats().visible };
  };
  const A = drawn(false), B = drawn(true);
  const miss = [...A.s].filter((i) => !B.s.has(i));
  return { stock: A.n, relief: B.n, stockInFrame: [...A.s].filter(inFrame).length, reliefInFrame: [...B.s].filter(inFrame).length, missingInFrame: miss.filter(inFrame).length, missingOffscreen: miss.filter((i) => !inFrame(i)).length };
}
