// Trench walls, tunnel portals and the lit first stretch inside tunnels.
import { fixture, litFixtures, spread } from '../kit/fixture';
import { clamp, frameAt, inRect, project } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import { along, profile, runs, SG, thin, touches, type Build } from './decks';
import { isBelow, P, PA, stations, trenchHalf, type Sta, type Tube } from './model';
import { block, quad, ribbon } from './shape';

const CLEAR = 5.6;

/** Cutting stations; side.o = wall line, side.join >= 0 where a neighbouring cutting shares the space. */
export function lining(b: Build, pts: number[], cum: number[], hw: number, kerb: number, s0: number, s1: number, self: RoadEdge | null, inside = false): Sta[] {
  const { city } = b.ctx, M = b.M, sta = stations(city, pts, cum, 5, s0, s1);
  sta.forEach((s, i) => {
    const push = clamp(i === 0 ? 0.8 : i === sta.length - 1 ? -0.8 : 0, -(s1 - s0) / 2, (s1 - s0) / 2);
    const px = s.x + s.dx * push, pz = s.z + s.dz * push;
    const hits = self ? city.nearEdges(px, pz, hw + 20, (o) => o.id !== self.id && isBelow(o)) : [];
    for (const q of [0, 1]) {
      const sg = SG[q];
      const side = { k: kerb, o: hw, top: 0, join: -1, dy: 0, walk: false, pave: false };
      const wx = px + s.dz * sg * hw, wz = pz - s.dx * sg * hw;
      for (const h of hits) {
        const dy = h.y - s.y, o = h.edge, ho = trenchHalf(o);
        if (!self || Math.abs(dy) > (inside ? 3 : 2.5)) continue;
        if (inside ? o.grade !== 'tunnel' || !M.inTube(o, h.s) : !M.inCut(o, h.s)) continue;
        const lat = ((h.x - px) * s.dz - (h.z - pz) * s.dx) * sg, alongD = Math.abs((h.x - px) * s.dx + (h.z - pz) * s.dz);
        const atEnd = h.s < 1 || h.s > o.length - 1;
        // the continuation of this same road
        if (atEnd && Math.abs(lat) < Math.min(hw, ho) * 0.6 && (o.a === self.a || o.a === self.b || o.b === self.a || o.b === self.b)) continue;
        if (lat < 0) continue;
        const g = frameAt(o.pts, o.cum, h.s), dot = Math.abs(g.dx * s.dx + g.dz * s.dz);
        if (dot > 0.7 ? alongD > 3 || lat - ho > hw + 1.5 : project(o.pts, o.cum, wx, wz).dist > ho + 0.5) continue;
        const mid = dot > 0.7 ? clamp((lat + hw - ho) / 2, 0.2, hw + 1.5) : Math.min(hw, Math.max(kerb, lat - ho));
        if (side.join >= 0 && mid > side.o) continue;
        side.join = o.id; side.dy = dy / 2; side.o = mid;
      }
      s.side[q] = side;
    }
  });
  // a wall runs up to the station where the neighbour opens; pin that station to the wall line
  for (const q of [0, 1]) {
    const was = sta.map((s) => s.side[q].join < 0);
    sta.forEach((s, i) => { if (!was[i] && (was[i - 1] || was[i + 1])) { s.side[q].join = -1; s.side[q].o = hw; s.side[q].dy = 0; } });
  }
  return sta;
}

/** Ground height just outside the wall. */
const rim = (b: Build, s: Sta, q: number) => { const p = P(s, SG[q] * (s.side[q].o + 0.8)); return Math.max(b.ctx.city.ground(p[0], p[2]), s.y + 0.1); };

