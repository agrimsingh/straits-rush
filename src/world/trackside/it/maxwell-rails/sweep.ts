// The outside of the sweep into Maxwell Road and the chevron boards around it. The kit's railing gives way to a
// low kerb and hedge, and its large boards to smaller road-style chevron signs.
import * as THREE from 'three';
import { buildEdge, type Behind } from '../../../roads/iterate/maxwell-fit/edge';
import type { Host } from '../../../roads/iterate/maxwell-fit/host';
import { Frame, Geo, add, mul, norm, paint, sub, type Surf, type V } from '../../../roads/iterate/maxwell-photo/geo';
import { bed, type BedKind, type Station } from '../../../roads/iterate/maxwell-photo/plants';
import { M, ends, face, floor } from '../../../roads/iterate/maxwell-photo/props';
import type { TracksideCut } from '../../types';
import { openBanda } from './banda';
import { BANDA_BOARDS, BOARDS, HEDGE, SIGNS, SWEEP } from './flag';
import type { Both, EdgeLine } from './open';

const own = (hex: number, glow: number): Surf => ({ ...paint(hex, 0.5, 0, glow), leaf: 0.25 });
const GROUND = own(0x8a3a32, 0.1), ARROW = own(0xd8d2c4, 0.16), BACK = paint(0x7c8084, 0.5, 0.2);
const LEVEL = 0.14, DEPTH = 1.5;

/** Compact chevron sign on two posts. `left` points the arrows to the viewer's left, which is +u. */
function chevrons(g: Geo, left: boolean, far: boolean, y0 = 1.25) {
  const f = g.f, W = 1.05, H = 0.62, out = mul(f.w, -1), k = left ? 1 : -1;
  g.use(M.post);
  for (const u of [-0.7, 0.7]) g.rod([u, -0.3, 0.08], [u, y0 + H - 0.05, 0.08], 0.04, far ? 4 : 8);
  g.use(BACK).box(-W, y0, 0, W, y0 + H, 0.04, 0, 1, true);
  g.use(GROUND).quad(f.p(-W, y0, -0.006), f.p(W, y0, -0.006), f.p(W, y0 + H, -0.006), f.p(-W, y0 + H, -0.006), 1, 1, out);
  g.use(ARROW);
  const mid = y0 + H / 2, a = 0.24, t = 0.2, lean = 0.2;
  for (let i = -1; i <= 1; i++) {
    const c = i * 0.64, P = (x: number, y: number) => f.p(c + k * x, mid + y, -0.012);
    for (const s of [-1, 1]) g.quad(P(-lean, s * a), P(-lean + t, s * a), P(t, 0), P(0, 0), 1, 1, out);
  }
}

