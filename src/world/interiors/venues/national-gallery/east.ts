import type { Batch, V3 } from '../../kit/batch';
import { glass, well } from './atrium';
import { card, type Ctx, L_, lit, M, text } from './ctx';
import { cap, face, mould, P, pane, rbox, S, slab, solid, wall } from './geo';
import * as L from './layout';
import type { Box2 } from './layout';
import { armchair, barrier, bench, bin, exitSign, liftDoors, painting, sculpture, vent } from './props';
import { neck, shell, type Side } from './rooms';

const { F0, F1, F2, FB, CT, CT_OUT, WELL, SPINE, GAL } = L;
const CW = S(0xd6d2ca, 0.8, P.plaster), FLOORW = S(0x946446, 0.38, P.plank), STOREYS = [F0, 4.75, F1, F2, L.CT_ROOF];

function spine(c: Ctx) {
  const k = c.east, b = k.a, H = L.SPINE_H, cz = (SPINE.z0 + SPINE.z1) / 2, hw = (SPINE.z1 - SPINE.z0) / 2;
  shell(k, SPINE, FB, H, M.oak, M.white, S(0xc8c4bc, 0.85, P.down), { w: [cz, hw, H], e: [cz, hw, H] }, (s, len) => {
    if (s === 'w' || s === 'e') return;
    b.use(M.veneer); wall(b, -len / 2, len / 2, 0, H, [], 0.01);
    if (s === 'n') {
      const u = L.LIFTS[0].x - (SPINE.x0 + SPINE.x1) / 2;
      b.push(0, 0, 0.01); liftDoors(c, b, u - 1.6); liftDoors(c, b, u + 1.6); b.pop();
      text(c, c.sign, '→ SINGAPORE COURTYARD', -3, 1.7, 0.03, 0.24, 0x2c2420);
      text(c, c.sign, '← PADANG ATRIUM', -3, 1.35, 0.03, 0.24, 0x2c2420);
    } else {
      for (let i = 0; i < 3; i++) L_(c.sign, lit(1, 0.8, 1), () => card(c.sign, c.art.poster(i), -5 + i * 5, 0.9, 0.03, 1.5, 2.1, 0.3));
    }
  });
  for (let x = SPINE.x0 + 3; x < SPINE.x1; x += 4) c.pool(x, FB, cz, 3, 0.8);
  c.spot(-2, FB, SPINE.z1 - 1.6, 0, 1, 'look'); c.spot(4.5, FB, SPINE.z0 + 1.5, 0, -1, 'stand');
}

