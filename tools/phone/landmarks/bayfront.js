// Marina Bay Sands up close: tower lobbies, the Bayfront frontage, the link bridge and the SkyPark deck.
import { MeshBuilder } from '../../../src/world/landmarks/_kit/builder';
import { APRON, BASE_H, BED_TOP, CANOPY, DOOR_IN, FLOOR, FOOTS, GLASS_IN, JOINT, LINK_BASE, LINK_FRONTS, LINK_GLASS, LINK_HALL, PORTE, SOUTH } from '../../../src/world/landmarks/marina-bay-sands/forecourt';
import { east, north } from '../../../src/world/landmarks/marina-bay-sands/geo';
import { CORES, DECK, edgeE, edgeW, HALF, LINKS, LOBBY_PAV, ORIGIN, P, section, TOWERS } from '../../../src/world/landmarks/marina-bay-sands/layout';
import { BASINS, DECK_UP, eastOf, GROVES, HEDGES, kept, L, PARASOLS, PERG_D, PERG_IN, PERGOLAS, PLANTERS, PLANTS, POOL_OUT, SOUTH_HALL, SW_HALL, WALK, west } from '../../../src/world/landmarks/marina-bay-sands/mbs-day-rebuild-plan';
import { rebuiltFrontage } from '../../../src/world/landmarks/marina-bay-sands/mbs-race-rebuild-front';
import { RB, RB_KIND } from '../../../src/world/landmarks/marina-bay-sands/mbs-race-rebuild-look';
import { rmats } from '../../../src/world/landmarks/marina-bay-sands/mbs-race-rebuild-mats';
import { CAN_Y, isExpo, LEDGE0, LEDGE1, LOW, RALL, U0, UP } from '../../../src/world/landmarks/marina-bay-sands/mbs-race-rebuild-plan';
import { rebuiltBridge, rebuiltPlant } from '../../../src/world/landmarks/marina-bay-sands/mbs-race-rebuild-works';
import { mats } from '../../../src/world/landmarks/marina-bay-sands/podium-mats';
import { DROP, DROP_COLS, HALLS, LINK_A, LINK_B, LINK_Y } from '../../../src/world/landmarks/marina-bay-sands/podium-plan';
import { addc, Atlas, code, F, Front, grey, hex, lum, mulc, rnd, ROOM, roomCode, sc, unit } from './frontkit.js';
import { readKit } from './probe.js';

