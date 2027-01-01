import type { MeshBuilder, Surf } from '../_kit/kit';
import { shadedKind, crownFins, endFins, CROWN_PANEL, CORE_D, CORE_W, OPEN_H, PAIR_AT, PAIR_RUN, PAIR_SLIT, pairedStrip, pairWindow, SLIT, STRIP_AT, STRIP_EDGE, STRIP_JOG, STRIP_RUN, STUB_H, TANK_TOWER, crownInset, gableStyle, RECESSES, BAND_H, BAND_ROW, BAND_ROWS, BASE, BAYS, Cell, CROWN, FACES, FLOOR, MID, RECESS, RELIEF, TOP, type FaceLayout, type Tower } from './layout';
import { M } from './palette';
import { ROOF_THEME, roofEdge, roofSide } from './skygarden';
import { blk, cube, flat, front, pier, quadUV } from './shapes';

const rowY = (r: number) => BASE + r * FLOOR;
const ABOVE = BAND_ROW + BAND_ROWS, CEIL = MID + BAND_H;
/** Depth of the walkway inside each long face, and of the lobby inside each gable. */
const WALK = 3.5, LOBBY = 5.2;
const LAUNDRY = [M.clothA, M.clothB, M.clothC, M.clothD];
/** Faces of a box: each letter names a face to draw. */
const ALL = 'tbfklr';
const part = (b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: string) => {
  if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
  let skip = '';
  for (const c of ALL) if (!faces.includes(c)) skip += c;
  cube(b, s, x0, y0, z0, x1, y1, z1, skip);
};

function glazing(b: MeshBuilder, s: Surf, F: FaceLayout, k: number, r0: number, r1: number, z: number) {
  const w = F.piers[k + 1] - F.piers[k], x0 = F.piers[k] - F.t.L / 2, u = k * 16 + 2;
  front(b, s, x0, x0 + w, rowY(r0), rowY(r1), z, u, u + w);
}

/** The 26th-storey band: six openings, each under a pair of grey panels and split at its foot by a short stub. */
function band(b: MeshBuilder, F: FaceLayout) {
  const { t } = F, h = t.L / 2, lod = b.lod, head = MID + OPEN_H;
  const post = (x0: number, x1: number, y0: number, y1: number, cap: string) => {
    if (lod === 2) front(b, M.pier, x0, x1, y0, y1, 0);
    else if (lod === 1) { front(b, M.pier, x0, x1, y0, y1, 0); part(b, M.pierSide, x0, y0, -1.4, x1, y1, 0, 'lr' + cap); }
    else { pier(b, M.pier, M.pierSide, x0, x1, y0, y1, -1.4, 0); cube(b, M.pierSide, x0, y0, -1.4, x1, y1, -1.4, 'flrtb'); }
  };
  for (let p = 0; p <= BAYS; p++) {
    const c = F.piers[p] - h, x0 = Math.max(-h, c - F.left[BAND_ROW][p]), x1 = Math.min(h, c + F.right[BAND_ROW][p]);
    if (F.open[p]) { post(x0, x1, MID, MID + STUB_H, 't'); post(x0, x1, head, CEIL, 'b'); }
    else post(x0, x1, MID, CEIL, '');
  }
  for (let k = 0; k < BAYS; k++) {
    const x0 = F.piers[k] - h + F.right[BAND_ROW][k], x1 = F.piers[k + 1] - h - F.left[BAND_ROW][k + 1];
    if (lod === 0) {
      cube(b, M.bandPanel, x0, head, -1.2, x1, CEIL, -0.4, 'lrt');
      // A dark strip under each bay carries the line of the deck.
      cube(b, M.bandEdge, x0, MID - 1.1, -RECESS, x1, MID + 0.1, -0.3, 'klrt');
      cube(b, M.copingLine, x0, MID + 0.1, -RECESS, x1, MID + 0.22, -0.2, 'klr');
    } else if (lod === 1) {
      cube(b, M.bandPanel, x0, head, -1.2, x1, CEIL, -0.4, 'lrtk');
      front(b, M.bandEdge, x0, x1, MID - 1.1, MID + 0.15, -0.3);
    } else {
      front(b, M.bandPanel, x0, x1, head, CEIL, -0.4);
      front(b, M.bandEdge, x0, x1, MID - 1.1, MID + 0.15, 0.15);
    }
  }
  if (t.i === TANK_TOWER) for (let p = 3; p < BAYS - 1; p += 2) {
    // Water tanks stand behind the inner openings.
    const c = F.piers[p] - h, w = Math.min(1.7, (F.piers[p + 1] - F.piers[p - 1]) / 2 - 1.3);
    if (lod === 2) front(b, M.tank, c - w, c + w, MID, head, -1.6);
    else b.cylinder(M.tank, c, MID, -1.3 - w, w, OPEN_H + 0.2, lod ? 8 : 16, { top: false, bottom: false });
  }
  if (lod === 2) {
    front(b, M.band, -h, h, MID, head + 0.3, -1.8);
    flat(b, M.bandSoffit, -h, h, -1.8, -0.4, head, true);
    flat(b, M.slabDark, -h, h, -1.8, 0, MID);
  } else if (lod === 0) {
    cube(b, M.railWhite, -h, MID + 1.15, -0.9, h, MID + 1.22, -0.82, 'lr');
    front(b, M.bars, -h, h, MID + 0.22, MID + 1.15, -0.86, 0, t.L, 0, 0.93);
  }
}

