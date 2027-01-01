import { modelledFacade } from '../../core/detail';
import { roofMaterial } from '../../core/facade';
import { Rng, clamp, clipRing, lerp, mixHex, orient, shadeHex, triangulate } from '../../core/geom';
import { edgeActive } from '../../core/resolve';
import { groundRing, groundStorey } from '../../core/shapes';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Material, Vec2, Vec3 } from '../../core/types';
import { canopy, closeUsed, dm, face, face3, fine, flush, hash, m, slope } from './draw';
import type { Job } from './draw';
import { crown, facade } from './front';
import { isArcade, shopfront, spans } from './ground';
import { roofSlope, tileRelief } from './roof';
import { LIT_FLANK, ac, flank, flankCol, litFlank, rearCol, rearWall } from './rear';
import { CLAY_ROOF } from './mats';
import { partUnit, variantUnit } from './styles';
import type { Unit } from './styles';

type Sec = { a: number; b: number; kind: 'gable' | 'cross' | 'shed' | 'flat' | 'well'; h: number; rise: number; deck?: boolean };

const units = (j: Job, n: number, salt = 0): Unit[] => {
  const k = Math.min(n, 5), list = Array.from({ length: k }, (_, i) => variantUnit(j.part.p, j.ctx.b.src, j.ctx.b.override ?? {}, j.ctx.b.seed + (j.ctx.b.parts.length > 3 ? 0 : j.part.index * 101) + (i + salt) * 7919, i + salt, j.L.floors));
  return Array.from({ length: n }, (_, i) => (i < k ? list[i] : list[(i * 2 + Math.floor(i / k)) % k]));
};

/** Share of the close tier's reach for secondary pieces; high quality keeps them further out. */
const reach = (j: Job, k: number) => (j.rich ? Math.min(1, k + 0.3) : k);

const roofMat = (j: Job): Material => (j.part.p.roofMat === 'glass' ? 'glass' : roofMaterial(j.part.p.roofMat));