/** Height up to which the west faces and end walls are drawn here. */
export const LOW_TOP = 60;
const temp = (t) => { const a = [0.96, 0.98, 1], b = [1, 0.78, 0.54], c = [1, 0.58, 0.28]; t = Math.min(1, Math.max(0, t)); const [p, q, k] = t < 0.5 ? [a, b, t * 2] : [b, c, t * 2 - 1]; return unit(p.map((v, i) => v + (q[i] - v) * k)); };
const FIX = temp(0.45), AMB = unit([1, 0.92, 0.84]), GOLD = unit([1, 0.62, 0.14]), BLUE = [0.3, 0.42, 1.5];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (a) => { const s = Math.sin(a * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
const tone = (c) => { const l = lum(c); return c.map((v) => (l + (v - l) * 0.55) * 1.5); };
const flat = (h, o = {}) => ({ m: code(F.flat, 1), c: hex(h), ...o });
const clad = (h, a = [3, 1.5], o = {}) => ({ m: F.panel, c: hex(h), a, ...o });

const arcOf = (x, z) => { const dx = x + 330.3, dz = z + 208.9; return [((41.8 * Math.PI) / 180 - Math.atan2(dz, dx)) * 538, Math.hypot(dx, dz) - 538]; };
const loc = (Fr, x, z) => { const a = x - Fr.o[0], b = z - Fr.o[2]; return [a * Fr.ax[0] + b * Fr.ax[2], a * Fr.out[0] + b * Fr.out[2]]; };

export const isRebuilt = (s) => !!s && s.spec.shift === RB_KIND && s.spec.uber === rmats().frame.uber;

/** Whether a baked triangle (world centroid) is replaced here. */
export function inBayfront(wx, wy, wz) {
  const x = wx - ORIGIN[0], y = wy - ORIGIN[1], z = wz - ORIGIN[2];
  if (y > DECK + 0.15) return true;
  if (y > 60) return false;
  const [s, d] = arcOf(x, z);
  for (const T of TOWERS) {
    const c = section(T, y);
    if (s > T.s - HALF + Math.min(0, T.shift) - 1.5 && s < T.s + HALF + Math.max(0, T.shift) + 1.5 && d > c[0] - 3 && d < c[3] + 1.5) return true;
  }
  for (const f of FOOTS) { const [a, b] = loc(f.F, x, z); if (Math.abs(a) < f.half + 2 && b > -4 && b < 11 && y < 11) return true; }
  for (let i = 0; i < 2; i++) { const f = LINK_FRONTS[i], [a, b] = loc(f.F, x, z); if (Math.abs(a) < f.half + 1 && b > -5 && b < 9 && y < 50) return true; }
  if (Math.hypot(x - LOBBY_PAV[0], z - LOBBY_PAV[1]) < 7 && y < 11) return true;
  { const [a, b] = loc(SOUTH.F, x, z); if (a > PORTE.x0 - 2 && a < PORTE.x1 + 2 && b > -4 && b < PORTE.z1 + 3 && y < 12) return true; }
  if (s > DROP.s0 - 2 && s < DROP.s1 + 2 && d > DROP.d0 - 2 && d < DROP.d1 + 2 && y < 13) return true;
  if (Math.abs(s - (TOWERS[2].s + HALF + 4)) < 6 && d > -25 && d < -4 && y > 13 && y < 17) return true;
  for (const q of RALL) {
    const a = (x - q.o[0]) * q.u[0] + (z - q.o[1]) * q.u[1], b = (x - q.o[0]) * q.n[0] + (z - q.o[1]) * q.n[1];
    if (a > -1 && a < q.w + 1 && b > -19 && b < 2.5 && y > 0.32 && y < q.top + 3.5) return true;
  }
  return false;
}

async function atlas() {
  const A = new Atlas(), dir = 'landmarks/marina-bay-sands/';
  const [n, f, lv] = await Promise.all([Atlas.load(dir + 'night.webp'), Atlas.load(dir + 'mbs-race-rebuild-front.webp'), Atlas.load('lookdev/hokien/leaves.webp')]);
  A.put(null, n, [0, 0, 2048, 1152], [0, 0, 2048, 1152]);
  A.put(null, n, [0, 1920, 2048, 384], [0, 1152, 2048, 384]);
  A.put(null, n, [0, 1152, 576, 768], [0, 1536, 384, 512]);
  A.leaves(lv);
  // Posters, window graphics and signs at reduced size.
  const map = [];
  for (let i = 0; i < 6; i++) map.push([[i * 340, 0, 340, 512], [896 + (i % 6) * 128, 1536, 128, 192]]);
  for (let i = 0; i < 6; i++) map.push([[(i % 4) * 512, 512 + Math.floor(i / 4) * 256, 512, 256], [1664 + (i % 2) * 192, 1536 + Math.floor(i / 2) * 96, 192, 96]]);
  for (let i = 0; i < 16; i++) map.push([[(i % 4) * 512, 1024 + Math.floor(i / 4) * 64, 512, 64], [896 + (i % 3) * 256, 1728 + Math.floor(i / 3) * 40, 256, 32]]);
  for (const [s, d] of map) A.put(null, f, s, d);
  A.remap = (x, y) => {
    const e = map.find(([s]) => x > s[0] && x < s[0] + s[2] && y > s[1] && y < s[1] + s[3]);
    if (!e) return null;
    const [s, d] = e;
    return (u, v) => A.uv(d, (u - s[0]) / s[2], 1 - (v - s[1]) / s[3], 1.5);
  };
  A.draw('frond', [1664, 1832, 384, 128], (g, w, h) => {
    g.clearRect(0, 0, w, h); const R = rnd(5);
    for (let i = 0; i < 46; i++) {
      const t = i / 46, x = 8 + t * (w - 30), l = (h / 2 - 6) * Math.sin(Math.PI * (0.12 + 0.85 * t));
      for (const sg of [-1, 1]) { g.strokeStyle = `hsl(${85 + R() * 25},${30 + R() * 15}%,${22 + R() * 14}%)`; g.lineWidth = 4.5; g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + 26, h / 2 + sg * l); g.stroke(); }
    }
    g.strokeStyle = '#6b6a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 10, h / 2); g.stroke();
  });
  return A;
}

export async function buildBayfront() {
  const A = await atlas(), K = new Front(ORIGIN);
  frontage(K, A);
  FOOTS.forEach((f, i) => foot(K, A, f, i));
  LINK_FRONTS.forEach((f, i) => link(K, f, i));
  TOWERS.forEach((T) => tower(K, T));
  south(K);
  pavilion(K);
  dropOff(K);
  skypark(K, A);
  return { mesh: K.D, textures: [{ name: 'bayfront-cards', img: A.pixels(), w: 2048, h: 2048, alpha: true }] };
}

// ---------------- podium frontage, carried over from the desktop build ----------------
const PLATE = (id) => (id === 5 ? 12 : id === 11 ? 5 : id === 4 ? 0 : id >= 12 ? [8, 7, 11, 10][id - 12] : [13, 10, 8, 1, 0, 12, 6, 14, 13, 9, 4, 5][id]);

function bayLight(q, x, y, z, n) {
  const expo = isExpo(q), art = q.low === LOW.art, lamp = temp(q.warm);
  const face = n[1] > 0.5 ? 1.15 : n[1] < -0.5 ? 0.5 : 0.55 + 0.65 * Math.max(n[2], 0) + 0.2 * n[0];
  let E = sc(AMB, 0.11 * face);
  const out = Math.max(z - q.gz, 0), toward = Math.abs(n[1]) > 0.5 ? 0.9 : 0.2 + 0.8 * Math.max(Math.abs(n[0]), -n[2]);
  const glev = art ? 0.8 : q.lev * 1.2;
  E = addc(E, art ? BLUE : lamp, 0.6 * Math.exp(-out / (expo ? 5 : 3.5)) * toward * (1 - smooth(q.ceil - 0.3, q.ceil + 2, y)) * glev);
  const px = Math.abs(x - q.p0) < Math.abs(x - q.p1) ? x - q.p0 : x - q.p1;
  const pier = Math.abs(px) < 0.85 && z > -1.7 && z < 0.6 && y < q.top + 0.2;
  if (q.canopy && y < CAN_Y + 0.35) E = addc(E, FIX, (n[1] > 0.5 ? 0.4 : n[1] < -0.5 ? 0.25 : 0.1 + 0.25 * Math.exp(-Math.max(CAN_Y - y, 0) / 2.5)) * (1 - smooth(-1.5, 1, z)));
  const h0 = expo ? LEDGE1 : U0, vary = 0.7 + 0.6 * hash(q.k);
  if (pier) E = addc(E, FIX, 0.1 + 0.9 * Math.exp(-Math.max(y - 0.9, 0) / 7));
  else if (q.up === UP.box && y > LEDGE0 - 0.1) E = addc(E, FIX, n[1] < -0.5 ? 0.5 : 0.3);
  else if (y > CAN_Y + 0.3 && y < q.top + 0.05) {
    const h = Math.max(y - h0, 0), solid = q.up === UP.solid || q.up === UP.poster || q.up === UP.art;
    if (n[1] > -0.5 && z < -1.6) E = addc(E, q.up === UP.art ? [0.55, 0.62, 1.4] : FIX, ((solid ? 0.45 : 0.25) * Math.exp(-h / 5) + 0.2 * Math.exp(-Math.max(q.top - y, 0) / 3.5) + 0.1) * vary);
    if (n[1] < -0.5) E = addc(E, FIX, 0.35 * vary);
  } else if (y >= q.top) E = addc(E, FIX, n[1] < -0.5 ? 0.3 : 0.12 + 0.3 * Math.exp(-(px * px) / 12) * Math.exp(-(y - q.top) / 2));
  if (q.up === UP.decks && !pier && y < q.top) E = addc(E, temp(0.3), 0.2);
  if (n[1] > 0.5 && y < 1) E = addc(E, FIX, 0.12);
  return E;
}

function frontage(K, A) {
  const b = new MeshBuilder(1, 'bayfront'), M = mats(1);
  HALLS.forEach((h, i) => rebuiltFrontage(b, M, h, i));
  rebuiltPlant(b, M); rebuiltBridge(b, M);
  const root = b.finish();
  const bl = Math.hypot(LINK_B[0] - LINK_A[0], LINK_B[1] - LINK_A[1]), bu = [(LINK_B[0] - LINK_A[0]) / bl, (LINK_B[1] - LINK_A[1]) / bl];
  for (const mesh of root.children) {
    if (!mesh.isMesh || !mesh.geometry.attributes.lmInfo) continue;
    const G = readKit(mesh.geometry);
    for (let t = 0; t < G.idx.length; t += 3) {
      const ids = [G.idx[t], G.idx[t + 1], G.idx[t + 2]], i0 = ids[0], S = G.surf(i0);
      const Ps = ids.map((i) => G.p(i)), N = G.N(i0), U = ids.map((i) => G.t(i));
      const col = [G.col[i0 * 4], G.col[i0 * 4 + 1], G.col[i0 * 4 + 2]];
      const emit = (m, day, glow, uv = U, a = [0, 0]) => K.D.tri(...ids.map((i, k) => K.vert({ m, c: day, g: typeof glow === 'function' ? glow(Ps[k], k) : glow, a, ao: 1 }, Ps[k], G.N(i), uv[k])));
      if (!isRebuilt(S)) continue;
      const p = S.spec.params, sub = Math.round(p[0]), gain = G.info[i0 * 3 + 1], tg = Math.round(G.info[i0 * 3 + 2]), q = RALL[tg % 64], aux = Math.floor(tg / 64);
      const base = tone(col);
      const L2 = (v) => (q ? [(v[0] - q.o[0]) * q.u[0] + (v[2] - q.o[1]) * q.u[1], (v[0] - q.o[0]) * q.n[0] + (v[2] - q.o[1]) * q.n[1]] : [0, 0]);
      const nb = q ? [N[0] * q.u[0] + N[2] * q.u[1], N[1], N[0] * q.n[0] + N[2] * q.n[1]] : N;
      const suv = Ps.map((v, k) => { if (!q) return U[k]; const [x, z] = L2(v); return Math.abs(nb[1]) > 0.5 ? [q.t0 + x, z] : [Math.abs(nb[2]) > 0.7 ? q.t0 + x : z, v[1]]; });
      const light = (v) => { const [x, z] = L2(v); return mulc(base, addc(q ? bayLight(q, x, v[1], z, nb) : addc(sc(AMB, 0.12), FIX, 0.3), FIX, p[6] ?? 0)); };
      const split = (m, day, glow, uv, a, step = 3) => subdivide(Ps, uv, step, (P3, U3) => K.D.tri(...P3.map((v, k) => K.vert({ m, c: day, g: glow(v), a, ao: 1 }, v, N, U3[k]))));
      if (sub === RB.clad) {
        const [cx, cy] = S.spec.cell ?? [0, 1], [x, z] = L2(Ps[0]);
        const pier = q && Math.abs(x - (Math.abs(x - q.p0) < Math.abs(x - q.p1) ? q.p0 : q.p1)) < 0.85 && z > -1.7 && z < 0.6;
        if (pier && Math.abs(nb[1]) < 0.5) {
          const left = Math.abs(x - q.p0) < Math.abs(x - q.p1), on = 0.6 + 0.7 * hash(left ? q.k : q.k + 1);
          emit(F.uplit, col, mulc(base, sc(FIX, 0.55 * on)), Ps.map((v) => { const [a, c] = L2(v); return [Math.abs(nb[2]) > 0.7 ? a - (left ? q.p0 : q.p1) : c + 0.55, v[1] - 0.9]; }), [7, 0.3]);
        } else if (cx > 0.01) split(code(F.panel, p[1] > 0 ? 1 : 0), col, light, suv, [cx, cy]);
        else emit(F.flat, col, light, suv);
      } else if (sub === RB.soffit) emit(F.soffit, col, light, suv, [q ? q.w / 4 : 3, 3]);
      else if (sub === RB.pave) split(code(F.panel, 1), col, light, suv, [1.2, 0.6], 4);
      else if (sub === RB.trim) emit(code(F.flat, 1), col, (v) => addc(light(v), [0.02, 0.02, 0.022]));
      else if (sub === RB.canopy) emit(F.lattice, [0.6, 0.6, 0.6], sc(FIX, 0.22), suv, [q ? q.w / 8 : 1.6, 1.2]);
      else if (sub === RB.tiles) emit(F.tiles, col, mulc(base, sc(FIX, 0.4)), suv.map(([u, v]) => [u, v - LEDGE1]));
      else if (sub === RB.louvre) emit(F.louvre, col, light, suv, [0.3, 0]);
      else if (sub === RB.pane) {
        const cu = Math.floor(U[0][0] / 128), cv = Math.floor(U[0][1] / 64), W = cu * 0.5, H = cv * 0.25;
        const uv = U.map(([u, v]) => [u - cu * 128 - 32, v - cv * 64 - 16]);
        const st = Math.floor(aux / 16) % 8, lamp = temp((Math.floor(aux / 128) % 8) / 7), seed = Math.floor(aux / 1024);
        const tint = lamp.map((v) => 1 + (v - 1) * 0.4);
        if (st === 6) { emit(roomCode(12, ROOM.upperOne, seed), grey(0.4), sc(tint, 0.6 * gain), uv, [W, H]); continue; }
        const id = PLATE(aux & 15);
        if (p[1] > 0.5) emit(roomCode(id, gain > 5 ? ROOM.upperOne : ROOM.upper, seed), grey(0.35), mulc(sc(tint, 1.3), hex(S.spec.color2 ?? 0xffffff)), uv, [W, H]);
        else emit(roomCode(id, H > 8 ? ROOM.hall : ROOM.lobby, seed), grey(0.5), sc(tint, (H > 8 ? 0.7 : 1.15) * Math.min(gain, 1.3)), uv, [W, H]);
      } else if (sub === RB.poster) {
        const c = [0, 1].map((k) => (U[0][k] + U[1][k] + U[2][k]) / 3), f = A.remap(c[0], 2048 - c[1]);
        if (f) emit(F.pic, grey(0.7), grey((p[1] > 0.5 ? 1.6 : 0.9) * gain), U.map(([u, v]) => f(u, 2048 - v)));
      } else if (sub === RB.artUp) {
        const sd = Math.floor(U[0][0] / 2 + 0.001);
        emit(F.artUp, grey(1), grey(0.8), U.map(([u, v]) => [u - sd * 2, v]), [sd % 997, p[1]]);
      } else if (sub === RB.artLow) emit(F.artLow, grey(1), grey(0.75));
      else if (sub === RB.bridgeGlass) emit(F.bridge, grey(0.3), sc(temp(0.37), 0.6));
      else if (sub === RB.bridge) {
        const lamp = temp(0.37), B = Ps.map((v) => { const x = v[0] - LINK_A[0], z = v[2] - LINK_A[1]; return [x * bu[0] + z * bu[1], -x * bu[1] + z * bu[0]]; });
        const y = (Ps[0][1] + Ps[1][1] + Ps[2][1]) / 3;
        if (p[1] > 0.5 && N[1] < -0.5) emit(code(F.soffit, 1), col, mulc(base, sc(lamp, 0.35)), B.map(([a, c]) => [a, c + 3.6]), [3, 3.6]);
        else if (y < LINK_Y - 2.4) emit(F.panel, col, (v, k) => mulc(base, sc(lamp, (0.3 + 0.6 * Math.exp(-Math.max(v[1], 0) / 6)) * (0.5 + 0.5 * Math.max(0, G.N(ids[k])[2] + 0.5)))), U, [2, 3]);
        else emit(F.panel, col, mulc(base, sc(lamp, N[1] < -0.5 ? 0.4 : 0.28)), Ps.map((v, k) => [B[k][0], v[1]]), [3, 1.1]);
      } else if (sub === RB.screen) {
        if (p[1] > 1.5) emit(F.louvre, sc(col, 0.4), sc(temp(0.3), 0.08), U, [0.4, 4.5]);
        else emit(F.mesh, col, sc(temp(0.4), 0.8));
      } else if (sub === RB.plant) {
        const [cx, cy] = S.spec.cell ?? [0, 1];
        const g = (v) => mulc(base.map((c) => Math.max(c, 0.1)), addc(sc(AMB, 0.12), FIX, (p[1] ?? 0) + (N[1] < -0.5 ? 0.2 : (0.2 + 0.5 * Math.exp(-Math.max(v[1], 0) / 7)) * (v[1] > 18 ? 0.6 : 1))));
        if (cx > 0.01) split(F.panel, col, g, U, [cx, cy], 5); else emit(code(F.flat, 1), col, g);
      }
    }
  }
  // Doors and planters the coarse build leaves out.
  for (const q of RALL) {
    if (q.up === UP.decks || q.low === LOW.art || q.low === LOW.none || q.low === LOW.entry) continue;
    const R = K.frame([q.o[0], 0, q.o[1]], [q.n[0], 0, q.n[1]]), ew = isExpo(q) ? Math.max(q.ew, 2.4) : q.ew;
    R.room(PLATE(q.plate), ROOM.doors, q.ex - ew, q.ex + ew, 0.36, 3.76, q.gz + 0.06, { g: grey(1.5), seed: q.k });
  }
}

function subdivide(P3, U3, step, out, depth = 0) {
  const d = (i, j) => Math.hypot(P3[i][0] - P3[j][0], P3[i][1] - P3[j][1], P3[i][2] - P3[j][2]);
  const e = [d(0, 1), d(1, 2), d(2, 0)], m = Math.max(...e);
  if (m < step * 1.4 || depth > 7) return out(P3, U3);
  const i = e.indexOf(m), j = (i + 1) % 3, k = (i + 2) % 3, mid = (A) => A[i].map((v, c) => (v + A[j][c]) / 2), pm = mid(P3), um = mid(U3);
  subdivide([P3[i], pm, P3[k]], [U3[i], um, U3[k]], step, out, depth + 1);
  subdivide([pm, P3[j], P3[k]], [um, U3[j], U3[k]], step, out, depth + 1);
}

// ---------------- tower feet ----------------
/** Right-handed frame over a desktop front; X maps its x. */
function on(K, Fr) {
  const R = K.frame(Fr.o, Fr.out), s = R.X[0] * Fr.ax[0] + R.X[2] * Fr.ax[2] > 0 ? 1 : -1;
  R.X1 = (x) => x * s; R.span = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
  return R;
}
const lobbyLight = (R, zg, top) => (p, n) => {
  const [, y, z] = R.loc(p), out = Math.max(z - zg, 0), face = n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.8 : 0.35 + 0.5 * (1 - Math.max(0, n[0] * R.N[0] + n[2] * R.N[2]));
  return addc(sc(AMB, n[1] < -0.5 ? 0.06 : 0.12), FIX, 0.55 * Math.exp(-out / 3.5) * face * (1 - smooth(top, top + 2, y)));
};
const WHITE = 0xd8d5ce;
const fascia = clad(0xcfcfcb, [3, 1.2]), plinth = clad(0x5c5a57, [1.2, 0.6]), dark = flat(0x303336), steel = flat(0xa8acae), bronze = flat(0x8a7658);
const soffit = { m: F.soffit, c: hex(0xc8c0b4), a: [2.6, 2.4], g: sc(FIX, 0.4) };
const pave = { m: code(F.panel, 1), c: hex(0x9a968e), a: [1.2, 0.6], step: 4 };
const pierM = (k = 0.5) => ({ m: F.uplit, c: hex(WHITE), a: [6, 0.3], g: mulc(tone(hex(WHITE)), sc(FIX, k)) });
const LOBBY = grey(1.5);

function pier(R, x, w, y1, z0, z1) {
  const M = pierM(), h = w / 2, zc = (z0 + z1) / 2;
  R.fz(M, x - h, x + h, 1, y1, z1, 1, [[-h, 0], [h, 0], [h, y1 - 1], [-h, y1 - 1]]);
  for (const s of [-1, 1]) R.fx(M, x + s * h, z0, z1, 1, y1, s, [[z0 - zc, 0], [z1 - zc, 0], [z1 - zc, y1 - 1], [z0 - zc, y1 - 1]]);
  R.box(plinth, x - h - 0.12, x + h + 0.12, -0.5, 1, z0, z1 + 0.12);
}
function canopy(R, c, half, y, z0, z1) {
  R.box(fascia, c - half, c + half, y, y + 0.9, z0, z1, 'k', soffit);
  R.fz(dark, c - half, c + half, y + 0.27, y + 0.34, z1 + 0.03);
  const col = { m: code(F.flat, 1), c: hex(0xc8c8c4), g: (p, n) => sc(FIX, 0.25 + 0.3 * Math.max(0, -(n[0] * R.N[0] + n[2] * R.N[2]))) };
  for (const s of [-1, 1]) R.cyl(col, c + s * (half - 1.2), z1 - 1, 0, y, 0.28, 10);
}
function walkway(R, a, c, z0, z1) {
  if (c - a < 3) return;
  R.box({ ...fascia, g: sc(GOLD, 0.25) }, a, c, 4.3, 4.65, z0, z1, 'k', { m: code(F.soffit, 1), c: hex(0xc8c0b4), a: [4, 3], g: sc(GOLD, 0.6) });
}
function entry(R, id, e0, e1, zg, zd, top, seed) {
  const side = { ...clad(WHITE, [1.5, 1.5]), g: sc(FIX, 0.35) };
  R.reveal(side, e0, e1, FLOOR, CANOPY.y, zg, zd, false);
  R.fy(pave, e0 - 0.5, e1 + 0.5, zd, 1.4, FLOOR); R.fz(plinth, e0 - 0.5, e1 + 0.5, -0.5, FLOOR, 1.4);
  R.room(id, ROOM.doors, e0, e1, FLOOR, CANOPY.y, zd, { g: grey(1.7), seed });
  R.box(fascia, e0, e1, CANOPY.y - 0.2, CANOPY.y + 0.9, zg - 0.2, zg + 0.2, 'ks');
  R.room(id, ROOM.lobby, e0, e1, FLOOR, top, zg, { clip: [e0, e1, CANOPY.y + 0.9, top], g: LOBBY, seed: seed + 1 });
}

function foot(K, A, f, i) {
  const R = on(K, f.F), half = f.half, X1 = R.X1, top = BASE_H - 0.9, zg = -GLASS_IN, door = X1(f.door);
  K.light = lobbyLight(R, zg, top);
  const ids = [[0, 4], [1, 7], [3, 5]][i];
  for (let k = 0; k < 8; k++) {
    const a = -half - 1 + ((2 * half + 2) * k) / 8, c = a + (2 * half + 2) / 8, za = f.apron(X1(a)), zc = f.apron(X1(c));
    R.q(pave, [[a, APRON, zg], [c, APRON, zg], [c, APRON, zc], [a, APRON, za]], [0, 1, 0], [[a, zg], [c, zg], [c, zc], [a, za]]);
    R.q(plinth, [[a, -1, za], [c, -1, zc], [c, APRON, zc], [a, APRON, za]], [0, 0, 1], [[a, -1], [c, -1], [c, APRON], [a, APRON]]);
  }
  R.box(fascia, -half - 0.2, half + 0.2, top, BASE_H + 0.25, zg - 1.5, 1.15, 'k', soffit);
  R.fz(dark, -half - 0.2, half + 0.2, top + 0.22, top + 0.3, 1.18);
  const piers = f.piers.map(X1).sort((a, b) => a - b);
  for (const x of piers) pier(R, x, 1.3, top, zg - 0.3, 0.55);
  for (let k = 0; k + 1 < piers.length; k++) {
    const a = piers[k] + 0.6, c = piers[k + 1] - 0.6, id = ids[k % 2];
    if (Math.abs((a + c) / 2 - door) < 1) { entry(R, ids[0], a, c, zg, -DOOR_IN, top, i * 5 + k); continue; }
    R.room(id, ROOM.lobby, a, c, FLOOR, top, zg, { g: LOBBY, seed: i * 5 + k });
    R.box(plinth, a, c, -0.5, FLOOR + 0.3, zg, zg + 0.3, 'ksb');
    const n = Math.max(1, Math.round((c - a) / 2));
    for (let m = 1; m < n; m += 2) R.post(bronze, a + ((c - a) * m) / n, 0.08, FLOOR + 0.3, top, zg, zg + 0.35);
  }
  canopy(R, door, CANOPY.half, CANOPY.y, zg, f.out);
  for (const [p, q] of [[-half + 0.2, f.door - CANOPY.half], [f.door + CANOPY.half, half - 0.2]]) {
    let reach = 1.6; for (let x = p; x <= q; x += 2) reach = Math.min(reach, f.apron(x) - 0.2);
    walkway(R, ...R.span(p, q), zg, Math.max(reach, 0.7));
  }
  for (const e of f.beds) {
    const [a, c] = R.span(e.x0, e.x1);
    R.box(clad(0x9a978f, [2, 1]), a, c, 0, BED_TOP, e.z0, e.z1, 'tb');
    R.box({ m: F.hedge, c: [0.07, 0.13, 0.035], g: [0.03, 0.035, 0.015] }, a + 0.2, c - 0.2, BED_TOP - 0.1, BED_TOP + 0.5, e.z0 + 0.2, e.z1 - 0.2, 'b');
    R.greenery(A, 'shrub', a + 0.1, c - 0.1, BED_TOP - 0.05, e.z1 - 0.15, 1.0, { g: [0.3, 0.28, 0.18] });
  }
}

function link(K, f, i) {
  const R = on(K, f.F), half = f.half, door = R.X1(f.door), zg = LINK_GLASS, base = i === 0 ? LINK_HALL + 0.6 : LINK_BASE, top = base - 0.6;
  K.light = lobbyLight(R, zg, top);
  const id = i ? 6 : 2, [h0, h1] = R.X1(1) > 0 ? LINKS[i] : [LINKS[i][1], LINKS[i][0]];
  R.box(fascia, -half, half, top, base + 0.4, -2, 0.8, 'ks', soffit);
  R.fy(pave, -half, half, zg, 8, APRON); R.fz(plinth, -half, half, -1, APRON, 8);
  const e0 = door - 5, e1 = door + 5;
  for (const [a, c] of [[-half, e0], [e1, half]]) {
    R.room(id, i ? ROOM.lobby : ROOM.hall, a, c, FLOOR, top, zg, { g: LOBBY, seed: 7 + i + (a > 0 ? 2 : 0) });
    R.box(plinth, a, c, -0.5, FLOOR + 0.3, zg, zg + 0.3, 'ksb');
    for (let x = a + 6; x < c - 2; x += 8) if (i || Math.abs(R.X1(x) - (JOINT.x0 + JOINT.x1) / 2) > 6) R.cyl({ ...flat(0xc8c8c4), g: sc(FIX, 0.3) }, x, 0.2, 0, top, 0.35, 8);
    if (i) walkway(R, a + 1, c - 1.5, zg, 1.8);
  }
  entry(R, id, e0, e1, zg, -3, top, 11 + i);
  canopy(R, door, 6.5, CANOPY.y, zg, 6);
  // Atrium glazing above.
  const y0 = base + 0.4, at = { m: F.atrium, c: grey(0.35), g: [0.8, 0.7, 0.58], a: [6, 0] };
  R.q(at, [[-half - 1, y0, 0], [half + 1, y0, 0], [half + 1, h1, 0], [-half - 1, h0, 0]], [0, 0, 1], [[0, y0], [2 * half, y0], [2 * half, h1], [0, h0]]);
  for (let k = 0; k <= 4; k++) { const x = -half + (2 * half * k) / 4; R.post({ ...steel, g: grey(0.12) }, x, 0.5, y0, h0 + ((h1 - h0) * k) / 4, 0, 0.6); }
  R.bar({ ...steel, g: grey(0.12) }, [-half, h0, 0.2], [half, h1, 0.2], 1.0);
}

function tower(K, T) {
  const W = east(T.s, -1), ys = [BASE_H, 15, 21, 28, 36, 45, 52, LOW_TOP];
  const core = [61 - ((T.core[1] + 1) / 12) * 61, 61 - (T.core[0] / 12) * 61];
  const cuts = [...new Set([0, ...core, 61])].sort((a, b) => a - b);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const inCore = cuts[c] >= core[0] - 0.01 && cuts[c + 1] <= core[1] + 0.01;
    const M = { m: code(F.hotel, T.id), c: grey(1), g: [1.5, 1.3, 1.05], a: [inCore ? 0.12 : 0.5, 0] };
    const n = Math.max(1, Math.round((cuts[c + 1] - cuts[c]) / 15));
    for (let j = 0; j + 1 < ys.length; j++) for (let k = 0; k < n; k++) {
      const u0 = cuts[c] + ((cuts[c + 1] - cuts[c]) * k) / n, u1 = cuts[c] + ((cuts[c + 1] - cuts[c]) * (k + 1)) / n, q = [[u0, ys[j]], [u1, ys[j]], [u1, ys[j + 1]], [u0, ys[j + 1]]];
      K.quad(M, q.map(([u, y]) => P(T.s - HALF + u, section(T, y)[0], y)), W, q);
    }
  }
  // Slab edges and fins on the floors seen from the street.
  const fin = { m: code(F.flat, 1), c: hex(0x6a7076), g: [0.05, 0.05, 0.06] };
  for (let y = 12; y <= 30; y += 3) {
    const d = section(T, y)[0];
    for (let k = 0; k < 3; k++) {
      const a = T.s - HALF + (k * 61) / 3, c = a + 61 / 3;
      K.quad(fin, [P(a, d - 0.25, y), P(c, d - 0.25, y), P(c, d - 0.25, y + 0.35), P(a, d - 0.25, y + 0.35)], W);
      K.quad(fin, [P(a, d, y), P(c, d, y), P(c, d - 0.25, y), P(a, d - 0.25, y)], [0, -1, 0]);
    }
  }
  for (let k = 1; k < 11; k++) {
    const s = T.s - HALF + (k * 61) / 11;
    for (let j = 0; j < 5; j++) {
      const a = ys[j], c = ys[j + 1], da = section(T, a)[0], dc = section(T, c)[0];
      K.quad(fin, [P(s, da, a), P(s, da - 1.0, a), P(s, dc - 1.0, c), P(s, dc, c)], north(s));
      K.quad(fin, [P(s - 0.1, da - 1, a), P(s + 0.1, da - 1, a), P(s + 0.1, dc - 1, c), P(s - 0.1, dc - 1, c)], W);
    }
  }
  // End walls and the atrium between the legs.
  const es = [-1, 6, 12, 20, 30, 40, 50, LOW_TOP];
  const wall = { m: F.panel, c: hex(WHITE), a: [3, 3], g: (p) => sc([0.9, 0.9, 1.05], 0.07 + 0.3 * Math.exp(-Math.max(p[1], 0) / 12)) };
  const atr = { m: F.atrium, c: grey(0.35), g: [0.8, 0.7, 0.58], a: [8, 0] };
  for (const side of [-1, 1]) {
    const out = north(T.s, side), sW = T.s + side * HALF, sE = sW + T.shift;
    for (let j = 0; j + 1 < es.length; j++) {
      const a = es[j], c = es[j + 1], A = section(T, a), C = section(T, c);
      const q = (M, s0, s1, i, k) => K.quad(M, [P(s0, A[i], a), P(s1, A[k], a), P(s1, C[k], c), P(s0, C[i], c)], out, [[A[i], a], [A[k], a], [C[k], c], [C[i], c]]);
      q(wall, sW, sW, 0, 1); q(wall, sE, sE, 2, 3);
      q(atr, sW - side, sE - side, 1, 2);
      const j2 = T.shift * side > 0 ? 1 : 2, sIn = j2 === 1 ? sE : sW, sOut = j2 === 1 ? sW : sE;
      K.quad(wall, [P(sOut, A[j2], a), P(sIn, A[j2], a), P(sIn, C[j2], c), P(sOut, C[j2], c)], east(T.s, j2 === 1 ? 1 : -1));
    }
    for (const j of [0, 2]) {
      const c = section(T, 0), s = T.s + side * HALF + (j ? T.shift : 0), R = K.frame(P(s, (c[j] + c[j + 1]) / 2, 0), out), h = (c[j + 1] - c[j]) / 2;
      R.box({ ...plinth, g: grey(0.06) }, -h - 0.2, h + 0.2, -1, 1.1, -0.5, 0.3);
    }
  }
  // East face below the baked shell.
  const E = east(T.s, 1), c0 = section(T, 0)[3], c1 = section(T, 12)[3], s0 = T.s + T.shift - HALF;
  K.quad({ m: code(F.hotel, 9 + T.id), c: grey(1), g: [1.4, 1.2, 1], a: [0.45, 0] }, [P(s0, c0, 0), P(s0 + 61, c0, 0), P(s0 + 61, c1, 12), P(s0, c1, 12)], E, [[0, 0], [61, 0], [61, 12], [0, 12]]);
}

