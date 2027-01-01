// Built ground of the grove: stepped kerbs, raised planters around the trunks and the colonnade east of the lawn.
import type { TrackSample } from '../../../../sim/track';
import type { Lamp } from '../../stretch/nature/field';
import { GLOW, UP, scale3, v3, type C3, type Mesh, type Rng, type V } from '../../stretch/nature/mesh';
import { edgeOf, pt } from '../../stretch/nature/site';
import { beam, cap, fixWinding, kerbProfile, marker, paint, panel, rimLight, stones, sweep, type Profile, type Station } from './fittings';
import { COLONNADE, ISLANDS, TRUNKS, colonnade, type Trunk } from './layout';
import { MAT } from './shading';
import { FOAM_FROM } from './span';

const KERB: C3 = [0.26, 0.25, 0.235], SEAT: C3 = [0.085, 0.083, 0.085], SOIL: C3 = [0.07, 0.05, 0.035], LAMP: C3 = [1, 0.86, 0.68];
/** Height of the ground behind the kerb above the track. */
export const STEP = 0.16;

export interface Works {
  m: Mesh; R: Rng; lite: boolean; lamps: Lamp[];
  plant(k: string, x: number, y: number, z: number, s: number): void;
  y(x: number, z: number): number;
  track(x: number, z: number): number;
  /** True where a raised planter may stand along the track edge. */
  planterAt(s: number, side: number): boolean;
  shade(x: number, z: number, r: number): void;
  drape(x: number, y: number, z: number, heading: number): void;
}

const up = (o: V, h: number) => v3(o.x, o.y + h, o.z);
const dir = (a: Station, b: Station) => b.p.clone().sub(a.p).setY(0).normalize();

/** Continuous chamfered kerb along both edges, rising into planted walls between the crowds. */
export function buildKerbs(W: Works, samples: TrackSample[], spacing: number) {
  const { m, R } = W;
  for (const side of [1, -1]) {
    const st = (q: TrackSample): Station => { const p = pt(q, side * edgeOf(q, side)); return { p: v3(p.x, p.y, p.z), out: v3(-Math.cos(q.heading) * side, 0, Math.sin(q.heading) * side) }; };
    const kind = (q: TrackSample) => (!(side > 0 ? q.wallL && q.s < FOAM_FROM : q.wallR) ? 0 : W.planterAt(q.s, side) ? 2 : 1);
    let run: TrackSample[] = [], k = 0;
    const flush = () => {
      if (run.length > 1) {
        const S = run.map(st), len = (S.length - 1) * spacing;
        const at = (d: number): Station => {
          const f = Math.min(S.length - 1.001, d / spacing), i = Math.floor(f), t = f - i;
          return { p: S[i].p.clone().lerp(S[i + 1].p, t), out: S[i].out.clone().lerp(S[i + 1].out, t).normalize() };
        };
        const unit = W.lite ? 2.4 : 1.5;
        if (k === 1) {
          const prof = kerbProfile(STEP + 0.05, 0.32);
          stones(m, at, len, unit, prof, KERB, MAT.stone, R);
          paint(m, KERB, MAT.stone); cap(m, S[0], prof, dir(S[1], S[0])); cap(m, S[S.length - 1], prof, dir(S[S.length - 2], S[S.length - 1]));
        } else {
          const H = 0.5, D = 2.3;
          const wall: Profile = [[0.04, -0.5, 0.35], [0.04, 0, 0.4], [0.04, H - 0.12, 0.7], [0.4, H - 0.12, 0.7]];
          const coping: Profile = [[-0.03, H - 0.12, 0.5], [-0.03, H - 0.03, 0.9], [0, H, 1], [0.42, H, 1], [0.45, H - 0.03, 0.9], [0.45, H - 0.15, 0.5]];
          paint(m, scale3(KERB, 0.8), MAT.concrete); sweep(m, S, wall);
          sweep(m, S, [[D, H - 0.1, 0.6], [D, H, 1], [D + 0.25, H, 1], [D + 0.25, -0.5, 0.4]]);
          stones(m, at, len, unit, coping, KERB, MAT.stone, R);
          paint(m, SOIL, MAT.soil); sweep(m, S, [[0.4, H - 0.1, 0.6], [1.3, H - 0.02, 0.8], [D, H - 0.1, 0.6]]);
          for (const [e, n] of [[S[0], dir(S[1], S[0])], [S[S.length - 1], dir(S[S.length - 2], S[S.length - 1])]] as [Station, V][]) {
            paint(m, scale3(KERB, 0.8), MAT.concrete); cap(m, e, [[0, -0.5, 0.4], [0, H, 0.9], [D + 0.25, H, 0.9], [D + 0.25, -0.5, 0.4]], n);
          }
          const step = W.lite ? 1.5 : 1.0, list = ['fern-clump', 'ornamental-grass', 'ixora', 'hero-shrub', 'fern-clump', 'ti-plant'];
          const drift = list[Math.floor(run[0].s / 10 + side + 3) % list.length];
          for (let d = 0.6; d < len - 0.5; d += step) {
            const a = at(d), sp = R.next() < 0.75 ? drift : R.pick(list), p = a.p.clone().addScaledVector(a.out, R.r(0.9, 1.9));
            W.plant(sp, p.x, p.y + H - 0.08, p.z, sp === 'ti-plant' ? 0.6 : R.r(0.75, 1.0));
          }
          for (let d = 3; d < len - 1; d += 8) {
            const a = at(d), p = a.p.clone().addScaledVector(a.out, -0.6);
            rimLight(m, a.p.clone().addScaledVector(a.out, 0.04).addScaledVector(UP, 0.22), a.out.clone().negate(), LAMP);
            W.lamps.push({ x: p.x, y: p.y + 0.6, z: p.z, c: LAMP, power: 5, range: 4, kind: 0 });
          }
        }
        run.forEach((q, i) => {
          if (k === 1 && Math.abs(q.curvature) > 0.014 && q.index % 3 === 0) marker(m, S[i].p.clone().addScaledVector(UP, 0.08), S[i].out.clone().negate());
        });
      }
      run = [];
    };
    for (const q of samples) {
      const c = kind(q);
      if (c !== k) { if (k && c) run.push(q); flush(); k = c; }
      if (c) run.push(q);
    }
    flush();
  }
}