export function buildLot(j: Job) {
  const { g, ctx, L, part } = j;
  const [FL, FR, BR, BL] = L.q!, { W, D, gf: G, floor: F, eave: E } = L;
  const X = (s: number, k: number): Vec2 => {
    const u = s / W, v = k / D;
    return [lerp(lerp(FL[0], FR[0], u), lerp(BL[0], BR[0], u), v), lerp(lerp(FL[1], FR[1], u), lerp(BL[1], BR[1], u), v)];
  };
  const P = (s: number, k: number, h: number): Vec3 => { const q = X(s, k); return [q[0], j.gy + h, q[1]]; };
  const fe = L.front, fwd: Vec2 = fe.n, rt: Vec2 = fe.t;
  const flat = L.rh <= 0, rh = L.rh, sk = ctx.skirtY - j.gy;
  const r = j.r;
  const sp = spans(j, fe), N = sp.length;
  const U = units(j, N);
  const edges = part.edges, exact = edges.length === 4;
  const rep = (nx: number, nz: number) => edges.reduce((b, e) => ((e.n[0] * nx + e.n[1] * nz) * e.len > (b.n[0] * nx + b.n[1] * nz) * e.len ? e : b));
  const sideE = exact ? [0, 1, 2, 3].map((k) => edges[(fe.i + k) % 4]) : [fe, rep(rt[0], rt[1]), rep(-fwd[0], -fwd[1]), rep(-rt[0], -rt[1])];
  const arc4 = sideE.map((e, i) => (exact || !i) && isArcade(j, e));
  const shop4 = sideE.map((e, i) => (exact || !i) && edgeActive(ctx.plan, e) && (e.len >= 2.5 || isArcade(j, e)));
  const R = ctx.plan.recess;

  // ----- longitudinal sections -----
  const xk = part.p.x, godown = part.p.style === 'godown';
  const through = L.dressed.has(sideE[2].i) && (shop4[2] || D > 14);
  let secs: Sec[];
  let rearKind = String(xk.rear), wellKind = String(xk.well);
  // a row-level seed keeps ridge lines and wells aligned along a terrace
  const mid = [(FL[0] + BR[0]) / 2, (FL[1] + BR[1]) / 2];
  const row = new Rng((Math.floor(mid[0] / 40) * 7349 + Math.floor(mid[1] / 40) * 9151) | 0);
  if (wellKind === 'auto') wellKind = row.chance(0.75) ? (r.chance(0.4) ? 'glazed' : 'open') : 'none';
  if (rearKind === 'auto') rearKind = row.chance(0.5) ? (r.chance(0.8) ? 'full' : 'low') : r.chance(0.6) ? 'low' : r.chance(0.6) ? 'terrace' : 'full';
  const keepRear = L.abut[2] >= 2 || L.quay;
  if (xk.rear === 'auto' && keepRear) rearKind = 'full';
  if (through || godown) rearKind = 'full';
  const S0 = U[0].house;
  const pitch = (len: number) => Math.min(rh, len * 0.5 * (L.quay ? 0.75 : 0.62));
  const kind: Sec['kind'] = flat ? 'flat' : 'gable';
  const wellFloor = L.floors > 1 ? (wellKind === 'glazed' ? E - 0.6 : Math.max(G, E - F * 1.5)) : G;
  let rearSec: (i: number) => Sec[] = () => [];
  if (godown || flat) {
    const n = flat ? 1 : Math.max(1, Math.round(D / 14));
    secs = Array.from({ length: n }, (_, i) => ({ a: (D * i) / n, b: (D * (i + 1)) / n, kind, h: E, rise: flat ? 0 : pitch(D / n) }));
  } else if (D < 15 || (wellKind === 'none' && D < 17)) {
    secs = [{ a: 0, b: D, kind, h: E, rise: pitch(D) }];
  } else {
    const well = wellKind === 'none' || L.floors < 2 ? 0 : clamp(D * 0.14, 2.6, 4);
    const a = well ? clamp(Math.round(D * 0.23) * 2, 8, 12) : D / Math.max(2, Math.ceil(D / 13));
    secs = [{ a: 0, b: a, kind, h: E, rise: pitch(a) }];
    let b = a;
    const rest = D - a - well;
    if (well) { secs.push({ a, b: a + well, kind: 'well', h: wellFloor, rise: 0 }); b += well; }
    let backLen = rest;
    if (!through && rest > 13) { const c = b + rest * 0.5; secs.push({ a: b, b: c, kind, h: E, rise: pitch(c - b) }); b = c; backLen = D - b; }
    const mk = (kd: string): Sec[] => {
      const lowH = L.floors > 2 ? E - F : E;
      if (kd === 'terrace' && L.floors > 1) return [{ a: b, b: D, kind: 'flat', h: L.floors > 3 ? G + F : G, rise: 0 }];
      if (kd === 'low') return [{ a: b, b: D, kind: 'shed', h: Math.max(G, lowH - (L.floors > 1 ? 1.3 : 0.4)), rise: clamp(backLen * 0.22, 0.8, 2) }];
      return [{ a: b, b: D, kind: 'gable', h: E, rise: pitch(backLen) }];
    };
    const fixed = xk.rear !== 'auto' || through || keepRear;
    rearSec = (i) => mk(fixed ? rearKind : ['terrace', 'low', 'full'][U[i].seed % 3]);
    if (N === 1) rearSec = () => mk(rearKind);
  }
  const back = S0?.back && L.floors > 2 && secs[0].b > S0.back + 4 ? S0.back : 0;
  if (back) {
    const q = secs[0];
    secs = [{ a: 0, b: back, kind: 'flat', h: E - F, rise: 0, deck: true }, { ...q, a: back, rise: q.kind === 'flat' ? 0 : pitch(q.b - back) }, ...secs.slice(1)];
  }
  const per: Sec[][] = U.map((u, i) => {
    const s = [...secs, ...rearSec(i)];
    if (u.crown === 'gable' && !flat && godown) return [{ a: 0, b: D, kind: 'cross', h: E, rise: Math.min(rh, (sp[i][1] - sp[i][0]) * 0.36) }];
    return s;
  });

  // ----- ground storey -----
  if (ctx.plan.walkable) groundStorey(ctx, part);
  else {
    const ring = groundRing(ctx, part);
    for (const e of exact ? edges : [fe]) {
      const isShop = (edgeActive(ctx.plan, e) && (e.len >= 2.5 || isArcade(j, e))) || ctx.frontages.some((f) => f.edge === e.i && f.part === part.index);
      if (isShop) { shopfront(j, e, ring, (i) => (e === fe ? U[i % N] : U[0]), G, e === fe); flush(j, reach(j, 0.6)); }
    }
  }

  // ----- helpers for walls -----
  const ab = L.abut.map((v, i) => (L.exposed[i] ? 0 : L.cover(v)));
  const hidden = (side: number) => (ab[side] >= 2 ? Math.max(0, ab[side] - (ab[side] > 6 ? 1.5 : 0.3)) : sk);
  const wallQ = (s0: number, k0: number, s1: number, k1: number, h0: number, h1a: number, h1b: number, wx: number, wz: number, ao0 = 0.85, ao1 = 1) => {
    if (Math.max(h1a, h1b) <= h0 + 0.02) return;
    face(g, P(s0, k0, h0), P(s1, k1, h0), P(s1, k1, Math.max(h0, h1b)), P(s0, k0, Math.max(h0, h1a)), wx, 0, wz, [ao0, ao0, ao1, ao1]);
  };
  const secTop = (q: Sec) => (q.kind === 'shed' ? [q.h + q.rise, q.h] : [q.h, q.h]);

  // ----- outer side walls -----
  const fullCap = j.dcap; if (j.d) { const c = closeUsed(j); j.dcap = c + (fullCap - c) * 0.3; }
  for (const side of [1, 3]) {
    const s = side === 1 ? W : 0, sg = side === 1 ? 1 : -1, prof = per[side === 1 ? N - 1 : 0], u = U[side === 1 ? N - 1 : 0];
    const nx = rt[0] * sg, nz = rt[1] * sg;
    const dressed = L.dressed.has(sideE[side].i) && ab[side] < 2;
    const open = !!L.exposed[side] && !dressed, col = open ? LIT_FLANK : u.house?.flank ?? (dressed || u.house ? u.wall : flankCol(u.wall));
    const base = ctx.plan.walkable ? G : hidden(side);
    const kA = arc4[0] ? R : 0, kB = arc4[2] ? D - R : D;
    for (const q of prof) {
      const [t0, t1] = secTop(q);
      // lower part is trimmed where arcades pass
      const cutLo = (arc4[side] ? G : base);
      g.baseSlot = dressed ? j.wash : j.clean;
      m(j, 'plaster', col);
      const flankOn = j.q > 0 && !dressed && g.triCount < j.cap && q.kind !== 'well' && q.b - q.a > 3;
      const flankAll = flankOn && !arc4[side] && !shop4[side] && !ctx.plan.walkable && base < G && q.a >= kA && q.b <= kB;
      if (open && j.q && !arc4[side] && !shop4[side] && !ctx.plan.walkable) {
        const a2 = Math.max(q.a, kA), b2 = Math.min(q.b, kB);
        if (b2 - a2 > 0.5) litFlank(j, side === 1 ? frameBetween(X(s, a2), X(s, b2), j.gy) : frameBetween(X(s, b2), X(s, a2), j.gy), base, q.h, G, (u.seed + side * 31) | 0, q === prof[0], side === 1 ? 0 : 1);
        g.baseSlot = j.clean; m(j, 'plaster', col, 1, 0.1);
        if (a2 > q.a) wallQ(s, q.a, s, a2, G, t0, q.kind === 'shed' ? t0 + ((t1 - t0) * (a2 - q.a)) / (q.b - q.a) : t0, nx, nz);
        if (b2 < q.b) wallQ(s, b2, s, q.b, G, q.kind === 'shed' ? t0 + ((t1 - t0) * (b2 - q.a)) / (q.b - q.a) : t1, t1, nx, nz);
        wallQ(s, a2, s, b2, q.h, q.kind === 'shed' ? t0 + ((t1 - t0) * (a2 - q.a)) / (q.b - q.a) : t0, q.kind === 'shed' ? t0 + ((t1 - t0) * (b2 - q.a)) / (q.b - q.a) : t1, nx, nz);
        if (q.kind === 'gable') face3(g, P(s, q.a, q.h), P(s, q.b, q.h), P(s, (q.a + q.b) / 2, q.h + q.rise), nx, 0, nz);
        if (q.kind === 'flat') wallQ(s, q.a, s, q.b, q.h, q.h + 1, q.h + 1, nx, nz);
        continue;
      }
      if (!arc4[side] && !shop4[side] && !flankAll) {
        const a2 = Math.max(q.a, kA), b2 = Math.min(q.b, kB);
        if (!ctx.plan.walkable && b2 > a2 && base < G) wallQ(s, a2, s, b2, base, G, G, nx, nz, 0.75, 0.9);
      }
      const lo2 = Math.max(G, cutLo);
      if (dressed && q.kind !== 'well' && !q.deck && q.b - q.a > 3) {
        const nf = Math.floor((q.h - G) / F + 0.05);
        const top = G + nf * F;
        wallQ(s, q.a, s, q.b, top, t0, t1, nx, nz);
        if (nf > 0) {
          const fr = side === 1 ? frameBetween(X(s, q.a), X(s, q.b), j.gy + G) : frameBetween(X(s, q.b), X(s, q.a), j.gy + G);
          const c = Math.max(1, Math.round(fr.len / 6.5)), w = fr.len / c;
          for (let i = 0; i < c; i++) { facade(j, sub(fr, w * i, w * (i + 1)), u, nf, F, c * nf > 8); flush(j, reach(j, 0.6)); }
          g.baseSlot = j.wash; m(j, 'plaster', col);
        }
      } else if (flankOn && q.h - lo2 > 1.5) {
        const fr = side === 1 ? frameBetween(X(s, q.a), X(s, q.b), j.gy) : frameBetween(X(s, q.b), X(s, q.a), j.gy);
        flank(j, fr, col, flankAll ? base : lo2, q.h, F, G, (u.seed + side * 31 + Math.round(q.a)) | 0, ab[side] < 2 && !L.exposed[side] && !u.house?.blank);
        m(j, 'plaster', col); wallQ(s, q.a, s, q.b, q.h, t0, t1, nx, nz);
      } else {
        wallQ(s, q.a, s, q.b, lo2, t0, t1, nx, nz);
        if (j.q && g.triCount < j.cap && !dressed && !u.house?.blank && ab[side] < 2 && !L.exposed[side] && q.kind !== 'well' && q.b - q.a > 4) {
          // a few windows on otherwise exposed flanks
          const fr = side === 1 ? frameBetween(X(s, q.a), X(s, q.b), j.gy) : frameBetween(X(s, q.b), X(s, q.a), j.gy);
          const c = Math.floor(fr.len / 4);
          for (let y = G; y + 2.4 <= q.h; y += F) for (let i = 0; i < c; i++) { const x = ((i + 0.5) * fr.len) / c; g.pane(fr, j.rear, x - 0.55, y + 0.9, x + 0.55, y + 2.2, 0.03, { bars: true }); }
        }
      }
      g.baseSlot = dressed ? j.wash : j.clean; m(j, 'plaster', col);
      if (q.kind === 'gable') face3(g, P(s, q.a, q.h), P(s, q.b, q.h), P(s, (q.a + q.b) / 2, q.h + q.rise), nx, 0, nz);
      if (q.kind === 'flat' && j.ctx.lod < 2) wallQ(s, q.a, s, q.b, q.h, q.h + 1, q.h + 1, nx, nz);
    }
    flush(j, reach(j, 0.4));
  }

  j.dcap = fullCap;
  // ----- front elevation -----
  const nf = L.floors - 1;
  sp.forEach(([a, b], i) => {
    const u = U[i], f0 = sub(frameOf(fe, j.gy), a, b), q0 = per[i][0];
    if (!shop4[0] && !ctx.plan.walkable) { g.baseSlot = j.wash; m(j, 'plaster', u.wall); g.rect(f0, 0, sk, f0.len, G); }
    if (back) {
      facade(j, { ...f0, y: j.gy + G }, u, nf - 1, F);
      crown(j, { ...f0, y: j.gy + E - F }, u, true);
      const t = partUnit(u, { crown: 'eave', sign: 'none', upper: undefined, panel: undefined, arch: undefined, shade: undefined, hood: false, group: 1, win: [0.8, 0.75], sill: 0.1, split: [5, 2], pattern: 'punched', orn: 0.1, ...u.house?.top }, 977);
      facade(j, frameBetween(X(a, back), X(b, back), j.gy + E - F), t, 1, F);
      crown(j, frameBetween(X(a, back), X(b, back), j.gy + E), t, flat);
    } else {
      if (nf > 0) facade(j, { ...f0, y: j.gy + G }, u, nf, F, N * nf > 24 && i % 2 === 1);
      crown(j, { ...f0, y: j.gy + E }, u, flat || q0.kind === 'flat');
    }
    flush(j, reach(j, 0.7));
  });

  // ----- rear elevation -----
  sp.forEach(([a, b], i) => {
    const prof = per[i], q = prof[prof.length - 1], u = U[i];
    const f = frameBetween(X(b, D), X(a, D), j.gy);
    const base = shop4[2] || ctx.plan.walkable ? G : ab[2] >= 2 ? Math.min(hidden(2), G) : sk;
    if (base >= q.h) return;
    if (through || (godown && L.dressed.has(sideE[2].i))) {
      if (base < G) { g.baseSlot = j.wash; m(j, 'plaster', u.wall); g.rect(f, 0, base, f.len, G); }
      const n = Math.round((q.h - G) / F);
      if (n > 0) facade(j, { ...f, y: j.gy + G }, u, n, F, N * n > 12);
      if (q.kind === 'flat') crown(j, { ...f, y: j.gy + q.h }, { ...u, crown: 'parapet' }, true);
    } else {
      const col = rearCol(u.wall);
      if (L.exposed[2] && j.q) litFlank(j, f, base, q.h, G, u.seed, i === 0, 0);
      else rearWall(j, f, col, base, q.h, F, G, u.seed, base <= 0);
      if (q.kind === 'flat') { m(j, 'plaster', col); g.rect(f, 0, q.h, f.len, q.h + 1); }
    }
    flush(j, reach(j, through ? 0.6 : 0.4));
  });

  // ----- roofs and internal steps -----
  const rm = roofMat(j);
  sp.forEach(([a, b], i) => {
    const u = U[i], prof = per[i], rr = new Rng(u.seed ^ 0x77);
    const walled = back ? (u.house?.top?.crown ?? 'eave') === 'eave' : u.crown === 'eave' || u.crown === 'gable';
    const q1 = back ? 1 : 0;
    g.baseSlot = j.dry;
    prof.forEach((q, qi) => {
      const nxq = prof[qi + 1];
      const tiles = () => { g.baseSlot = j.dry; g.surf({ mat: rm, color: u.roof, glow: godown ? 0.06 : 0 }); };
      // step to the next section
      if (nxq && !q.deck) {
        const t0 = secTop(q)[1], t1 = secTop(nxq)[0];
        if (Math.abs(t0 - t1) > 0.05) {
          const hiFirst = t0 > t1, lo2 = Math.min(t0, t1), hi2 = Math.max(t0, t1);
          const f = hiFirst ? frameBetween(X(b, q.b), X(a, q.b), j.gy) : frameBetween(X(a, q.b), X(b, q.b), j.gy);
          g.baseSlot = j.dry; m(j, 'plaster', rearCol(u.wall));
          const well = q.kind === 'well' || nxq.kind === 'well';
          g.rect(f, 0, lo2, f.len, hi2, 0, undefined, well ? 0.45 : 0.75, 1);
          if (j.q && hi2 - lo2 > 2.8) {
            const mid = f.len / 2, y = hi2 - 2.6;
            g.pane(f, j.rear, mid - 1.3, y, mid + 1.3, y + 1.6, 0.03, { bars: true, seed: u.seed % 250 });
            if (!well) { g.baseSlot = j.dry; ac(j, f, mid + (u.seed % 2 ? -1.4 : 1.4), lo2 + 0.1, 0.3); }
          }
        }
      }
      const ext0 = qi === q1 && walled && ctx.lod < 2 ? (back ? 0.6 : godown ? 1.3 : u.zone === 'telok' || u.style === 'early' ? 1.15 : 1.0) : 0;
      const last = qi === prof.length - 1;
      const ext1 = (last ? ab[2] < 2 : prof[qi + 1].kind === 'well') && ctx.lod < 2 ? 0.45 : 0;
      const extW = qi > 0 && prof[qi - 1].kind === 'well' && q.kind === 'gable' ? 0.4 : 0;
      switch (q.kind) {
        case 'gable': {
          const mid = (q.a + q.b) / 2, k = q.rise / (mid - q.a), e0 = ext0 || extW;
          tiles();
          const c1 = P(a, mid, q.h + q.rise), c2 = P(b, mid, q.h + q.rise);
          const A0r = P(a, q.a - e0, q.h - e0 * k), B0r = P(b, q.a - e0, q.h - e0 * k), A1r = P(b, q.b + ext1, q.h - ext1 * k), B1r = P(a, q.b + ext1, q.h - ext1 * k);
          const rs = (u.seed & 0xffff) + qi * 7, glowR = godown ? 0.06 : 0;
          roofSlope(j, rm, u.roof, A0r, B0r, c2, c1, rs, e0 ? 1 : 0.75, 1, glowR);
          roofSlope(j, rm, u.roof, A1r, B1r, c1, c2, rs + 3, 0.95, 1, glowR);
          if (ctx.lod === 2) break;
          const dd = j.q && rm === 'clay' ? fine(j) : null;
          if (dd) {
            const ins = godown ? 0.05 : 0.3;
            const eco = j.rich < 0.5;
            if (qi === q1 || !eco) tileRelief(j, dd, u.roof, A0r, B0r, c2, c1, rs, ins, ins, qi === q1 ? (eco ? 3 : 99) : 2.5, e0 > 0);
            if ((last && !eco) || (qi === 0 && !eco)) tileRelief(j, dd, u.roof, A1r, B1r, c1, c2, rs + 3, ins, ins, 2.5, ext1 > 0);
          }
          // overhang undersides
          m(j, 'timber', '#6e5a4a', 0.5);
          if (e0) face(g, P(a, q.a - e0, q.h - e0 * k - 0.08), P(b, q.a - e0, q.h - e0 * k - 0.08), P(b, q.a, q.h - 0.1), P(a, q.a, q.h - 0.1), 0, -1, 0);
          if (ext1) face(g, P(a, q.b + ext1, q.h - ext1 * k - 0.08), P(b, q.b + ext1, q.h - ext1 * k - 0.08), P(b, q.b, q.h - 0.1), P(a, q.b, q.h - 0.1), 0, -1, 0);
          if (ext0 && back) { m(j, 'paint', mixHex(u.trim, u.frame, 0.4)); wallQ(a, q.a - e0, b, q.a - e0, q.h - e0 * k - 0.14, q.h - e0 * k + 0.02, q.h - e0 * k + 0.02, fwd[0], fwd[1]); }
          else if (ext0) {
            const ye = q.h - e0 * k;
            m(j, 'paint', mixHex(u.trim, u.frame, 0.4)); wallQ(a, q.a - e0, b, q.a - e0, ye - 0.14, ye + 0.02, ye + 0.02, fwd[0], fwd[1]);
            if (j.q) {
              // close the ends of the overhang
              m(j, 'timber', '#5e4c3e', 0.8);
              for (const [s, sg] of [[a, -1], [b, 1]]) face(g, P(s, -e0, ye - 0.12), P(s, 0, q.h - 0.12), P(s, 0, q.h), P(s, -e0, ye), rt[0] * sg, 0, rt[1] * sg);
              const f = sub(frameOf(fe, j.gy + q.h), a, b), tc = mixHex('#5a4638', u.frame, 0.3);
              m(j, 'timber', tc, 0.75);
              const deep = u.zone === 'telok' || u.style === 'transitional' || u.style === 'early';
              for (const x of [0.14, f.len - 0.14]) {
                const drop = deep ? 1.3 : 1.0;
                g.box(f, x - 0.07, -drop, 0, x + 0.07, -0.1, 0.16, 1 | 4 | 8);
                g.beam(at(f, x, -drop + 0.1, 0.12), at(f, x, -e0 * 0.8 * k - 0.12, e0 * 0.8), 0.06, 4);
                if (dd) { dm(dd, 'timber', tc, 0.75); dd.beam(at(f, x, -0.55, 0.12), at(f, x, -0.55, 0.12 + (e0 * 0.8 - 0.12) * ((drop - 0.65) / (drop - 0.22 - e0 * 0.8 * k))), 0.045, 4); }
              }
              // exposed rafters
              m(j, 'timber', '#54443a', 0.7);
              for (let s = a + 0.5; s < b - 0.3; s += 0.6) {
                const k0 = q.a - e0 + 0.04, y0 = q.h - (e0 - 0.04) * k - 0.2, y1 = q.h - 0.24;
                face(g, P(s + 0.04, k0, y0), P(s + 0.04, 0, y1), P(s + 0.04, 0, y1 + 0.14), P(s + 0.04, k0, y0 + 0.13), rt[0], 0, rt[1]);
                face(g, P(s - 0.04, k0, y0), P(s - 0.04, 0, y1), P(s - 0.04, 0, y1 + 0.14), P(s - 0.04, k0, y0 + 0.13), -rt[0], 0, -rt[1]);
                face(g, P(s - 0.04, k0, y0), P(s + 0.04, k0, y0), P(s + 0.04, 0, y1), P(s - 0.04, 0, y1), 0, -1, 0);
              }
              if (dd) {
                // purlin and gutter
                dm(dd, 'timber', tc, 0.7); dd.beam(at(f, 0, -e0 * 0.55 * k - 0.28, e0 * 0.55), at(f, f.len, -e0 * 0.55 * k - 0.28, e0 * 0.55), 0.07, 4);
                if (hash(u.seed, 11) < 0.6) { dm(dd, 'metal', '#6a6660'); dd.box(f, 0, -e0 * k - 0.12, e0, f.len, -e0 * k - 0.01, e0 + 0.12, 1 | 32); }
              }
            }
          }
          // ridge capping
          const rc = rr.chance(0.5) ? shadeHex(u.roof, 0.8) : '#a39d92';
          m(j, 'concrete', rc);
          const yr = q.h + q.rise;
          if (dd && j.rich) { dm(dd, 'concrete', rc); dd.beam(P(a, mid, yr + 0.2), P(b, mid, yr + 0.2), 0.1, 6); }
          slope(g, P(a, mid - 0.2, yr - 0.2 * k + 0.04), P(b, mid - 0.2, yr - 0.2 * k + 0.04), P(b, mid, yr + 0.2), P(a, mid, yr + 0.2));
          slope(g, P(b, mid + 0.2, yr - 0.2 * k + 0.04), P(a, mid + 0.2, yr - 0.2 * k + 0.04), P(a, mid, yr + 0.2), P(b, mid, yr + 0.2));
          // party-wall firebreaks
          const fb = (s: number, dir: number) => {
            const t = s === a ? 0.28 : -0.28, up = 0.38;
            m(j, 'plaster', dir ? mixHex(u.wall, '#a8a49a', 0.4) : '#b6b2a8');
            for (const [k0, h0, k1, h1] of [[q.a, q.h, mid, yr], [mid, yr, q.b, q.h]]) {
              face(g, P(s, k0, h0 - 0.05), P(s, k1, h1 - 0.05), P(s, k1, h1 + up), P(s, k0, h0 + up), rt[0] * (t > 0 ? -1 : 1), 0, rt[1] * (t > 0 ? -1 : 1));
              const o = s + t;
              face(g, P(o, k0, h0 - 0.05), P(o, k1, h1 - 0.05), P(o, k1, h1 + up), P(o, k0, h0 + up), rt[0] * (t > 0 ? 1 : -1), 0, rt[1] * (t > 0 ? 1 : -1), [0.75, 0.75, 1, 1]);
              face(g, P(s, k0, h0 + up), P(o, k0, h0 + up), P(o, k1, h1 + up), P(s, k1, h1 + up), 0, 1, 0);
            }
            wallQ(s, q.a, s + t, q.a, q.h, q.h + up, q.h + up, fwd[0], fwd[1]);
            if (j.q) wallQ(s, q.b, s + t, q.b, q.h, q.h + up, q.h + up, -fwd[0], -fwd[1]);
            if (dd && (qi === 0 || j.rich >= 0.5)) {
              // rounded coping
              dm(dd, 'concrete', '#b0aca2');
              const c = s + t / 2;
              dd.beam(P(c, q.a, q.h + up), P(c, mid, yr + up), 0.17, j.rich ? 6 : 4); if (j.rich) dd.beam(P(c, mid, yr + up), P(c, q.b, q.h + up), 0.17, 6);
            }
          };
          if (!godown && (j.q || i === 0 || i % 2 === 0)) { fb(a, i === 0 && ab[3] < 2 ? 1 : 0); if (i === N - 1) fb(b, ab[1] < 2 ? 1 : 0); }
          // skylight or jack roof
          if (j.q && qi > q1 && rr.chance(0.3)) {
            const s0 = a + (b - a) * 0.3, s1 = a + (b - a) * 0.7, k0 = lerp(mid, q.b, 0.3), k1 = lerp(mid, q.b, 0.7);
            const H = (kk: number) => yr - (kk - mid) * k + 0.08;
            g.surf({ mat: 'glass', color: '#56585a', glow: 0.2 }); slope(g, P(s1, k1, H(k1)), P(s0, k1, H(k1)), P(s0, k0, H(k0)), P(s1, k0, H(k0)));
          } else if (j.q && qi === q1 && (u.house?.jack ?? (u.crown === 'eave' && rr.chance(0.1)))) {
            // small raised jack roof on the ridge
            const s0 = a + 1, s1 = b - 1, l = 1.2;
            m(j, 'shutter', '#4a3c32'); wallQ(s0, mid - l, s1, mid - l, yr - l * k, yr + 0.1, yr + 0.1, fwd[0], fwd[1]); wallQ(s0, mid + l, s1, mid + l, yr - l * k, yr + 0.1, yr + 0.1, -fwd[0], -fwd[1]);
            wallQ(s0, mid - l, s0, mid + l, yr - l * k, yr + 0.1, yr + 0.1, -rt[0], -rt[1]); wallQ(s1, mid - l, s1, mid + l, yr - l * k, yr + 0.1, yr + 0.1, rt[0], rt[1]);
            tiles(); slope(g, P(s0 - 0.2, mid - l - 0.2, yr), P(s1 + 0.2, mid - l - 0.2, yr), P(s1 + 0.2, mid, yr + 0.8), P(s0 - 0.2, mid, yr + 0.8));
            slope(g, P(s1 + 0.2, mid + l + 0.2, yr), P(s0 - 0.2, mid + l + 0.2, yr), P(s0 - 0.2, mid, yr + 0.8), P(s1 + 0.2, mid, yr + 0.8));
          }
          break;
        }
        case 'cross': {
          const mid = (a + b) / 2, e0 = qi === 0 ? 0.6 : 0, e1 = last ? 0.6 : 0, rise = q.rise;
          tiles();
          slope(g, P(a, q.b + e1, q.h), P(a, q.a - e0, q.h), P(mid, q.a - e0, q.h + rise), P(mid, q.b + e1, q.h + rise));
          slope(g, P(b, q.a - e0, q.h), P(b, q.b + e1, q.h), P(mid, q.b + e1, q.h + rise), P(mid, q.a - e0, q.h + rise));
          if (qi === 0 || last) {
            m(j, 'timber', '#6e5a4a', 0.5);
            for (const s of [a, b]) { face(g, P(s, q.b + e1, q.h - 0.06), P(s, q.a - e0, q.h - 0.06), P(mid, q.a - e0, q.h + rise - 0.06), P(mid, q.b + e1, q.h + rise - 0.06), 0, -1, 0); }
          }
          g.baseSlot = j.wash; m(j, 'plaster', u.wall);
          if (qi === 0) { face3(g, P(a, q.a, q.h), P(b, q.a, q.h), P(mid, q.a, q.h + rise), fwd[0], 0, fwd[1]); if (j.q) { m(j, 'shutter', u.frame); g.rect(sub(frameOf(fe, j.gy + q.h), a, b), (b - a) / 2 - 0.4, 0.4, (b - a) / 2 + 0.4, Math.min(1.2, rise * 0.6), 0.03); g.baseSlot = j.wash; } }
          if (last) { m(j, 'plaster', u.wall); face3(g, P(a, q.b, q.h), P(b, q.b, q.h), P(mid, q.b, q.h + rise), -fwd[0], 0, -fwd[1]); }
          break;
        }
        case 'shed': {
          const k = q.rise / (q.b - q.a), metal = rr.chance(0.35);
          const sc = metal ? mixHex(u.roof, '#8a8680', rr.chance(0.5) ? 0.7 : 0.15) : u.roof;
          roofSlope(j, metal ? 'metal' : rm, sc, P(b, q.b + ext1, q.h - ext1 * k), P(a, q.b + ext1, q.h - ext1 * k), P(a, q.a, q.h + q.rise), P(b, q.a, q.h + q.rise), (u.seed & 0xffff) + 50, 1, 0.8);
          if (ext1 && j.q) { m(j, 'timber', '#6e5a4a', 0.5); face(g, P(a, q.b + ext1, q.h - ext1 * k - 0.06), P(b, q.b + ext1, q.h - ext1 * k - 0.06), P(b, q.b, q.h - 0.06), P(a, q.b, q.h - 0.06), 0, -1, 0); }
          break;
        }
        case 'well': {
          if (wellKind === 'glazed') g.surf({ mat: 'glass', color: '#5c5c5a', glow: 0.15 }); else m(j, 'paving', '#7a766e', 0.45);
          face(g, P(a, q.a, q.h), P(b, q.a, q.h), P(b, q.b, q.h), P(a, q.b, q.h), 0, 1, 0);
          // party walls flank the well up to eave height
          for (const [s, sg, outer] of [[a, 1, i === 0], [b, -1, i === N - 1]] as [number, number, boolean][]) {
            g.baseSlot = j.dry; m(j, 'plaster', '#a9a59b');
            wallQ(s, q.a, s, q.b, q.h, E + 0.3, E + 0.3, rt[0] * sg, rt[1] * sg, 0.45, 0.95);
            if (outer) { const nb = ab[sg > 0 ? 3 : 1]; wallQ(s, q.a, s, q.b, nb < 2 && L.exposed[sg > 0 ? 3 : 1] ? sk : Math.max(q.h, Math.min(E - 0.5, nb - 1)), E + 0.3, E + 0.3, -rt[0] * sg, -rt[1] * sg); }
            else if (sg > 0) wallQ(s, q.a, s, q.b, E - 1, E + 0.3, E + 0.3, -rt[0], -rt[1]);
            if (ctx.lod < 2 && (sg > 0 || outer)) face(g, P(s, q.a, E + 0.3), P(s + 0.25 * sg, q.a, E + 0.3), P(s + 0.25 * sg, q.b, E + 0.3), P(s, q.b, E + 0.3), 0, 1, 0);
          }
          break;
        }
        case 'flat': {
          const isExt = qi > 0;
          if (isExt || rm === 'clay') m(j, 'membrane', '#86837c'); else m(j, rm, u.roof);
          face(g, P(a, q.a, q.h), P(b, q.a, q.h), P(b, q.b, q.h), P(a, q.b, q.h), 0, 1, 0, [0.8, 0.8, 0.9, 0.9]);
          if (ctx.lod === 2) break;
          const ph = q.h + 1; g.baseSlot = j.dry; m(j, 'plaster', rearCol(u.wall));
          wallQ(a + 0.2, q.a, a + 0.2, q.b, q.h, ph, ph, rt[0], rt[1], 0.7); wallQ(b - 0.2, q.a, b - 0.2, q.b, q.h, ph, ph, -rt[0], -rt[1], 0.7);
          if (i > 0) wallQ(a + 0.2, q.a, a + 0.2, q.b, q.h, ph, ph, -rt[0], -rt[1]);
          if (last) wallQ(a, q.b - 0.2, b, q.b - 0.2, q.h, ph, ph, fwd[0], fwd[1], 0.7);
          if (!j.q) break;
          face(g, P(a, q.a, ph), P(a + 0.2, q.a, ph), P(a + 0.2, q.b, ph), P(a, q.b, ph), 0, 1, 0);
          face(g, P(b, q.a, ph), P(b - 0.2, q.a, ph), P(b - 0.2, q.b, ph), P(b, q.b, ph), 0, 1, 0);
          if (last) face(g, P(a, q.b, ph), P(b, q.b, ph), P(b, q.b - 0.2, ph), P(a, q.b - 0.2, ph), 0, 1, 0);
          if (!q.deck) dressDeck(j, X, a, b, q.a, q.b, q.h, rr, isExt);
          break;
        }
      }
      // wall between neighbouring units with different rear heights
      if (i > 0 && qi >= secs.length) {
        const o = per[i - 1][qi] ?? per[i - 1][per[i - 1].length - 1];
        const [p0, p1] = secTop(q), [o0, o1] = secTop(o);
        g.baseSlot = j.dry; m(j, 'plaster', '#a9a59b');
        const l = Math.min(p0, p1, o0, o1) - 0.05;
        if (p0 > o0 + 0.05 || p1 > o1 + 0.05) wallQ(a, q.a, a, q.b, l, p0, p1, -rt[0], -rt[1]);
        if (o0 > p0 + 0.05 || o1 > p1 + 0.05) wallQ(a, Math.max(q.a, o.a), a, Math.min(q.b, o.b), l, o0, o1, rt[0], rt[1]);
        if (q.kind === 'gable' && (o.kind !== 'gable' || p0 > o0)) face3(g, P(a, q.a, q.h), P(a, q.b, q.h), P(a, (q.a + q.b) / 2, q.h + q.rise), -rt[0], 0, -rt[1]);
        if (o.kind === 'gable' && (o.kind !== q.kind || o0 > p0) && o.a === q.a) face3(g, P(a, o.a, o.h), P(a, o.b, o.h), P(a, (o.a + o.b) / 2, o.h + o.rise), rt[0], 0, rt[1]);
      }
    });
    flush(j, reach(j, 0.5));
  });
}