export function drawTrench(b: Build, sta: Sta[], self: number) {
  const { ctx, m, lod } = b, city = ctx.city, maxLen = [12, 25, 60][lod], tol = [0.08, 0.25, 1][lod];
  const W = (s: Sta, q: number) => SG[q] * s.side[q].o;
  runs(ctx, sta, () => true, (r0) => {
    const r = thin(r0, maxLen, tol);
    m.use('concreteWeathered');
    ribbon(m, r, (i) => { const s = r[i]; return [P(s, W(s, 1), -0.1 + Math.min(0, s.side[1].dy)), P(s, W(s, 0), -0.1 + Math.min(0, s.side[0].dy))]; }, 0, 1, 0.7, 0.7);
  });
  for (const q of [0, 1]) {
    const sg = SG[q];
    runs(ctx, sta, (s, t) => s.side[q].join < 0 && t.side[q].join < 0, (r0) => {
      const r = thin(r0, maxLen, tol), top = r.map((s) => rim(b, s, q));
      m.use('concrete');
      if (lod === 0) {
        const band = r.map((s, i) => Math.min(top[i], s.y + 1.1));
        m.use('concreteWeathered');
        ribbon(m, r, (i) => [P(r[i], W(r[i], q), -0.3), PA(r[i], W(r[i], q), band[i])], -sg, 0, 0.55, 0.8);
        m.use('concrete');
        ribbon(m, r, (i) => [PA(r[i], W(r[i], q), band[i]), PA(r[i], W(r[i], q), top[i])], -sg, 0, 0.8, 1, 1.1);
        // movement joints
        b.near.use('rubber', 0xffffff);
        along(r, q, 12, (s, o, k, n) => {
          if (k === 0 || k === n) return;
          const p = P(s, sg * (o - 0.02)), g = city.ground(p[0], p[2]);
          if (g - s.y > 1.5) quad(b.near, [p[0] - s.dx * 0.06, s.y, p[2] - s.dz * 0.06], [p[0] + s.dx * 0.06, s.y, p[2] + s.dz * 0.06], [p[0] + s.dx * 0.06, g, p[2] + s.dz * 0.06], [p[0] - s.dx * 0.06, g, p[2] - s.dz * 0.06], -s.lx * sg, 0, -s.lz * sg);
        });
      } else ribbon(m, r, (i) => [P(r[i], W(r[i], q), -0.3), PA(r[i], W(r[i], q), top[i] + (lod === 2 ? 0.8 : 0))], -sg, 0, 0.55, 1);
      if (lod === 2) return;
      // parapet capping the rim, kept off crossing roads
      const cap: Sta[] = r.map((s, i) => ({ ...s, y: top[i], side: [{ ...s.side[0], o: s.side[0].o - 0.05, top: 0 }, { ...s.side[1], o: s.side[1].o - 0.05, top: 0 }] }));
      const free = (s: Sta) => {
        const p = P(s, sg * (s.side[q].o + 0.3));
        if (!ctx.clear.empty && (ctx.clear.blocked('props', p[0], p[2], 0.3, s.y, s.y + 1.2) || ctx.clear.blocked('edges', p[0], p[2], 0.3, s.y, s.y + 1.2))) return false;
        return !city.roadAt(p[0], p[2], 0.3, s.y, (o) => !isBelow(o));
      };
      runs(ctx, cap, (s, t) => free(s) && free(t), (c) => {
        m.use('concrete');
        profile(m, c, q, lod === 0 ? [[0.05, -0.1, 0.95], [0.05, 1.05, 1], [0.4, 1.1, 1], [0.5, 1.0, 1], [0.5, -0.3, 0.65]] : [[0.05, -0.1, 1], [0.05, 1.1, 1], [0.5, 1.1, 1], [0.5, -0.3, 0.7]]);
      });
    });
    if (lod === 0) runs(ctx, sta, (s, t) => s.side[q].join >= 0 && t.side[q].join >= 0 && s.side[q].o - s.side[q].k > 1.5 && s.side[q].join > self, (r0) => {
      const r = thin(r0, 24, 0.2);
      m.use('concrete');
      profile(m, r, q, [[-0.9, -0.1, 0.7], [-0.75, 0.9, 1], [-0.5, 0.9, 1], [-0.35, -0.1, 0.7]]);
    });
  }
}

function endCap(b: Build, s: Sta, dir: number) {
  const l = s.side[0].o, r = s.side[1].o, g = Math.max(s.g, rim(b, s, 0), rim(b, s, 1));
  if (g - s.y < 0.4) return;
  b.m.use('concreteWeathered');
  quad(b.m, P(s, -r, -0.3), P(s, l, -0.3), PA(s, l, g + 1), PA(s, -r, g + 1), -s.dx * dir, 0, -s.dz * dir, undefined, [0.6, 0.6, 1, 1]);
}

/** Closes the shoulder where a cutting narrows into the next edge. */
function stepWall(b: Build, s: Sta, dir: number, nextHalf: number) {
  for (const q of [0, 1]) {
    const o = s.side[q].o;
    if (s.side[q].join >= 0 || o < nextHalf + 0.1) continue;
    const a = SG[q] * (nextHalf - 0.2), c = SG[q] * (o + 0.3), g = Math.max(s.g, rim(b, s, q)) + 1;
    b.m.use('concrete');
    quad(b.m, P(s, a, -0.3), P(s, c, -0.3), PA(s, c, g), PA(s, a, g), -s.dx * dir, 0, -s.dz * dir, undefined, [0.6, 0.6, 1, 1]);
  }
}