function south(K) {
  const R = on(K, SOUTH.F), h = SOUTH.half, top = SOUTH.h - 0.6, zg = -1.5;
  K.light = lobbyLight(R, zg, top);
  R.box(fascia, -h - 0.5, h + 0.5, top, SOUTH.h + 0.5, -2.5, 1.2, 'k', soffit);
  R.room(0, ROOM.lobby, -h, -7, FLOOR, top, zg, { g: LOBBY }); R.room(3, ROOM.lobby, 7, h, FLOOR, top, zg, { g: LOBBY, seed: 3 });
  R.room(0, ROOM.doors, -6, 6, FLOOR, top, zg, { g: grey(1.7) });
  for (const x of [-6.5, 6.5, -h, h]) pier(R, x, 1.2, top, zg - 1, zg + 0.8);
  const [x0, x1] = R.span(PORTE.x0, PORTE.x1);
  R.fy(pave, x0, x1, -2, PORTE.z1, APRON);
  R.box(fascia, x0, x1, PORTE.y, PORTE.y + 1.4, PORTE.z0, PORTE.z1, '', { ...soffit, a: [4, 4] });
  for (const x of PORTE.cols) for (const z of PORTE.rows) R.cyl({ ...flat(0xc8c8c4), g: sc(FIX, 0.3) }, R.X1(x), z, 0, PORTE.y, 0.5, 10);
}

