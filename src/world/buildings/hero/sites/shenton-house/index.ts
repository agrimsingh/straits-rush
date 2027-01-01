// Shenton House: the white-painted brick end wall on Park Street. It replaces no building and lies over the podium
// that the concrete kit draws in kits/concrete/sites/shenton-house.ts.
// The wall's frame and weathering follow a photograph by Chainwit. (Wikimedia Commons, CC BY 4.0).
import type { Vec2, Vec3 } from '../../../core/types';
import { SIDES, at, defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroMesh, HeroSurface } from '../../api';

const G = frameOn([-316.4, 443.7], [-360.4, 517.4]);
const plan = (s: number, d: number): Vec2 => { const p = at(G, s, 0, d); return [p[0], p[2]]; };
const Y = 4, LEN = 85.9, L = 35.3, TOP = 14, E = 4.9, SOFFIT = 4.6, D = 0.08;
const MID = E + ((L - E) * 3) / 7;

const paint: HeroSurface = { mat: 'plaster', tint: '#e4e3dd', detail: 0.4, bounce: 0.45 };
const red: HeroSurface = { mat: 'paint', tint: '#b0302a', rough: 0.45, detail: 0.2, bounce: 0.27 };

/** A patch of the wall carrying its own part of the texture, which is split in two at MID. */
function patch(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number) {
  const [a, b, tile] = s0 < MID - 0.01 ? [0, MID, 'wall0'] : [MID, L, 'wall1'];
  const nu = Math.max(1, Math.ceil((s1 - s0) / 3)), nv = Math.max(1, Math.ceil((h1 - h0) / 3));
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = s0 + ((s1 - s0) * i) / nu, h = h0 + ((h1 - h0) * j) / nv;
    pos.push(at(f, s, Y + h, D)); nrm.push([f.n[0], 0, f.n[1]]); uv.push([(s - a) / (b - a), h / TOP]);
    if (i < nu && j < nv) { const k = j * (nu + 1) + i; idx.push(k, k + nu + 2, k + nu + 1, k, k + 1, k + nu + 2); }
  }
  m.use({ ...paint, sculpt: tile }); m.raw(pos, nrm, uv, idx);
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'shenton-house', replaces: [], sculpt: 'r1/sculpt.json', atlas: { maxSize: 4096 }, relief: false,
  build({ m, lod }) {
    const f = frameOn(plan(LEN, 0.7), plan(LEN, -34.6));
    if (lod === 2) { m.use(paint); m.rect(f, E, Y, L, Y + TOP, D); m.rect(f, 0, Y + SOFFIT, E, Y + TOP, D); return; }
    patch(m, f, E, 0, MID, TOP); patch(m, f, MID, 0, L, TOP); patch(m, f, 0, SOFFIT, E, TOP);
    // close the gap to the corner of the cladding
    m.use(paint); m.box(f, 0, Y + SOFFIT, -0.3, L, Y + TOP, D, SIDES.left | SIDES.right | SIDES.top);
    m.box(f, E, Y - 1, -0.3, L, Y + SOFFIT, D, SIDES.left | SIDES.right);
    m.box(f, 0, Y + SOFFIT, -0.3, E, Y + TOP, D, SIDES.bottom);
    m.rect(f, E, Y - 1, L, Y, D);

    // stair head over the rear bays
    const s0 = L - 10.5, s1 = L - 4.2, st = Y + 16.6;
    m.use({ ...paint, sculpt: 'patch' }); m.rect(f, s0, Y + TOP, s1, st, D);
    m.use(paint); m.box(f, s0, Y + TOP - 1.2, -5, s1, st, D, SIDES.left | SIDES.right | SIDES.back);
    m.box(f, s0 - 0.1, st, -5.1, s1 + 0.1, st + 0.2, D + 0.1, 63);
    if (lod) return;

    // red fire pipe round the corner opening
    const r = 0.075, d = D + 0.1, P = (s: number, h: number) => at(f, s, Y + h, d);
    m.use(red);
    for (const [s, a, b] of [[1.1, SOFFIT - 0.1, 9.3], [E - 0.2, 0, SOFFIT - 0.1]]) { const p = P(s, 0); m.cyl(p[0], p[2], r, Y + a, Y + b, 10); }
    pipe(m, P(1.1, SOFFIT - 0.1), P(E - 0.2, SOFFIT - 0.1), r);
    m.box(f, E - 0.95, Y + 0.9, d - 0.12, E - 0.35, Y + 1.45, d + 0.1, 63);
    m.use({ mat: 'paint', tint: '#c8c8c4', bounce: 0.5 });
    for (const [s, h] of [[1.1, 6.3], [1.1, 8.3], [E - 0.2, 2.2], [E - 0.2, 3.6]]) m.box(f, s - 0.1, Y + h, D, s + 0.1, Y + h + 0.06, d + 0.08, 61);
  },
})];

function pipe(m: HeroMesh, a: Vec3, b: Vec3, r: number) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), sx = -(b[2] - a[2]) / l, sz = (b[0] - a[0]) / l;
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], n = 10;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), q: Vec3 = [sx * c, Math.sin(t), sz * c];
    for (const [j, p] of [a, b].entries()) { pos.push([p[0] + q[0] * r, p[1] + q[1] * r, p[2] + q[2] * r]); nrm.push(q); uv.push([j * l, t * r]); }
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
  }
  m.raw(pos, nrm, uv, idx);
}