/** Slatted metal railing in front of a balcony. */
function balconyRail(b: MeshBuilder, a: number, e: number, y: number, d: number, joinL: boolean, joinR: boolean) {
  const y0 = y + 0.3, y1 = y + 1.35;
  front(b, M.barsFine, a, e, y0, y1, d, 0, e - a, 0, 1.05);
  part(b, M.railMetal, a, y1 - 0.07, d - 0.04, e, y1, d + 0.04, 'ftb');
  for (const [x, on, n] of [[a, !joinL, -1], [e, !joinR, 1]] as const) if (on) {
    quadUV(b, M.barsFine, [[x, y0, 0], [x, y0, d], [x, y1, d], [x, y1, 0]], [n, 0, 0], [[0, 0], [d, 0], [d, 1], [0, 1]]);
    part(b, M.railMetal, x - 0.04, y1 - 0.07, 0, x + 0.04, y1, d, 'lrt');
  }
}

function laundry(b: MeshBuilder, x0: number, x1: number, y: number, sd: number) {
  const n = Math.min(4, Math.max(2, Math.floor((x1 - x0) / 0.55))), w = (x1 - x0) / n;
  cube(b, M.railMetal, x0, y + 2.1, 0.52, x1, y + 2.13, 0.55, 'lrb');
  for (let i = 0; i < n; i++) {
    const q = (sd * (i + 3) * 7) % 11;
    if (q < 3) continue;
    const a = x0 + i * w + 0.05, e = a + w - 0.12 - (q % 3) * 0.04;
    front(b, LAUNDRY[q % 4], a, e, y + 2.1 - (0.55 + (q % 4) * 0.17), y + 2.12, 0.57);
  }
}

/** Vertical runs of one pier. At a distance, runs whose edges barely move are merged. */
function pierRuns(F: FaceLayout, p: number, a: number, e: number, tol: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let r = a;
  while (r < e) {
    let q = r + 1, l0 = F.left[r][p], l1 = l0, r0 = F.right[r][p], r1 = r0;
    while (q < e) {
      const L = F.left[q][p], R = F.right[q][p];
      if (Math.max(l1, L) - Math.min(l0, L) > tol || Math.max(r1, R) - Math.min(r0, R) > tol) break;
      l0 = Math.min(l0, L); l1 = Math.max(l1, L); r0 = Math.min(r0, R); r1 = Math.max(r1, R); q++;
    }
    out.push([r, q, (l0 + l1) / 2, (r0 + r1) / 2]);
    r = q;
  }
  return out;
}