export function drawCutting(b: Build, e: RoadEdge) {
  if (!isBelow(e) || e.length < 1) return;
  const { M, ctx } = b, hw = trenchHalf(e), city = ctx.city;
  if (e.grade === 'tunnel' && b.lod < 2) for (const t of M.tubes().by.get(e.id) ?? []) {
      const f = city.at(e.id, (t.s0 + t.s1) / 2);
      if (inRect(ctx.rect, f.x, f.z, (t.s1 - t.s0) / 2 + 10)) interior(b, t);
    }
  const cuts = M.cuts(e);
  if (!cuts.length || !touches(ctx, e.pts, 15)) return;
  for (const [s0, s1] of cuts) {
    const sta = lining(b, e.pts, e.cum, hw - 0.05, e.width / 2, s0, s1, e);
    if (sta.length < 2) continue;
    drawTrench(b, sta, e.id);
    for (const end of [0, 1]) {
      const s = sta[end ? sta.length - 1 : 0], dir = end ? 1 : -1;
      if (!ctx.owns(s.x, s.z)) continue;
      const atNode = end ? s1 > e.length - 0.1 : s0 < 0.1, node = end ? e.b : e.a;
      const next = atNode ? city.data.nodes[node].edges.filter((i) => i !== e.id).map((i) => city.edge(i)).filter(isBelow) : [];
      if (next.length) stepWall(b, s, dir, Math.max(...next.map(trenchHalf)));
      const covered = next.some((o) => o.grade === 'tunnel' && M.inTube(o, o.a === node ? 0 : o.length));
      if (e.grade === 'tunnel' && (covered || !atNode) && M.tubes().heads.some((h) => h.e === e && h.dir === dir)) portal(b, s, dir);
      else if (!next.length) endCap(b, s, dir);
    }
  }
}

/** Height of the roof inside; never below a usable headroom when the cutting is that shallow. */
const roof = (s: Sta) => s.y + clamp(s.g - s.y - 0.3, 4.6, CLEAR);

function portal(b: Build, s: Sta, dir: number) {
  const { ctx, m, lod } = b;
  if (!ctx.owns(s.x, s.z)) return;
  const l = s.side[0].o + 0.7, r = -(s.side[1].o + 0.7), y0 = roof(s), y1 = Math.max(y0 + 1.6, s.g + 1.2, rim(b, s, 0) + 1.1, rim(b, s, 1) + 1.1);
  const w = (l - r) / 2, c = P(s, (l + r) / 2), F = (k: number) => [c[0] + s.dx * dir * k, c[2] + s.dz * dir * k];
  const [bx, bz] = F(0.2);
  m.use('concrete');
  block(m, bx, bz, s.dx, s.dz, 0.6, w, y0, y1, 3, 0.7);
  // roof slab covers the end of the cutting
  const g = Math.max(s.g, y0 + 0.6), [rx, rz] = F(3.5);
  m.use('concreteWeathered');
  block(m, rx, rz, s.dx, s.dz, 3.2, w + 0.3, y0, g + 0.1, 1, 0.7);
  if (lod > 0) return;
  for (const o of [l - 0.35, r + 0.35]) {
    if (s.side[o > 0 ? 0 : 1].join >= 0) continue;
    const p = P(s, o);
    m.use('concrete');
    block(m, p[0] - s.dx * dir * 0.1, p[2] - s.dz * dir * 0.1, s.dx, s.dz, 0.5, 0.4, s.y - 0.2, y0, 0, 0.6);
  }
  // warning band and sign on the fascia
  const on = (o: number, y: number, k = -0.43) => { const p = PA(s, o, y); p[0] += s.dx * dir * k; p[2] += s.dz * dir * k; return p; };
  const face = (a: number, c2: number, ya: number, yb: number) => quad(m, on(a, ya), on(c2, ya), on(c2, yb), on(a, yb), -s.dx * dir, 0, -s.dz * dir);
  m.use('hazard');
  face(r + 0.5, l - 0.5, y0 + 0.08, y0 + 0.4);
  const lanes = Math.max(1, Math.floor((s.side[0].k + s.side[1].k) / 3.5));
  for (let i = 0; i < lanes; i++) {
    const o = -s.side[1].k + ((i + 0.5) * (s.side[0].k + s.side[1].k)) / lanes;
    b.near.use('rubber');
    quad(b.near, on(o - 0.4, y0 + 0.55), on(o + 0.4, y0 + 0.55), on(o + 0.4, y0 + 1.35), on(o - 0.4, y0 + 1.35), -s.dx * dir, 0, -s.dz * dir);
    b.near.use('glow', 0x40ff70, 1, 2);
    quad(b.near, on(o - 0.06, y0 + 0.75, -0.45), on(o + 0.06, y0 + 0.75, -0.45), on(o + 0.06, y0 + 1.2, -0.45), on(o - 0.06, y0 + 1.2, -0.45), -s.dx * dir, 0, -s.dz * dir);
  }
}