function pavilion(K) {
  const [x, z] = LOBBY_PAV, r = 5.5, n = 16, at = (i, y, rr = r) => [x + Math.cos((i / n) * 6.2832) * rr, y, z + Math.sin((i / n) * 6.2832) * rr];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * 6.2832, N = [Math.cos(a), 0, Math.sin(a)], g = Math.floor(i / 4), u0 = (i % 4) * 2.16;
    K.quad({ m: roomCode(1 + (g % 2) * 6, ROOM.lobby, g), c: grey(0.45), g: LOBBY, a: [8.64, 8.8] }, [at(i + 1, 0.6), at(i, 0.6), at(i, 9.4), at(i + 1, 9.4)], N, [[u0, 0], [u0 + 2.16, 0], [u0 + 2.16, 8.8], [u0, 8.8]]);
  }
  K.cyl({ ...fascia, g: sc(FIX, 0.3) }, x, z, 9.4, 10.2, 6.1, 16); K.disc({ ...fascia, g: grey(0.08) }, x, z, 10.2, 6.1, 16); K.disc(soffit, x, z, 9.4, 6.1, 16, -1);
  K.cyl({ ...plinth, g: grey(0.08) }, x, z, -1, 0.6, 5.7, 16); K.disc({ ...pave, g: grey(0.15) }, x, z, 0.6, 5.7, 16);
}

