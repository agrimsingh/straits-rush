// Reusable plant forms: branching shrubs, leaf rosettes, cane plants and tufts.
import { Rng, add, clamp01, madd, mix, mul, norm, sub, type V3 } from '../../core/build';
import { GOLD, GREEN, GREY, Kit, TAU, UP, WOOD, az } from './kit';

export interface BushO {
  at: V3; h: number; rad: number; cell: string | string[]; lodCell?: string;
  /** Optional secondary cell (e.g. leafy or other colour) and its share. */
  alt?: string; altP?: number;
  n?: number; scale?: number; limbs?: number; clear?: number; sprawl?: number; tint?: V3; stems?: boolean;
  /** Horizontal squash in z. */
  sz?: number; stride?: [number, number]; maxCard?: number;
  /** Offset of the crown from the foot, in metres. */
  lean?: [number, number];
  /** 0 mound .. 1 upright vase. */
  upright?: number;
  /** Spread of clumps off the limbs. */
  loose?: number;
}
const lodKey = (c: string) => c.replace(/^(murraya|syzygium)\d$/, '$1');

/** Multi-stemmed shrub: limbs carry irregular clumps of sprays with gaps between. */
export function bush(K: Kit, key: string, o: BushO) {
  const R = K.r(key), n = o.n ?? 120, limbs = o.limbs ?? 8, clear = o.clear ?? 0.2, sp = o.sprawl ?? 0.3, sz = o.sz ?? 1;
  const sc = o.scale ?? 1;
  const cells = Array.isArray(o.cell) ? o.cell : [o.cell];
  const size = Math.max(...cells.map((c) => K.nat(c))) * sc;
  const radI = Math.max(0.1, o.rad - size * 0.38), hI = o.h - size * 0.38;
  const prevVol = K.vol, prevField = K.field;
  K.vol = { c: [o.at[0], o.at[1] + o.h * 0.42, o.at[2]], r: [o.rad, o.h * 0.6, o.rad * sz] };
  K.field = undefined;
  let idx = 0;
  const [s1, s2] = o.stride ?? [3, 7];
  const maxCard = o.maxCard ?? Math.min(o.h, o.rad * 1.7) * (K.lod === 1 ? 0.8 : 1.0);
  const off = R.range(0, TAU);
  for (let l = 0; l < limbs; l++) {
    const r = R.fork(l);
    K.branch(r, o.tint);
    const inner = l / limbs;
    const a = off + l * GOLD + r.gauss() * 0.25;
    const reach = (l % 3 === 0 ? r.range(0.15, 0.45) : r.range(0.7, 1.05)) * (1 - inner * 0.1);
    const top = hI * (reach < 0.5 ? r.range(0.8, 1.05) : r.range(0.55, 1.0) * (1 - sp * 0.2));
    const foot: V3 = add(o.at, [Math.cos(a) * o.rad * 0.12, -0.08, Math.sin(a) * o.rad * 0.12]);
    const [lx, lz] = o.lean ?? [0, 0], up = o.upright ?? 0, loose = o.loose ?? 1;
    const tip: V3 = add(o.at, [Math.cos(a) * radI * reach + lx * (top / hI), top, Math.sin(a) * radI * reach * sz + lz * (top / hI)]);
    const midp: V3 = add(mix(foot, tip, 0.55), [Math.cos(a) * -0.1 * radI, hI * 0.12, Math.sin(a) * -0.1 * radI]);
    const onL = (t: number): V3 => mix(mix(foot, midp, t), mix(midp, tip, t), t);
    if (K.lod === 0 && o.stems !== false) K.stem([onL(0), onL(0.4), onL(0.75), onL(1)], 0.01 * Math.min(1.6, o.h + 0.2), 0.004, WOOD);
    const per = Math.round(n / limbs);
    // Two or three clumps per limb.
    const clumps = 2 + r.int(2);
    const cc: V3[] = [];
    for (let c = 0; c < clumps; c++) {
      const t = Math.max(clear + 0.25, 1 - c * r.range(0.2, 0.32));
      const sw = r.gauss() * 0.5;
      cc.push(add(onL(t), mul(az(a + sw * 1.5, r.range(-0.5, 0.25)), c ? radI * r.range(0.25, 0.55) * loose : 0)));
    }
    const limbTint = K.tint;
    for (let i = 0; i < per; i++, idx++) {
      const q = r.fork(i);
      const c = cc[i % clumps];
      const outward = norm(sub(c, [o.at[0], o.at[1] + hI * 0.3, o.at[2]]));
      const d = norm(add(add(mul(outward, 0.8 - up * 0.3), mul(q.dir(), 0.85 - up * 0.3)), [0, 0.35 - sp * 0.5 + up * 0.8, 0]));
      const p = madd(madd(c, q.dir(), size * 0.25), d, -size * 0.35);
      const face = norm(add(add(mul(outward, 0.7 + up * 0.4), mul(q.dir(), 0.8 - up * 0.3)), [0, 0.5, 0]));
      const cell = o.alt && q.chance(o.altP ?? 0.3) ? o.alt : q.pick(cells);
      const s = (size / K.nat(cell)) * q.range(0.8, 1.15);
      K.tint = K.vary(q, limbTint, 0.8);
      K.ao = 0.8 + 0.2 * clamp01(c[1] - o.at[1]) ;
      if (!K.keep(idx, s1, s2)) continue;
      let ctr = madd(p, d, (K.nat(cell) * s) * 0.5);
      if (K.lod) ctr = mix(ctr, add(o.at, [lx * 0.5, o.h * 0.5, lz * 0.5]), K.lod === 1 ? 0.1 : 0.22);
      // Keep distant cards from all turning edge-on from above.
      const dd: V3 = K.lod === 2 ? norm([d[0], d[1] * 0.7 + 0.2, d[2]]) : d;
      K.tuft(cell, p, dd, face, q, s, o.lodCell && cell === cells[0] ? o.lodCell : lodKey(cell), { centre: [ctr[0], Math.max(ctr[1], o.at[1] + size * 0.6), ctr[2]], max: maxCard, ridge: o.h < 2 ? (o.scale ?? 1) > 0.75 || idx % 4 === 0 : idx % 6 === 0 });
    }
  }
  // Inner core keeps the body opaque; distant levels lean on a fuller shell.
  {
    const r = R.fork('core'), c = K.cell('mass.green'), asp = c.sizeM[0] / c.sizeM[1];
    const w = Math.min(o.rad * 1.5, o.h * 0.8 * asp) * (K.lod ? 1.0 : 0.7) * (1 - (o.upright ?? 0) * 0.35), h = w / asp;
    K.ao = K.lod ? 0.85 : 0.5; K.tint = o.tint ?? [1, 1, 1];
    for (let i = 0; i < 4; i++) {
      const a = off + i * 1.57 + 0.4;
      K.spray('mass.green', add(o.at, [Math.cos(a) * o.rad * 0.25 + (o.lean?.[0] ?? 0) * 0.4, Math.max(h * 0.45, o.h * (clear > 0.1 ? 0.55 : 0.42)), Math.sin(a) * o.rad * 0.25 * sz + (o.lean?.[1] ?? 0) * 0.4]), norm(add(UP, mul(az(a), -0.35))), az(a, 0.35), r, w, { centred: true, ridge: false, tilt: 0.2, osc: 0.2 });
    }
    if (K.lod) K.spray('mass.green', add(o.at, [0, o.h * 0.6, 0]), az(off, 0.15), UP, r, o.rad * 1.4, { centred: true, tilt: 0.2, osc: 0.2 });
  }
  K.ao = 1; K.vol = prevVol; K.field = prevField;
}