const RING_PLANTS = ['fern-clump', 'ornamental-grass', 'ixora', 'ti-plant', 'fern-clump', 'heliconia'];

/** Curved seat wall around a trunk, with a planted bed rising behind it. Trimmed where the track passes close. */
function seatRing(W: Works, t: Trunk) {
  const { m, R } = W, N = W.lite ? 36 : 56, a0 = (t.door ?? 0) + t.gap, a1 = (t.door ?? 0) + Math.PI * 2 - t.gap;
  const H = 0.5, SW = 0.6;
  type P = Station & { r: number };
  const ring: P[] = [];
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N, out = v3(Math.cos(a), 0, -Math.sin(a));
    let r = t.seat;
    while (r > t.wall + 0.3 && W.track(t.x + out.x * r, t.z + out.z * r) < 0.7) r -= 0.1;
    const x = t.x + out.x * r, z = t.z + out.z * r;
    ring.push({ p: v3(x, W.y(x, z), z), out, r });
  }
  // Level the top in long runs.
  const ys = ring.map((q) => q.p.y);
  ring.forEach((q, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += ys[Math.max(0, Math.min(N, i + j))]; q.p.y = s / 7; });
  const body: Profile = [[-0.08, -1.2, 0.3], [-0.08, 0, 0.35], [-0.08, H - 0.12, 0.6], [-SW, H - 0.12, 0.6]];
  const top: Profile = [[0, H - 0.12, 0.55], [0, H - 0.03, 0.95], [-0.03, H, 1], [-SW + 0.03, H, 1], [-SW, H - 0.03, 0.8], [-SW, H - 0.15, 0.5]];
  // Profiles run from the outside in, so flip the frame for `sweep`.
  const flip = (q: Station): Station => ({ p: q.p, out: q.out.clone().negate() });
  const F = (p: Profile): Profile => p.map(([o, h, a]) => [-o, h, a]);
  const S = ring.map(flip);
  paint(m, scale3(SEAT, 0.8), MAT.concrete); sweep(m, S, F(body));
  for (let i = 0; i < N; i++) {
    const A = { p: S[i].p.clone().lerp(S[i + 1].p, 0.015), out: S[i].out }, B = { p: S[i + 1].p.clone().lerp(S[i].p, 0.015), out: S[i + 1].out };
    paint(m, scale3(SEAT, R.r(0.85, 1.2)), MAT.granite); sweep(m, [A, B], F(top));
  }
  if (t.gap) for (const [e, n] of [[S[0], dir(S[1], S[0])], [S[N], dir(S[N - 1], S[N])]] as [Station, V][]) cap(m, e, F([[0, -1.2, 0.4], [0, H, 0.9], [-SW, H, 0.9], [-SW, -1.2, 0.4]]), n);
  // Soil from the seat back to the trunk.
  paint(m, SOIL, MAT.soil);
  const inner = (q: P, h: number) => v3(t.x + q.out.x * (t.foot - 0.6), q.p.y + h, t.z + q.out.z * (t.foot - 0.6));
  const b = m.count;
  for (const q of ring) {
    m.vert(q.p.clone().addScaledVector(q.out, -SW).addScaledVector(UP, H - 0.08), UP, 0, 0, 0.7);
    m.vert(q.p.clone().addScaledVector(q.out, -(SW + (q.r - t.foot) * 0.4)).addScaledVector(UP, H + 0.08), UP, 0, 0, 0.8);
    m.vert(inner(q, H + 0.2), UP, 0, 0, 0.4);
  }
  const from = m.idx.length; m.grid(b, N + 1, 3); fixWinding(m, from);
  const per = ((a1 - a0) * t.seat), n = Math.round(per / (W.lite ? 1.5 : 1.0));
  for (let i = 0; i < n; i++) {
    const q = ring[Math.floor(((i + 0.5) / n) * N)], room = q.r - SW - t.foot;
    if (room < 0.5) continue;
    const sp = RING_PLANTS[(Math.floor(i / 4) + t.i) % RING_PLANTS.length];
    const p = q.p.clone().addScaledVector(q.out, -(SW + 0.35 + R.r(0, Math.min(0.8, room * 0.4))));
    W.plant(sp, p.x, p.y + H - 0.05, p.z, sp === 'ti-plant' || sp === 'heliconia' ? 0.65 : R.r(0.8, 1.1));
    if (i % 2 === 0 && room > 1.8) { const o = q.p.clone().addScaledVector(q.out, -(SW + room * 0.6)); W.plant(i % 6 ? 'ti-plant' : 'golden-cane-palm', o.x, o.y + H, o.z, i % 6 ? 0.9 : 0.45); }
  }
  for (let i = 2; i < N; i += W.lite ? 6 : 8) {
    const q = ring[i];
    rimLight(m, q.p.clone().addScaledVector(q.out, -0.08).addScaledVector(UP, H - 0.24), q.out, LAMP);
    W.lamps.push({ x: q.p.x + q.out.x * 0.8, y: q.p.y + 0.8, z: q.p.z + q.out.z * 0.8, c: LAMP, power: 6, range: 4.5, kind: 0 });
  }
}

