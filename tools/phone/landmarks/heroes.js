// Hand-built shells and capture settings for the hero landmarks.
import { Parts, Wires, add, cross, mix, norm, range, sub} from './kit.js';
import * as MBS from '../../../src/world/landmarks/marina-bay-sands/layout';
import { east, north } from '../../../src/world/landmarks/marina-bay-sands/geo';
import { fgLift, fgSpoke } from '../../../src/world/landmarks/singapore-flyer/flyer-geo';
import { addStays } from '../../../src/world/landmarks/singapore-flyer/supports';
import { CAPSULE_COUNT, FRAME, HUB_Y, wheelAngle } from '../../../src/world/landmarks/singapore-flyer/wheel';
import { ORIGIN as ST_O, SITES } from '../../../src/world/landmarks/supertrees/sites';
import { curvesOf, PROFILES, trunkAt } from '../../../src/world/landmarks/supertrees/supertrees-rebuild-shape';
import { latticeOf } from '../../../src/world/landmarks/supertrees/supertrees-rebuild-lattice';
import { inRideSpace, roadGap } from '../../../src/world/landmarks/supertrees/ride';
import { rng } from '../../../src/world/landmarks/_kit/pure';
import { geoDomes } from '../../../src/world/landmarks/flower-dome-cloud-forest/conservatories-geo-shape';
import { ORIGIN as FD_O } from '../../../src/world/landmarks/flower-dome-cloud-forest/shape';

import { buildGrove } from './grove.js';
import { buildHall } from './hall.js';
import { buildRear, inRear } from './rear.js';
import { buildMarket, inMarket } from './market.js';
import { buildBayfront, inBayfront, isRebuilt, LOW_TOP } from './bayfront.js';

const TAU = Math.PI * 2;
const role = (s) => Math.round(s?.spec?.params?.[0] ?? -1);
const cen = (S, t) => [0, 1, 2].map((k) => (S[t * 9 + k] + S[t * 9 + 3 + k] + S[t * 9 + 6 + k]) / 3);
const bits = (...c) => c.reduce((m, k) => m | (1 << k), 0);