function face(b: MeshBuilder, F: FaceLayout) {
  const { t } = F, h = t.L / 2, lod = b.lod;
  b.shade({ phase: F.id }, () => {
    band(b, F);
    if (lod === 2) {
      for (let k = 0; k < BAYS; k++) { glazing(b, M.facadePaint, F, k, 0, BAND_ROW, 0); glazing(b, M.facadePaint, F, k, ABOVE, 47, 0); }
      return;
    }
    const near = lod === 0, z = -RECESS;
    for (let k = 0; k < BAYS; k++) for (const [a, e] of [[0, BAND_ROW], [ABOVE, 47]]) {
      if (!near) { glazing(b, M.facadeMid, F, k, a, e, z); continue; }
      // Glazing sits at the depth of its cell kind.
      const depth = (r: number) => (F.kind[r][k] === Cell.Bay ? z : RELIEF[F.kind[r][k]].glass);
      for (let r = a; r < e;) {
        let q = r + 1;
        while (q < e && depth(q) === depth(r)) q++;
        glazing(b, M.facade, F, k, r, q, depth(r));
        r = q;
      }
    }
    // Cornice and parapet under the roof deck.
    cube(b, M.copingLine, -h - 0.25, TOP - 0.7, z, h + 0.25, TOP, 0.25, 'kt');
    if (near) cube(b, M.ledge, -h, TOP - 0.95, z, h, TOP - 0.7, 0.08, 'kt');
    // Piers.
    for (let p = 0; p <= BAYS; p++) {
      const c = F.piers[p] - h;
      for (const [a, e] of [[0, BAND_ROW], [ABOVE, 47]]) {
        for (const [r, q, l, rt] of pierRuns(F, p, a, e, near ? 0 : 0.3)) {
          const x0 = Math.max(-h, c - l), x1 = Math.min(h, c + rt);
          if (near) pier(b, M.pier, M.pierSide, x0, x1, rowY(r), rowY(q), z, 0, 0.08);
          else { front(b, M.pier, x0, x1, rowY(r), rowY(q), 0); part(b, M.pierSide, x0, rowY(r), z, x1, rowY(q), 0, (p > 0 ? 'l' : '') + (p < BAYS ? 'r' : '')); }
        }
      }
    }
    for (let r = 1; r < 47; r++) for (let k = 0; k < BAYS; k++) {
      const kind = F.kind[r][k];
      if (kind === Cell.Window || kind === Cell.Panel) continue;
      const R = RELIEF[kind], y = rowY(r), c0 = F.piers[k] - h, c1 = F.piers[k + 1] - h;
      const x0 = c0 + F.right[r][k], x1 = c1 - F.left[r][k + 1];
      const below = F.kind[r - 1][k] === kind, above = F.kind[r + 1][k] === kind;
      const same = (o: number) => kind === Cell.Balcony && o >= 0 && o < BAYS && F.kind[r][o] === Cell.Balcony;
      const joinL = same(k - 1), joinR = same(k + 1);
      const [l0, l1, lz, le] = R.lo, [u0, u1, uz, ue] = R.hi;
      const a = joinL ? c0 : x0 - le, e = joinR ? c1 : x1 + le;
      const ends = (joinL ? '' : 'l') + (joinR ? '' : 'r');
      const u = k * 16 + 2, w = c1 - c0;
      const glassAt = (g0: number, g1: number, gz: number, i: number) => front(b, M.bayGlass, x0 + i, x1 - i, y + g0, y + g1, gz, u + (x0 - c0) + i, u + w - (c1 - x1) - i);
      if (!near) {
        if (kind === Cell.Balcony) {
          part(b, M.ledgePale, a, y + l0, 0, e, y + l1, lz, 'fb');
          front(b, M.railFill, a + 0.05, e - 0.05, y + 1.0, y + 1.3, lz - 0.06);
        } else if (kind === Cell.Bay) {
          part(b, M.ledge, x0 - le, y + l0, 0, x1 + le, y + u1, lz, 'lrb');
          front(b, M.ledge, x0 - le, x1 + le, y + l0, y + l1, lz);
          glassAt(l1, u1, lz, -le);
        } else if (kind === Cell.Stack) {
          if (shadedKind(kind, r) === kind) part(b, M.ledge, x0, y + l0, z, x1, y + l1, lz, 'fb');
          if (!below) {
            let q = r; while (F.kind[q][k] === kind) q++;
            for (const x of [x0 - 0.1, x1 - R.jamb + 0.1]) part(b, M.ledge, x, y, 0, x + R.jamb + 0.06, rowY(q) - 0.16, lz - 0.04, 'f');
          }
        } else if (kind === Cell.Ledge && r >= ABOVE) part(b, M.ledge, x0 - ue, y + u0, 0, x1 + ue, y + u1, uz, 'fb');
        continue;
      }
      const gz = R.glass;
      if (r < 23 && kind !== Cell.Bay) {
        // Modelled mullions on the storeys seen from the street.
        const n = Math.max(1, Math.round((x1 - x0) / 0.85));
        for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; part(b, M.mullion, x - 0.04, y + R.sill, gz, x + 0.04, y + R.head, gz + 0.09, 'flr'); }
      }
      if (kind === Cell.Ledge) {
        part(b, M.ledge, a, y + l0, gz, e, y + l1, lz, 'ftb' + ends);
        part(b, M.ledge, x0 - ue, y + u0, gz, x1 + ue, y + u1, uz, 'ftblr');
        // Some windows are framed on both sides as well.
        if (F.seed[r][k] % 5 === 0) for (const x of [x0 - 0.06, x1 - 0.08]) part(b, M.ledge, x, y + l1, 0, x + 0.14, y + u0, lz, 'flr');
      } else if (kind === Cell.Stack) {
        if (shadedKind(kind, r) === kind) part(b, M.ledge, a, y + l0, gz, e, y + l1, lz, 'ftblr');
        if (!below) {
          let q = r; while (F.kind[q][k] === kind) q++;
          for (const x of [x0 - 0.1, x1 - R.jamb + 0.1]) part(b, M.ledge, x, y, gz, x + R.jamb, rowY(q) - 0.16, lz - 0.04, 'flr');
        }
        if (!above) part(b, M.ledge, a, y + R.head, gz, e, y + FLOOR, lz, 'ftblr');
      } else if (kind === Cell.Balcony) {
        part(b, M.ledgePale, a, y + l0, gz, e, y + l1, lz, 'ftb' + ends);
        part(b, M.pierSide, x0, y + u0, gz, x1, y + u1, uz, 'fb');
        balconyRail(b, joinL ? a : a + 0.06, joinR ? e : e - 0.06, y, lz - 0.06, joinL, joinR);
        const sd = F.seed[r][k];
        if (sd % 3 === 0) laundry(b, x0 + 0.1, x1 - 0.1, y, sd);
        else if (sd % 7 === 1) cube(b, M.planter, x1 - 0.7, y + 0.3, 0.3, x1 - 0.2, y + 1.5, 0.8, 'kb');
        else if (sd % 7 === 2) cube(b, M.plant, x0 + 0.1, y + 0.3, -0.5, x0 + 0.85, y + 0.9, -0.15, 'kb');
      } else if (kind === Cell.Bay) {
        part(b, M.ledge, a, y + (below ? u1 - FLOOR : l0), z, e, y + l1, lz, below ? 'ftlr' : 'ftblr');
        part(b, M.ledge, a, y + u0, z, e, y + u1, uz, above ? 'fblr' : 'ftblr');
        glassAt(l1, u0, gz, R.jamb - le);
        part(b, M.ledge, a, y + l1, z, a + R.jamb, y + u0, lz, 'flr');
        part(b, M.ledge, e - R.jamb, y + l1, z, e, y + u0, lz, 'flr');
      }
    }
    // Finer frames and fittings on higher tiers.
    b.detail('high', (d) => {
      for (let r = 1; r < 47; r++) {
        const y = rowY(r);
        for (let k = 0; k < BAYS; k++) {
          const kind = F.kind[r][k];
          if (kind !== Cell.Ledge && kind !== Cell.Balcony && kind !== Cell.Stack && kind !== Cell.Bay) continue;
          const R = RELIEF[kind], gz = R.glass;
          const x0 = F.piers[k] - h + F.right[r][k], x1 = F.piers[k + 1] - h - F.left[r][k + 1];
          const ty = y + R.sill + 0.8;
          part(d, M.mullion, x0, ty - 0.035, gz, x1, ty + 0.035, gz + 0.08, 'ftb');
          const n = r < 23 && kind !== Cell.Bay ? 0 : Math.max(1, Math.round((x1 - x0) / 0.85));
          for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; part(d, M.mullion, x - 0.035, y + R.sill, gz, x + 0.035, y + R.head, gz + 0.09, 'flr'); }
          if (kind === Cell.Balcony) for (const x of [x0 - 0.29, x1 + 0.29]) cube(d, M.railMetal, x - 0.03, y + 0.3, R.lo[2] - 0.09, x + 0.03, y + 1.3, R.lo[2] - 0.03, 'tb');
        }
      }
    }, { light: 'none' });
  });
}