const sub = (f: Frame, a: number, b: number): Frame => ({ ...f, x: f.x + f.tx * a, z: f.z + f.tz * a, len: b - a });

function dressDeck(j: Job, X: (s: number, k: number) => Vec2, a: number, b: number, k0: number, k1: number, h: number, r: Rng, ext: boolean) {
  const g = j.g, y = j.gy + h, t = j.L.front.t, w = b - a, len = k1 - k0;
  if (w < 3 || len < 3) return;
  const kind = j.part.p.top;
  const blk = (s: number, k: number, hh: number, su: number, sv: number) => { const q = X(s, k); g.block(q[0], y, q[1], su, hh, sv, t[0], t[1]); };
  if (kind !== 'auto' && kind !== 'none' && !ext) {
    j.ctx.addRoof({ poly: orient([X(a, k0), X(b, k0), X(b, k1), X(a, k1)]), holes: [], y, parapet: 1, part: j.part, blocked: [], kind });
    return;
  }
  const roll = kind === 'garden' ? 1 : r.next();
  if (!ext && len > 6 && r.chance(0.75)) {
    // stair head set back from the street
    m(j, 'plaster', '#a9a59c'); blk(a + 1.6, Math.min(k1 - 2.5, k0 + Math.max(5, len * 0.45)), 2.7, 2.4, 3.4);
  }
  if (roll > 0.75 && len > 4) {
    m(j, 'timber', '#7a5e48'); blk((a + b) / 2, k1 - Math.min(3, len / 2), 0.08, w - 1, Math.min(5, len - 1));
    m(j, 'foliage', '#4e6a3a');
    blk(a + 0.7, k1 - 2, 0.8, 0.6, 3); blk(b - 0.7, k1 - 1.2, 0.9, 0.7, 1.4);
    if (j.q > 1) { const q = X((a + b) / 2, k0 + len * 0.4); m(j, 'timber', '#5a4a3c'); for (const dx of [-1.4, 1.4]) g.cyl(...off(q, t, dx, y), 0.06, 2.5, 4); m(j, 'fabric', '#b9ae98'); g.block(...off(q, t, 0, y + 2.5), 3, 0.06, 2.5, t[0], t[1], 63); }
  } else {
    const n = j.q > 1 ? r.int(1, 4) : 2;
    for (let i = 0; i < n; i++) { m(j, 'paint', '#b8b5ab'); blk(a + 0.9 + (i % 3) * 1.15, k1 - 0.9 - Math.floor(i / 3) * 0.8, 0.65, 0.85, 0.4); }
    if (r.chance(0.25)) { const q = X(b - 1, k0 + len * 0.6); m(j, 'metal', '#9a9c9a'); g.cyl(q[0], y + 0.4, q[1], 0.6, 1.2, 8); }
  }
}
const off = (q: Vec2, t: Vec2, d: number, y: number): [number, number, number] => [q[0] + t[0] * d, y, q[1] + t[1] * d];