function dropOff(K) {
  const { s0, s1, d0, d1, y } = DROP, R = K.frame(P((s0 + s1) / 2, (d0 + d1) / 2, 0), east((s0 + s1) / 2, -1)), hx = (s1 - s0) / 2, hz = (d1 - d0) / 2;
  const truss = { m: F.lattice, c: hex(0xd0d0cc), g: sc(FIX, 0.3), a: [1.6, 0.8] };
  R.box({ ...fascia, g: sc(FIX, 0.3) }, -hx, hx, y + 1.6, y + 2.1, -hz, hz, '', soffit);
  R.fz(truss, -hx, hx, y, y + 1.6, hz - 0.3); R.fz(truss, -hx, hx, y, y + 1.6, -hz + 0.3); R.fx(truss, -hx + 0.3, -hz, hz, y, y + 1.6); R.fx(truss, hx - 0.3, -hz, hz, y, y + 1.6);
  for (const [s, d] of DROP_COLS) { const p = P(s, d, 0); K.cyl({ ...flat(0xd0d0cc), g: sc(FIX, 0.3) }, p[0], p[2], -1, y + 1, 0.45, 8); }
  const t3 = TOWERS[2], c = section(t3, 0), Q = K.frame(P(t3.s + HALF + 4, (c[0] + c[1]) / 2, 0), north(t3.s));
  Q.box({ ...fascia, g: grey(0.15) }, -8, 8, 14, 15.6, -5, 5, '', soffit);
}