const SLIT_D = 0.5;

/** Gable wall from x0 to x1 with a jogged strip of windows; `out` is the x of the outer corner. */
function gableWall(b: MeshBuilder, x0: number, x1: number, r0: number, r1: number, out: number, paired: boolean, edge: boolean) {
  const dir = out === x0 ? 1 : -1, U = (x: number) => (x - out) * dir, y0 = rowY(r0), y1 = rowY(r1);
  if (b.lod > 0) { front(b, paired ? M.gablePair : edge ? M.gableEdge : M.gable, x0, x1, y0, y1, 0, U(x0), U(x1)); return; }
  const wall = (a: number, c: number, p: number, q: number) => { if (c - a > 0.01 && q - p > 0.01) front(b, M.gablePlain, a, c, p, q, 0, U(a), U(c)); };
  const span = (c: number, hw: number): [number, number] => [out + dir * c - hw, out + dir * c + hw];
  const hole = (a: number, c: number, p: number, q: number, d = SLIT_D) => {
    front(b, M.slit, a, c, p, q, -d, U(a), U(c));
    cube(b, M.gableSide, c, p, -d, c, q, 0, 'fkrtb');
    cube(b, M.gableSide, a, p, -d, a, q, 0, 'fkltb');
    flat(b, M.gableSide, a, c, -d, 0, p);
    flat(b, M.gableSide, a, c, -d, 0, q, true);
  };
  /** A column of openings between two limits, each run of equal storeys one opening. */
  const column = (at: number, reach: number, of: (r: number) => [number, number], each: (a: number, e: number, r: number, q: number) => void) => {
    const [s0, s1] = span(at, reach);
    for (let r = r0; r < r1;) {
      const [c, hw] = of(r);
      let q = r + 1;
      while (q < r1 && of(q)[0] === c && of(q)[1] === hw) q++;
      const [a, e] = span(c, hw);
      wall(s0, a, rowY(r), rowY(q)); wall(e, s1, rowY(r), rowY(q));
      each(a, e, r, q);
      r = q;
    }
    return [s0, s1];
  };
  const at = paired ? PAIR_SLIT : edge ? STRIP_EDGE : STRIP_AT;
  const cols = [column(at, STRIP_JOG + SLIT + 0.1, (r) => [at + (Math.floor(r / STRIP_RUN) % 2 ? STRIP_JOG : -STRIP_JOG), SLIT], (a, e, r, q) => {
    hole(a, e, rowY(r), rowY(q));
    for (let i = r + 1; i < q; i++) part(b, M.coreSlab, a, rowY(i) - 0.08, -SLIT_D, e, rowY(i) + 0.08, -0.3, 'ftb');
  })];
  if (paired) cols.push(column(PAIR_AT, 0.85, pairWindow, (a, e, r, q) => {
    if (r % PAIR_RUN === PAIR_RUN - 1) {
      // A box window stands proud of the wall.
      const y = rowY(r);
      wall(a, e, y, y + FLOOR);
      cube(b, M.ledgePale, a - 0.1, y + 0.5, 0, e + 0.1, y + 2.6, 0.4, 'kf');
      front(b, M.boxGlass, a, e, y + 0.62, y + 2.48, 0.4, 0, e - a);
      front(b, M.ledgePale, a - 0.1, e + 0.1, y + 0.5, y + 0.62, 0.4); front(b, M.ledgePale, a - 0.1, e + 0.1, y + 2.48, y + 2.6, 0.4);
      front(b, M.ledgePale, a - 0.1, a, y + 0.62, y + 2.48, 0.4); front(b, M.ledgePale, e, e + 0.1, y + 0.62, y + 2.48, 0.4);
      return;
    }
    wall(a, e, rowY(r), rowY(r) + 0.3);
    hole(a, e, rowY(r) + 0.3, rowY(q), 0.35);
    for (let i = r + 1; i < q; i++) part(b, M.coreSlab, a, rowY(i) - 0.1, -0.35, e, rowY(i) + 0.1, -0.2, 'ftb');
  }));
  cols.sort((p, q) => p[0] - q[0]);
  let x = x0;
  for (const [s0, s1] of cols) { wall(x, s0, y0, y1); x = s1; }
  wall(x, x1, y0, y1);
}