export interface PetO { at: V3; h: number; rad: number; cell: string; lodCell?: string; n: number; leaf: number; tint?: V3; stalk?: V3; droop?: number; up?: number; stride?: [number, number] }

/** Clump of large leaves on petioles that arch out of one crown (aroids). */
export function petiolate(K: Kit, key: string, o: PetO) {
  const R = K.r(key), off = R.range(0, TAU);
  const pv = K.vol, pf = K.field; K.field = undefined;
  K.vol = { c: [o.at[0], o.at[1] + o.h * 0.25, o.at[2]], r: [o.rad, o.h * 0.7, o.rad] };
  const [s1, s2] = o.stride ?? [2, 1];
  const far = K.lod === 2;
  if (far) {
    // A low core under individual arching leaves.
    const m = K.cheap ? 3 : o.n < 16 ? 2 : 4;
    for (let i = 0; i < m; i++) {
      if (!K.keep(i, 1, s2)) continue;
      const a = off + i * GOLD; K.branch(R, o.tint);
      const c = add(o.at, add(mul(az(a), o.rad * 0.2), [0, o.h * (K.cheap ? 0.5 : 0.38), 0]));
      K.spray('lod-cluster.' + (o.lodCell ?? o.cell), c, norm(add(az(a), [0, 1.4, 0])), add(az(a + 0.4), [0, 0.4, 0]), R, Math.max(o.h, o.rad * 1.5) * (K.cheap ? 0.95 : 0.72), { centred: true });
    }
    if (K.cheap) { K.vol = pv; K.field = pf; return; }
  }
  const n = far ? Math.min(14, Math.round(o.n * 0.5)) : o.n;
  for (let i = 0; i < n; i++) {
    const r = R.fork(i); K.branch(r, o.tint);
    const age = i / Math.max(1, n - 1); // 0 young (upright) .. 1 old (outer)
    const a = off + i * GOLD + r.gauss() * 0.2;
    const L = o.leaf * r.range(0.85, 1.1) * (0.85 + 0.2 * age) * K.L(1, 1.15, 1.3);
    const out = Math.max(0.06, (o.rad - L * 0.6) * (0.2 + 0.85 * age) * r.range(0.85, 1.1));
    const hy = (o.h - L * 0.4) * (1.0 - 0.68 * Math.pow(age, 1.2)) * r.range(0.9, 1.05);
    if (!far && !K.keep(i, s1)) continue;
    const foot = add(o.at, add(mul(az(a), 0.03 + o.rad * 0.04), [0, -0.04, 0]));
    const tip = add(o.at, add(mul(az(a), out), [0, hy, 0]));
    // Control point high above the crown gives the outward arch.
    const ctl = add(o.at, add(mul(az(a), out * 0.3), [0, hy * (1.05 + 0.35 * age), 0]));
    const on = (t: number) => mix(mix(foot, ctl, t), mix(ctl, tip, t), t);
    if (!far) K.stem((K.lod ? [0, 0.6, 1] : [0, 0.35, 0.6, 0.82, 1]).map(on), L * 0.02 + 0.004, L * 0.012 + 0.003, o.stalk ?? GREEN);
    const rise = (o.up ?? 0.6) + 0.45 * (1 - age) - 0.25 + r.gauss() * 0.15;
    // Older, lower leaves read darker, standing in for shaded undersides.
    K.ao = 1 - 0.3 * age;
    K.blade(o.cell, tip, a + r.gauss() * 0.2, L, { rise, fall: (o.droop ?? 1.3) * (0.8 + 0.8 * age), roll: r.gauss() * 0.25, twist: r.gauss() * 0.2, fold: 0.22, segs: K.L(4, 3, 3), cols: K.L(2, 1, 1), own: 0.7 });
  }
  K.ao = 1; K.vol = pv; K.field = pf;
}