// ---------------- Marina Bay Sands ----------------
const arcOf = (x, z) => { const dx = x - 369.7, dz = z + 288.9; return [((41.8 * Math.PI) / 180 - Math.atan2(dz, dx)) * 538, Math.hypot(dx, dz) - 538]; };
const MBS_Y0 = 12;
const mbs = {
  views: [[[250, 30, -330], [820, 100, -40]], [[640, 20, 260], [760, 90, 60]], [[1050, 60, 150], [830, 100, -40]]],
  front: buildBayfront,
  tag: (nm, _o, m, cfg) => (cfg.level === 'near' && /signs/.test(nm) ? 0 : cfg.level === 'near' && m.userData.landmarkKind !== 'glass' && !m.transparent ? (s) => (isRebuilt(s) ? 0 : 1) : undefined),
  cfg: (c) => ({ eye: 420, front: 1.5, behind: 5, ...(c.level === 'near' ? { texels: 6e6, src: 1, geo: 1, tris: 40000, nightEx: 4.1 } : {}) }),
  keep(S, t, _tag, cfg) {
    const [x, y, z] = cen(S, t), h = y - 4;
    if (cfg.level === 'near' && inBayfront(x, y, z)) return false;
    if (h < MBS_Y0 || h > MBS.TOP + 0.2) return true;
    const [s, d] = arcOf(x, z);
    for (const T of MBS.TOWERS) {
      const c = MBS.section(T, h);
      if (s > T.s - MBS.HALF + Math.min(0, T.shift) - 1.2 && s < T.s + MBS.HALF + Math.max(0, T.shift) + 1.2 && d > c[0] - 2 && d < c[3] + 1.5) return false;
    }
    return true;
  },
  build({ cfg }) {
    const K = new Parts(MBS.ORIGIN), { P, HALF, TOP, section } = MBS;
    const near = cfg.level === 'near', far = cfg.level === 'far';
    const bands = far ? [[MBS_Y0, 70], [70, TOP]] : near ? [[MBS_Y0, LOW_TOP], [LOW_TOP, 90], [90, 130], [130, TOP]] : [[MBS_Y0, 45], [45, 80], [80, 120], [120, TOP]];
    const rows = (a, b) => range(a, b, far ? 3 : near ? 6 : 4);
    const k = near ? 1.7 : 2.0;
    for (const T of MBS.TOWERS) {
      const W = east(T.s, -1), E = east(T.s, 1);
      for (const [a, b] of bands) {
        const ys = rows(a, b);
        const us = range(-HALF, HALF, far ? 1 : 2);
        const face = (j, sh, dir, o) => K.part({ d: dir, front: 2.2, behind: 4, k, fixed: true, eyeDist: 520, kind: 5, ...o })
          .grid(ys.map((y) => us.map((u) => P(T.s + sh + u, section(T, y)[j], y))), dir, (i, r) => [us[i] + HALF, ys[r]]);
        if (!(near && b <= LOW_TOP)) face(0, 0, W, { g: 3 });
        face(3, T.shift, E, { g: 3, k: k * 0.85 });
      }
      const ys = far ? [MBS_Y0, 40, 70, 110, TOP] : near ? [LOW_TOP, 72, 86, 100, 120, 145, TOP] : [MBS_Y0, 20, 30, 40, 50, 60, 72, 86, 100, 120, 145, TOP];
      for (const side of [-1, 1]) {
        const out = north(T.s, side), sW = T.s + side * HALF, sE = sW + T.shift;
        const outer = (T.id === 1 && side < 0) || (T.id === 3 && side > 0);
        const o = { d: out, front: 1.5, behind: 6, k: (outer ? 1.5 : 1.0) * (near ? 1 : 0.9), fixed: true, eyeDist: 520, g: 4, kind: 4 };
        const p = K.part(o);
        p.grid(ys.map((y) => { const c = section(T, y); return [P(sW, c[0], y), P(sW, c[1], y)]; }), out);
        p.grid(ys.map((y) => { const c = section(T, y); return [P(sW - side * 1.0, c[1] - 0.5, y), P(sE - side * 1.0, c[2] + 0.5, y)]; }), out);
        p.grid(ys.map((y) => { const c = section(T, y); return [P(sE, c[2], y), P(sE, c[3], y)]; }), out);
        // Close the step between the two legs.
        const inner = T.shift * side > 0 ? E : W, j = T.shift * side > 0 ? 1 : 2, sIn = T.shift * side > 0 ? sE : sW, sOut = T.shift * side > 0 ? sW : sE;
        K.part({ d: inner, front: 1, behind: 3, k: 0.6, fixed: true }).grid(ys.map((y) => { const c = section(T, y); return [P(sOut, c[j], y), P(sIn, c[j], y)]; }), inner);
      }
      const c = section(T, TOP);
      K.part({ d: [0, 1, 0], k: 0.3, fixed: true }).quad(P(T.s - HALF, c[0], TOP), P(T.s + HALF, c[0], TOP), P(T.s + HALF + T.shift, c[3], TOP), P(T.s - HALF + T.shift, c[3], TOP), [0, 1, 0]);
    }
    return K.done();
  },
  weight(ch) {
    if (ch.o) return 1;
    const up = ch.F.d[1];
    if (ch.c[1] > 180) return up > 0.7 ? 0.4 : up < -0.7 ? 0.7 : 1.1;
    return up > 0.7 ? 0.5 : up < -0.7 ? 0.5 : 1.35;
  },
  grade(img, W, charts, mode) {
    if (mode !== 'night') return;
    // Calm the cobalt of the podium roofs and hold back broad white walls.
    for (const ch of charts) for (let y = ch.y; y < ch.y + ch.h; y++) for (let x = ch.x; x < ch.x + ch.w; x++) {
      const i = (y * W + x) * 4, r = img[i], g = img[i + 1], b = img[i + 2];
      if (b > r * 1.25 && b > g * 1.1) {
        const l = 0.3 * r + 0.5 * g + 0.2 * b, k = ch.c[1] > 170 ? 0.25 : 0.4;
        img[i] = (r + (l - r) * k) * 0.85; img[i + 1] = (g + (l - g) * k) * 0.85; img[i + 2] = (b + (l - b) * k) * 0.82;
      } else if (ch.g === 4) { img[i] = r * 0.86; img[i + 1] = g * 0.86; img[i + 2] = b * 0.88; }
    }
  },
};

