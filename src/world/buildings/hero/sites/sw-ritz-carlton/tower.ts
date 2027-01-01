// The slab: 29 guest storeys on four legs, with two deep recesses on the bay side and a shallow setback behind.
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { DEP, FH, FIELDS, LEN, NB, NREC, REC, RI, RO } from './layout';
import { M, WARM } from './look';
import { across, downlight } from './parts';
import { B0, B1, BD, C, F, FD, HEAD, LEGS, NE, NW, P0, P1, PORTALS, SE, SW, TOP } from './plan';
import { Skin } from './skin';
import { field } from './windows';

/** Wall across the slab at `s`, from depth d0 to d1, mapped into a baked strip whose u starts at the back. */
function cross(k: Kit, f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number, m: HeroSurface, plain: HeroSurface) {
  if (k.far) { k.use(plain); k.side(f, s, d0, d1, h0, h1, dir); return; }
  const len = d1 - d0, sk = new Skin(k, across(f, s, d0, len, dir), m, len, h0, h1, dir > 0);
  sk.rect(0, h0, len, h1); sk.flush();
}

function bay(k: Kit, sk: Skin) {
  const f = SW, a = C - RO, b = C - RI, c = C + RI, e = C + RO, r = -REC, top = B1 - FH;
  field(k, sk, FIELDS.swl, 0, true, 1); field(k, sk, FIELDS.swr, 0, true, 2);
  field(k, sk, FIELDS.swm, 0, true, 3);
  field(k, sk, FIELDS.ta, 0, true, 4); field(k, sk, FIELDS.tb, 0, true, 5);
  const inner = k.far ? new Skin(k, f, M.stoneRec) : sk;
  field(k, inner, FIELDS.swa, r, true, 6); field(k, inner, FIELDS.swb, r, true, 7);
  sk.rect(0, B1, LEN, TOP);
  sk.rect(0, P1, a, B0); sk.rect(b, P1, c, B0); sk.rect(e, P1, LEN, B0);
  for (const [s0, s1] of [[a, b], [c, e]]) {
    inner.rect(s0, P1, s1, B0, r); sk.rect(s0, HEAD, s1, top);
    k.use(M.soffit); k.floor(f, s0, r, s1, 0, HEAD, true);
  }
  cross(k, f, a, r, 0, P1, HEAD, 1, M.chko, M.cheek); cross(k, f, b, r, 0, P1, HEAD, -1, M.chka, M.cheek);
  cross(k, f, c, r, 0, P1, HEAD, 1, M.chkb, M.cheek); cross(k, f, e, r, 0, P1, HEAD, -1, M.chko, M.cheek);
}

function rear(k: Kit) {
  const f = NE, a = C - NB, b = C + NB, r = -NREC, o = new Skin(k, f, M.stone);
  field(k, o, FIELDS.nel, 0, false, 11); field(k, new Skin(k, f, M.stoneRear), FIELDS.nem, r, false, 12); field(k, o, FIELDS.ner, 0, false, 13);
  k.use(M.stone);
  for (const [s0, s1] of [[0, a], [b, LEN]]) { k.rect(f, s0, P1, s1, B0); k.rect(f, s0, B1, s1, TOP); }
  k.use(M.stoneRear);
  k.rect(f, a, P1, b, B0, r); k.rect(f, a, B1, b, TOP, r);
  k.side(f, a, r, 0, P1, TOP, 1); k.side(f, b, r, 0, P1, TOP, -1);
}

function end(k: Kit, sk: Skin, n: string, rich: boolean, sd: number) {
  const E = FIELDS[n];
  field(k, sk, E, 0, rich, sd);
  for (const [a, b] of [[0, E.a], [E.b, DEP]]) { sk.rect(a, -1, b, P0); sk.rect(a, P0, b, P1); sk.rect(a, P1, b, B0); sk.rect(a, B0, b, B1); sk.rect(a, B1, b, TOP); }
  sk.rect(E.a, -1, E.b, B0); sk.rect(E.a, B1, E.b, TOP);
  sk.flush();
  // Soft light from the grounds over the plain lower wall.
  k.light(k.p(sk.f, 4, 16, 12), '#ffdcb0', 0.035, 30); k.light(k.p(sk.f, 17, 6, 10), '#ffe8cc', 0.025, 24);
}