/** Fountain of arching leaves or fronds from a common crown. */
export function rosette(K: Kit, key: string, o: PetO & { rise?: number; fall?: number; wide?: number }) {
  const R = K.r(key), off = R.range(0, TAU);
  const pv = K.vol, pf = K.field; K.field = undefined;
  K.vol = { c: o.at, r: [o.rad, o.h, o.rad] };
  const [s1, s2] = o.stride ?? [2, 1];
  const far = K.lod === 2;
  if (far) {
    for (let i = 0; i < (K.cheap ? 4 : 3); i++) {
      if (!K.keep(i, 1, s2)) continue;
      K.branch(R, o.tint); const a = off + i * 1.1;
      K.spray('lod-cluster.' + (o.lodCell ?? o.cell), add(o.at, [0, o.h * (K.cheap ? 0.5 : 0.38), 0]), norm(add(UP, mul(az(a), 0.4))), az(a + 1.57, 0.35), R, o.rad * 2 * (K.cheap ? 1.05 : 0.85), { centred: true });
    }
    if (K.cheap) { K.vol = pv; K.field = pf; return; }
  }
  const n = far ? 12 : o.n;
  for (let i = 0; i < n; i++) {
    const r = R.fork(i); K.branch(r, o.tint);
    if (!far && K.lod && (K.cheap ? !K.keep(i, s1) : i % 3 === 2)) continue;
    const u = (i + r.next()) / n, a = off + i * GOLD;
    const rise = (o.rise ?? 1.2) + 0.25 - u * 0.75;
    const dry = u > 0.9 && r.chance(0.5);
    if (dry) K.tint = [1.7, 0.85, 0.8];
    K.blade(o.cell, add(o.at, add(mul(az(a), 0.04), [0, 0.0, 0])), a, o.leaf * r.range(0.8, 1.1), { rise, fall: (o.fall ?? 1.4) * (0.6 + 0.7 * u) * r.range(0.85, 1.15), roll: r.gauss() * 0.3, fold: 0.25, segs: K.L(5, 3, 2), cols: K.L(2, 1, 1), wide: (o.wide ?? 1) * K.L(1, 1.3, 1.9) });
  }
  K.vol = pv; K.field = pf;
}