function interior(b: Build, { e, s0, s1, dir, closed }: Tube) {
  const { ctx, m, lod, near } = b;
  if (s1 - s0 < 1) return;
  const sta = lining(b, e.pts, e.cum, trenchHalf(e) + 0.3, e.width / 2, s0, s1, e, true);
  if (sta.length < 2) return;
  const W = (s: Sta, q: number) => SG[q] * (s.side[q].o + (s.side[q].join >= 0 ? 0.3 : 0));
  const H = (s: Sta) => roof(s) + (s.side[0].join >= 0 || s.side[1].join >= 0 ? (e.id % 2) * 0.03 : 0);

  runs(ctx, sta, () => true, (r0) => {
    const r = thin(r0, 30, 0.2);
    m.use('concrete', 0x8a8680, 0.45);
    ribbon(m, r, (i) => [PA(r[i], W(r[i], 1), H(r[i])), PA(r[i], W(r[i], 0), H(r[i]))], 0, -1);
    m.use('concreteWeathered', 0xffffff, 0.6);
    ribbon(m, r, (i) => [P(r[i], W(r[i], 1), -0.1 + Math.min(0, r[i].side[1].dy)), P(r[i], W(r[i], 0), -0.1 + Math.min(0, r[i].side[0].dy))], 0, 1);
    for (const q of [0, 1]) {
      const o = SG[q] * r[0].side[q].k * 0.75;
      m.use('glow', 0xfff0d8, 1, 3);
      ribbon(m, r, (i) => [PA(r[i], o - 0.15, H(r[i]) - 0.08), PA(r[i], o + 0.15, H(r[i]) - 0.08)], 0, -1);
    }
  });
  for (const q of [0, 1]) runs(ctx, sta, (s, t) => s.side[q].join < 0 && t.side[q].join < 0, (r0) => {
    const r = thin(r0, 30, 0.2), sg = SG[q];
    m.use('tile', 0xf0e6d0);
    ribbon(m, r, (i) => [P(r[i], W(r[i], q), lod ? -0.2 : 1), P(r[i], W(r[i], q), 3.6)], -sg, 0, 0.7, 0.8);
    m.use('concrete', 0x8a8680, 0.5);
    ribbon(m, r, (i) => [P(r[i], W(r[i], q), 3.6), PA(r[i], W(r[i], q), H(r[i]))], -sg, 0);
    if (lod === 0) {
      m.use('concrete');
      profile(m, r, q, [[-0.6, -0.15, 0.55], [-0.45, 0.9, 0.8], [-0.2, 1.0, 0.8]], 1);
      m.use('concrete', 0xffffff, 0.8);
      ribbon(m, r, (i) => [P(r[i], sg * (r[i].side[q].o - 0.2), 1), P(r[i], sg * r[i].side[q].o, 1)], 0, 1);
      near.use('signGreen', 0xffffff, 0.9);
      ribbon(near, r, (i) => [P(r[i], sg * (r[i].side[q].o - 0.03), 2.3), P(r[i], sg * (r[i].side[q].o - 0.03), 2.6)], -sg, 0);
    }
  });
  const own = litFixtures(ctx), len = Math.abs(s1 - s0);
  // every lined stretch, short underpasses included, is lit end to end
  if (own && len >= 5) for (const t of spread(len, 24)) {
    const f = ctx.city.at(e.id, Math.min(s0, s1) + t * len);
    if (ctx.owns(f.x, f.z)) fixture(ctx, f.x, f.y + 4.6, f.z, 0xfff0d8, 22, 0.6, 'interior');
  }
  for (let s = Math.min(s0, s1) + 12; s < Math.max(s0, s1); s += 25) {
    const f = ctx.city.at(e.id, s);
    if (!ctx.owns(f.x, f.z)) continue;
    if (!own) ctx.light({ x: f.x, y: f.y + 4.8, z: f.z, color: 0xfff0d8, intensity: 1, radius: 22, kind: 'interior' });
    if (lod === 0 && H(sta[0]) - sta[0].y > 5.4 && e.width > 8 && Math.round(s - Math.min(s0, s1)) % 50 === 12) {
      near.use('steelDark', 0xffffff, 0.7);
      for (const o of [-1.5, 1.5]) {
        const x = f.x + f.dz * o, z = f.z - f.dx * o;
        near.tube([x - f.dx * 1.4, f.y + 5.1, z - f.dz * 1.4], [x + f.dx * 1.4, f.y + 5.1, z + f.dz * 1.4], 0.35, 0.35, 8, true);
      }
    }
  }
  const end = sta[dir > 0 ? sta.length - 1 : 0];
  if (closed && ctx.owns(end.x, end.z)) {
    m.use('rubber', 0x303030, 0.2);
    quad(m, P(end, -end.side[1].o - 0.5, -0.3), P(end, end.side[0].o + 0.5, -0.3), PA(end, end.side[0].o + 0.5, H(end)), PA(end, -end.side[1].o - 0.5, H(end)), -end.dx * dir, 0, -end.dz * dir);
  }
}