// ---------------- Singapore Flyer ----------------
const flyer = {
  cfg: () => ({ hide: 'cables' }),
  wires({ cfg }) {
    const K = new Parts(FRAME.origin, FRAME.rotationY), a = wheelAngle(10), c = Math.cos(a), s = Math.sin(a);
    const turn = (p) => { const x = p[0], y = p[1] - HUB_Y; return [c * x - s * y, s * x + c * y + HUB_Y, p[2]]; };
    const W = new Wires(K.xf), far = cfg.level === 'far';
    const day = [0.12, 0.13, 0.15, 0.55], n0 = [0.35, 0.36, 0.48, 0.45], n1 = [0.5, 0.52, 0.75, 0.7];
    for (let i = 0; i < CAPSULE_COUNT; i++) for (const side of [-1, 1]) for (const k of [-1, 1]) {
      if (far && k !== side) continue;
      const [p, q] = fgSpoke(i, side, k).map((v) => turn(fgLift(v)));
      W.add(p, q, 0.12, day, n0, day, n1);
    }
    addStays({ add(p, q) { W.add(p, q, 0.16, [0.1, 0.1, 0.11, 0.8], [0.2, 0.2, 0.26, 0.5]); } });
    return W.list;
  },
  weight: (ch) => (ch.c[1] > 30 ? 1.4 : 0.8),
};

