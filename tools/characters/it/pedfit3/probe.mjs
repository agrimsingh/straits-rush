// Measures the drawn ground around busy places for grounds.py.
//   node tools/characters/it/pedfit3/probe.mjs --out DIR [--url URL] [--attach URL] [--only a,b]
// Writes DIR/<area>.bin, per 0.2 m cell in turn: float32 drawn height, float32 floor the crowd's map gives,
// uint8 crowd cell + 1, uint8 cover (1 planted, 2 water, 4 blocked, 8 road, 16 lawn, 32 furniture, 64 mapped grass,
// 128 grown grass), uint8 use (1 park, 2 bus stop or station exit, 4 soil, 8 fitting, 16 deck, 32 footpath,
// 64 inside a venue or shrine, 128 pond). Then DIR/<area>-top.png, the ground seen from above, and DIR/<area>.json, the footpaths.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { AREAS } from './areas.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/probe'), attach = arg('attach');
mkdirSync(out, { recursive: true });
// Of the places measured before, only the Bayfront steps are needed again.
const areas = AREAS.filter((a) => (arg('only') ? arg('only').split(',').includes(a.id) : !a.kept || a.id === 'bayfront'));
const browser = attach ? await chromium.connectOverCDP(attach) : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
let p = attach && browser.contexts()[0].pages().find((q) => q.url().includes('manual=1'));
if (!p) {
  p = await (attach ? browser.contexts()[0] : browser).newPage();
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=promenade&time=14&weather=clear&quality=medium&pedfit=0`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city, null, { timeout: 240000 });
}

async function probe({ box, deck, kept, relief }) {
  const g = window.__game, c = window.__crowds, H = c.host, ctx = g.ctx;
  await g.ready; await g.settle();
  const [x0, z0, x1, z1] = box, S = 0.2, W = Math.round((x1 - x0) / S), D = Math.round((z1 - z0) / S), n = W * D;
  const sim = c.sim, city = sim.city, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const visit = async (x, z) => {
    const y = Math.max(sim.ground(x, z), 3.5) + 12;
    await g.setCamera([x, y, z, x + 8, y - 10, z + 8], true, 70); g.step(1 / 30); await g.settle(); g.step(1 / 30); await g.settle();
  };
  await H.stream.ensure(mx, mz, Math.max(x1 - x0, z1 - z0) / 2 + 20);
  await visit(mx, mz);
  await H.stream.ensure(mx, mz, Math.max(x1 - x0, z1 - z0) / 2 + 20);

  const { inRing } = await import('/src/world/crowds/sim/geom.ts');
  const { plantedIn } = await import('/src/world/crowds/sim/planting.ts');
  const { H: SURF } = await import('/src/world/roads/ground/hero-surf.ts');
  const roads = ctx.world.services.get('roads'), veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation');
  const geo = ctx.world.services.get('geo') ?? (await (await import('/src/world/data/index.ts')).sharedGeoData());

  const top = new Float32Array(n).fill(-100), ref = new Float32Array(n), cover = new Uint8Array(n), use = new Uint8Array(n), cell = new Uint8Array(n);
  const decks = deck ? city.src.decks.filter((k) => k.landmark === deck) : [];
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S;
    ref[o] = city.floor(x, z);
    for (const k of decks) if (x > k.box.minX && x < k.box.maxX && z > k.box.minZ && z < k.box.maxZ && inRing(x, z, k.ring)) { ref[o] = k.y(x, z); use[o] |= 16; }
  }
  const each = (ax, az, bx, bz, f) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / S)), i1 = Math.min(W - 1, Math.floor((bx - x0) / S)), j0 = Math.max(0, Math.floor((az - z0) / S)), j1 = Math.min(D - 1, Math.floor((bz - z0) / S));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * W + i, x0 + (i + 0.5) * S, z0 + (j + 0.5) * S);
  };
  const disc = (x, z, r, arr, bit) => each(x - r, z - r, x + r, z + r, (o, a, b) => { if ((a - x) ** 2 + (b - z) ** 2 < r * r) arr[o] |= bit; });
  const poly = (ring, holes, bit) => {
    let a = 1e9, b = 1e9, e = -1e9, f = -1e9;
    for (const [x, z] of ring) { a = Math.min(a, x); b = Math.min(b, z); e = Math.max(e, x); f = Math.max(f, z); }
    each(a, b, e, f, (o, x, z) => { if (inRing(x, z, ring) && !holes.some((h) => inRing(x, z, h))) use[o] |= bit; });
  };

  // Parks, bus stops and station exits belong to other layers.
  const pairs = (r) => { const q = []; for (let i = 0; i < r.length; i += 2) q.push([r[i], r[i + 1]]); return q; };
  for (const q of roads?.data?.cover ?? []) {
    const name = q.name ?? '';
    if (q.ring.length < 6 || /Merlion|Raffles Place/i.test(name)) continue;
    if (!(q.kind === 'park' || (q.kind === 'grass' && name) || (q.kind === 'pitch' && /Padang/.test(name)))) continue;
    let area = 0; const r = q.ring;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) area += r[j] * r[i + 1] - r[i] * r[j + 1];
    if (Math.abs(area) / 2 >= 1500) poly(pairs(r), (q.holes ?? []).map(pairs), 1);
  }
  for (let tx = Math.floor((x0 - 10) / 256); tx <= Math.floor((x1 + 10) / 256); tx++) for (let tz = Math.floor((z0 - 10) / 256); tz <= Math.floor((z1 + 10) / 256); tz++) {
    const t = await city.src.loadTile(tx, tz);
    for (const s of t.shelters ?? []) disc(s.x, s.z, s.len / 2 + 4, use, 2);
    for (const s of t.waiting) disc(s.x, s.z, 7, use, 2);
  }
  for (const st of (await geo.loadMrt())?.stations ?? []) for (const e of st.exits) if (e.kind === 'street') disc(e.x, e.z, 7, use, 2);
  for (const r of city.src.shrines?.values() ?? []) poly(r, [], 64);
  for (const k of city.src.decks) if (/atrium|hall-floor/.test(k.id ?? '')) poly(k.ring, [], 64);

  const paths = [];
  for (const e of city.edges) {
    if (!e || e.cross) continue;
    const s = city.src.graph.edges[e.src], pts = [];
    let inside = false;
    for (let i = 0; i < e.n; i++) {
      pts.push([+e.x[i].toFixed(2), +e.y[i].toFixed(2), +e.z[i].toFixed(2), +e.wl[i].toFixed(2), +e.wr[i].toFixed(2)]);
      if (e.x[i] > x0 && e.x[i] < x1 && e.z[i] > z0 && e.z[i] < z1) inside = true;
    }
    if (!inside) continue;
    paths.push({ id: s?.id, name: s?.name, cls: s?.footClass, kind: e.kind, deck: e.deck, covered: e.covered, density: +e.density.toFixed(3), view: Number.isNaN(e.view) ? null : +e.view.toFixed(2), pts });
    for (let d = 0; d < e.len; d += 0.4) { const q = e.at(d); disc(q.x, q.z, 1.2, use, 32); }
  }

  const root = ctx.inCity ? ctx.cityRoot : ctx.scene, done = new Set();
  const SKIP = /water|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade|text|signs|mirror|proxy|glare|grass/i;
  const KIND = new Uint8Array(32);
  for (const m of [SURF.lawn, SURF.bed, SURF.water, SURF.foam]) KIND[m] = 4;
  for (const m of [SURF.steel, SURF.iron, SURF.led, SURF.rubber, SURF.paint]) KIND[m] = 8;
  const V = new Float64Array(9);
  // Ponds of landmarks, whose surface may sit a little under where it is drawn.
  const pond = new Float32Array(n).fill(-100);
  const ponds = () => root.traverse((o) => {
    if (!o.isMesh || !/pond/i.test(o.name)) return;
    const G = o.geometry, a = G.attributes.position, idx = G.index?.array, cnt = idx ? idx.length : a.count, v = o.position.clone();
    for (let q = 0; q + 2 < cnt; q += 3) {
      const [A, B, C] = [0, 1, 2].map((k) => { v.fromBufferAttribute(a, idx ? idx[q + k] : q + k).applyMatrix4(o.matrixWorld); return [v.x, v.y - o.position.y, v.z]; });
      const den = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
      if (Math.abs(den) < 1e-6) continue;
      each(Math.min(A[0], B[0], C[0]), Math.min(A[2], B[2], C[2]), Math.max(A[0], B[0], C[0]), Math.max(A[2], B[2], C[2]), (o2, x, z) => {
        const u = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / den, w = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / den;
        if (u >= -0.01 && w >= -0.01 && u + w <= 1.01) pond[o2] = A[1];
      });
    }
  });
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
        const e = M.elements, i = Math.floor((e[12] - x0) / S), j = Math.floor((e[14] - z0) / S);
        if (i < 0 || j < 0 || i >= W || j >= D || Math.abs(e[13] - ref[j * W + i]) > 2) continue;
        disc(e[12], e[14], r, cover, 32);
      }
      return;
    }
    const G = o.geometry, a = G.attributes.position;
    if (!a || SKIP.test(o.name) || o.material?.transparent || done.has(G)) return;
    if (!G.boundingSphere) G.computeBoundingSphere();
    const s = G.boundingSphere.clone().applyMatrix4(o.matrixWorld);
    if (s.center.x + s.radius < x0 || s.center.x - s.radius > x1 || s.center.z + s.radius < z0 || s.center.z - s.radius > z1) return;
    done.add(G);
    const surf = o.name === 'roads:ground:hero-chunks' ? G.attributes.surf?.array : null, fit = /^roads:furniture/.test(o.name) ? 8 : 0;
    const m = o.matrixWorld.elements, idx = G.index?.array, cnt = idx ? idx.length : a.count;
    for (let q = 0; q + 2 < cnt; q += 3) {
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx[q + k] : q + k, x = a.getX(v), y = a.getY(v), z = a.getZ(v);
        V[k * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12] - x0) / S; V[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; V[k * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14] - z0) / S;
      }
      const ax = V[0], ay = V[1], az = V[2], bx = V[3], by = V[4], bz = V[5], cx = V[6], cy = V[7], cz = V[8];
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(D - 1, Math.floor(Math.max(az, bz, cz)));
      if (i0 > i1 || j0 > j1) continue;
      const lim = Math.max(ref[((j0 + j1) >> 1) * W + ((i0 + i1) >> 1)], 3.5) + 2.2;
      if (Math.min(ay, by, cy) > lim) continue;
      const kind = surf ? KIND[Math.floor(surf[(idx ? idx[q] : q) * 2] + 0.5) & 31] : fit;
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const put = (i, j, y) => {
        if (i < 0 || j < 0 || i >= W || j >= D) return;
        const o2 = j * W + i;
        if (y < lim && y > top[o2]) { top[o2] = y; use[o2] = (use[o2] & ~12) | (kind === 8 && y < ref[o2] + 0.25 ? 0 : kind); }
      };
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
  scan(); ponds();
  for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { await visit(x0 + (x1 - x0) * u, z0 + (z1 - z0) * v); scan(); }

  const planted = city.src.plants ? plantedIn(city.src.plants, x0, z0, x1, z1) : null;
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S, y = top[o] > -50 ? top[o] : ref[o];
    cell[o] = city.cell(x, z) + 1;
    if (pond[o] > top[o] - 0.05) use[o] |= 128;
    let f = cover[o];
    if (planted?.(x, y, z)) f |= 1;
    let cv = 'none'; try { cv = veg?.coverClassAt?.(x, z) ?? 'none'; } catch { /* optional */ }
    if (cv !== 'none' && cv !== 'shade') f |= 16;
    if (/grass|dirt|sand/.test(city.src.surface?.(x, y, z) ?? '')) f |= 64;
    if (city.src.isWater?.(x, z) || roads?.isWater?.(x, z)) f |= 2;
    if (sim.blocked(x, y, z)) f |= 4;
    if (city.src.onRoad?.(x, y, z)) f |= 8;
    cover[o] = f;
  }
  // Where the near-field grass grows.
  const F = veg?.query?.current;
  if (F?.source) {
    await F.loadGround?.(); F.sync?.();
    const { CELL, Sampler, scatterWith } = await import('/src/world/vegetation/grass/scatter.ts');
    const sm = new Sampler(F.source);
    for (let cj = Math.floor(z0 / CELL); cj * CELL < z1; cj++) for (let ci = Math.floor(x0 / CELL); ci * CELL < x1; ci++) {
      const q = scatterWith(sm, ci, cj, 12);
      for (let k = 0; k < q.n; k++) {
        const i = Math.floor((q.data[k * 4] - x0) / S), j = Math.floor((q.data[k * 4 + 2] - z0) / S);
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (i + a >= 0 && i + a < W && j + b >= 0 && j + b < D) cover[(j + b) * W + i + a] |= 128;
      }
    }
  }

  let shot = '';
  if (!kept && !relief) {
    // The ground seen from above, with everything over head height clipped away.
    const cv = document.createElement('canvas'); cv.width = W; cv.height = D;
    const pen = cv.getContext('2d'), cam = ctx.camera, view = ctx.renderer.domElement, up = 300, half = 30, fov = (2 * Math.atan(half / up) * 180) / Math.PI;
    const wide = (half * view.width) / view.height, base = Math.max(4, sim.ground(mx, mz));
    for (let cz = z0 + half; cz - half < z1; cz += 2 * half) for (let cx = x0 + wide; cx - wide < x1; cx += 2 * wide) {
      await g.setCamera([cx, base + up, cz + 0.01, cx, base, cz], true, fov); g.step(1 / 30); await g.settle();
      const hid = root.children.filter((q) => q.visible && /^(crowds|traffic|vegetation)$/.test(q.name)), near = cam.near;
      for (const q of hid) q.visible = false;
      cam.near = up - (deck ? 8 : 3); cam.updateProjectionMatrix();
      try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
      g.render(6);
      pen.drawImage(view, (cx - wide - x0) / S, (cz - half - z0) / S, (2 * wide) / S, (2 * half) / S);
      cam.near = near; cam.updateProjectionMatrix();
      for (const q of hid) q.visible = true;
    }
    shot = cv.toDataURL('image/png').slice(22);
  }
  const all = new Uint8Array(n * 11);
  all.set(new Uint8Array(top.buffer)); all.set(new Uint8Array(ref.buffer), n * 4); all.set(cell, n * 8); all.set(cover, n * 9); all.set(use, n * 10);
  window.__probe = all;
  return { W, D, meshes: done.size, size: all.length, top: shot, paths };
}
const part = ([a, b]) => { const u8 = window.__probe.subarray(a, b); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };

for (const a of areas) {
  const t = Date.now(), r = await p.evaluate(probe, a), parts = [];
  for (let i = 0; i < r.size; i += 4e6) parts.push(Buffer.from(await p.evaluate(part, [i, i + 4e6]), 'base64'));
  writeFileSync(`${out}/${a.id}.bin`, Buffer.concat(parts));
  writeFileSync(`${out}/${a.id}.json`, JSON.stringify(r.paths));
  if (r.top) writeFileSync(`${out}/${a.id}-top.png`, Buffer.from(r.top, 'base64'));
  console.log(a.id, r.W, r.D, r.meshes, 'meshes', r.paths.length, 'paths', ((Date.now() - t) / 1000).toFixed(0), 's');
}
await browser.close(); process.exit(0);