/** Stations along an edge line, lifted to `y`. */
function along(l: EdgeLine, a: number, b: number, step: number, w0: number, width: number, height: number, y: number): Station[] {
  const n = Math.max(1, Math.ceil((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = l.at(a + ((b - a) * i) / n);
    return { at: (w: number, h: number) => q.at(w0 + w, y + h), out: q.out, d: q.d, width, height };
  });
}

/** Collects what replaces the kit on the sweep. `set(on)` removes or restores the kit's pieces. */
export function openSweep(h: Host, behind: (p: V, out: V, s: number, side: number) => Behind | null) {
  const cuts: TracksideCut[] = [], draws: Parameters<Both>[] = [], lines: EdgeLine[] = [];
  const both: Both = (s, f, d) => { draws.push([s, f, d]); };
  const sOf = (l: EdgeLine, d: number) => { const p = l.at(d).at(0, 0); return h.locate(p[0], p[2])?.s ?? 1000; };
  const hedged = (s: number) => s >= HEDGE[0] && s < HEDGE[1];

  const host: Host = { ...h, both, undo: [], ts: { ...h.ts, cut: (c) => { cuts.push(c); return () => {}; } } };
  const edge = buildEdge(host, {
    spans: [SWEEP],
    behind: (p, out, s, side) => behind(p, out, s, side) ?? (hedged(s) ? { y: LEVEL, w: 0.3, m: M.mulch, bed: true } : null),
    open: (l) => { lines.push({ ...l, hedged: (d) => hedged(sOf(l, d)) }); },
  });
  const first = Math.min(Infinity, ...lines.map((l) => Math.min(sOf(l, l.d0), sOf(l, l.d1))));
  const banda = openBanda(h, both, first);
  if (banda) lines.unshift(...banda.lines);
  const box = new THREE.Box3();
  for (let s = SWEEP[0]; s <= SWEEP[1] + 9; s += 10) box.expandByPoint(new THREE.Vector3(...h.out(s, SWEEP[2], 0)));
  cuts.push({
    layers: ['fx'], box: box.expandByScalar(16),
    hit: (x, y, z, v, g) => {
      const m = g.attributes.aMat;
      if (!m || m.getX(v) !== 2 || Math.abs(m.getZ(v) - 0.8) > 0.01 || y > h.y0 + 2.5) return false;
      const foot = edge.railAt(x, y, z);
      return !!foot && y > foot[1] + 0.8 && y < foot[1] + 1.5;
    },
  });

  // Low clipped hedge between the kerb and the spectators.
  for (const l of lines) {
    if (banda?.lines.includes(l)) continue;
    let a = -1, b = -1;
    for (let d = l.d0; d <= l.d1; d += 0.5) if (hedged(sOf(l, d))) { if (a < 0) a = d; b = d; }
    if (a < 0 || b - a < 6) continue;
    const n = Math.max(1, Math.round((b - a) / 14)), L = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const p = a + i * L, q = p + L, kind: BedKind = i % 2 ? 'ixora' : 'clip';
      both(sOf(l, p + 1), null, (g, far) => {
        const st = along(l, p, q, far ? 3 : 1.5, 0.2, DEPTH, 0, LEVEL);
        floor(g, M.mulch, st, 0, DEPTH, 0, 0.8);
        face(g, M.render, st, DEPTH, -0.4, 0.02, 1);
        if (i === 0 || i === n - 1) ends(g, M.render, st, -0.4, 0);
        bed(g, along(l, p + 0.25, q - 0.25, far ? 2 : 0.8, 0.55, 1.05, 0.6, LEVEL - 0.02), { kind, far, seed: 400 + i });
      });
    }
  }

  // The kit's chevron boards.
  const posts = h.ts.edgeCover?.posts ?? [];
  const lamps = (h.ts.footprints ?? []).filter((f) => f.kind === 'lamp');
  let boards = 0;
  posts.forEach((p, i) => {
    if (p.sign || p.r !== 1.2 || !posts[i + 1]?.sign) return;
    let j = i + 1; while (posts[j + 1]?.sign) j++;
    const l = h.locate(p.x, p.z);
    if (!l || l.s < BOARDS[0] || l.s > BOARDS[1] || l.o > 6) return;
    const A = posts[i + 1]!, B = posts[j]!, L = Math.hypot(B.x - A.x, B.z - A.z) || 1, ax = (B.x - A.x) / L, az = (B.z - A.z) / L;
    boards++;
    cuts.push({
      layers: ['solid', 'detail', 'sign', 'fx'],
      box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(p.x, p.y + 2, p.z), new THREE.Vector3(8, 6, 8)),
      hit: (x, y, z) => {
        const dx = x - p.x, dz = z - p.z, up = y - p.y;
        if (Math.abs(dx * ax + dz * az) > L / 2 + 0.6 || Math.abs(dz * ax - dx * az) > 0.5 || up < -0.8 || up > 4) return false;
        return !lamps.some((f) => (f.x - x) ** 2 + (f.z - z) ** 2 < 0.6);
      },
    });
  });
  for (const s of banda ? [...BANDA_BOARDS, ...SIGNS] : SIGNS) {
    const c = h.t.data.corners.find((k) => k.path === 0 && s > k.s0 - 5 && s < k.s1 + 5);
    if (!c) continue;
    const side = -c.dir, foot = h.seat(s, side, 1.5), eye = h.t.pointAt(0, s - 45, 0, 0);
    const to = norm(add(norm(sub([eye.x, foot[1], eye.z], foot)), mul(h.outDir(s, side), -1), 0.15));
    const f = Frame.facing(foot, to[0], to[2]);
    // Over the heads of the spectators who stand close on the left of Banda Street.
    const y0 = side > 0 && s < 930 ? 1.85 : 1.25;
    both(s, f, (g, far) => { g.f = f; chevrons(g, c.dir > 0, far, y0); });
  }

  let undo: (() => void)[] = [];
  return {
    lines, boards: boards + (banda ? 3 : 0), crowd: banda?.crowd,
    draw(to: Both) { for (const [s, f, d] of draws) to(s, f, d); },
    drop() { this.set(false); banda?.drop(); },
    set(on: boolean) {
      banda?.set(on);
      if (on === undo.length > 0) return;
      if (on) undo = cuts.map((c) => h.ts.cut!(c));
      else undo.splice(0).reverse().forEach((u) => u());
    },
  };
}