/** Cordyline: bare canes topped with spiral rosettes of strap leaves. */
export function canes(K: Kit, key: string, o: { at: V3; h: number; rad: number; n: number; cell: string; per?: number; leaf?: number }) {
  const R = K.r(key), off = R.range(0, TAU), per = o.per ?? 14, L0 = o.leaf ?? 0.42;
  const pv = K.vol, pf = K.field; K.field = undefined;
  K.vol = { c: [o.at[0], o.at[1] + o.h * 0.6, o.at[2]], r: [o.rad, o.h * 0.5, o.rad] };
  for (let i = 0; i < o.n; i++) {
    const r = R.fork(i); K.branch(r);
    const a = off + i * GOLD, f = i / o.n;
    const h = (o.h - L0 * 0.75) * (i === 0 ? 1 : r.range(0.55, 0.9));
    const lean = i === 0 ? 0.05 : (o.rad - L0 * 0.6) * r.range(0.6, 1.1) + f * 0.02;
    const foot = add(o.at, add(mul(az(a), o.rad * 0.2), [0, -0.08, 0]));
    const top = add(o.at, add(mul(az(a), Math.max(0.03, lean)), [0, h, 0]));
    if (K.lod === 2) {
      if (i % 2 && o.n > 2 && K.cheap) continue;
      for (const t of K.cheap ? [0, 1.6] : [0, 2.1, 4.2]) {
        // The composite's rosette sits about 70% up the card.
        const H = Math.max(h + L0 * 0.7, 0.6);
        K.spray('lod-cluster.' + o.cell, [top[0] * 0.7 + foot[0] * 0.3, 0, top[2] * 0.7 + foot[2] * 0.3], norm(sub(top, [foot[0], 0, foot[2]])), az(a + t), r, H);
      }
      continue;
    }
    K.stem(K.lod ? [foot, top] : [foot, mix(foot, top, 0.5), top], 0.014, 0.011, GREY, K.L(4, 3, 3));
    for (let j = 0; j < per; j++) {
      const q = r.fork(j);
      if (!K.keep(j, 2)) continue;
      const u = j / (per - 1);
      K.tint = K.vary(q, j < 3 ? [1.3, 1.15, 1.15] : [1, 1, 1]);
      K.blade(o.cell, add(top, [0, -u * Math.min(0.4, h * 0.45), 0]), off + i + j * GOLD, L0 * q.range(0.85, 1.1) * (0.75 + 0.3 * Math.min(1, u * 2)), {
        rise: 1.15 - u * 1.1, fall: 0.7 + u * 1.0, roll: q.gauss() * 0.2, twist: q.gauss() * 0.3, fold: 0.3, segs: K.L(3, 2, 1), cols: K.L(2, 1, 1), wide: K.L(1, 1.25, 1.3) });
    }
  }
  K.vol = pv; K.field = pf;
}