// ---------------- SkyPark ----------------
function skypark(K, A) {
  K.light = (_p, n) => sc(FIX, n[1] > 0.5 ? 0.12 : 0.1);
  const Y = DECK, fn = (v) => (typeof v === 'function' ? v : () => v);
  const wood = { m: F.louvre, c: hex(0x9a7650), a: [0.25, 0] }, white = clad(0xdcdad4, [2.4, 1.2]), stone = clad(0xb8b2a6, [1.5, 0.75]);
  const water = { m: F.flat, c: [0.03, 0.24, 0.36], g: [0.05, 0.3, 0.5] }, hedge = { m: F.hedge, c: [0.08, 0.16, 0.04], g: [0.02, 0.03, 0.012] };
  const frame = flat(0x3a3c3e), R0 = rnd(11);
  /** Block following the arc between s0 and s1. */
  const blk = (M, s0, s1, d0, d1, y0, y1, o = {}) => {
    d0 = fn(d0); d1 = fn(d1);
    const n = Math.max(1, Math.ceil((s1 - s0) / (o.step ?? 8)));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, m = (a + c) / 2;
      if (!o.noTop) K.quad(o.top ?? M, [P(a, d0(a), Y + y1), P(c, d0(c), Y + y1), P(c, d1(c), Y + y1), P(a, d1(a), Y + y1)], [0, 1, 0], [[a, d0(a)], [c, d0(c)], [c, d1(c)], [a, d1(a)]]);
      if (o.under) K.quad(o.under, [P(a, d0(a), Y + y0), P(c, d0(c), Y + y0), P(c, d1(c), Y + y0), P(a, d1(a), Y + y0)], [0, -1, 0]);
      if (y1 - y0 < 0.05) continue;
      for (const [d, sg] of [[d0, -1], [d1, 1]]) {
        if (o.glass === sg) {
          const W = c - a, H = y1 - y0, G = { m: roomCode([7, 8, 11, 1][Math.abs(Math.round(a)) % 4], ROOM.shop, i), c: grey(0.6), g: grey(1.3), a: [W, H] };
          const [p, q] = sg > 0 ? [a, c] : [c, a];
          K.quad(G, [P(p, d(p), Y + y0), P(q, d(q), Y + y0), P(q, d(q), Y + y1), P(p, d(p), Y + y1)], east(m, sg), [[0, 0], [W, 0], [W, H], [0, H]]);
        } else K.quad(M, [P(a, d(a), Y + y0), P(c, d(c), Y + y0), P(c, d(c), Y + y1), P(a, d(a), Y + y1)], east(m, sg), [[a, y0], [c, y0], [c, y1], [a, y1]]);
      }
    }
    if (y1 - y0 >= 0.05) for (const [s, sg] of [[s0, -1], [s1, 1]]) K.quad(M, [P(s, d0(s), Y + y0), P(s, d1(s), Y + y0), P(s, d1(s), Y + y1), P(s, d0(s), Y + y1)], north(s, sg));
  };
  const shrubs = (s0, s1, d, y, h, sg) => {
    const n = Math.max(1, Math.round((s1 - s0) / (h * 4)));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, r = A.leaf('shrub');
      K.quad({ m: F.leaf, c: [0.8, 0.85, 0.75], g: [0.15, 0.15, 0.1] }, [P(a, d(a), Y + y), P(c, d(c), Y + y), P(c, d(c), Y + y + h), P(a, d(a), Y + y + h)], east(a, sg), [A.uv(r, 0, 0), A.uv(r, 1, 0), A.uv(r, 1, 1), A.uv(r, 0, 1)]);
    }
  };
  const lounger = (s, d, y) => {
    const R = K.frame(P(s, d, 0), east(s, -1)), c = flat(R0() < L.pale ? 0xe8e2d4 : 0x8a8070);
    R.box(wood, -0.4, 0.4, Y + y, Y + y + 0.25, -1, 1, 'b'); R.box(c, -0.36, 0.36, Y + y + 0.25, Y + y + 0.35, -0.4, 0.95, 'b');
    R.q(c, [[-0.36, Y + y + 0.35, -0.4], [0.36, Y + y + 0.35, -0.4], [0.36, Y + y + 0.9, -0.95], [-0.36, Y + y + 0.9, -0.95]], [0, 0.7, 0.7], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  };
  // Pool.
  for (const B of BASINS) {
    blk(water, B.s0, B.s1, POOL_OUT, (s) => Math.max(L.poolIn, WALK(s) - 1), 0, L.water);
    blk(stone, B.s0, B.s1, POOL_OUT - 0.3, POOL_OUT, 0, L.water + 0.03);
    blk(stone, B.s1, B.s1 + 1.2, POOL_OUT, WALK, 0, DECK_UP);
    for (const p of B.pieces) {
      blk(stone, p.s0, p.s1, p.d, WALK, 0, DECK_UP, { top: wood });
      if (p.kind === 'finger') for (let s = p.s0 + 1; s < p.s1 - 0.8; s += 1.5) if (!kept(s, 1)) lounger(s, p.d + 1.6, DECK_UP);
    }
  }
  for (const [a, c] of PERGOLAS) {
    blk(white, a, c, (s) => PERG_IN(s) - PERG_D, PERG_IN, DECK_UP + 2.7, DECK_UP + 2.95, { under: wood, step: 6 });
    for (let s = a + 0.2; s <= c; s += (c - a - 0.4) / Math.max(1, Math.round((c - a) / 4))) { const p = P(s, PERG_IN(s) - 0.15, 0); K.cyl(white, p[0], p[2], Y + DECK_UP, Y + DECK_UP + 2.7, 0.12, 6); }
  }
  // Pavilions.
  const hall = (s0, s1, d0, d1, sg, h) => {
    blk(wood, s0, s1, d0, d1, 0, h, { glass: sg, noTop: true, step: 7 });
    blk(white, s0 - 0.5, s1 + 0.5, (s) => d0(s) - 1, (s) => d1(s) + 1, h, h + 0.5, { under: wood, step: 7 });
    const n = Math.ceil((s1 - s0) / 7), d = sg > 0 ? d1 : d0;
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, p = P(s, d(s) + sg * 0.1, 0); K.cyl(frame, p[0], p[2], Y, Y + h, 0.15, 4); }
  };
  const back = (s) => edgeE(s) - 2;
  hall(L.hall[0], L.hall[1], eastOf(L.hallBack), back, -1, L.hallH);
  hall(SOUTH_HALL[0], SOUTH_HALL[1], eastOf(2.6), back, -1, 4);
  hall(SW_HALL[0], SW_HALL[1], (s) => edgeW(s) + 1.6, west(2.4), 1, 4);
  for (const c of CORES) {
    blk(white, c.s - 9, c.s + 9, c.d - 3.7, c.d + 3.7, 0, L.coreH);
    blk({ m: F.louvre, c: hex(0x55585c), a: [0.3, 1.5] }, c.s - 7, c.s + 7, c.d - 3.8, c.d + 3.8, 5, 10, { noTop: true });
    blk(white, c.s - 6, c.s + 6, c.d - 3.8, c.d + 3.8, 0, 3.4, { glass: 1, noTop: true, step: 6 });
  }
  // Planting.
  for (const G of GROVES) {
    blk(stone, G.s0, G.s1, G.d0, G.d1, 0, G.y, { top: hedge });
    const e = G.side > 0 ? (s) => G.d0(s) + 0.3 : (s) => G.d1(s) - 0.3;
    shrubs(G.s0, G.s1, e, G.y, 1.1, -G.side);
    shrubs(G.s0, G.s1, (s) => (G.d0(s) + G.d1(s)) / 2, G.y, 1.8, -G.side);
  }
  for (const H of HEDGES) { blk(stone, H.s0, H.s1, H.d0, H.d1, 0, H.y, { top: hedge }); shrubs(H.s0, H.s1, (s) => (H.d0(s) + H.d1(s)) / 2, H.y, 0.8, -1); }
  for (const q of PLANTERS) { const p = P(q.s, q.d, 0); K.cyl(stone, p[0], p[2], Y + q.y, Y + q.y + 0.5, q.r, 8); K.disc(hedge, p[0], p[2], Y + q.y + 0.5, q.r, 8); }
  const bark = flat(0x7a7064), frond = { m: F.leaf, c: [0.55, 0.55, 0.6], g: [0.2, 0.2, 0.14] };
  for (const q of PLANTS) {
    if (q.h < 3.5 || (q.h > 5 && !/palm/.test(q.species) && R0() < 0.6)) continue;
    const p = P(q.s, q.d, Y + q.y), top = p[1] + q.h, r = (q.c ?? 5) * 0.55;
    K.cyl(bark, p[0], p[2], p[1], top, 0.22, 5, 0.15);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + q.s, dx = Math.cos(a), dz = Math.sin(a), lift = i % 3 === 0 ? 1.2 : i % 3 === 1 ? 0.5 : -0.2, w = r * 0.22;
      const at = (t, o) => [p[0] + dx * r * t - dz * o, top + lift * t * 2 + Math.sin(t * 3) * 0.8 - t * t * 1.6, p[2] + dz * r * t + dx * o];
      for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) K.quad(frond, [at(t0, -w), at(t1, -w), at(t1, w), at(t0, w)], [0, 1, 0], [A.uv('frond', t0, 0), A.uv('frond', t1, 0), A.uv('frond', t1, 1), A.uv('frond', t0, 1)]);
    }
  }
  for (const q of PARASOLS) {
    const p = P(q.s, q.d, Y), c = flat(q.cream ? 0xe6dcc4 : 0xa8281e);
    K.cyl(frame, p[0], p[2], Y, Y + 2.4, 0.05, 4); K.cyl(c, p[0], p[2], Y + 2.2, Y + 2.9, q.r, 8, 0.05);
    K.cyl(white, p[0], p[2], Y + 0.7, Y + 0.76, 0.6, 8); K.disc(white, p[0], p[2], Y + 0.76, 0.6, 8);
  }
}
