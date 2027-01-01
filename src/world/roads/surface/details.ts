// Small surface furniture: kerb inlets, drain gratings, covers and speed humps.
import { clamp, hash, hashStr } from '../kit/geom';
import { SURFACE_ID, type SurfaceName } from '../kit/surfaces';
import { isFitted } from '../kit/fullerton';
import { hasModelledKerbs, zigNear } from './drains';
import { G_BLOB } from './grime';
import { streetCover } from './kerbside';
import { optional, type Emitter } from './emit';
import type { Scene } from './gen';
import { humpsOn, type Hump } from './humps';
import { backCover, gutterGrate, KerbFrame, kerbInlet, studdedCover } from './kerbkit';
import { KEEP_UP } from './layout';
import { newAt, stripAt, type Strip } from './net';
import { hasOpenDrain } from './style';
import { F_DRIVE, F_FRONT, F_ISLAND, F_MEDIAN, F_SOFT, F_TRENCH, K_DECK, K_PAINT, topAt } from './pieces';
import { M } from './verge';

const UP = 0.008;

const IRON = optional('castIron', 'steelDark');
function use(em: Emitter, s: SurfaceName, t = 1) { em.m.sid = s === 'steelDark' ? IRON : SURFACE_ID[s]; em.m.r = em.m.g = em.m.b = t; em.m.ao = 1; }

/** Flat rectangle centred at c, axis (ux, uz), half sizes a, b. */
function decal(em: Emitter, x: number, y: number, z: number, ux: number, uz: number, a: number, b: number) {
  const vx = -uz, vz = ux;
  em.quad([x - ux * a - vx * b, y, z - uz * a - vz * b], [x + ux * a - vx * b, y, z + uz * a - vz * b], [x + ux * a + vx * b, y, z + uz * a + vz * b], [x - ux * a + vx * b, y, z - uz * a + vz * b], 0, 1, 0, 0, 2 * a, 0, 2 * b);
}

function disc(em: Emitter, x: number, y: number, z: number, r: number, n = 10) {
  const m = em.m; m.ao = 1;
  const c = m.v(x, y, z, 0, 1, 0, 0.5, 0.5);
  for (let i = 0; i < n; i++) { const t = (-i / n) * Math.PI * 2, dx = Math.cos(t) * r, dz = Math.sin(t) * r; m.v(x + dx, y, z + dz, 0, 1, 0, 0.5 + dx, 0.5 + dz); }
  for (let i = 0; i < n; i++) m.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}