/** One side of the courtyard: piers, four storeys of galleries and slotted balustrades. */
function* courtSide(c: Ctx, x: number, z: number, rot: number, len: number, n: number, west: boolean) {
  const k = c.east, b = k.a, p = len / n, co = Math.cos(rot), si = Math.sin(rot);
  const W = (u: number, v: number): [number, number] => [x + u * co + v * si, z - u * si + v * co];
  k.at(x, 0, z, rot, () => {
    for (let i = 0; i <= n; i++) {
      const u = -len / 2 + i * p;
      const hi = west && i > 0 && i < n ? F1 - 0.6 : L.CT_ROOF;
      b.use(CW); rbox(b, u - 0.4, F0, -0.6, u + 0.4, hi, 0.25, 0.03);
      b.box(u - 0.15, F0, 0.25, u + 0.15, hi, 0.32, 'zyY');
      const [px, pz] = W(u, -0.2); c.col.post(px, pz, 0.45, F0);
    }
  });
  for (let s = 0; s < 4; s++) {
    const y = STOREYS[s], top = STOREYS[s + 1], lobbyHere = west && s >= 2;
    k.at(x, y, z, rot, () => {
      const h = top - y;
      if (!lobbyHere) {
        b.use(CW); b.floor(-len / 2 - (n === 4 ? 0 : GAL), -GAL, len / 2 + (n === 4 ? 0 : GAL), 0, h - 0.5, 100, true);
        if (s > 0) { b.use(FLOORW); b.floor(-len / 2, -GAL, len / 2, 0, 0, 100); }
        b.use(S(0x8a7460, 0.85, P.plaster));
        const holes = s === 0 && n > 4 ? [(() => { const D = rot === 0 ? L.D_G2 : L.D_G1, u = (D.x - x) * co; return [u - D.half, 0, u + D.half, D.h]; })()] : [];
        wall(b, -len / 2 - (n > 4 ? GAL : 0), len / 2 + (n > 4 ? GAL : 0), 0, h, holes, -GAL);
        b.use(M.lampS); b.box(-len / 2, h - 0.56, -1.6, len / 2, h - 0.5, -1.5, 'Y');
        for (let i = 0; i < n; i++) {
          const u = -len / 2 + (i + 0.5) * p;
          if (holes.some((q) => Math.abs(u - (q[0] + q[2]) / 2) < 3)) continue;
          if (s > 0 && (i + s) % 3 === 0) painting(c, b, i * 3 + s * 7, u, 1.8, 1.6, { z: -GAL, glow: 0.8, spot: false, bare: true });
          else if ((i + s) % 2) { b.use(S(0x6a5c50, 0.6, P.grain)); pane(b, u - 1.2, 0, u + 1.2, 2.8, -GAL + 0.02); }
        }
      }
      // spandrel and balustrade
      if (s > 0) {
        b.use(CW);
        if (!lobbyHere) {
          mould(b, -len / 2, len / 2, [[0.12, -1.3], [0.12, -1.0], [0.05, -0.95], [0.05, -0.4], [0.15, -0.3], [0.15, 0.15], [-0.3, 0.15]], 0, false);
          face(b, [-len / 2, -1.3, 0.12], [len / 2, -1.3, 0.12], [len / 2, -1.3, -0.4], [-len / 2, -1.3, -0.4], [0, -1, 0]);
          face(b, [-len / 2, -1.3, -0.4], [len / 2, -1.3, -0.4], [len / 2, -0.5, -0.4], [-len / 2, -0.5, -0.4], [0, 0, -1]);
          balustrade(b, -len / 2, len / 2, c.hi);
        }
      }
    });
    if (s === 0) for (let i = 0; i < n; i++) { const [px, pz] = W(-len / 2 + (i + 0.5) * p, -1.5); c.pool(px, F0, pz, 2.5, 0.6); }
    yield;
  }
  k.at(x, L.CT_ROOF, z, rot, () => { b.use(CW); mould(b, -len / 2, len / 2, [[0.2, -1.0], [0.5, -0.7], [0.5, -0.3], [1.0, 0], [1.0, 0.1]], 0, false); });
}
function balustrade(b: Batch, x0: number, x1: number, hi: boolean) {
  b.use(CW); b.box(x0, 0.95, -0.25, x1, 1.08, 0.05); b.box(x0, 0, -0.22, x1, 0.2, 0.02, 'y');
  const st = hi ? 0.2 : 0.4;
  for (let u = x0 + 0.1; u < x1; u += st) b.box(u - 0.045, 0.2, -0.18, u + 0.045, 0.95, -0.02, 'yY');
}

