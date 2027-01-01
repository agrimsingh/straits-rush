import { card, type Ctx, M, text } from './ctx';
import { decal, P, rbox, S } from './geo';
import * as L from './layout';
import { bench, bin, plant, stanchions } from './props';

const { F0, F1, F2, FB, XR, XL, XI, PIT } = L;

function totem(c: Ctx, x: number, y: number, z: number, rot: number, lines: string[]) {
  c.k.at(x, y, z, rot, () => {
    const b = c.k.d; b.use(S(0x26272a, 0.5, P.grain)); rbox(b, -0.6, 0, -0.08, 0.6, 2.1, 0.08, 0.02);
    const l = c.art.way(lines);
    for (const r of [0, Math.PI]) c.sign.at(0, 0, 0, r, () => card(c.sign, l, 0, 1.95 - 1.1 / l.aspect, 0.085, 1.1, undefined, 0.25));
  });
  c.col.rect(x, z, 0.6, 0.1, rot, y);
}
function banner(c: Ctx, i: number, x: number, y: number, z: number, rot: number) {
  c.k.at(x, y, z, rot, () => {
    const b = c.k.a; b.use(M.dark);
    for (const v of [0, 8]) b.box(-0.02, v - 0.02, 0, 0.02, v + 0.02, 1.8, 'z');
    const l = c.art.banner(i);
    for (const s of [1, -1]) c.sign.at(0, 0, 1.1, (s * Math.PI) / 2, () => { c.sign.use(S(0xc8c8c8, 0.8, 0, 0, 0.05)); decal(c.sign, l.rect, 0, 0.05, 0.01, 1.2, 7.9); });
  });
}
function poster(c: Ctx, i: number, x: number, y: number, z: number, rot: number) {
  c.k.at(x, y, z, rot, () => {
    c.k.d.use(M.dark); rbox(c.k.d, -0.55, 0, -0.1, 0.55, 2.3, 0.1, 0.02);
    for (const r of [0, Math.PI]) c.sign.at(0, 0, 0, r, () => card(c.sign, c.art.poster(i), 0, 0.75, 0.105, 1.0, 1.4, 0.35));
  });
  c.col.rect(x, z, 0.55, 0.12, rot, y);
}

