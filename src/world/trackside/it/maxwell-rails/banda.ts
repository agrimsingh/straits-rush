// Banda Street past Kreta Ayer Square. The crowd barriers of the Smith Street dressing give way to a low black
// and white kerb. On the right a clipped hedge follows it and the spectators step back behind the hedge.
import * as THREE from 'three';
import type { Host } from '../../../roads/iterate/maxwell-fit/host';
import { Frame, Geo, Rng, sub, surf, toned, type V } from '../../../roads/iterate/maxwell-photo/geo';
import { bed, sample, type BedKind, type Station } from '../../../roads/iterate/maxwell-photo/plants';
import { M, ends, face, floor } from '../../../roads/iterate/maxwell-photo/props';
import { simOf } from '../street-c/hold';
import { BANDA, BANDA_LEFT } from './flag';
import { handed } from './hand';
import type { Both, EdgeLine } from './open';

const SIDE = -1;
const WHITE = surf('render', { rough: 0.6, k: 1.45, glow: 0.04 }), BLACK = surf('render', { rough: 0.6, k: 0.08 });
const PLAIN = toned(M.concrete, 1.25);
const KERB = 0.18, LEVEL = 0.15, DEPTH = 1.5;
/** Where the front row of spectators stands behind the hedge. */
const FRONT = 2.3;

interface Fan { x: number; y: number; z: number; h: number; kind: number; walk?: number; chat?: boolean }
type Hook = (id: string, fans: Fan[]) => void;

/** Kerb blocks in the colours of the Maxwell streetscape's own. */
function kerb(g: Geo, st: Station[], far: boolean, seed: number) {
  const rng = new Rng(seed), d0 = st[0]!.d, d1 = st[st.length - 1]!.d, n = Math.max(1, Math.round(d1 - d0));
  for (let i = 0; i < n; i++) {
    const A = sample(st, d0 + ((d1 - d0) * i) / n), B = sample(st, d0 + ((d1 - d0) * (i + 1)) / n);
    const a = A.at(0, 0), d = sub(B.at(0, 0), a), L = Math.hypot(d[0], d[2]);
    g.f = new Frame(a, [d[0] / L, 0, d[2] / L], A.out);
    g.shift = [rng.f() * 3, 0];
    g.use(toned(Math.round(A.d) % 2 ? BLACK : WHITE, rng.r(0.9, 1.05))).box(far ? 0 : 0.006, -0.25, 0, L - (far ? 0 : 0.006), KERB, 0.22, far ? 0 : 0.02, 0.6);
  }
  g.shift = [0, 0];
}

/** Moves the spectators on the right of Banda Street back behind the hedge, keeping their order. */
function stepBack(h: Host, a: number, b: number) {
  const svc = h.ctx.services.get<Parameters<typeof simOf>[0]>('crowds');
  const F = svc ? simOf(svc)?.fans : undefined;
  const state = { moved: 0 };
  if (!F) return { state, set(_on: boolean) {}, drop() {} };
  const box = new THREE.Box3();
  for (let s = a; s <= b + 4; s += 5) box.expandByPoint(new THREE.Vector3(...h.out(s, SIDE, 1)));
  box.expandByScalar(6);
  const prev = F.rehouse as Hook | null;
  let live = false;
  const count = new Map<string, number>();
  const hook: Hook = (id, fans) => {
    prev?.(id, fans);
    if (!live) return;
    let n = 0;
    for (const f of fans) {
      if (f.x < box.min.x || f.x > box.max.x || f.z < box.min.z || f.z > box.max.z) continue;
      const l = h.locate(f.x, f.z);
      if (!l || l.side !== SIDE || l.s < a - 0.3 || l.s > b + 1 || l.o > 3) continue;
      const p: V = h.out(l.s, SIDE, FRONT + Math.max(0, l.o - 0.85) * 0.75);
      f.x = p[0]; f.z = p[2]; f.walk = undefined;
      n++;
    }
    count.set(id, n);
    state.moved = [...count.values()].reduce((x, y) => x + y, 0);
  };
  F.rehouse = hook;
  return {
    state,
    set(on: boolean) { if (on === live) return; live = on; state.moved = 0; count.clear(); F.rebuild(); },
    drop() { live = false; if (F.rehouse === hook) { F.rehouse = prev; F.rebuild(); } },
  };
}

/** Lays the new edges, on the right up to `end`, where the kerb of the sweep begins. Null when the dressing handed nothing over. */
export function openBanda(h: Host, both: Both, end: number) {
  const stock = handed.mesh;
  if (!stock) return null;
  const a = handed.from, b = Math.min(BANDA[1] + 4, Math.max(BANDA[1] - 4, end));
  const edge = (side: number, from: number, to: number, hedged: boolean): EdgeLine => {
    const line = h.stations(from, to, side, 0, 0.3, 1, 1, 0);
    return { side, d0: from, d1: line[line.length - 1]!.d, at: (d) => sample(line, d), ground: () => LEVEL, bed: () => hedged, hedged: () => hedged, barred: () => () => {} };
  };

  const n = Math.max(1, Math.round((b - a) / 12)), L = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const p = a + i * L, q = p + L, kind: BedKind = i % 2 ? 'ixora' : 'clip';
    both(p + 1, null, (g, far) => {
      const st = h.stations(p, q, SIDE, 0, DEPTH + 0.2, 0, far ? 3 : 1.5, 0);
      kerb(g, st, far, 500 + i);
      floor(g, M.mulch, st, 0.2, DEPTH + 0.2, LEVEL, 0.8);
      face(g, M.render, st, DEPTH + 0.2, -0.4, LEVEL + 0.02, 1);
      if (i === 0) ends(g, M.render, st.slice(0, 2), -0.4, LEVEL);
      bed(g, h.stations(p + (i ? 0.25 : 0.6), q - 0.25, SIDE, 0.55, 1.05, 0.6, far ? 2 : 0.8, LEVEL - 0.02), { kind, far, seed: 450 + i });
    });
  }
  // The short left stretch before the island keeps its spectators where they stand, behind a rail.
  both(a + 1, null, (g, far) => {
    const st = h.stations(handed.left, BANDA_LEFT, 1, 0, 0.6, 0, far ? 3 : 1.5, 0);
    kerb(g, st, far, 520);
    floor(g, PLAIN, st, 0.2, 0.6, LEVEL, 0.9);
    face(g, PLAIN, st, 0.6, -0.4, LEVEL, 1);
    ends(g, PLAIN, st, -0.4, LEVEL);
  });
  const crowd = stepBack(h, a, BANDA[1]);
  return {
    lines: [edge(SIDE, a, b, true), { ...edge(1, handed.left, BANDA_LEFT, false), watched: true }], crowd: crowd.state,
    set(on: boolean) { stock.visible = !on; crowd.set(on); },
    drop() { stock.visible = true; crowd.drop(); },
  };
}