function gable(b: MeshBuilder, t: Tower, end: number) {
  const w = t.W / 2, lod = b.lod, style = gableStyle(t, end), [C, D] = RECESSES[style];
  b.shade({ phase: t.i * 2 + (end > 0 ? 1 : 0) }, () => {
    for (const [r0, r1] of [[0, BAND_ROW], [ABOVE, 47]]) {
      const y0 = rowY(r0), y1 = rowY(r1);
      gableWall(b, -w, -C, r0, r1, -w, pairedStrip(t, end, false), style === 1);
      gableWall(b, C, w, r0, r1, w, pairedStrip(t, end, true), style === 1);
      if (r0 > 0) flat(b, M.slabDark, -C, C, -D, 0, y0 + 0.02); else flat(b, M.slabDark, -C, C, -D, 0, y1 - 0.02, true);
      front(b, lod === 2 ? [M.coreFar, M.coreFarBroad][style] : M.core, -C, C, y0, y1, -D, -C, C);
      quadUV(b, M.gableSide, [[-C, y0, 0], [-C, y0, -D], [-C, y1, -D], [-C, y1, 0]], [1, 0, 0], [[0, y0], [D, y0], [D, y1], [0, y1]]);
      quadUV(b, M.gableSide, [[C, y0, -D], [C, y0, 0], [C, y1, 0], [C, y1, -D]], [-1, 0, 0], [[D, y0], [0, y0], [0, y1], [D, y1]]);
      if (lod === 2) continue;
      if (style === 0) {
        front(b, lod === 0 ? M.core : M.coreMid, -CORE_W, CORE_W, y0, y1, -CORE_D, -CORE_W, CORE_W);
        part(b, M.coreSlab, -CORE_W, y0, -D, CORE_W, y1, -CORE_D, 'lr');
      }
      for (let r = r0; r < r1; r++) {
        const y = rowY(r);
        if (style === 1) {
          if (lod === 1) { cube(b, M.broadSlab, -C, y, -D, C, y + 1.1, -0.6, 'klr'); continue; }
          cube(b, M.broadSlab, -C, y, -D, C, y + 0.3, -0.6, 'klr');
          cube(b, M.broadSlab, -C, y + 0.3, -0.75, C, y + 0.75, -0.6, 'blr');
          front(b, M.bars, -C, C, y + 0.75, y + 1.35, -0.67, 0, 2 * C, 0, 0.6);
          cube(b, M.broadSlab, -C, y + 1.3, -0.7, C, y + 1.37, -0.64, 'lr');
          for (const x of [-2.5, 2.5]) cube(b, M.broadSlab, x - 0.12, y + 0.3, -D, x + 0.12, y + FLOOR, -0.8, 'ktb');
          continue;
        }
        // Ledge under each landing window.
        if (lod === 0) part(b, M.coreSlab, -1.3, y + 0.1, -CORE_D, 1.3, y + 0.4, -CORE_D + 0.35, 'ftblr');
        for (const s of [-1, 1]) {
          const bw = 1.5, a = s < 0 ? -C : C - bw, e = s < 0 ? -C + bw : C, hide = s < 0 ? 'l' : 'r';
          if (lod === 0) {
            cube(b, M.coreSlab, a, y, -D, e, y + 0.25, -1.5, 'k' + hide);
            cube(b, M.coreSlab, a, y + 0.25, -1.62, e, y + 1.1, -1.5, 'b' + hide);
            const x = s < 0 ? e - 0.1 : a;
            cube(b, M.coreSlab, x, y + 0.25, -D, x + 0.1, y + 1.1, -1.62, 'bfk');
          } else part(b, M.coreSlab, a, y, -D, e, y + 1.0, -1.5, 'fb' + (s < 0 ? 'r' : 'l'));
        }
      }
    }
    // Passages onto the bridge: one through the recess and one at the end of each walkway.
    const inner = w - WALK, post = Math.min(C, 4.1) + 0.3;
    for (const s of [-1, 1]) {
      const a = s < 0 ? -inner : post, e = s < 0 ? -post : inner;
      if (lod === 2) front(b, M.gablePlain, a, e, MID, CEIL, 0, 0, e - a);
      else { cube(b, M.band, a, MID, -LOBBY, e, CEIL, 0, 'tbf'); front(b, M.gablePlain, a, e, MID, CEIL, 0, 0, e - a); }
      if (lod === 2) front(b, M.band, s < 0 ? -w : inner, s < 0 ? -inner : w, MID, CEIL, -1.5);
      if (lod < 2) cube(b, M.gablePlain, s < 0 ? -w + 0.05 : w - 1.2, MID, -1.15, s < 0 ? -w + 1.2 : w - 0.05, CEIL, -0.05, 'tb');
    }
    if (lod === 2) {
      front(b, M.band, -post, post, MID, CEIL, -1.5);
      flat(b, M.bandSoffit, -w, w, -1.5, 0, CEIL, true);
      flat(b, M.slabDark, -w, w, -1.5, 0, MID);
    } else {
      front(b, M.gablePlain, -post, post, MID + 4.2, CEIL, 0, 0, 2 * post);
      flat(b, M.bandSoffit, -post, post, -1.2, 0, MID + 4.2, true);
      if (lod === 0) {
        // Benches, timber lining and a beam furnish the passage.
        cube(b, M.bandSoffit, -post, CEIL - 0.5, -3.4, post, CEIL, -3.0, 'tlr');
        for (const s of [-1, 1]) {
          const X = (d: number) => s * (post - d), box = (m: Surf, d0: number, d1: number, y0: number, y1: number, z0: number, z1: number) => cube(b, m, Math.min(X(d0), X(d1)), y0, z0, Math.max(X(d0), X(d1)), y1, z1, 'b');
          box(M.timberDark, 0, 0.08, MID, MID + 3.2, -4.6, -1.4);
          box(M.timber, 0.08, 0.6, MID + 0.38, MID + 0.48, -4.2, -1.8);
          box(M.slabDark, 0.08, 0.5, MID, MID + 0.38, -4.0, -2.0);
          box(M.slabDark, 0, 0.6, MID, MID + 0.6, -1.3, -0.5);
          box(M.planter, 0.05, 0.55, MID + 0.6, MID + 1.1, -1.25, -0.55);
        }
      }
    }
  });
}