export function details(sc: Scene) {
  const { ctx, em, mod } = sc, city = ctx.city, low = ctx.quality === 'low';
  const clear = (x: number, z: number, y: number, r: number) => ctx.clear.empty || !(ctx.clear.blocked('cut', x, z, r, y, y + 0.2) || ctx.clear.blocked('edges', x, z, r, y, y + 0.2));

  // kerb inlets: a slot in the kerb face, a grate in the gutter where no zigzag runs, and the cover behind
  const STEP = low ? 24 : 14;
  for (const k of sc.kerbs) {
    if (k.k.style & K_DECK || k.top < 0.99) continue;
    const e = city.data.edges[k.k.edge];
    if (e.kind === 'motorway' || isFitted(e) || (sc.fine && hasModelledKerbs(e))) continue;
    for (let s = Math.ceil((k.s + 1) / STEP) * STEP + 3; s < k.s + k.len - 0.8; s += STEP) {
      const t = (s - k.s) / k.len, x = k.ax + (k.bx - k.ax) * t, z = k.az + (k.bz - k.az) * t, y = k.ay + (k.by - k.ay) * t;
      let ox = k.oax + (k.obx - k.oax) * t, oz = k.oaz + (k.obz - k.oaz) * t; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
      const back = topAt(sc.verges, x + ox * 0.8, z + oz * 0.8, y);
      if (!back || back.f & (F_MEDIAN | F_TRENCH) || topAt(sc.roads, x + ox * 0.8, z + oz * 0.8, y) || !clear(x, z, y, 1)) continue;
      const f = new KerbFrame(em, x, y, z, (k.bx - k.ax) / k.len, (k.bz - k.az) / k.len, ox, oz, (k.by - k.ay) / k.len);
      const which = hash(Math.round(s), e.id);
      if (which > 0.4 && !zigNear(city, x, z)) gutterGrate(f, 0.45, mod.net.varies(x, z) ? 0.014 : UP, !low);
      kerbInlet(f, 0.45, KEEP_UP, !low && !(k.k.style & K_PAINT));
      backCover(f, mod.pieceY(back, x + ox * 0.6, z + oz * 0.6), !!(back.f & F_SOFT), which < 0.6, !low);
    }
  }

  // covers in the carriageway and footway
  const at = newAt();
  for (const e of city.edgesIn(ctx.rect)) {
    if (e.grade === 'tunnel' || e.grade === 'elevated' || e.length < 20 || isFitted(e)) continue;
    const st = mod.net.strip(e.id), seed = hashStr(e.geo[0] ?? ''), L = st.s[st.n - 1];
    const gapW = low ? 70 : 38;
    for (let i = 0, s = 12 + hash(seed, 1) * 20; s < L - 10; i++, s += gapW * (0.6 + 0.8 * hash(seed + i, 2))) {
      stripAt(st, s, at);
      const r = hash(seed + i, 3), lane = Math.floor(r * Math.max(1, e.fwd.length + e.bwd.length));
      const lat = clamp(-at.h + 0.8 + (lane + 0.3 + 0.4 * hash(seed + i, 4)) * e.laneWidth * 0.9, -at.h + 0.8, at.h - 0.8);
      const side = hash(seed + i, 5) < 0.35 ? (r < 0.5 ? 1 : -1) : 0;
      const l = side ? side * (at.h + (hasOpenDrain(e) ? 1.6 : 1.2) + hash(seed + i, 6) * 2.5) : lat;
      const x = at.x + at.lx * l, z = at.z + at.lz * l;
      if (!ctx.owns(x, z)) continue;
      const y0 = mod.net.height(x, z, at.y);
      if (!clear(x, z, y0, 0.8)) continue;
      if (side) {
        const p = topAt(sc.verges, x, z, y0);
        if (!p || p.f & (F_SOFT | F_ISLAND | F_TRENCH) || topAt(sc.roads, x, z, y0) || (p.f & F_FRONT && city.buildingAt(x, z))) continue;
        if ([[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([a, b]) => !topAt(sc.verges, x + a, z + b, y0) || topAt(sc.roads, x + a, z + b, y0))) continue;
        if (mod.lift(x, z, y0) < 1) continue;
        studdedCover(new KerbFrame(em, x, 0, z, at.dx, at.dz, -at.dz, at.dx), 0, 0.3, mod.pieceY(p, x, z) + UP, !low);
        if (sc.fine) streetCover(sc, x, mod.pieceY(p, x, z) + 0.012, z, at.dx, at.dz, 0.3);
        continue;
      }
      const p = topAt(sc.roads, x, z, y0);
      if (!p || p.f & F_DRIVE || p.edge !== e.id) continue;
      const y = mod.pieceY(p, x, z) + (st.sloped ? 0.02 : UP);
      const tv = 0.85 + 0.3 * hash(seed + i, 8), turn = (hash(seed + i, 9) - 0.5) * 0.05, ux = at.dx - at.dz * turn, uz = at.dz + at.dx * turn;
      if (sc.grime) sc.grime.patch(G_BLOB, (u, o, h) => [x + ux * u - uz * o, y + h, z + uz * u + ux * o], -0.9, 0.9, -0.8, 0.8, -0.008, 0.4, 0.2);
      if (r < 0.45) { use(em, 'asphalt', 0.8 * tv); disc(em, x, y, z, 0.42, 14); use(em, 'steelDark', 1.2 * tv); disc(em, x, y + 0.005, z, 0.32, 14); }
      else if (r < 0.85 || low || optional('castIron') >= 0) studdedCover(new KerbFrame(em, x, 0, z, ux, uz, -uz, ux), 0, 0.33, y, !low, tv);
      else { use(em, p.mat === M.asphalt ? 'asphaltWorn' : 'asphalt', 0.8); decal(em, x, y - 0.002, z, at.dx, at.dz, 1.4, 0.7); }
    }
  }

  // speed humps
  for (const e of city.edgesIn(ctx.rect)) for (const h of humpsOn(city, e.id)) {
    const st = mod.net.strip(e.id);
    stripAt(st, h.s, at);
    if (!ctx.owns(at.x, at.z) || !clear(at.x, at.z, at.y, 3)) continue;
    hump(em, sc, st, h);
  }
}

function hump(em: Emitter, sc: Scene, st: Strip, h: Hump) {
  // flat crown under the hump paint, with ramps just outside it
  const at = newAt(), L = h.len / 2;
  const prof = [[-L - 0.8, 0], [-L - 0.4, 0.5], [-L - 0.05, 1], [L + 0.05, 1], [L + 0.4, 0.5], [L + 0.8, 0]];
  const rows = prof.map(([u, v]) => {
    stripAt(st, h.s + u, at);
    const w = at.h - 0.25;
    // shoulder, top edge, top edge, shoulder
    return [[-w, 0], [-w + 0.6, v], [w - 0.6, v], [w, 0]].map(([l, k]) => {
      const x = at.x + at.lx * l, z = at.z + at.lz * l;
      return [x, sc.mod.net.height(x, z, at.y) + k * h.h + (k ? 0 : 0.003), z];
    }).concat([[at.dx, 0, at.dz]]);
  });
  use(em, h.table ? 'asphaltWorn' : 'asphalt', h.table ? 0.95 : 1.08);
  for (let i = 0; i + 1 < rows.length; i++) {
    const d = prof[i + 1][0] - prof[i][0], sl = ((prof[i + 1][1] - prof[i][1]) * h.h) / d;
    const [dx, , dz] = rows[i][4];
    for (let c = 0; c < 3; c++) {
      const side = c === 1 ? 0 : ((c === 0 ? -1 : 1) * h.h) / 0.6;
      let nx = -dx * sl + dz * side, ny = 1, nz = -dz * sl - dx * side; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      em.quad(rows[i][c], rows[i][c + 1], rows[i + 1][c + 1], rows[i + 1][c], nx, ny, nz, c ? (c === 1 ? 0.6 : 6.6) : 0, c === 1 ? 6.6 : c ? 7.2 : 0.6, prof[i][0], prof[i + 1][0]);
    }
  }
}