export function* dress(c: Ctx) {
  const k = c.k, b = k.a, d = k.d, r = c.r;
  // visitor services desk
  const dx = -26.2, dz = -15.5;
  b.use(M.veneer); rbox(b, dx - 0.5, F0, dz - 2.6, dx + 0.5, F0 + 1.05, dz + 2.6, 0.04);
  b.use(S(0xd0ccc4, 0.3, P.marble)); rbox(b, dx - 0.55, F0 + 1.05, dz - 2.65, dx + 0.6, F0 + 1.1, dz + 2.65, 0.01, true);
  b.use(M.lampS); b.box(dx + 0.5, F0 + 0.95, dz - 2.5, dx + 0.51, F0 + 0.98, dz + 2.5);
  k.at(dx + 0.5, F0, dz, Math.PI / 2, () => text(c, c.sign, 'VISITOR SERVICES', 0, 0.5, 0.01, 0.22, 0xf0e8d8, { e: 0.3 }));
  for (const o of [-1.3, 1.3]) { d.use(M.black); d.box(dx - 0.05, F0 + 1.1, dz + o - 0.25, dx, F0 + 1.45, dz + o + 0.25); c.spot(dx - 1.1, F0, dz + o, 1, 0, 'work', { staff: true, pin: true }); }
  c.spot(dx + 1.3, F0, dz - 1.2, -1, 0, 'stand'); c.spot(dx + 2.2, F0, dz - 1.0, -1, 0, 'queue');
  c.col.block(dx - 0.55, dz - 2.65, dx + 0.6, dz + 2.65, F0, 1.2); c.pool(dx + 1, F0, dz, 3, 0.6);
  yield;
  // seating along the walkway
  const seat = (x: number, y: number, z: number, rot: number, len = 2.4) => {
    d.at(x, y, z, rot, () => bench(d, len)); c.col.rect(x, z, len / 2, 0.25, rot, y, 1);
    const fx = Math.sin(rot), fz = Math.cos(rot);
    c.spot(x + fz * 0.5, y, z - fx * 0.5, fx, fz, r.chance(0.5) ? 'sit' : 'sitphone', { seat: 0.45 });
  };
  seat(XI + 0.8, F0, -1.5, Math.PI / 2); seat(XI + 0.8, F0, -5.5, Math.PI / 2); seat(PIT.x0 + 0.7, FB, -6, Math.PI / 2, 3);
  for (const [x, z] of [[XL + 0.7, 20.5], [XR - 0.7, 20.5], [XI + 0.7, 7.2], [XL + 0.7, -28.8], [XR - 0.7, -28.8]]) { d.at(x, F0, z, 0, () => plant(d, r, 2.2)); c.col.post(x, z, 0.35, F0); }
  for (const [x, y, z] of [[-12.6, FB, -12.6], [-12.6, FB, 4.2], [-21.2, F0, 18.2], [-21.2, F0, -26.8]]) { d.at(x, y, z, 0, () => bin(d)); c.col.post(x, z, 0.2, y, 1); }
  yield;
  // information counter in the concourse
  const ix = -11.2, iz = 1.8;
  b.use(M.veneer); rbox(b, ix - 0.4, FB, iz - 1.2, ix + 0.4, FB + 1.0, iz + 1.2, 0.03); c.col.block(ix - 0.4, iz - 1.2, ix + 0.4, iz + 1.2, FB, 1.2);
  c.spot(ix + 0.8, FB, iz, -1, 0, 'work', { staff: true, pin: true }); c.spot(ix - 1.1, FB, iz + 0.3, 1, 0, 'stand');
  totem(c, -11, F0, 20.3, -0.3, ['↓ B1 Concourse', '↓ City Hall Wing', '↓ Lifts to Level 3', '← Visitor Services']);
  totem(c, -12.5, FB, -10.8, -0.6, ['City Hall Wing →', 'Lifts to Level 3 →', '↑ Padang Entrance']);
  poster(c, 0, -19.6, FB, -10.5, Math.PI / 2); poster(c, 1, -19.6, FB, 3, Math.PI / 2);
  d.at(-27.4, F0, -19.5, 0, () => stanchions(d, [[0, 0], [3.2, 0]]));
  c.col.seg(-27.4, -19.5, -24.2, -19.5, F0 - 0.5, F0 + 1.2, 0.1);
  banner(c, 0, XR, 9.5, 10, -Math.PI / 2); banner(c, 1, XL, 10, 12.5, Math.PI / 2); banner(c, 0, XI, 11, -17, Math.PI / 2); banner(c, 2, XR, 10.5, -18, -Math.PI / 2);
  const S_ = (x: number, y: number, z: number, fx: number, fz: number, p: string) => c.spot(x, y, z, fx, fz, p);
  for (const [x, y, z] of [[-25.5, F0, 2], [-17, FB, -9.5], [-13.5, FB, -1], [-17.5, FB, 2.5], [-20, F0, -28]]) { S_(x - 0.5, y, z, 1, 0, 'talk'); S_(x + 0.5, y, z, -1, 0, 'talk'); }
  S_(-13.5, F0, 18.4, 0, -1, 'photo'); S_(-21, F0, 6, 1, -0.3, 'look'); S_(-21, F0, -9, 1, 0, 'look'); S_(-15.5, FB, -11.5, 0, -1, 'photo'); S_(-18.5, FB, -10.5, -1, 0, 'look');
  for (const x of [-24, -21, -19.5, -14]) S_(x, F1, L.B1.z1 - 0.6, 0, 1, x === -19.5 ? 'photo' : 'look');
  for (const x of [-25, -22, -18, -13]) S_(x, F2, L.B2.z1 - 0.6, 0, 1, x === -18 ? 'photo' : 'look');
  totem(c, -27.3, F1, L.B1.z0 + 0.4, 0, ['← Rotunda Library', 'City Hall Wing →']);
}