function* courtyard(c: Ctx) {
  const k = c.east, b = k.a, d = k.d, cx = (CT.x0 + CT.x1) / 2, cz = (CT.z0 + CT.z1) / 2, W = CT.x1 - CT.x0, D = CT.z1 - CT.z0;
  b.use(S(0xb08e6c, 0.5, P.tile)); cap(b, L.ringOf(CT_OUT), F0, true, [L.ringOf(WELL)]);
  // stair well lined in pale timber
  well(c, k, L.CST, L.ESCS.slice(2), M.veneer, WELL.z0);
  b.use(M.veneer);
  for (const [z, s] of [[WELL.z0, 1], [WELL.z1, -1]]) {
    const z1 = z + (s > 0 ? -0.5 : 0.5);
    solid(b, L.box(WELL.x0 - 0.5, WELL.x1, Math.min(z, z1), Math.max(z, z1)), FB, F0 + 1.05, 'y');
    b.use(M.dark); b.box(WELL.x0 - 0.51, F0 + 0.7, Math.min(z, z1) - 0.01, WELL.x1 + 0.01, F0 + 0.85, Math.max(z, z1) + 0.01, 'yY'); b.use(M.veneer);
  }
  solid(b, L.box(WELL.x0 - 0.5, WELL.x0, WELL.z0, WELL.z1), FB + L.SPINE_H, F0 + 1.05);
  k.at(WELL.x0 + 2.2, FB, WELL.z1 - 0.01, Math.PI, () => { text(c, c.sign, 'SINGAPORE COURTYARD', 0, 3.2, 0.01, 0.24, 0x2c2420, { max: 3.4 }); text(c, c.sign, 'DBS SINGAPORE GALLERY', 0, 2.85, 0.01, 0.18, 0x2c2420, { max: 3.4 }); });
  d.at(WELL.x0 - 3, FB, WELL.z1 - 0.3, 0, () => bin(d));
  yield;
  yield* courtSide(c, cx, CT.z0, 0, W, 7, false);
  yield* courtSide(c, cx, CT.z1, Math.PI, W, 7, false);
  yield* courtSide(c, CT.x0, cz, Math.PI / 2, D, 4, true);
  yield* courtSide(c, CT.x1, cz, -Math.PI / 2, D, 4, false);
  // skylight with its service gantry
  const R = L.CT_ROOF;
  b.use(S(0x9cb8d8, 0.2, P.day)); slab(b, CT, R + 0.1, true);
  b.use(S(0x9aa4aa, 0.5, P.metal, 0.5));
  for (let x = CT.x0 + 1.6; x < CT.x1; x += 1.6) b.box(x - 0.05, R - 0.3, CT.z0, x + 0.05, R + 0.1, CT.z1, 'YzZ');
  for (let z = CT.z0 + 2; z < CT.z1; z += 2) b.box(CT.x0, R - 0.5, z - 0.07, CT.x1, R + 0.1, z + 0.07, 'YxX');
  b.use(S(0x7a7470, 0.6, P.vent)); b.box(CT.x0, R - 1.0, cz - 0.8, CT.x1, R - 0.9, cz + 0.8);
  for (const [D_, z, rot, s] of [[L.D_G1, CT_OUT.z1, Math.PI, 'DBS SINGAPORE GALLERY 1'], [L.D_G2, CT_OUT.z0, 0, 'DBS SINGAPORE GALLERY 2']] as const)
    k.at(D_.x, F0, z, rot, () => { text(c, c.sign, s, 0, 3.45, 0.02, 0.3, 0xf0e8d8, { e: 0.5 }); });
  for (const [x, z, r] of [[31, -10.5, 0], [25, 0.2, Math.PI]]) { d.at(x, F0, z, r, () => bench(d, 2.6)); c.col.rect(x, z, 1.3, 0.25, r, F0, 1); c.spot(x + 0.5, F0, z, 0, Math.cos(r), 'sit', { seat: 0.45 }); }
  d.at(33.5, F0, -5, 0, () => sculpture(d, 0, 1.5)); c.col.post(33.5, -5, 0.7, F0); c.pool(33.5, F0, -5, 2.5, 0.8);
  c.spot(31.8, F0, -4, 1, -0.5, 'look'); c.spot(25, F0, -8, 1, 0, 'talk'); c.spot(26, F0, -8, -1, 0, 'talk'); c.spot(26.5, F0, -2.5, -1, 0, 'photo');
  c.spot(14, F0, CT_OUT.z1 - 1, 0, -1, 'look');
  // hanging banner
  const l = c.art.banner(1);
  for (const s of [1, -1]) c.sign.at(18, 6, CT.z0 + 0.5 + s * 0.01, s > 0 ? 0 : Math.PI, () => card(c.sign, l, 0, 0, 0, 1.1, 6));
}

