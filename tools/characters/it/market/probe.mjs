// Measures the drawn ground, shopfronts and furniture along the market streets for layout.py.
//   node tools/characters/it/market/probe.mjs --out DIR [--url URL] [--attach URL] [--only a,b]
// Writes DIR/<area>.bin, per 0.2 m cell along and across the strip: float32 floor, top (highest surface under 2.1 m)
// and roof (lowest over 2.1 m), then uint8 crowd cell and uint8 cover (1 planted, 2 closed shutter, 4 blocked, 8 road, 16 glass, 32 furniture, 64 built, 128 shop interior).
import { mkdirSync, writeFileSync } from 'node:fs';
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
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=${areas[0].at}&time=13&weather=clear&quality=medium&pedfit=0&market=0`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer, null, { timeout: 240000 });
}

async function probe({ at, a, b, half, ring }) {
  const g = window.__game, c = window.__crowds, H = c.host, ctx = g.ctx, sim = c.sim, city = sim.city;
  await g.ready; await g.settle();
  g.clearCamera(); await H.goto(at); g.step(1 / 30); await g.settle();
  // Near detail streams around the focus, which follows the camera only once the hotspot's own camera is let go.
  ctx.game.setTraversal(null);
  const S = 0.2, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const W = Math.round(len / S), D = Math.round((2 * half) / S), N = W * D;
  const wx = (i, j) => a[0] + ux * (i + 0.5) * S - uz * ((j + 0.5) * S - half), wz = (i, j) => a[1] + uz * (i + 0.5) * S + ux * ((j + 0.5) * S - half);
  const floor = new Float32Array(N).fill(-100), top = new Float32Array(N).fill(-100), roof = new Float32Array(N).fill(100), cover = new Uint8Array(N), cell = new Uint8Array(N);
  const base = Math.max(3.5, sim.ground((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  const root = ctx.inCity ? ctx.cityRoot : ctx.scene, done = new Set(), V = new Float64Array(9);
  const SKIP = /water|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade|text|mirror|proxy|glare|grass|prepass|fade/i;
  const put = (i, j, y, flag) => {
    if (i < 0 || j < 0 || i >= W || j >= D) return;
    const o = j * W + i, h = y - base;
    if (h < -1) return;
    if (h > 2.1) { if (y < roof[o]) roof[o] = y; return; }
    if (h < 0.45 && y > floor[o]) floor[o] = y;
    if (y > top[o]) top[o] = y;
    if (h > 0.45) cover[o] |= flag;
  };
  const scan = () => root.traverseVisible((o) => {
    if (!o.isMesh || o.isBatchedMesh || o.isInstancedMesh) return;
    let t = o; while (t.parent && t.parent !== root) t = t.parent;
    if (!/^(roads|buildings-root|landmarks)$|^interior-shell/.test(t.name)) return;
    const G = o.geometry, A = G.attributes.position;
    const glass = o.name === 'hero-clear';
    if (!A || SKIP.test(o.name) || SKIP.test(o.parent.name) || (o.material?.transparent && !glass)) return;
    if (t.name === 'buildings-root' && !/:0$/.test(o.parent.name)) return;
    if (t.name === 'landmarks') { let q = o, ok = false; while (q && q !== t) { if (/:lod0$/.test(q.name)) ok = true; q = q.parent; } if (!ok) return; }
    if (!G.boundingSphere) G.computeBoundingSphere();
    const s = G.boundingSphere.clone().applyMatrix4(o.matrixWorld);
    if (Math.hypot(s.center.x - (a[0] + b[0]) / 2, s.center.z - (a[1] + b[1]) / 2) > s.radius + len / 2 + half) return;
    const m = o.matrixWorld.elements, idx = G.index?.array, n = Math.min(G.drawRange.count, idx ? idx.length : A.count), P = A.array;
    const fixed = /^(buildings|hero|hero-clear)$/.test(o.name) || t.name === 'landmarks';
    if (fixed) { if (done.has(G)) return; done.add(G); }
    const flag0 = glass ? 16 : /furniture|signals/.test(o.name) ? 32 : t.name === 'roads' ? 0 : 64;
    // Kind, material, glow and roughness of each building vertex (src/world/buildings/core/sink.ts).
    const K = G.attributes.bKind?.array, hero = /^hero/.test(o.name) || o.name === 'shophouse-rooms' ? 128 : 0;
    for (let q = 0; q + 2 < n; q += 3) {
      let flag = flag0 | hero;
      if (K) {
        const k = (idx ? idx[q] : q) * 4, kind = K[k], mat = K[k + 1];
        if (kind === 0 && (mat === 19 || mat === 20)) flag |= 2;
        else if (kind === 2 || kind === 4 || (kind === 0 && K[k + 3] === 0 && K[k + 2] > 0)) flag |= 128;
      }
      for (let k = 0; k < 3; k++) {
        const v = (idx ? idx[q + k] : q + k) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
        const X = m[0] * x + m[4] * y + m[8] * z + m[12] - a[0], Z = m[2] * x + m[6] * y + m[10] * z + m[14] - a[1];
        V[k * 3] = (X * ux + Z * uz) / S; V[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; V[k * 3 + 2] = (-X * uz + Z * ux + half) / S;
      }
      const ax = V[0], ay = V[1], az = V[2], bx = V[3], by = V[4], bz = V[5], cx = V[6], cy = V[7], cz = V[8];
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(D - 1, Math.floor(Math.max(az, bz, cz)));
      if (i0 > i1 || j0 > j1 || Math.min(ay, by, cy) > base + 6) continue;
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) > 0.05) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, pz = j + 0.5, u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, w = 1 - u - v;
        if (u >= -1e-3 && v >= -1e-3 && w >= -1e-3) put(i, j, u * ay + v * by + w * cy, flag);
      }
      // Thin and upright pieces mark every cell their face crosses.
      if (Math.abs(den) < 4 && Math.max(ay, by, cy) > base + 0.3) {
        const span = (i, j) => Math.max(Math.abs(V[i] - V[j]), Math.abs(V[i + 2] - V[j + 2]));
        const L = Math.max(span(0, 3), span(3, 6), span(6, 0)), lo = Math.max(base - 0.5, Math.min(ay, by, cy)), hi = Math.min(base + 2.3, Math.max(ay, by, cy));
        if (L > 400) continue;
        const st = Math.ceil(L * 1.5) || 1, rows = Math.min(24, Math.ceil((hi - lo) / 0.15) || 1);
        for (let r = 0; r <= rows; r++) {
          const y = lo + ((hi - lo) * (r + 0.01)) / (rows + 0.02);
          if (y > base + 2.4) break;
          // Where this height cuts the triangle.
          let n2 = 0, x0 = 0, z0 = 0, x1 = 0, z1 = 0;
          for (let e = 0; e < 3; e++) {
            const E = e * 3, F = ((e + 1) % 3) * 3, ya = V[E + 1], yb = V[F + 1];
            if ((ya > y) === (yb > y)) continue;
            const f = (y - ya) / (yb - ya), px = V[E] + (V[F] - V[E]) * f, pz = V[E + 2] + (V[F + 2] - V[E + 2]) * f;
            if (n2++) { x1 = px; z1 = pz; } else { x0 = x1 = px; z0 = z1 = pz; }
          }
          if (!n2) { put(Math.floor(ax), Math.floor(az), hi, flag); continue; }
          for (let k = 0; k <= st; k++) put(Math.floor(x0 + ((x1 - x0) * k) / st), Math.floor(z0 + ((z1 - z0) * k) / st), y, flag);
        }
      }
    }
  });
  await H.stream.ensure((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, len / 2 + 60);
  const stops = [];
  if (ring) for (let k = 0; k < 8; k++) { const t = (k / 8) * 6.2832, x = (a[0] + b[0]) / 2 + Math.cos(t) * ring, z = (a[1] + b[1]) / 2 + Math.sin(t) * ring; stops.push([x, z, x - Math.sin(t) * 10, z + Math.cos(t) * 10]); }
  else for (let s = 8; s < len; s += 25) { const x = a[0] + ux * s, z = a[1] + uz * s; stops.push([x, z, x + ux * 10, z + uz * 10]); }
  for (const [x, z, tx, tz] of stops) {
    await g.setCamera([x, base + 1.7, z, tx, base + 1.5, tz], true, 70);
    await H.warmAt(x, z);
    for (let k = 0; k < 3; k++) { g.step(1 / 30); await g.settle(); await new Promise((r) => setTimeout(r, 250)); }
    scan();
  }
  const xs = [wx(0, 0), wx(W, 0), wx(0, D), wx(W, D)], zs = [wz(0, 0), wz(W, 0), wz(0, D), wz(W, D)];
  city.src.plants?.(Math.min(...xs) - 3, Math.min(...zs) - 3, Math.max(...xs) + 3, Math.max(...zs) + 3, (q) => {
    if (Math.abs(q.y - base) > 2.5) return;
    const r = q.trunk ? Math.min(q.r, 1.2) : q.r, X = q.x - a[0], Z = q.z - a[1], ci = (X * ux + Z * uz) / S, cj = (-X * uz + Z * ux + half) / S, n = Math.ceil(r / S);
    for (let j = Math.floor(cj) - n; j <= cj + n; j++) for (let i = Math.floor(ci) - n; i <= ci + n; i++) if (i >= 0 && j >= 0 && i < W && j < D && Math.hypot(i + 0.5 - ci, j + 0.5 - cj) * S <= r) cover[j * W + i] |= 1;
  });
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = wx(i, j), z = wz(i, j), y = floor[o] > -50 ? floor[o] : base;
    cell[o] = city.cell(x, z) + 1;
    if (sim.blocked(x, y, z)) cover[o] |= 4;
    if (city.src.onRoad?.(x, y, z)) cover[o] |= 8;
  }
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
  const all = new Uint8Array(N * 14);
  [floor, top, roof].forEach((f, k) => all.set(new Uint8Array(f.buffer), N * 4 * k));
  all.set(cell, N * 12); all.set(cover, N * 13);
  return { W, D, base, meshes: done.size, data: b64(all) };
}

for (const a of areas) {
  const { data, ...r } = await p.evaluate(probe, a);
  writeFileSync(`${out}/${a.id}.bin`, Buffer.from(data, 'base64'));
  writeFileSync(`${out}/${a.id}.json`, JSON.stringify({ ...a, ...r }));
  console.log(a.id, r.W, r.D, r.meshes, 'meshes',);
}
if (!attach) await browser.close();
process.exit(0);