// ---------------- Supertrees ----------------
const stRole = (s) => role(s);
const stCls = (_o, s) => { const r = stRole(s); return r === 24 ? 1 : r === 21 ? 2 : r === 25 ? 3 : r === 23 ? 4 : r === 30 ? 5 : r === 26 ? 1 : r >= 20 ? 6 : 0; };
const polar = (t, r, a, y) => [t.x + Math.cos(a) * r, y, t.z - Math.sin(a) * r];
const supertrees = {
  time: 31,
  direct: buildGrove,
  views: [[[1300, 12, 200], [1217, 28, 117]], [[1240, 9, 50], [1217, 28, 110]]],
  cfg: (c) => (c.level === 'near' ? { src: 0, geo: 1, tris: 6000, texels: 5e6, eye: 60, nightHour: 19.8 } : { src: 1, eye: 150, nightHour: 19.8 }),
  tag: () => 0,
  keep(S, t, _tag, cfg) {
    const [x, y, z] = cen(S, t), lx = x - ST_O[0], ly = y - ST_O[1], lz = z - ST_O[2];
    for (const T of SITES) {
      const d = Math.hypot(lx - T.x, lz - T.z), p = PROFILES[T.h], rim = p.cone[p.cone.length - 1][0];
      if (d < p.foot + 0.3 && ly < p.plant) return false;
      if (ly > p.plant - 1 && d < (T.h === 50 ? 14 : rim + 1)) return false;
      if (cfg.level !== 'near' && ly < 3) return false;
    }
    return true;
  },
  cls: stCls,
  mask: bits(0),
  build({ cfg }) {
    const K = new Parts(ST_O), near = cfg.level === 'near', far = cfg.level === 'far';
    SITES.forEach((T) => {
      const p = PROFILES[T.h], { canopy, cone } = curvesOf(T.h), big = T.h >= 42;
      const close = near && roadGap(T.x, T.z) < 60;
      const sectors = near ? (close ? 8 : 6) : far ? 4 : 6, per = near ? 2 : 1;
      const rot = (Math.floor(rng(`rb:${T.id}`)() * 8) / 8) * TAU;
      const rim = p.canopy[p.canopy.length - 1][0];
      const revolve = (prof, o, tilt = 0) => {
        for (let sct = 0; sct < sectors; sct++) {
          const a0 = (sct / sectors) * TAU, a1 = ((sct + 1) / sectors) * TAU, am = (a0 + a1) / 2;
          const out = [Math.cos(am), 0, -Math.sin(am)];
          const d = norm([out[0], tilt, out[2]]);
          const eye = norm([out[0], -0.25, out[2]]);
          const part = K.part({ d, eye, eyeDist: near ? 60 : 160, mask: bits(0, 2, 3, 4, 6), front: 1.2, behind: 2.5, k: close ? 1.5 : 1, ...o });
          part.grid(prof.map(([r, y]) => range(a0, a1, per).map((a) => polar(T, r, a, y))), (c) => [c[0] - T.x, 0, c[2] - T.z]);
        }
      };
      // Trunk.
      const rows = near ? 5 : 2;
      revolve(range(-1, p.plant - 0.6, rows).map((y) => [trunkAt(p, y) + 0.05, y]), { g: 3, kind: 3 });
      // Core and funnel.
      const n = near ? 4 : 2, prof = [[p.core, p.plant - 2.5]];
      for (let i = 0; i <= n; i++) prof.push(cone.at(i / n));
      const [r1, y1] = cone.at(1);
      if (T.h === 50) {
        prof.push([11.5, 43.0], [11.6, 43.6], [8.8, 43.6], [9.6, 47.6], [10.4, 48.2], [8.2, 49.0], [8.2, 49.9]);
        revolve(prof, { front: 2, behind: 3, g: 4, kind: 8 }, -0.15);
        K.part({ d: [0, 1, 0], k: 0.4, mask: bits(0, 6) }).grid([range(0, TAU, 12).map((a) => polar(T, 8.2, a, 49.4)), range(0, TAU, 12).map((a) => polar(T, 0.01, a, 49.4))], [0, 1, 0]);
      } else {
        prof.push([r1 + 0.3, y1 + 0.1], [r1 + 0.3, y1 + 0.5]);
        const [r0, y0] = cone.at(0);
        revolve(prof, { front: 0.8, behind: 1.5, g: 4, kind: 8, k: close ? 1.2 : 0.9 }, -((r1 - r0) / (y1 - y0)) * 0.8);
        K.part({ d: [0, 1, 0], k: 0.3, mask: bits(0, 6) }).grid([range(0, TAU, 8).map((a) => polar(T, r1 + 0.3, a, y1 + 0.5)), range(0, TAU, 8).map((a) => polar(T, 0.01, a, y1 - 0.2))], [0, 1, 0]);
      }
      // Lattice, coloured from a coarse view of each quarter.
      const Q = 4, quads = [];
      for (let q = 0; q < Q; q++) {
        const am = ((q + 0.5) / Q) * TAU, out = [Math.cos(am), 0, -Math.sin(am)];
        quads.push(K.part({ d: norm([out[0], -0.35, out[2]]), eye: norm([out[0], -0.3, out[2]]), eyeDist: near ? 70 : 160, mask: bits(1), front: 1, behind: 2, k: near ? 0.35 : 0.6, fixed: true, cut: 12, g: 5, kind: 8, post: soften }));
      }
      const detail = close ? 0 : near ? 1 : 2, w0 = p.bar * (close ? 1.5 : near ? 1.9 : 3.2);
      for (const layer of close ? [0, 1] : [0]) for (const m of latticeOf(T.h, layer, layer ? 1 : detail)) for (let k = 0; k < 8; k++) {
        if (far && m.g === 4) continue;
        const pts = m.pts.map(([u, f]) => { const [r, y] = canopy.at(f), a = rot + ((k + layer * 0.5 + u) / 8) * TAU; return layer ? polar(T, r * 0.93, a, y + 0.5) : polar(T, r, a, y); });
        if (pts.some((q) => inRideSpace(q[0], q[1], q[2]))) continue;
        const mid = pts[pts.length >> 1], a = (Math.atan2(-(mid[2] - T.z), mid[0] - T.x) + TAU) % TAU;
        const w = w0 * [1.35, 1.2, 1.05, 0.95, 0.75][m.g];
        const part = quads[Math.min(Q - 1, Math.floor((a / TAU) * Q))];
        const hint = (q) => norm([q[0] - T.x, -0.8 * rim * 0.5, q[2] - T.z]);
        part.strip(pts, w, w * 0.75, hint);
        if (close && m.g < 2) part.strip(pts, w * 0.8, w * 0.6, (q) => norm([-(q[2] - T.z), 0, q[0] - T.x]));
      }
    });
    return K.done();
  },
  weight: (ch) => (ch.o ? 1 : 0.8),
};