function upper(c: Ctx, y: number, D: { z: number; half: number; h: number }) {
  const k = c.east, b = k.a, U = L.U3, B = L.BAL3, H = L.U_H;
  shell(k, U, y, H, FLOORW, M.white, S(0xc8c4bc, 0.85, P.down), { w: [D.z, D.half, D.h], e: [(U.z0 + U.z1) / 2, (U.z1 - U.z0) / 2, H] }, (s, _len, gap, hw) => {
    if (s === 's') {
      const u = -(-3 - (U.x0 + U.x1) / 2);
      b.use(M.veneer); pane(b, u - 3, 0, u + 3, H, 0.005);
      b.push(0, 0, 0.005); liftDoors(c, b, u - 1.6); liftDoors(c, b, u + 1.6); b.pop();
      text(c, c.sign, y > 10 ? 'LEVEL 4' : 'LEVEL 3', u + 4.5, 1.7, 0.02, 0.3);
      text(c, c.sign, y > 10 ? 'UPPER LINK BRIDGE →' : 'SUPREME COURT WING →', u + 4.5, 1.35, 0.02, 0.18, 0x2c2420, { max: 2.6 });
      vent(b, u - 4.4, H - 0.6, 1.2, 0.25, 0.01);
    }
    if (s === 's' || s === 'n') { b.use(M.dark); b.box(-_len / 2, 0, 0, _len / 2, 0.08, 0.015, 'zy'); }
    if (s === 'n') { painting(c, b, y > 10 ? 5 : 8, -2.5, 1.7, 1.8, { gilt: true }); painting(c, b, y > 10 ? 10 : 13, 2.5, 1.7, 1.8, { gilt: true }); }
    if (s === 'w' && gap !== null) exitSign(c, b, gap + hw + 0.6, 2.6);
  });
  b.use(FLOORW); slab(b, B, y);
  b.use(CW); solid(b, B, y - 0.6, y - 0.005, 'Y');
  // close the gaps beside the lobby opening
  for (const [z0, z1] of [[CT.z0, U.z0], [U.z1, CT.z1]]) face(b, [CT.x0, y, z0], [CT.x0, y, z1], [CT.x0, y + 5.2, z1], [CT.x0, y + 5.2, z0], [1, 0, 0]);
  face(b, [CT.x0, y + H, U.z0], [CT.x0, y + H, U.z1], [CT.x0, y + 5.2, U.z1], [CT.x0, y + 5.2, U.z0], [1, 0, 0]);
  b.at(B.x1, y, (B.z0 + B.z1) / 2, Math.PI / 2, () => balustrade(b, -(B.z1 - B.z0) / 2, (B.z1 - B.z0) / 2, c.hi));
  k.d.at(-1, y, U.z0 + 0.6, 0, () => bench(k.d, 2.4)); c.col.rect(-1, U.z0 + 0.6, 1.2, 0.25, 0, y, 1);
  for (const x of [-5, 0]) c.pool(x, y, -5.5, 3.5, 0.8);
  c.spot(B.x1 - 0.6, y, -7, 1, 0, 'look'); c.spot(B.x1 - 0.6, y, -1, 1, 0.2, 'photo');
}

