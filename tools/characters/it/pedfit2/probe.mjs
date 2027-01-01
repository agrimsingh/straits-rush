// Measures the drawn ground around busy places, so seats.py can find steps, ledges and open paving.
//   node tools/characters/it/pedfit2/probe.mjs --out DIR [--url URL] [--attach URL] [--only a,b] [--grass 1]
// Writes DIR/<area>.bin: float32 height, uint8 crowd cell, uint8 cover (1 planted, 2 water, 4 blocked, 8 road, 16 lawn,
// 32 furniture, 64 mapped grass, 128 grown grass) per 0.2 m cell, and DIR/<area>-top.png, the ground seen from above at the same scale.
// `--grass 1` only refreshes the grown grass of areas already measured.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { AREAS } from './areas.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/probe'), attach = arg('attach');
mkdirSync(out, { recursive: true });
const areas = AREAS.filter((a) => !arg('only') || arg('only').split(',').includes(a.id));
const browser = attach ? await chromium.connectOverCDP(attach) : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
let p = attach && browser.contexts()[0].pages().find((q) => q.url().includes('manual=1'));
if (!p) {
  p = await (attach ? browser.contexts()[0] : browser).newPage();
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=${areas[0].at}&time=13&weather=clear&quality=medium&pedfit=0`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer, null, { timeout: 240000 });
}

async function probe({ at, box }) {
  const g = window.__game, c = window.__crowds, H = c.host, ctx = g.ctx;
  await g.ready; await g.settle();
  g.clearCamera(); await H.goto(at); g.step(1 / 30); await g.settle();
  const [x0, z0, x1, z1] = box, S = 0.2, W = Math.round((x1 - x0) / S), D = Math.round((z1 - z0) / S);
  const sim = c.sim, city = sim.city;
  // Visit the quarters so near detail is loaded everywhere.
  const top = new Float32Array(W * D).fill(-100), props = new Uint8Array(W * D);
  const ref = new Float32Array(W * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) ref[j * W + i] = Math.max(sim.ground(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S), 3.5);
  const root = ctx.inCity ? ctx.cityRoot : ctx.scene, done = new Set();
  const SKIP = /water|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade|text|signs|mirror|proxy|glare|grass/i;
  const V = new Float64Array(9);
  const scan = () => root.traverseVisible((o) => {
    if (!o.isMesh || o.isBatchedMesh) return;
    let t = o; while (t.parent && t.parent !== root) t = t.parent;
    if (/^(crowds|traffic|water|farField|tiles|vegetation|veg-grass|transit-station)$|sky/.test(t.name)) return;
    if (o.isInstancedMesh) {
      // Instanced furniture blocks the ground under its footprint.
      const G = o.geometry; if (!G.boundingBox) G.computeBoundingBox();
      const B = G.boundingBox, M = o.matrixWorld.clone(), I = o.instanceMatrix.array, r = Math.min(1.2, Math.max(B.max.x - B.min.x, B.max.z - B.min.z) / 2);
      if (B.max.y - B.min.y < 0.3) return;
      for (let k = 0; k < o.count; k++) {
        M.fromArray(I, k * 16).premultiply(o.matrixWorld);
        const e = M.elements, i = Math.floor((e[12] - x0) / S), j = Math.floor((e[14] - z0) / S), n = Math.ceil(r / S);
        if (i < 0 || j < 0 || i >= W || j >= D || Math.abs(e[13] - ref[j * W + i]) > 2) continue;
        for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (a * a + b * b <= n * n && i + a >= 0 && i + a < W && j + b >= 0 && j + b < D) props[(j + b) * W + i + a] = 32;
      }
      return;
    }
    const G = o.geometry, a = G.attributes.position;
    if (!a || SKIP.test(o.name) || o.material?.transparent || done.has(G)) return;
    if (!G.boundingSphere) G.computeBoundingSphere();
    const s = G.boundingSphere.clone().applyMatrix4(o.matrixWorld);
    if (s.center.x + s.radius < x0 || s.center.x - s.radius > x1 || s.center.z + s.radius < z0 || s.center.z - s.radius > z1) return;
    done.add(G);
    const m = o.matrixWorld.elements, idx = G.index?.array, n = idx ? idx.length : a.count;
    for (let q = 0; q + 2 < n; q += 3) {
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx[q + k] : q + k, x = a.getX(v), y = a.getY(v), z = a.getZ(v);
        V[k * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12] - x0) / S; V[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; V[k * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14] - z0) / S;
      }
      const ax = V[0], ay = V[1], az = V[2], bx = V[3], by = V[4], bz = V[5], cx = V[6], cy = V[7], cz = V[8];
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(D - 1, Math.floor(Math.max(az, bz, cz)));
      if (i0 > i1 || j0 > j1) continue;
      const lim = ref[((j0 + j1) >> 1) * W + ((i0 + i1) >> 1)] + 2.2;
      if (Math.min(ay, by, cy) > lim) continue;
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const put = (i, j, y) => { if (i < 0 || j < 0 || i >= W || j >= D) return; const o2 = j * W + i; if (y < lim && y > top[o2]) top[o2] = y; };
      if (Math.abs(den) > 0.05) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, pz = j + 0.5, u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, w = 1 - u - v;
        if (u >= -1e-3 && v >= -1e-3 && w >= -1e-3) put(i, j, u * ay + v * by + w * cy);
      }
      // Thin and upright pieces mark the cells their edges cross.
      if (Math.abs(den) < 4) for (let e = 0; e < 3; e++) {
        const A = e * 3, B = ((e + 1) % 3) * 3, L = Math.max(Math.abs(V[B] - V[A]), Math.abs(V[B + 2] - V[A + 2])), st = Math.min(400, Math.ceil(L * 1.5) || 1);
        if (L > 400) continue;
        for (let k = 0; k <= st; k++) { const f = k / st; put(Math.floor(V[A] + (V[B] - V[A]) * f), Math.floor(V[A + 2] + (V[B + 2] - V[A + 2]) * f), Math.min(lim - 0.01, V[A + 1] + (V[B + 1] - V[A + 1]) * f)); }
      }
    }
  });
  for (const [u, v] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
    const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * v, y = sim.ground(x, z) + 12;
    await g.setCamera([x, y, z, x + 8, y - 10, z + 8], true, 70); g.step(1 / 30); await g.settle(); g.step(1 / 30); await g.settle();
    scan();
  }
  const cell = new Uint8Array(W * D), cover = new Uint8Array(W * D);
  const { plantedIn } = await import('/src/world/crowds/sim/planting.ts');
  const planted = city.src.plants ? plantedIn(city.src.plants, x0, z0, x1, z1) : null;
  const r = ctx.world.services.get('roads'), veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation');
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S, y = top[o] > -50 ? top[o] : ref[o];
    cell[o] = city.cell(x, z) + 1;
    let f = props[o];
    if (planted?.(x, y, z)) f |= 1;
    let cv = 'none'; try { cv = veg?.coverClassAt?.(x, z) ?? 'none'; } catch { /* optional */ }
    if (cv !== 'none' && cv !== 'shade') f |= 16;
    if (/grass|dirt|sand/.test(city.src.surface?.(x, y, z) ?? '')) f |= 64;
    if (city.src.isWater?.(x, z) || r?.isWater?.(x, z)) f |= 2;
    if (sim.blocked(x, y, z)) f |= 4;
    if (city.src.onRoad?.(x, y, z)) f |= 8;
    cover[o] = f;
  }
  // The ground seen from above, with everything over head height clipped away.
  const cv = document.createElement('canvas'); cv.width = W; cv.height = D;
  const pen = cv.getContext('2d'), cam = ctx.camera, view = ctx.renderer.domElement, up = 300, half = 30, fov = (2 * Math.atan(half / up) * 180) / Math.PI;
  const wide = (half * view.width) / view.height;
  for (let cz = z0 + half; cz - half < z1; cz += 2 * half) for (let cx = x0 + wide; cx - wide < x1; cx += 2 * wide) {
    await g.setCamera([cx, 4 + up, cz + 0.01, cx, 4, cz], true, fov); g.step(1 / 30); await g.settle();
    const hid = root.children.filter((q) => q.visible && /^(crowds|traffic|vegetation)$/.test(q.name)), near = cam.near;
    for (const q of hid) q.visible = false;
    cam.near = up - 3; cam.updateProjectionMatrix();
    try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
    g.render(6);
    pen.drawImage(view, (cx - wide - x0) / S, (cz - half - z0) / S, (2 * wide) / S, (2 * half) / S);
    cam.near = near; cam.updateProjectionMatrix();
    for (const q of hid) q.visible = true;
  }
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
  const all = new Uint8Array(W * D * 6); all.set(new Uint8Array(top.buffer)); all.set(cell, W * D * 4); all.set(cover, W * D * 5);
  return { W, D, meshes: done.size, data: b64(all), top: cv.toDataURL('image/png').slice(22) };
}

/** Where the near-field grass grows. */
async function grass({ box }) {
  const g = window.__game, ctx = g.ctx;
  await g.ready; await g.settle();
  const veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation'), F = veg?.query?.current;
  const [x0, z0, x1, z1] = box, S = 0.2, W = Math.round((x1 - x0) / S), D = Math.round((z1 - z0) / S), out = new Uint8Array(W * D);
  if (F?.source) {
    await F.loadGround?.(); F.sync?.();
    const { CELL, Sampler, scatterWith } = await import('/src/world/vegetation/grass/scatter.ts');
    const sm = new Sampler(F.source);
    for (let cj = Math.floor(z0 / CELL); cj * CELL < z1; cj++) for (let ci = Math.floor(x0 / CELL); ci * CELL < x1; ci++) {
      const c = scatterWith(sm, ci, cj, 12);
      for (let k = 0; k < c.n; k++) {
        const i = Math.floor((c.data[k * 4] - x0) / S), j = Math.floor((c.data[k * 4 + 2] - z0) / S);
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (i + a >= 0 && i + a < W && j + b >= 0 && j + b < D) out[(j + b) * W + i + a] = 1;
      }
    }
  }
  let s = ''; for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768));
  return btoa(s);
}

async function grow(a, f) {
  const m = Buffer.from(await p.evaluate(grass, a), 'base64'), b = readFileSync(f), o = m.length * 5;
  let n = 0;
  for (let i = 0; i < m.length; i++) { b[o + i] = (b[o + i] & 127) | (m[i] ? 128 : 0); n += m[i]; }
  writeFileSync(f, b); console.log(a.id, Math.round(n * 0.04), 'm2 grass');
}

for (const a of areas) {
  const f = `${out}/${a.id}.bin`;
  if (arg('grass')) { await grow(a, f); continue; }
  const r = await p.evaluate(probe, a);
  writeFileSync(f, Buffer.from(r.data, 'base64'));
  await grow(a, f);
  writeFileSync(`${out}/${a.id}-top.png`, Buffer.from(r.top, 'base64'));
  console.log(a.id, r.W, r.D, r.meshes, 'meshes');
}
await browser.close(); process.exit(0);