export function buildRings(W: Works, near: (x: number, z: number) => boolean) {
  for (const t of TRUNKS) if (near(t.x, t.z)) seatRing(W, t);
  // Lift the islands' rims above the raised ground.
  for (const o of ISLANDS) {
    if (!near(o.x, o.z) || W.track(o.x, o.z) < o.r) continue;
    const N = 24, y = W.y(o.x + o.r + 0.5, o.z), S: Station[] = [];
    for (let i = 0; i <= N; i++) { const a = (i / N) * 6.2832, out = v3(Math.cos(a), 0, Math.sin(a)); S.push({ p: v3(o.x + out.x * (o.r + 0.3), y, o.z + out.z * (o.r + 0.3)), out: out.negate() }); }
    paint(W.m, SEAT, MAT.granite); sweep(W.m, S, kerbProfile(0.42, 0.45, -1.2));
    paint(W.m, SOIL, MAT.soil);
    const c = W.m.vert(v3(o.x, y + 0.5, o.z), UP, 0, 0, 0.6);
    for (const s of S) W.m.vert(s.p.clone().addScaledVector(s.out, 0.4).addScaledVector(UP, 0.36), UP, 0, 0, 0.7);
    const from = W.m.idx.length;
    for (let i = 0; i < N; i++) W.m.idx.push(c, c + 2 + i, c + 1 + i);
    fixWinding(W.m, from);
    for (let i = 0; i < o.r * 5; i++) { const a = i * 2.39996, r = Math.sqrt((i + 0.5) / (o.r * 5)) * (o.r - 0.6); W.plant(RING_PLANTS[i % 6], o.x + Math.cos(a) * r, y + 0.4, o.z + Math.sin(a) * r, 1); }
  }
}

