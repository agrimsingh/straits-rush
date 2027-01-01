// Measures what is drawn around the feet of the crowd at every place pedfit covers, for relief.py.
//   node tools/characters/it/footing/probe.mjs --out DIR [--url URL] [--attach URL] [--only a,b] [--pack characters/x.pack.bin] [--grass 1]
//        [--areas FILE.mjs] [--time 21] [--night 1] [--margin 6] [--resume 1]
// `--night 1` also measures where nightwalk gathers its own people. `--margin` widens each box on every side.
// `--grass 1` only refreshes the grass and bus stops of areas already measured.
// Writes DIR/<area>.bin, per 0.2 m cell in turn:
//   float32 ref     height the crowd walks at
//   float32 top     highest thing drawn below ref + 1.8
//   float32 floor   highest level surface below ref + 1.3
//   uint16  occ     bit k set where something is drawn between ref + 0.1 + 0.1k and 0.1 m above that
//   uint8   cell    crowd cell + 1
//   uint8   kind    of `top`: 1 lawn, 2 bed, 4 water, 8 metal or paint, 16 furniture, 32 building, 64 timber, 128 landmark
//   uint8   use     1 footpath, 2 gathering, 4 stairs, 8 crossing, 16 raised deck, 32 inside a venue, 64 corridor, 128 blocked
//   uint8   plant   1 trunk, 2 shrub or hedge, 4 ground cover, 8 mapped water, 16 road, 32 mapped grass, 64 grown grass
// and DIR/<area>.json with the footpaths, standing spots and bus stops.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { AREAS } from '../pedfit3/areas.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/footing'), attach = arg('attach');
mkdirSync(out, { recursive: true });
// The ground pedfit's own people gather on is measured too, from the paving and seats of pedfit3 where that pack is installed.
const own = /PACK = '([^']+)'/.exec(readFileSync(new URL('../../../../src/characters/it/pedfit/format.ts', import.meta.url), 'utf8'))[1];
const pack = arg('pack', existsSync(new URL('../../../../public/__cursor/assets/characters/pedfit3.pack.bin', import.meta.url)) ? 'characters/pedfit3.pack.bin' : own);
const list = arg('areas') ? (await import(pathToFileURL(resolve(arg('areas'))).href)).AREAS : AREAS, M = +arg('margin', '0');
const areas = list.filter((a) => !arg('only') || arg('only').split(',').includes(a.id)).map((a) => ({ ...a, box: [a.box[0] - M, a.box[1] - M, a.box[2] + M, a.box[3] + M] }));
const browser = attach ? await chromium.connectOverCDP(attach) : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
let p = attach && browser.contexts()[0].pages().find((q) => q.url().includes('manual=1'));
if (!p) {
  p = await (attach ? browser.contexts()[0] : browser).newPage();
  await p.setViewportSize({ width: 640, height: 360 });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=promenade&time=${arg('time', '14')}&weather=clear&quality=medium&pedfit=0`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city, null, { timeout: 240000 });
}

async function probe({ box, pack, night }) {
  const g = window.__game, c = window.__crowds, H = c.host, ctx = g.ctx;
  await g.ready; await g.settle();
  // Near detail streams around the focus, which follows the camera only once the hotspot's own camera is let go.
  ctx.game.setTraversal(null);
  const [x0, z0, x1, z1] = box, S = 0.2, W = Math.round((x1 - x0) / S), D = Math.round((z1 - z0) / S), n = W * D;
  const sim = c.sim, city = sim.city, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, reach = Math.hypot(x1 - x0, z1 - z0) / 2 + 20;
  const visit = async (x, z, y) => {
    await g.setCamera([x, y + 2.5, z, x + 8, y + 1.5, z + 8], true, 80); g.step(1 / 30); await g.settle(); g.step(1 / 30); await g.settle();
  };
  await H.stream.ensure(mx, mz, reach);
  await visit(mx, mz, city.floor(mx, mz));
  await H.stream.ensure(mx, mz, reach);

  const { inRing } = await import('/src/world/crowds/sim/geom.ts');
  const { H: SURF } = await import('/src/world/roads/ground/hero-surf.ts');
  const roads = ctx.world.services.get('roads'), veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation');

  const ref = new Float32Array(n), top = new Float32Array(n).fill(-100), floor = new Float32Array(n).fill(-100);
  const occ = new Uint16Array(n), cell = new Uint8Array(n), kind = new Uint8Array(n), use = new Uint8Array(n), plant = new Uint8Array(n);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S;
    ref[o] = city.floor(x, z); cell[o] = city.cell(x, z) + 1;
  }
  const each = (ax, az, bx, bz, f) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / S)), i1 = Math.min(W - 1, Math.floor((bx - x0) / S)), j0 = Math.max(0, Math.floor((az - z0) / S)), j1 = Math.min(D - 1, Math.floor((bz - z0) / S));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * W + i, x0 + (i + 0.5) * S, z0 + (j + 0.5) * S);
  };
  const disc = (x, z, r, f) => each(x - r, z - r, x + r, z + r, (o, a, b) => { if ((a - x) ** 2 + (b - z) ** 2 < r * r) f(o, a, b); });
  const inside = (x, z, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;

  // Where the crowd goes, and at what height.
  const spots = [], paths = [], slots = [];
  const decks = city.src.decks.filter((k) => k.box.maxX > x0 && k.box.minX < x1 && k.box.maxZ > z0 && k.box.minZ < z1);
  const venue = (k) => /atrium|hall-floor|interior|lobby|indoor/i.test(k.id ?? '');
  const at = (x, z) => { const i = Math.floor((x - x0) / S), j = Math.floor((z - z0) / S); return i < 0 || j < 0 || i >= W || j >= D ? -1 : j * W + i; };
  const walkable = (o) => { const k = cell[o] - 1; return (k >= 0 && k <= 3) || k === 7; };
  // Each cell takes the height of whoever is likeliest to be there.
  const claim = new Float32Array(n).fill(1e9), want = new Float32Array(n);
  const spot = (x, y, z, bit, cost) => {
    const o = at(x, z); if (o < 0) return;
    const d = y - ref[o]; if (d > 6 || d < -4) return;
    spots.push(x, y, z, bit);
    if (cost < claim[o]) { claim[o] = cost; want[o] = y; }
  };
  for (const e of city.edges) {
    if (!e) continue;
    let hit = false;
    for (let i = 0; i < e.n; i++) if (inside(e.x[i], e.z[i], 12)) { hit = true; break; }
    if (!hit) continue;
    const s = city.src.graph.edges[e.src], pts = [];
    for (let d = 0; d <= e.len; d += 0.2) {
      const q = e.at(d), x = q.x, y = q.y, z = q.z, lx = q.tz, lz = -q.tx, wl = Math.min(q.wl, 8), wr = Math.min(q.wr, 8);
      if (!inside(x, z, 10)) continue;
      const cross = e.cross && d > e.cross.s0 && d < e.cross.s1;
      const bit = 1 | (e.kind ? 4 : 0) | (cross ? 8 : 0) | (e.deck && !e.authored ? 64 : 0);
      for (const sg of [1, -1]) for (let l = sg > 0 ? 0 : 0.2; l <= (sg > 0 ? wl : wr) + 0.01; l += 0.2) {
        const px = x + lx * l * sg, pz = z + lz * l * sg, o = at(px, pz);
        if (o < 0) continue;
        if (l > 0.3 && !e.deck && !e.cross && !walkable(o)) break;
        const py = !e.deck || e.authored ? city.footing(px, y, pz) : y;
        spot(px, py, pz, bit, l + (e.density > 0.01 ? 0 : 5));
      }
      if (Math.round(d * 5) % 10 === 0) pts.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +wl.toFixed(1), +wr.toFixed(1)]);
    }
    paths.push({ id: s?.id, name: s?.name, kind: e.kind, deck: e.deck, authored: e.authored, covered: e.covered, cross: !!e.cross, density: +e.density.toFixed(3), pts });
  }
  const stand = (x, y, z) => disc(x, z, 1.5, (o, a, b) => spot(a, y, b, 2, Math.hypot(a - x, b - z) * 0.5));
  for (const t of city.tiles.values()) for (const h of t.haunts) {
    if (h.showOnly || !h.n || h.box.maxX < x0 || h.box.minX > x1 || h.box.maxZ < z0 || h.box.minZ > z1) continue;
    for (const s of h.slots) for (const m of s.party) {
      if (!inside(m.x, m.z, 3)) continue;
      const y = h.deck ? s.y : city.footing(m.x, s.y, m.z);
      stand(m.x, y, m.z); slots.push([+m.x.toFixed(2), +y.toFixed(2), +m.z.toFixed(2), m.clip]);
    }
    if (h.roam > 0) for (let i = 0; i < h.free.length; i += 3) if (inside(h.free[i], h.free[i + 2], 3)) stand(h.free[i], h.free[i + 1], h.free[i + 2]);
  }
  // And where pedfit gathers its own people.
  const { assetIO } = await import('/src/core/assets-io.ts'), { Grounds } = await import('/src/characters/it/pedfit/grounds.ts');
  const man = await assetIO.tryJson(pack + '/grounds.json');
  const G = man && await Grounds.load(man, await assetIO.read(pack + '/grounds.bin'));
  if (G) {
    for (let z = z0 + 0.5; z < z1; z += 1) for (let x = x0 + 0.5; x < x1; x += 1) { const y = G.at(x, z); if (y === y) disc(x, z, 0.8, (o, a, b) => spot(a, y, b, 2, 20)); }
    for (let i = 0; i < G.seats.length; i += 6) if (inside(G.seats[i], G.seats[i + 2])) disc(G.seats[i], G.seats[i + 2], 1.2, (o, a, b) => spot(a, G.seats[i + 1], b, 2, 20));
  }
  if (night) {
    const { AREAS: NIGHT } = await import('/src/characters/it/nightwalk/areas.ts'), { Extras, quayLane } = await import('/src/characters/it/nightwalk/extras.ts');
    for (const a of NIGHT) {
      if (a.box[2] < x0 || a.box[0] > x1 || a.box[3] < z0 || a.box[1] > z1) continue;
      const X = new Extras(); X.follow(city, a, mx, mz, 1.5, (x, y, z) => sim.blocked(x, y, z));
      for (let i = 0; i < X.buf.count; i++) if (inside(X.buf.x[i], X.buf.z[i], 3)) { stand(X.buf.x[i], X.buf.y[i], X.buf.z[i]); slots.push([+X.buf.x[i].toFixed(2), +X.buf.y[i].toFixed(2), +X.buf.z[i].toFixed(2), X.buf.clip[i]]); }
      if (a.id !== 'boat-quay') continue;
      const e = quayLane((x, z) => city.floor(x, z)), pts = [];
      for (let d = 0; d <= e.len; d += 0.2) {
        const q = e.at(d), x = q.x, y = q.y, z = q.z;
        if (!inside(x, z, 10)) continue;
        for (const sg of [1, -1]) for (let l = 0; l <= (sg > 0 ? q.wl : q.wr) + 0.01; l += 0.2) spot(x + q.tz * l * sg, y, z - q.tx * l * sg, 1, l);
        if (Math.round(d * 5) % 10 === 0) pts.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), q.wl, q.wr]);
      }
      if (pts.length) paths.push({ id: 'quay-lane', name: 'Boat Quay', kind: 0, deck: false, authored: false, covered: false, cross: false, density: 0.5, pts });
    }
  }
  // A raised deck the crowd uses keeps its own height all over.
  const ground = ref.slice();
  for (let o = 0; o < n; o++) if (claim[o] < 1e9 && Math.abs(want[o] - ref[o]) > 0.25) { ref[o] = want[o]; use[o] |= 16; }
  for (const k of decks) {
    if (k.flush) continue;
    let on = 0, other = 0;
    const cells = [];
    each(k.box.minX, k.box.minZ, k.box.maxX, k.box.maxZ, (o, x, z) => {
      if (!inRing(x, z, k.ring)) return;
      const h = k.y(x, z); cells.push(o, h);
      if (claim[o] < 1e9) { if (Math.abs(want[o] - h) < 0.3) on++; else other++; }
    });
    if (!on || on < other) continue;
    for (let q = 0; q < cells.length; q += 2) { const o = cells[q]; ref[o] = cells[q + 1]; if (Math.abs(ref[o] - ground[o]) > 0.25) use[o] |= 16; }
  }
  // Carry a raised level a little past where people walk.
  let front = [];
  for (let o = 0; o < n; o++) if (use[o] & 16) front.push(o);
  for (let r = 0; r < 12 && front.length; r++) {
    const next = [];
    for (const o of front) for (const q of [o - 1, o + 1, o - W, o + W]) {
      if (q < 0 || q >= n || claim[q] < 1e9 || use[q] & 16) continue;
      ref[q] = ref[o]; use[q] |= 16; next.push(q);
    }
    front = next;
  }
  for (let k = 0; k < spots.length; k += 4) {
    const y = spots[k + 1], bit = spots[k + 3], o = at(spots[k], spots[k + 2]);
    if (Math.abs(y - ref[o]) < 0.6) use[o] |= bit;
  }
  const poly = (ring, bit) => {
    let a = 1e9, b = 1e9, e = -1e9, f = -1e9;
    for (const [x, z] of ring) { a = Math.min(a, x); b = Math.min(b, z); e = Math.max(e, x); f = Math.max(f, z); }
    each(a, b, e, f, (o, x, z) => { if (inRing(x, z, ring)) use[o] |= bit; });
  };
  for (const r of city.src.shrines?.values() ?? []) poly(r, 32);
  for (const k of decks) if (venue(k)) poly(k.ring, 32);

  // What is drawn there.
  const root = ctx.inCity ? ctx.cityRoot : ctx.scene;
  const SKIP = /water|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade|text|signs|mirror|proxy|glare|grass|fade|lamps|capsules|cables|light$/i;
  const KIND = new Uint8Array(32);
  KIND[SURF.lawn] = 1; KIND[SURF.bed] = 2; KIND[SURF.water] = KIND[SURF.foam] = 4; KIND[SURF.timber] = 64;
  for (const m of [SURF.steel, SURF.iron, SURF.led, SURF.rubber, SURF.paint]) KIND[m] = 8;
  const V = new Float64Array(9), seen = new Set();
  let ci0 = 0, ci1 = W - 1, cj0 = 0, cj1 = D - 1, tris = 0;
  const bits = (a, b) => { const i = Math.max(0, Math.floor((a - 0.1) * 10)), j = Math.min(15, Math.floor((b - 0.1) * 10)); return j < i ? 0 : ((0xffff >> (15 - j)) & (0xffff << i)) & 0xffff; };
  const put = (o, lo, hi, k, flat) => {
    const r = ref[o];
    if (lo > r + 1.8 || hi < r - 3) return;
    const h = Math.min(hi, r + 1.8);
    if (h > top[o]) { top[o] = h; kind[o] = k; }
    if (flat && hi < r + 1.3 && hi > floor[o]) floor[o] = hi;
    if (hi > r + 0.1 && lo < r + 1.7) occ[o] |= bits(lo - r, hi - r);
  };
  const tri = (k) => {
    const ax = V[0], ay = V[1], az = V[2], bx = V[3], by = V[4], bz = V[5], cx = V[6], cy = V[7], cz = V[8];
    const i0 = Math.max(ci0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(ci1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(cj0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(cj1, Math.floor(Math.max(az, bz, cz)));
    if (i0 > i1 || j0 > j1) return;
    const ylo = Math.min(ay, by, cy), yhi = Math.max(ay, by, cy);
    if (ylo > ceil || yhi < deep) return;
    tris++;
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const ux = (bx - ax) * S, uy = by - ay, uz = (bz - az) * S, vx = (cx - ax) * S, vy = cy - ay, vz = (cz - az) * S;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
    const flat = Math.abs(ny) / nl > 0.8;
    if (Math.abs(den) > 0.05) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, pz = j + 0.5, u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, w = 1 - u - v;
      if (u >= -1e-3 && v >= -1e-3 && w >= -1e-3) { const y = u * ay + v * by + w * cy; put(j * W + i, y, y, k, flat); }
    }
    if (flat && Math.abs(den) >= 4) return;
    if (!flat) {
      // Upright faces fill their columns from foot to head.
      const L = [Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz)];
      const e = L[0] >= L[1] && L[0] >= L[2] ? 0 : L[1] >= L[2] ? 1 : 2, A = e * 3, C = ((e + 1) % 3) * 3, len = L[e];
      if (len > 1500) return;
      const st = Math.ceil(len * 2) || 1;
      for (let s = 0; s <= st; s++) {
        const f = s / st, px = V[A] + (V[C] - V[A]) * f, pz = V[A + 2] + (V[C + 2] - V[A + 2]) * f, i = Math.floor(px), j = Math.floor(pz);
        if (i < ci0 || i > ci1 || j < cj0 || j > cj1) continue;
        // Extent of the triangle over this point of its footprint.
        let lo = 1e9, hi = -1e9;
        const dx = len > 1e-4 ? (V[C] - V[A]) / len : 1, dz = len > 1e-4 ? (V[C + 2] - V[A + 2]) / len : 0, t = f * len;
        for (let q = 0; q < 3; q++) {
          const P = q * 3, Q = ((q + 1) % 3) * 3, tp = (V[P] - V[A]) * dx + (V[P + 2] - V[A + 2]) * dz, tq = (V[Q] - V[A]) * dx + (V[Q + 2] - V[A + 2]) * dz;
          if (Math.abs(tq - tp) < 1e-4) { if (Math.abs(t - tp) < 0.5) { lo = Math.min(lo, V[P + 1], V[Q + 1]); hi = Math.max(hi, V[P + 1], V[Q + 1]); } continue; }
          const w = (t - tp) / (tq - tp);
          if (w < -1e-3 || w > 1.001) continue;
          const y = V[P + 1] + (V[Q + 1] - V[P + 1]) * w; lo = Math.min(lo, y); hi = Math.max(hi, y);
        }
        if (hi >= lo) put(j * W + i, lo, hi, k, false);
      }
      return;
    }
    for (let e = 0; e < 3; e++) {
      const A = e * 3, C = ((e + 1) % 3) * 3, L = Math.max(Math.abs(V[C] - V[A]), Math.abs(V[C + 2] - V[A + 2])), st = Math.ceil(L * 1.5) || 1;
      if (L > 1500) continue;
      for (let s = 0; s <= st; s++) {
        const f = s / st, i = Math.floor(V[A] + (V[C] - V[A]) * f), j = Math.floor(V[A + 2] + (V[C + 2] - V[A + 2]) * f);
        if (i < ci0 || i > ci1 || j < cj0 || j > cj1) continue;
        const y = V[A + 1] + (V[C + 1] - V[A + 1]) * f; put(j * W + i, y, y, k, true);
      }
    }
  };
  let ceil = 0, deep = 0;
  const draw = (o, m, k) => {
    const G = o.geometry, a = G.attributes.position, idx = G.index?.array, all = idx ? idx.length : a.count;
    const sw = o.userData.lmRange;
    const s0 = sw ? sw.near?.[0] ?? 0 : G.drawRange.start, s1 = Math.min(all, s0 + (sw ? sw.near?.[1] ?? Infinity : G.drawRange.count));
    const surf = o.name === 'roads:ground:hero-chunks' ? G.attributes.surf?.array : null;
    const raw = !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === 3 ? a.array : null;
    const id = m[0] === 1 && m[5] === 1 && m[10] === 1 && !m[1] && !m[2] && !m[4] && !m[6] && !m[8] && !m[9];
    for (let q = s0; q + 2 < s1; q += 3) {
      for (let e = 0; e < 3; e++) {
        const v = idx ? idx[q + e] : q + e;
        const x = raw ? raw[v * 3] : a.getX(v), y = raw ? raw[v * 3 + 1] : a.getY(v), z = raw ? raw[v * 3 + 2] : a.getZ(v);
        if (id) { V[e * 3] = (x + m[12] - x0) / S; V[e * 3 + 1] = y + m[13]; V[e * 3 + 2] = (z + m[14] - z0) / S; }
        else { V[e * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12] - x0) / S; V[e * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; V[e * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14] - z0) / S; }
      }
      tri(surf ? KIND[Math.floor(surf[(idx ? idx[q] : q) * 2] + 0.5) & 31] : k);
    }
  };
  const missing = new Set();
  const scan = () => {
    const ax = x0 + ci0 * S, bx = x0 + (ci1 + 1) * S, az = z0 + cj0 * S, bz = z0 + (cj1 + 1) * S;
    ceil = -1e9; deep = 1e9;
    for (let j = cj0; j <= cj1; j++) for (let i = ci0; i <= ci1; i++) { const r = ref[j * W + i]; if (r + 1.8 > ceil) ceil = r + 1.8; if (r - 3 < deep) deep = r - 3; }
    root.updateMatrixWorld();
    root.traverseVisible((o) => {
      if (!o.isMesh || o.isBatchedMesh) return;
      let t = o; while (t.parent && t.parent !== root) t = t.parent;
      if (/^(crowds|traffic|water|farField|tiles|vegetation|veg-grass|transit-station)$|sky/.test(t.name) || /sky/.test(o.name)) return;
      const G = o.geometry, a = G.attributes.position, mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!a || SKIP.test(o.name) || mat?.transparent || mat?.colorWrite === false) return;
      if (!(a.array ?? a.data?.array) || (G.index && !G.index.array)) { missing.add(o.name); return; }
      if (!G.boundingSphere) G.computeBoundingSphere();
      const s = (o.isInstancedMesh && o.boundingSphere ? o.boundingSphere : G.boundingSphere).clone().applyMatrix4(o.matrixWorld);
      if (!o.isInstancedMesh && (s.center.x + s.radius < ax || s.center.x - s.radius > bx || s.center.z + s.radius < az || s.center.z - s.radius > bz || s.center.y - s.radius > ceil)) return;
      seen.add(o.name);
      const k = /^roads:(furniture|hero|signals)/.test(o.name) || o.isInstancedMesh ? 16 : t.name === 'buildings-root' ? 32 : t.name === 'landmarks' ? 128 : 0;
      if (!o.isInstancedMesh) { draw(o, o.matrixWorld.elements, k); return; }
      const M = o.matrixWorld.clone(), I = o.instanceMatrix.array, r = G.boundingSphere.radius + 1;
      for (let q = 0; q < o.count; q++) {
        M.fromArray(I, q * 16).premultiply(o.matrixWorld);
        const e = M.elements;
        if (e[12] + r < ax || e[12] - r > bx || e[14] + r < az || e[14] - r > bz) continue;
        draw(o, e, k);
      }
    });
  };

  // Each patch is read from close by, where the near detail is drawn.
  const nx = Math.ceil((x1 - x0) / 45), nz = Math.ceil((z1 - z0) / 45);
  const F = veg?.query?.current;
  let plants = 0;
  for (let v = 0; v < nz; v++) for (let u0 = 0; u0 < nx; u0++) {
    const u = v % 2 ? nx - 1 - u0 : u0;
    ci0 = Math.floor((u * W) / nx); ci1 = Math.floor(((u + 1) * W) / nx) - 1; cj0 = Math.floor((v * D) / nz); cj1 = Math.floor(((v + 1) * D) / nz) - 1;
    let sx = 0, sz = 0, sy = 0, cnt = 0;
    for (let j = cj0; j <= cj1; j += 3) for (let i = ci0; i <= ci1; i += 3) if (use[j * W + i] & 3) { sx += i; sz += j; sy += ref[j * W + i]; cnt++; }
    if (!cnt) continue;
    const x = x0 + (sx / cnt) * S, z = z0 + (sz / cnt) * S;
    await visit(x, z, sy / cnt);
    scan();
    if (F?.d?.sp) {
      F.sync?.();
      const d = F.d, ax = x0 + ci0 * S, bx = x0 + (ci1 + 1) * S, az = z0 + cj0 * S, bz = z0 + (cj1 + 1) * S;
      const one = (i) => {
        const px = d.x[i], pz = d.z[i], py = d.y[i];
        if (px < ax - 5 || px > bx + 5 || pz < az - 5 || pz > bz + 5 || !d.on[i] || d.indoor[i] || (F.drawn && !F.drawn[d.sp[i]])) return;
        const info = veg.SPECIES[veg.SPECIES_IDS[d.sp[i]]]; if (!info) return;
        const sc = d.scale[i], sp = d.spread[i], h = info.height * sc, r = (info.crown / 2) * sc * sp;
        let bit = 0, rad = r, half = 0;
        if (info.kind === 'tree' || info.kind === 'palm') { bit = 1; rad = Math.max(0.15, Math.min(0.8, (info.trunk || 0.3) * sc * 0.5)); }
        else if (info.kind === 'shrub') { bit = h < 0.45 ? 4 : 2; rad = r * 0.8; }
        else if (info.kind === 'segment') { bit = h < 0.45 ? 4 : 2; rad = r * 0.9; half = Math.max(0, (info.length * sc * sp) / 2 - rad * 0.5); }
        else if (info.kind === 'groundcover') { bit = 4; rad = r * 0.8; }
        else return;
        plants++;
        const dx = d.cos[i], dz = -d.sin[i], R = rad + half;
        each(px - R, pz - R, px + R, pz + R, (o, a, b) => {
          const ii = o % W, jj = (o / W) | 0;
          if (ii < ci0 || ii > ci1 || jj < cj0 || jj > cj1 || Math.abs(py - ref[o]) > 1.5) return;
          const t = Math.max(-half, Math.min(half, (a - px) * dx + (b - pz) * dz));
          if ((a - px - dx * t) ** 2 + (b - pz - dz * t) ** 2 < Math.max(rad, 0.15) ** 2) plant[o] |= bit;
        });
      };
      F.forCells(ax - 5, az - 5, bx + 5, bz + 5, (q) => { for (let i = q.start; i < q.end; i++) one(i); if (q.extra) for (const i of q.extra) one(i); });
    }
  }
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S, y = ref[o];
    if (top[o] < -50) continue;
    if (city.src.isWater?.(x, z) || roads?.isWater?.(x, z)) plant[o] |= 8;
    if (city.src.onRoad?.(x, y, z)) plant[o] |= 16;
    if (sim.blocked(x, y, z)) use[o] |= 128;
  }
  const all = new Uint8Array(n * 18);
  let off = 0;
  for (const a of [ref, top, floor, occ, cell, kind, use, plant]) { all.set(new Uint8Array(a.buffer), off); off += a.byteLength; }
  window.__probe = all;
  return { W, D, size: all.length, tris, plants, meshes: seen.size, missing: [...missing], paths, slots };
}
/** Where grass is mapped and where it grows. */
async function grass({ box }) {
  const g = window.__game, ctx = g.ctx, city = window.__crowds.sim.city;
  await g.ready; await g.settle();
  const veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation'), F = veg?.query?.current;
  const [x0, z0, x1, z1] = box, S = 0.2, W = Math.round((x1 - x0) / S), D = Math.round((z1 - z0) / S), out = new Uint8Array(W * D);
  await window.__crowds.host.stream.ensure((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2);
  if (F) { await F.loadGround?.(); F.sync?.(); }
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S;
    let cv = 'none'; try { cv = veg?.coverClassAt?.(x, z) ?? 'none'; } catch { /* optional */ }
    if ((cv !== 'none' && cv !== 'shade') || /grass|dirt|sand/.test(city.src.surface?.(x, city.floor(x, z), z) ?? '')) out[j * W + i] = 32;
  }
  if (F?.source) {
    const { CELL, Sampler, scatterWith } = await import('/src/world/vegetation/grass/scatter.ts');
    const sm = new Sampler(F.source);
    for (let cj = Math.floor(z0 / CELL); cj * CELL < z1; cj++) for (let ci = Math.floor(x0 / CELL); ci * CELL < x1; ci++) {
      const q = scatterWith(sm, ci, cj, 12);
      for (let k = 0; k < q.n; k++) {
        const i = Math.floor((q.data[k * 4] - x0) / S), j = Math.floor((q.data[k * 4 + 2] - z0) / S);
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (i + a >= 0 && i + a < W && j + b >= 0 && j + b < D) out[(j + b) * W + i + a] |= 64;
      }
    }
  }
  window.__probe = out;
  const stops = [];
  for (const t of city.tiles.values()) for (const h of t.haunts) if (h.stop && h.x > x0 - 10 && h.x < x1 + 10 && h.z > z0 - 10 && h.z < z1 + 10) stops.push([h.box.minX, h.box.minZ, h.box.maxX, h.box.maxZ]);
  return { size: out.length, stops };
}
const part = ([a, b]) => { const u8 = window.__probe.subarray(a, b); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };

const fetch = async (size) => { const parts = []; for (let i = 0; i < size; i += 4e6) parts.push(Buffer.from(await p.evaluate(part, [i, i + 4e6]), 'base64')); return Buffer.concat(parts); };
for (const a of areas) {
  const f = `${out}/${a.id}.bin`, t = Date.now();
  const jf = `${out}/${a.id}.json`;
  const grow = async (b, J) => {
    const { size, stops } = await p.evaluate(grass, a), m = await fetch(size), o = m.length * 17;
    for (let i = 0; i < m.length; i++) b[o + i] = (b[o + i] & 31) | m[i];
    writeFileSync(f, b); writeFileSync(jf, JSON.stringify({ ...J, stops }));
  };
  if (arg('grass')) { await grow(readFileSync(f), JSON.parse(readFileSync(jf, 'utf8'))); console.log(a.id, 'grass'); continue; }
  if (arg('resume') && existsSync(jf)) continue;
  const r = await p.evaluate(probe, { ...a, pack, night: !!arg('night') });
  await grow(await fetch(r.size), { box: a.box, paths: r.paths, slots: r.slots });
  console.log(a.id, r.W, r.D, r.meshes, 'kinds of mesh', r.tris, 'tris', r.plants, 'plants', r.paths.length, 'paths', r.slots.length, 'spots', r.missing.length ? 'unreadable ' + r.missing.join(',') : '', ((Date.now() - t) / 1000).toFixed(0), 's');
}
await browser.close(); process.exit(0);