/** Four legs and the open portals between them. */
function legs(k: Kit, sk: Skin) {
  for (const [s0, s1] of LEGS) {
    sk.rect(s0, P0, s1, P1);
    k.use(M.stone); k.rect(NE, LEN - s1, P0, LEN - s0, P1);
    if (s1 < LEN) cross(k, F, s1, BD, FD, P0, P1, 1, M.portal, M.stoneIn);
    if (s0 > 0) cross(k, F, s0, BD, FD, P0, P1, -1, M.portal, M.stoneIn);
  }
  // Stone base under the legs, either side of the entrance hall.
  sk.rect(0, -1, C - 7.8, P0); sk.rect(C + 7.8, -1, LEN, P0);
  PORTALS.forEach(([s0, s1], i) => {
    const front = i === 1 ? FD : FD - REC, back = BD + NREC;
    if (k.far) { k.use(M.soffitLit); k.floor(F, s0, back, s1, front, P1, true); }
    else {
      k.use(M.psof);
      k.uvq(k.p(F, s0, P1, back), k.p(F, s1, P1, back), k.p(F, s1, P1, front), k.p(F, s0, P1, front), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, -1, 0]);
    }
    k.use(M.deck); k.floor(F, s0, BD, s1, FD, P0);
    if (i !== 1) { k.use(M.blockE); k.box(F, s0, P0, FD - 0.4, s1, P0 + 1.1, FD, 19); }
    const n = i === 1 ? 3 : 4;
    for (let a = 0; a < n; a++) for (let b = 0; b < 3; b++) downlight(k, F, s0 + ((a + 0.5) * (s1 - s0)) / n, back + ((b + 0.5) * (front - back)) / 3, P1, 0.3, WARM, 1.6);
    k.light(k.p(F, (s0 + s1) / 2, P1 - 3, (front + back) / 2), WARM, 0.7, 18);
  });
}

function roof(k: Kit) {
  const a = C - NB, b = C + NB, h = k.far ? TOP : TOP - 1.2;
  k.use(M.deck);
  k.floor(F, 0, BD, a, FD, h); k.floor(F, b, BD, LEN, FD, h); k.floor(F, a, BD + NREC, b, FD, h);
  if (k.far) return;
  const edge = (f: HeroFrame, s0: number, s1: number, d: number) => {
    // Kept flush with the wall: a thin projecting lip breaks into dots from the route.
    k.use(M.reveal); k.box(f, s0, h, d - 0.4, s1, TOP, d, 18);
  };
  edge(SW, 0, LEN, 0); edge(SE, 0, DEP, 0); edge(NW, 0, DEP, 0);
  edge(NE, 0, a, 0); edge(NE, a, b, -NREC); edge(NE, b, LEN, 0);
  // Low plant screens and the maintenance gantry.
  k.use(M.louvre); k.box(F, C + 4, h, -13, C + 16, TOP + 1.3, -6, 15);
  k.use(M.deck); k.floor(F, C + 4, -13, C + 16, -6, TOP + 1.3);
  k.use(M.plant); k.box(F, 12, h, -12, 18, TOP + 0.8, -7, 31);
  k.use(M.steel); k.box(F, 92, h, -5, 95, TOP + 1.6, -3, 31);
  if (k.near) { k.stick(F, [93.5, TOP + 1.6, -4], [93.5, TOP + 4, -4], 0.15); k.stick(F, [93.5, TOP + 3.8, -6], [93.5, TOP + 3.8, 1], 0.12); }
}

export function tower(k: Kit) {
  const sk = new Skin(k, SW, M.front, LEN);
  bay(k, sk); rear(k);
  end(k, new Skin(k, SE, M.endf, DEP), 'end', true, 21); end(k, new Skin(k, NW, M.stoneEnd), 'end2', false, 22);
  legs(k, sk); sk.flush(); roof(k);
}