/** Heliconia stand: upright pseudostems with paddle leaves and bracts. */
export function stand(K: Kit, key: string, o: { at: V3; h: number; rad: number; n: number; v: number; leaf?: number; sz?: number }) {
  const R = K.r(key), L0 = o.leaf ?? 0.52;
  const pv = K.vol, pf = K.field; K.field = undefined;
  K.vol = { c: [o.at[0], o.at[1] + o.h * 0.45, o.at[2]], r: [o.rad, o.h * 0.6, o.rad] };
  if (K.lod === 2) {
    const m = K.cheap ? 2 : 4;
    for (let i = 0; i < m; i++) {
      K.branch(R, [0.8, 1, 0.95]); const a = i * GOLD + R.next();
      const p = add(o.at, [Math.cos(a) * o.rad * 0.25, 0, Math.sin(a) * o.rad * 0.25 * (o.sz ?? 1)]);
      K.spray('lod-cluster.heli' + o.v, p, UP, az(a + 1.3, 0.12), R, o.h * (K.cheap ? 1.08 : 0.85));
    }
    // Individual paddles and bracts keep an open silhouette.
    if (!K.cheap) for (let i = 0; i < 20; i++) {
      const r = R.fork(i); K.branch(r);
      const a = i * GOLD, d = o.rad * 0.6 * Math.sqrt((i + 0.5) / 20), u = r.next();
      const p = add(o.at, [Math.cos(a) * d, (o.h - L0 * 0.8) * (0.35 + 0.7 * u), Math.sin(a) * d]);
      K.blade('heli', p, a + r.gauss() * 0.6, L0 * 1.25, { rise: 0.75 + u * 0.5, fall: 1.1 - u * 0.4, roll: r.gauss() * 0.5, segs: 2, cols: 1, wide: 1.5 });
      if (i % 3 === 0) { K.tint = [1, 1, 1]; K.spray('helif' + o.v, add(p, [0, 0.1, 0]), UP, az(a + 0.7), r, 0.42, { ridge: false }); }
    }
  } else for (let i = 0; i < o.n; i++) {
    const r = R.fork(i); K.branch(r);
    const a = i * GOLD, d = o.rad * 0.65 * Math.sqrt((i + 0.5) / o.n);
    const foot = add(o.at, [Math.cos(a) * d, -0.06, Math.sin(a) * d * (o.sz ?? 1)]);
    const h = (o.h - L0 * 0.75) * r.range(0.5, 1.05);
    const top = add(foot, add(mul(az(a), h * r.range(0.05, 0.18)), [0, h, 0]));
    if (!K.keep(i, 2)) continue;
    K.stem([foot, top], 0.014, 0.008, [0.07, 0.1, 0.035]);
    const ax = r.range(0, TAU), nl = 4;
    for (let j = 0; j < nl; j++) {
      const u = j / nl, p = mix(foot, top, 0.95 - u * 0.75);
      K.tint = K.vary(r);
      K.blade('heli', p, ax + j * Math.PI + r.gauss() * 0.5, L0 * r.range(0.85, 1.15), { rise: 1.2 - u * 0.65 + r.gauss() * 0.12, fall: 0.7 + u * 0.7, roll: r.gauss() * 0.5, fold: 0.3, segs: K.L(3, 2, 1), cols: K.L(2, 1, 1), wide: K.L(1, 1.3, 1.3) });
    }
    if (i % 3 !== 2 || K.lod) {
      K.tint = [1, 1, 1];
      for (const t of K.lod ? [0] : [0, 1.57]) K.spray('helif' + o.v, add(top, [0, -0.02, 0]), norm(sub(top, foot)), az(ax + t + 0.7), r, 0.34 * (K.lod ? 1.2 : 1), { ridge: false });
    }
  }
  K.vol = pv; K.field = pf;
}

/** Low strap-leaf tuft: two splayed fans. */
export function turf(K: Kit, r: Rng, at: V3, cell: string, size: number, i: number, stride: [number, number] = [2, 5], tint: V3 = [1, 1, 1]) {
  K.branch(r, tint);
  const a = r.range(0, TAU);
  if (!K.keep(i, stride[0], stride[1])) return;
  const pv = K.field; K.field = (p) => norm([(p[0] - at[0]) * 0.8, 1.2, (p[2] - at[2]) * 0.8]);
  const s = size * r.range(0.85, 1.15) * K.L(1, 1.25, 1.7);
  const fans = K.lod === 2 ? 1 : 2;
  for (let f = 0; f < fans; f++) {
    const b = a + f * 1.7 + (f ? r.gauss() * 0.2 : 0);
    const lean = r.range(0.15, 0.5);
    K.spray(cell, add(at, [0, -0.03, 0]), norm(add(UP, mul(az(b), lean))), norm(add(az(b + 0.3), [0, 0.6, 0])), r, s, { ridge: false, tilt: 0.2 });
  }
  K.field = pv;
}