// ---------- irregular, multi-part and elevated footprints ----------
export function buildGeneral(j: Job) {
  const { g, ctx, L, part } = j, E = L.eave, rh = L.rh, p = part.p;
  const ground = part.onGround, base = ground ? L.gf : part.base;
  const sk = ctx.skirtY - j.gy, godown = p.style === 'godown';
  const nf = Math.max(ground ? 0 : 1, Math.round((E - base) / L.floor)), F = nf ? (E - base) / nf : L.floor;
  const ring = ground ? groundRing(ctx, part) : part.poly;
  const U0 = units(j, 1)[0];
  const perimeter = part.edges.reduce((a, e) => a + (L.dressed.has(e.i) ? e.len : 0), 0);
  const load = perimeter * nf;
  if (!ground) { g.baseSlot = j.dry; m(j, 'concrete', shadeHex(p.wall, 0.8), 0.55); g.cap(part.poly, part.y0, part.holes, true); }
  if (ground && ctx.plan.walkable) groundStorey(ctx, part);
  for (const e of [...part.edges, ...part.holeEdges]) {
    if (e.len < 0.05) continue;
    const f = frameOf(e, j.gy), dressed = !e.hole && L.dressed.has(e.i);
    const sp = spans(j, e), U = e === L.front ? units(j, sp.length) : godown || !dressed ? [U0] : units(j, sp.length, 0);
    const shop = ground && !e.hole && !ctx.plan.walkable && edgeActive(ctx.plan, e) && (e.len >= 2.5 || isArcade(j, e));
    const ea = e.ctx.exposed ? 0 : L.cover(e.ctx.abut);
    const lo = ground ? (ea >= 2 ? ea - 1 : sk) : base;
    if (shop) shopfront(j, e, ring, (i) => (e === L.front ? U[i] : U0), base, true);
    else if (lo < base) {
      let fr = f;
      if (ground && ctx.plan.recess >= 0.05 && !e.hole && !ctx.plan.walkable) { fr = frameBetween(ring[e.i], ring[(e.i + 1) % ring.length], j.gy); }
      if (!(ground && ctx.plan.walkable)) {
        if (ea < 2 && !e.ctx.exposed && !dressed && !e.hole && e.len > 3 && j.q && sp.length < 8) for (let i = 0; i < sp.length; i++) rearWall(j, sub(fr, (fr.len * i) / sp.length, (fr.len * (i + 1)) / sp.length), rearCol(p.wall), lo, base, L.floor, base, e.i * 31 + i + ctx.b.seed);
        else { g.baseSlot = dressed ? j.wash : e.ctx.exposed ? j.clean : j.dry; m(j, 'plaster', dressed ? U0.wall : e.ctx.exposed ? flankCol(p.wall) : rearCol(p.wall)); g.rect(fr, 0, lo, fr.len, base, 0, undefined, 0.75, 0.95); }
      }
    }
    flush(j, reach(j, shop ? 0.6 : 0.4));
    const up = Math.max(base, ground ? ea - 1.5 : base);
    if (up >= E) continue;
    if (!nf) continue;
    if (dressed) {
      sp.forEach(([a, b], i) => {
        const u = e === L.front ? U[i] : godown ? U0 : U[i % U.length];
        const fu = sub({ ...f, y: j.gy + base }, a, b);
        facade(j, fu, u, nf, F, load > (godown ? 600 : 260) || (load > 120 && !godown && e !== L.front));
        crown(j, { ...fu, y: j.gy + E }, u.crown === 'gable' ? { ...u, crown: 'eave' } : u, rh <= 0);
        flush(j, reach(j, e === L.front ? 0.7 : 0.6));
      });
    } else if (e.ctx.exposed && j.q && e.len > 1) {
      flank(j, f, flankCol(p.wall), up, E, F, base, (e.i * 31 + ctx.b.seed) | 0, false);
    } else if (ea < 2 && e.len > 3 && j.q && !e.hole && part.area < 700 && L.abut[2] < 2) {
      sp.forEach(([a, b], i) => rearWall(j, sub(f, a, b), rearCol(p.wall), up, E, F, base, e.i * 31 + i + ctx.b.seed, false));
    } else if (ea < 2 && e.len > 3) {
      if (fine(j) && e.len < 40) modelledFacade(ctx, f, j.rear, 3, 0, up, e.len, E, 0, base, { depth: 0.18, budget: 600 });
      else g.facadeRect(f, j.rear, 3, 0, up, e.len, E, 0, base, 0.85, 1);
    } else { g.baseSlot = e.ctx.exposed ? j.clean : j.dry; m(j, 'plaster', e.ctx.exposed ? flankCol(p.wall) : rearCol(p.wall)); g.rect(f, 0, up, e.len, E); }
    flush(j, reach(j, 0.4));
  }
  g.baseSlot = j.dry;
  const y = j.gy + E;
  if (rh <= 0) {
    g.surf(roofMat(j), p.roof); g.cap(part.poly, y, part.holes);
    if (ctx.lod < 2) { m(j, 'plaster', rearCol(p.wall)); for (const e of part.edges) if (!L.dressed.has(e.i)) { m(j, 'plaster', rearCol(p.wall)); const f = frameOf(e, y); g.box(f, 0, 0, -0.25, e.len, 1, 0, j.q ? 1 | 2 | 16 : 1); } }
    if (p.top !== 'none' && ctx.lod < 2) ctx.addRoof({ poly: part.poly, holes: part.holes, y, parapet: 1, part, blocked: part.covered });
    return;
  }
  generalRoof(j, y, rh, U0);
}