/** Blur a chart so thin members sampling it read as one smooth gradient. */
function soften(img, W, ch) {
  const { x, y, w, h } = ch, tmp = new Float32Array(w * h * 3), R = 2;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const ii = Math.min(w - 1, Math.max(0, pass ? i : i + d)), jj = Math.min(h - 1, Math.max(0, pass ? j + d : j)); s += img[((y + jj) * W + x + ii) * 4 + c]; n++; }
      tmp[(j * w + i) * 3 + c] = s / n;
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) img[((y + j) * W + x + i) * 4 + c] = tmp[(j * w + i) * 3 + c];
  }
}

// ---------------- Conservatories ----------------
const domeCls = (o, s, glow) => {
  const p = s?.spec?.params ?? [];
  if (o.name === 'lm-fdcf-leaf') return glow > 500 ? (p[3] === 13 ? 2 : p[3] === 14 ? 4 : 3) : 1;
  if (o.name === 'lm-fdcf-shelter') { const r = Math.round(p[1] ?? 0); return r === 2 ? 5 : r === 3 ? 6 : r >= 4 ? 1 : 0; }
  if (o.name === 'lm-fdcf-glass') { const r = Math.round(p[0] ?? 0); return r === 2 || r === 3 || (r === 1 && (p[3] ?? 0) > 0.5) ? 1 : r < 4 && (p[2] ?? 0) > 1.5 ? 3 : 0; }
  return 0;
};
const domes = {
  direct: buildHall,
  views: [[[1330, 10, -260], [1300, 20, -170]], [[1400, 12, -170], [1450, 25, -90]]],
  cfg: (c) => ({ ...(c.level === 'near' ? { texels: 5e6 } : {}), tris: c.level === 'near' ? 4000 : 600, geo: 1, src: c.level === 'near' ? 0 : 1, eye: 80, nightHour: 19.8 }),
  tag: (nm) => (/leaf|glass|shelter/.test(nm) ? 0 : 1),
  keep(S, t) {
    const [x, y, z] = cen(S, t), { fd, cf } = geoDomes();
    for (const D of [fd, cf]) if (D.heightAt(x - FD_O[0], z - FD_O[2]) > 0.5 && y > 3) return false;
    return true;
  },
  cls: domeCls, grow: 12,
  capture: (ch, _c, mode) => {
    if (!ch.o) return { mask: bits(0) };
    const n = mode === 'night';
    if (ch.o.arch) return n ? { mask: bits(2) } : { mask: bits(5), dayGain: 1.1 };
    return n ? { mask: bits(0, 3, 4), back: [0.012, 0.016, 0.024], gain: 1.15 } : { mask: bits(0, 1), back: [0.2, 0.26, 0.27], dayGain: 1.35 };
  },
  build({ cfg }) {
    const K = new Parts(FD_O), near = cfg.level === 'near', far = cfg.level === 'far', { fd, cf } = geoDomes();
    for (const D of [fd, cf]) {
      const [b0, b1] = D.range, A = D.spec.a;
      const nb = near ? 16 : far ? 5 : 8, cuts = [0, A * 0.45, A * 0.8, A + (1 - A) * 0.25, A + (1 - A) * 0.65, 1];
      const sub_ = near ? 3 : 2;
      for (let i = 0; i < nb; i++) for (let j = 0; j + 1 < cuts.length; j++) {
        const bs = range(b0 + ((b1 - b0) * i) / nb, b0 + ((b1 - b0) * (i + 1)) / nb, sub_), ts = range(cuts[j], cuts[j + 1], sub_ + 1);
        const rows = ts.map((t) => bs.map((b) => D.at(b, t)));
        const part = K.part({ front: 1.5, behind: 70, k: 1.2, fixed: true, eyeDist: near ? 70 : 250, g: 3, kind: 2 });
        const c = D.chord((bs[0] + bs[sub_]) / 2), mid = D.on(c, c.L * A, -10);
        // Metric grid coordinates: along the bays and up the arch.
        const arc = (b, t) => { let L = 0, q = D.at(b, 0); for (let i = 1; i <= 16; i++) { const r = D.at(b, (t * i) / 16); L += Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]); q = r; } return L; };
        const bm = (bs[0] + bs[sub_]) / 2, arcs = ts.map((t) => arc(bm, t));
        part.grid(rows, (q) => sub(q, mid), (ii, jj) => [(bs[ii] + 2) * 10, arcs[jj]]);
        // Look through the glass from nearer the ground, as drivers do.
        const d = norm(part.n), h = norm([d[0], 0, d[2]]);
        part.o.d = norm(mix(d, norm([h[0], 0.15, h[2]]), d[1] > 0.85 ? 0.2 : 0.45));
        part.o.eye = norm([h[0], 0.05 + d[1] * 0.2, h[2]]);
      }
      for (const a of D.arches) {
        const c = a.c, side0 = [-c.d[1], 0, c.d[0]], side = norm(add(side0, [0, 1, 0], -a.lean));
        for (const run of D.clearRuns(a)) {
          const n = near ? 16 : far ? 7 : 10, st = [];
          const acc = [0]; for (let i = 1; i < run.length; i++) acc.push(acc[i - 1] + Math.hypot(run[i].s - run[i - 1].s, run[i].y - run[i - 1].y));
          for (let i = 0, k = 0; i <= n; i++) {
            const s = (acc[acc.length - 1] * i) / n; while (k < run.length - 2 && acc[k + 1] < s) k++;
            const f = Math.min(1, (s - acc[k]) / (acc[k + 1] - acc[k] || 1));
            st.push({ s: run[k].s + (run[k + 1].s - run[k].s) * f, y: run[k].y + (run[k + 1].y - run[k].y) * f, hd: run[k].hd + (run[k + 1].hd - run[k].hd) * f });
          }
          const P = st.map((q) => D.onArch(a, q.s, q.y));
          const T = P.map((_, i) => norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)])));
          const U0 = T.map((t) => norm(cross(t, side))), sg = U0[n >> 1][1] < 0 ? -1 : 1;
          const at = (i, x, y) => add(add(P[i], side, x * 0.52), U0[i], y * sg * st[i].hd);
          const o = { arch: true, front: 1.5, behind: 1.5, k: near ? 0.8 : 0.8, fixed: true, g: 4, eyeDist: 80, kind: 6 };
          const L = K.part({ ...o, d: side }), R = K.part({ ...o, d: side.map((v) => -v) });
          const idx = P.map((_, i) => i);
          L.grid(idx.map((i) => [at(i, 1, -1), at(i, 1, 1)]), side);
          L.grid(idx.map((i) => [at(i, 1, 1), at(i, -1, 1)]), (q) => sub(q, D.on(c, c.L / 2, 0)));
          R.grid(idx.map((i) => [at(i, -1, -1), at(i, -1, 1)]), side.map((v) => -v));
          if (!far) R.grid(idx.map((i) => [at(i, -1, -1), at(i, 1, -1)]), (q) => sub(D.on(c, c.L / 2, 0), q));
        }
      }
    }
    return K.done();
  },
};

const parkroyal = {
  front: buildRear,
  keep: (S, t, _tag, cfg) => cfg.level !== 'near' || !inRear(...cen(S, t)),
};

export const HEROES = {
  'lau-pa-sat': { front: buildMarket, keep: (S, t, _tag, cfg) => cfg.level !== 'near' || !inMarket(...cen(S, t)) },
  'parkroyal-pickering': parkroyal,
  'marina-bay-sands': mbs,
  'singapore-flyer': flyer,
  supertrees,
  'flower-dome-cloud-forest': domes,
};