/** Walkways and lobbies of the 26th storey around the lift core. */
function walkway(b: MeshBuilder, t: Tower) {
  const h = t.L / 2, w = t.W / 2;
  b.shade({ phase: t.i }, () => {
    cube(b, M.band, -h + LOBBY, MID, -w + WALK, h - LOBBY, CEIL, w - WALK, 'tb');
    flat(b, M.bandSoffit, -h, h, -w, w, CEIL, true);
    flat(b, M.slabDark, -h, h, -w, w, MID);
    if (b.lod === 0) for (const s of [-1, 1]) {
      const z = s * (w - WALK), o = s * 0.6;
      cube(b, M.slabDark, -h + LOBBY + 2, MID, Math.min(z, z + o), h - LOBBY - 2, MID + 0.5, Math.max(z, z + o), 'bt');
      flat(b, M.bed, -h + LOBBY + 2, h - LOBBY - 2, Math.min(z, z + o), Math.max(z, z + o), MID + 0.48);
      // Pilasters and downstand beams break up the walkway.
      for (let x = -h + LOBBY + 3; x < h - LOBBY - 2; x += 6.5) {
        cube(b, M.band, x - 0.3, MID, Math.min(z, z + s * 0.35), x + 0.3, CEIL, Math.max(z, z + s * 0.35), 'tb');
        cube(b, M.bandSoffit, x - 0.2, CEIL - 0.5, Math.min(z, s * (w - 1.4)), x + 0.2, CEIL, Math.max(z, s * (w - 1.4)), 'tfk');
      }
    }
  });
}