function* gallery(c: Ctx, B: Box2, H: number, D: { x: number; half: number; h: number }, side: Side, dark: boolean) {
  const k = c.east, b = k.a, d = k.d, y = F0, r = c.r;
  const wl = dark ? S(0x46505a, 0.85, P.plaster) : S(0xd0ccc4, 0.85, P.plaster), accent = dark ? S(0x2e3c4c, 0.85, P.plaster) : S(0xc8c2b8, 0.85, P.plaster);
  let n = dark ? 24 : 0;
  const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  const hang = (u: number, w: number) => {
    const v = n++, kind = v % 6, w_ = [24, 26, 28, 30, 12, 32, 0, 2, 34, 4, 6, 14][v % 12] + (dark ? 1 : 0), g = dark ? 0.9 : 0.9;
    if (kind === 3) { for (let a = 0; a < 3; a++) for (let e = 0; e < 2; e++) painting(c, b, v + a * 2 + e * 6, u + (a - 1) * 0.95, 1.35 + e * 0.75, 0.62, { glow: 0.35, bare: a + e > 0 }); }
    else if (kind === 1) { painting(c, b, v * 2 + 1, u - 0.7, 1.65, 1.5, { glow: g, gilt: true }); painting(c, b, v * 2 + 3, u + 0.8, 1.65, 1.2, { glow: g }); }
    else painting(c, b, w_, u, 1.7, Math.min(w - 1.2, kind === 0 ? 2.6 : r.range(1.3, 2.0)), { gilt: kind !== 4, glow: g });
  };
  shell(k, B, y, H, FLOORW, wl, S(dark ? 0x9a9894 : 0xcac6c0, 0.9, P.plaster), { [side]: [D.x, D.half, D.h] }, (s, len, gap, hw) => {
    const cnt = Math.floor(len / 4), p = len / cnt;
    for (let i = 0; i < cnt; i++) {
      const u = -len / 2 + (i + 0.5) * p;
      if (gap !== null && Math.abs(u - gap) < hw + 1.8) continue;
      if (gap !== null && Math.abs(u - gap) < hw + 6 && !dark) { L_(c.sign, lit(1, 0.5, 1), () => card(c.sign, c.art.intro('Tides & Terraces'), u, 1.3, 0.02, 1.1)); continue; }
      if (s === 'w') { b.use(accent); pane(b, u - p / 2, 0, u + p / 2, H, 0.005); }
      hang(u, p);
    }
    b.use(M.dark); if (gap === null) b.box(-len / 2, 0, 0, len / 2, 0.06, 0.012, 'zy'); else exitSign(c, b, gap, D.h + 0.2);
    vent(b, len / 2 - 1.2, H - 0.6, 1.2, 0.25, 0.01);
  });
  yield;
  // ceiling beams, ducts and track lights
  for (let x = B.x0 + 4; x < B.x1 - 1; x += 4) { b.use(S(0xb8b4ac, 0.9, P.plaster)); b.box(x - 0.2, y + H - 0.35, B.z0, x + 0.2, y + H, B.z1, 'YzZ'); }
  b.use(S(0x8a8680, 0.6, P.vent)); b.floor(B.x0 + 1, cz - 0.15, B.x1 - 1, cz + 0.15, y + H - 0.36, 100, true);
  const track = (x0: number, z0: number, x1: number, z1: number, ox: number, oz: number) => {
    b.use(M.frame); b.beam([x0, y + H - 0.4, z0], [x1, y + H - 0.4, z1], 0.04, 0.05);
    const m = Math.floor(Math.hypot(x1 - x0, z1 - z0) / 1.3);
    for (let i = 0; i <= m; i++) {
      const x = x0 + ((x1 - x0) * i) / m, z = z0 + ((z1 - z0) * i) / m, ty = y + H - 0.45;
      b.use(M.frame); b.tube([x, ty, z], [x + ox * 0.12, ty - 0.18, z + oz * 0.12], 0.045, 8);
      b.use(M.lamp); b.ball(x + ox * 0.125, ty - 0.19, z + oz * 0.125, 0.04, 1, 6);
      if (i % 3 === 0) c.pool(x + ox * 0.5, y, z + oz * 0.5, 1.4, 0.6);
    }
  };
  track(B.x0 + 1.5, B.z0 + 1.5, B.x1 - 1.5, B.z0 + 1.5, 0, -1); track(B.x0 + 1.5, B.z1 - 1.5, B.x1 - 1.5, B.z1 - 1.5, 0, 1);
  track(B.x0 + 1.5, B.z0 + 2.5, B.x0 + 1.5, B.z1 - 2.5, -1, 0); track(B.x1 - 1.5, B.z0 + 2.5, B.x1 - 1.5, B.z1 - 2.5, 1, 0);
  yield;
  // freestanding partitions
  for (const [px, len] of [[B.x0 + 6.5, 4.4], [B.x0 + 15.5, 4.4]]) {
    n = Math.ceil(n / 6) * 6;
    b.use(accent); rbox(b, px - 0.15, y, cz - len / 2, px + 0.15, y + 3.2, cz + len / 2, 0.015);
    c.col.block(px - 0.15, cz - len / 2, px + 0.15, cz + len / 2, y, 3);
    for (const s of [-1, 1]) { k.at(px + s * 0.15, y, cz, (s * Math.PI) / 2, () => hang(0, len)); track(px + s * 1.6, cz - 1.5, px + s * 1.6, cz + 1.5, -s, 0); }
    c.spot(px - 2.2, y, cz + 0.6, 1, 0, 'look');
  }
  // long low bench as in the DBS galleries
  const bx = B.x0 + 11;
  b.use(M.wood); rbox(b, bx - 0.2, y, cz - 1.5, bx + 0.2, y + 0.42, cz + 1.5, 0.02); c.col.block(bx - 0.2, cz - 1.5, bx + 0.2, cz + 1.5, y, 1);
  c.spot(bx, y, cz - 0.6, -1, 0, 'sit', { seat: 0.42 });
  const sx = dark ? B.x1 - 3.6 : B.x0 + 3.3, sz = side === 'n' ? B.z1 - 3.5 : B.z0 + 3.5;
  d.at(sx, y, sz, 0, () => { sculpture(d, dark ? 1 : 0, 1.05); barrier(d); }); c.col.block(sx - 0.9, sz - 0.9, sx + 0.9, sz + 0.9, y, 1.5); c.pool(sx, y, sz, 1.6, 0.9);
  c.spot(sx + (dark ? -1.6 : 1.6), y, sz + 0.5, dark ? 1 : -1, -0.3, 'look');
  if (dark) {
    const vx = B.x0 + 3.3, vz = B.z1 - 3.2;
    b.use(M.dark); rbox(b, vx - 0.7, y, vz - 0.4, vx + 0.7, y + 0.9, vz + 0.4, 0.01);
    const q = (a: V3, e: V3) => glass(k.g, a, e, [e[0], y + 1.5, e[2]], [a[0], y + 1.5, a[2]]);
    for (const s of [-1, 1]) { q([vx - 0.7, y + 0.9, vz + s * 0.4], [vx + 0.7, y + 0.9, vz + s * 0.4]); q([vx + s * 0.7, y + 0.9, vz - 0.4], [vx + s * 0.7, y + 0.9, vz + 0.4]); }
    for (let i = 0; i < 3; i++) L_(d, lit(1, 1), () => { d.use(S([0xd8dce0, 0x6a8a7a, 0x8a5a3a][i], 0.2)); d.lathe(vx - 0.42 + i * 0.42, y + 0.9, vz, [[0.06, 0], [0.13, 0.12], [0.12, 0.25], [0.05, 0.35], [0.06, 0.42]], 16, true); });
    c.col.block(vx - 0.7, vz - 0.4, vx + 0.7, vz + 0.4, y, 1.5);
  } else {
    for (const o of [-0.35, 0.35]) d.at(B.x1 - 0.6, y, B.z1 - 4 + o, -Math.PI / 2, () => armchair(d));
    c.col.block(B.x1 - 0.9, B.z1 - 4.7, B.x1, B.z1 - 3.3, y, 1); c.pool(B.x1 - 0.2, y, B.z1 - 4, 1.2, 1.0, 1);
  }
  const far = side === 'n' ? B.z1 - 2.2 : B.z0 + 2.2, fz = side === 'n' ? 1 : -1;
  c.spot(cx - 3, y, far, 0, fz, 'look'); c.spot(cx + 1, y, far, 0, fz, 'look'); c.spot(cx + 2, y, far - fz * 0.3, -0.2, fz, 'photo');
  c.spot(B.x0 + 2, y, cz - 1, -1, 0, 'look');
  c.spot(D.x - 2.4, y, (side === 'n' ? B.z0 : B.z1) + fz * 1.2, 0, fz, 'stand', { staff: true });
}

export function* east(c: Ctx) {
  spine(c); yield; yield* courtyard(c); yield;
  upper(c, F1, L.D_U3); upper(c, F2, L.D_U4); yield;
  neck(c.east.a, L.box(L.D_G1.x - 1.6, L.D_G1.x + 1.6, CT_OUT.z1, L.G1.z0), F0, 3.2, false, M.white, FLOORW);
  neck(c.east.a, L.box(L.D_G2.x - 1.6, L.D_G2.x + 1.6, L.G2.z1, CT_OUT.z0), F0, 3.2, false, M.white, FLOORW);
  yield* gallery(c, L.G1, L.G1_H, L.D_G1, 'n', false); yield; yield* gallery(c, L.G2, L.G2_H, L.D_G2, 's', true);
}