/** Single-storey colonnade: round columns before a recessed glazed front, under a deep planted roof. */
export function buildColonnade(W: Works, y: number) {
  const { m, R } = W, { length: L, depth: D } = COLONNADE, bays = 11, N = bays * 2, H = 4.2;
  const P = (u: number, d: number, h: number) => { const c = colonnade(u, d); return v3(c.x, y + h, c.z); };
  const out = (u: number) => { const c = colonnade(u); return v3(c.nx, 0, c.nz); };
  const S: Station[] = Array.from({ length: N + 1 }, (_, i) => ({ p: P(i / N, 0, 0), out: out(i / N).negate() }));
  const CON: C3 = [0.5, 0.48, 0.44], FRONT = 3.2;
  // Plinth and step.
  paint(m, [0.22, 0.21, 0.2], MAT.stone);
  sweep(m, S, [[-1.2, -1.5, 0.4], [-1.2, 0.0, 0.8], [-0.6, 0.0, 0.8], [-0.6, 0.18, 0.8], [D, 0.18, 0.6], [D, -1.5, 0.4]]);
  // Roof slab with a projecting fascia and a parapet.
  const slab: Profile = [[-0.9, H, 0.7], [-0.9, H + 0.75, 1], [-0.8, H + 0.85, 1], [-0.5, H + 0.85, 1], [-0.5, H + 0.6, 0.6]];
  paint(m, CON, MAT.concrete); sweep(m, S, slab);
  sweep(m, S, [[D - 0.3, H + 0.6, 0.6], [D - 0.3, H + 0.85, 1], [D + 0.3, H + 0.85, 1], [D + 0.3, H, 0.7]]);
  paint(m, [0.3, 0.2, 0.12], MAT.timber); sweep(m, S, [[D + 0.3, H, 0.5], [FRONT, H, 0.4], [-0.9, H, 0.7]]);
  paint(m, [0.04, 0.07, 0.02], MAT.green); sweep(m, S, [[-0.5, H + 0.65, 0.8], [D / 2, H + 1.1, 1], [D - 0.3, H + 0.65, 0.8]]);
  for (const [e, n] of [[S[0], dir(S[1], S[0])], [S[N], dir(S[N - 1], S[N])]] as [Station, V][]) {
    paint(m, CON, MAT.concrete);
    cap(m, e, [[-0.9, H, 0.7], [-0.9, H + 0.85, 1], [D + 0.3, H + 0.85, 1], [D + 0.3, H, 0.7]], n);
    cap(m, e, [[FRONT, -1, 0.4], [FRONT, H, 0.6], [D, H, 0.6], [D, -1, 0.4]], n);
  }
  paint(m, scale3(CON, 0.8), MAT.concrete); sweep(m, S, [[D, H, 0.6], [D, -1, 0.4]]);
  for (let i = 0; i <= bays; i++) {
    const u = i / bays, c = P(u, 0.2, 0.18);
    paint(m, CON, MAT.concrete);
    m.tube([c, up(c, 0.6), up(c, H - 0.6), up(c, H - 0.18)], [0.36, 0.34, 0.34, 0.36], W.lite ? 10 : 16, { ao: [0.5, 0.9, 0.8, 0.5] });
    W.shade(c.x, c.z, 0.9);
    if (i === bays) break;
    const u1 = (i + 1) / bays, n = out((u + u1) / 2);
    // Recessed glazing between piers, with mullions and a transom.
    paint(m, [0.03, 0.035, 0.04], MAT.glass); panel(m, P(u, FRONT + 0.3, 0.18), P(u1, FRONT + 0.3, 0.18), P(u1, FRONT + 0.3, H), P(u, FRONT + 0.3, H), n, 0.5, 0.5);
    paint(m, [0.06, 0.055, 0.05], MAT.metal);
    for (let k = 0; k <= 3; k++) { const w = u + ((u1 - u) * k) / 3; beam(m, P(w, FRONT + 0.2, 0.18), P(w, FRONT + 0.2, H), 0.1, 0.2); }
    beam(m, P(u, FRONT + 0.2, 2.9), P(u1, FRONT + 0.2, 2.9), 0.16, 0.1);
    paint(m, scale3(CON, 0.85), MAT.concrete); beam(m, P(u, FRONT + 0.1, 0.4), P(u1, FRONT + 0.1, 0.4), 0.4, 0.45);
    // Downlight in the soffit.
    const l = P((u + u1) / 2, 1.4, H - 0.05);
    paint(m, scale3(LAMP, 6), GLOW); m.box(l, 0.3, 0.05, 0.3);
    W.lamps.push({ x: l.x, y: l.y - 0.3, z: l.z, c: LAMP, power: 30, range: 9, kind: 1 });
  }
  // Planting on the roof and spilling over its edge.
  const count = Math.round(L / (W.lite ? 1.2 : 0.8));
  for (let i = 0; i < count; i++) {
    const p = P((i + R.next()) / count, R.r(0.3, D - 1), H + 0.8);
    W.plant(R.pick(['ornamental-grass', 'fern-clump', 'ixora', 'hero-shrub', 'ti-plant']), p.x, p.y, p.z, R.r(0.9, 1.4));
    if (i % 2 === 0) {
      const a = P(i / count, -0.95, H + 0.8), b = P((i + 1) / count, -0.95, H + 0.8);
      W.drape((a.x + b.x) / 2, a.y, (a.z + b.z) / 2, Math.atan2(-(b.z - a.z), b.x - a.x));
    }
  }
}