function crown(b: MeshBuilder, t: Tower) {
  const lod = b.lod, h = t.L / 2, w = t.W / 2, top = TOP + CROWN, { c0, c1 } = t;
  const gallery = t.i === 2, u0 = gallery ? -h + 1.5 : -h, u1 = gallery ? h - 1.5 : h;
  b.shade({ phase: t.i }, () => {
    const inset = crownInset(t);
    if (gallery) {
      cube(b, M.crownGlass, u0 + inset, TOP, c0 + inset, u1 - inset, top - 0.5, c1 - inset, 'bt');
      cube(b, M.roof, u0 + inset - 0.1, top - 1.4, c0 + inset - 0.1, u1 - inset + 0.1, top - 1.0, c1 - inset + 0.1, 'b');
    } else if (t.i === TANK_TOWER) {
      // An open frame around a row of water tanks.
      const y0 = TOP + CROWN_PANEL, zc = (c0 + c1) / 2;
      cube(b, M.crownPanel, u0 + inset, TOP, c0 + inset, u1 - inset, y0, c1 - inset, 'b');
      cube(b, M.crownPanel, u0 + 0.15, top - 0.9, c0 + 0.15, u1 - 0.15, top - 0.1, c1 - 0.15, 't');
      cube(b, M.roof, u0 + inset, top - 1.0, c0 + inset, u1 - inset, top - 0.9, c1 - inset, 'fklr');
      for (let i = 0; i < 6; i++) b.cylinder(M.crownTank, u0 + 4 + (i * (u1 - u0 - 8)) / 5, y0, zc, 2.7, 6.0, [16, 8, 5][lod], { top: lod < 2, bottom: false });
      // Beams of the far side and pipework close most of the gaps between the tanks.
      for (const y of [y0 + 1.6, y0 + 5.2]) cube(b, M.crownTank, u0 + 1.5, y, zc - 0.3, u1 - 1.5, y + 0.7, zc + 0.3, lod ? 'lrt' : 'lr');
    } else {
      // Solid panels below, glazing above and a dark beam tying the fin heads together.
      cube(b, M.crownPanel, u0 + inset, TOP, c0 + inset, u1 - inset, TOP + CROWN_PANEL, c1 - inset, 'bt');
      cube(b, M.crownGlass, u0 + inset, TOP + CROWN_PANEL, c0 + inset, u1 - inset, top - 0.5, c1 - inset, 'bt');
      cube(b, M.roof, u0 + inset - 0.1, top - 1.4, c0 + inset - 0.1, u1 - inset + 0.1, top - 1.0, c1 - inset + 0.1, 'b');
      cube(b, M.crownPanel, u0 + 0.15, top - 0.9, c0 + 0.15, u1 - 0.15, top - 0.1, c1 - 0.15, 't');
    }
    const fin = (a: number, e: number, ft: number) => {
      if (lod === 0) pier(b, M.crown, M.crownSide, a, e, TOP, ft, -inset - 0.1, 0, 0.06);
      else { cube(b, M.crown, a, TOP, -inset - 0.1, e, ft, 0, 'bklr'); part(b, M.crownSide, a, TOP, -inset - 0.1, e, ft, 0, 'lr'); }
    };
    for (const F of FACES) {
      if (F.t !== t) continue;
      b.at(0, 0, F.side > 0 ? c1 : c0, F.side > 0 ? 0 : Math.PI, () => {
        if (!gallery) { for (const [a, e] of crownFins(F)) fin(a, e, top); return; }
        for (let p = 0; p <= BAYS; p++) {
          const c = F.piers[p] - h, hw = 0.6 + ((p * 7 + t.i) % 3) * 0.1;
          // The far side's frame is turned around, so test in tower coordinates.
          fin(Math.max(u0, c - hw), Math.min(u1, c + hw), c * F.side + hw > -9.5 ? TOP + 6.5 : top);
        }
      });
    }
    for (const s of [-1, 1]) b.at(s < 0 ? u0 : u1, 0, (c0 + c1) / 2, (s * Math.PI) / 2, () => {
      const hw = (c1 - c0) / 2 - inset - 0.1;
      for (const [a, e] of endFins(-hw, hw)) fin(a, e, gallery && s > 0 ? TOP + 6.5 : top);
    });
    if (lod < 2) {
      for (const [z0, z1] of [[c1, c1 + 1.4], [c0 - 1.4, c0]]) {
        if (gallery || z0 < -w || z1 > w) continue;
        cube(b, M.whiteWall, u0 + 4, TOP, z0, u1 - 4, TOP + 0.6, z1, 'bt');
        flat(b, M.bed, u0 + 4, u1 - 4, z0, z1, TOP + 0.55);
      }
      blk(b, M.plant, -6, top - 1, (c0 + c1) / 2, 5, 1.6, 3.5);
      blk(b, M.plant, 7, top - 1, (c0 + c1) / 2 + 1, 3, 1.2, 2.5);
      if (lod === 0) for (let i = 0; i < 4; i++) blk(b, M.plant, -1 + i * 1.6, top - 1, c0 + 2.5, 1.1, 1, 1.1);
    }
    for (const x of [u0 + 1, u1 - 1]) blk(b, M.beacon, x, gallery ? TOP + 12 : top - 1, (c0 + c1) / 2, 0.5, gallery ? 0.5 : 1.4, 0.5);
    if (gallery) {
      const g0 = -9.5, g1 = h - 1.5, gw = w - 0.6, y0 = TOP + 6.5, y1 = TOP + 12;
      cube(b, M.galleryGlass, g0 + 0.3, y0 + 0.5, -gw + 0.3, g1 - 0.3, y1 - 0.6, gw - 0.3, 'bt');
      cube(b, M.galleryEdge, g0, y0, -gw, g1, y0 + 0.5, gw, 'b');
      flat(b, M.gallerySoffit, g0, g1, -gw, gw, y0, true);
      cube(b, M.galleryEdge, g0, y1 - 0.6, -gw, g1, y1, gw, 't');
      flat(b, M.roof, g0, g1, -gw, gw, y1);
      if (lod < 2) {
        for (let x = g0 + 3; x < g1; x += 6) blk(b, M.galleryPost, x, TOP, -gw + 3, 0.7, 6.5, 0.7, 'bt');
        blk(b, M.whiteWall, -4, y1, 1, 7, 163 - y1, 5);
        for (const z of [-gw, gw - 0.2]) cube(b, M.railWhite, g0, y1 + 1, z, g1, y1 + 1.1, z + 0.2, '');
        for (let x = g0 + 1.4; x < g1 - 0.5; x += 1.4) for (const s of [-1, 1]) cube(b, M.mullion, x - 0.05, y0 + 0.5, s * (gw - 0.3) - 0.1, x + 0.05, y1 - 0.6, s * (gw - 0.3) + 0.1, 'tb');
      }
    }
  });
}

export function buildTower(b: MeshBuilder, t: Tower) {
  const h = t.L / 2, w = t.W / 2;
  b.at(t.x, 0, t.z, t.rot, () => {
    for (const F of FACES) if (F.t === t) b.at(0, 0, F.side * w, F.side > 0 ? 0 : Math.PI, () => face(b, F));
    b.at(h, 0, 0, Math.PI / 2, () => gable(b, t, 1));
    b.at(-h, 0, 0, -Math.PI / 2, () => gable(b, t, -1));
    // Inner mass closes any seams between faces.
    for (const [y0, y1] of [[BASE, MID], [CEIL, TOP - 0.2]]) cube(b, M.gablePlain, -h + 4.4, y0, -w + 3.7, h - 4.4, y1, w - 3.7, 'bt');
    if (b.lod < 2) walkway(b, t);
    b.shade({ phase: ROOF_THEME[t.i] }, () => {
      const q: [number, number][] = [[-h, -w], [h, -w], [h, w], [-h, w]];
      quadUV(b, M.garden, q.map(([x, z]) => [x, TOP, z]), [0, 1, 0], q.map(([x, z]) => [x, (z - roofEdge(t)) * roofSide(t)]));
    });
    crown(b, t);
  });
}