/** Repeating gable ranges clipped to any footprint, ridge parallel to the front (or across it for gabled godowns). */
function generalRoof(j: Job, y: number, rh: number, u: Unit) {
  const { g, L, part } = j, p = part.p, mat = roofMat(j), cross = u.crown === 'gable';
  const wide = !cross && part.obb.hu > 25, fr = wide ? part.obb.u : L.front.t, nr: Vec2 = wide ? part.obb.v : L.front.n;
  const t: Vec2 = cross ? L.front.n : fr, n: Vec2 = cross ? L.front.t : nr; // n points down the "front" slope
  const o = L.front.a, K = (q: Vec2) => -((q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1]), S = (q: Vec2) => (q[0] - o[0]) * t[0] + (q[1] - o[1]) * t[1];
  const ks = part.poly.map(K), k0 = Math.min(...ks), k1 = Math.max(...ks), D = k1 - k0;
  const count = Math.min(16, Math.max(1, Math.round(D / (cross ? 10 : p.style === 'godown' ? 14 : 11)))), len = D / count;
  const pitch = Math.min(0.62, rh / (len / 2));
  const H = (k: number) => { const c = Math.min(count - 1e-6, Math.max(0, (k - k0) / len)), f = c - Math.floor(c); return (0.5 - Math.abs(f - 0.5)) * len * pitch; };
  // triangulate once and slice each (convex) triangle, so concave plans stay closed
  const tr = triangulate(part.poly, part.holes), tris: { r: Vec2[]; lo: number; hi: number }[] = [];
  for (let q = 0; q < tr.idx.length; q += 3) { const r = [0, 1, 2].map((c) => tr.pts[tr.idx[q + c]]), kk = r.map(K); tris.push({ r, lo: Math.min(...kk), hi: Math.max(...kk) }); }
  const glow = p.style === 'godown' ? 0.06 : 0, slopeLen = Math.hypot(1, pitch);
  for (let i = 0; i < count * 2; i++) {
    const a = k0 + (i * len) / 2, b = a + len / 2, up = i % 2 ? -1 : 1;
    g.surf({ mat, color: shadeHex(p.roof, 0.94 + ((i >> 1) % 3) * 0.05), glow, scan: mat === 'clay' ? CLAY_ROOF : undefined });
    const nx = (n[0] * pitch * up) / slopeLen, nz = (n[1] * pitch * up) / slopeLen, ny = 1 / slopeLen;
    for (const T of tris) {
      if (T.hi <= a || T.lo >= b) continue;
      let r = T.r;
      if (T.lo < a) r = clipRing(r, o[0] - n[0] * a, o[1] - n[1] * a, -n[0], -n[1]);
      if (T.hi > b && r.length > 2) r = clipRing(r, o[0] - n[0] * b, o[1] - n[1] * b, n[0], n[1]);
      if (r.length < 3) continue;
      const base = g.vertexCount;
      for (const q of r) { const d = clamp(up > 0 ? K(q) - a : b - K(q), 0, len / 2); g.vtx(q[0], y + d * pitch, q[1], nx, ny, nz, up * S(q), d * slopeLen, 0.85 + (0.3 * d) / len); }
      for (let c = 1; c + 1 < r.length; c++) g.tri(base, base + c, base + c + 1);
    }
  }
  // close gables where walls cross the ridges
  g.baseSlot = j.wash; m(j, 'plaster', u.wall);
  for (const e of [...part.edges, ...part.holeEdges]) {
    const ka = K(e.a), kb = K(e.b); if (Math.abs(kb - ka) < 0.05) continue;
    const cuts = [0, 1];
    for (let i = 1; i < count * 2; i++) { const c = (k0 + (i * len) / 2 - ka) / (kb - ka); if (c > 0 && c < 1) cuts.push(c); }
    cuts.sort((x, z) => x - z);
    const at2 = (c: number, top: boolean): Vec3 => [lerp(e.a[0], e.b[0], c), y + (top ? H(lerp(ka, kb, c)) : 0), lerp(e.a[1], e.b[1], c)];
    for (let i = 0; i + 1 < cuts.length; i++) g.quad(at2(cuts[i], false), at2(cuts[i + 1], false), at2(cuts[i + 1], true), at2(cuts[i], true));
  }
  // overhanging eaves where a street front runs along the foot of a slope
  if (cross || u.crown !== 'eave') return;
  for (const e of part.edges) {
    if (!L.dressed.has(e.i) || e.len < 3 || Math.abs(K(e.a) - K(e.b)) > 0.6) continue;
    const k = K(e.a), h = H(k); if (h > 0.4) continue;
    const f = frameOf(e, y + h), o = 0.8, dr = o * pitch;
    g.baseSlot = j.dry;
    canopy(j, f, 0, e.len, 0.02, o, dr, mat, p.roof, 0.14);
  }
}
