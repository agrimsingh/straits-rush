// Lighter edges on South Bridge Road (chinatown-sprint s 390–690). The yellow crowd barriers, banners, flag poles,
// red and white blocks and large chevron boards of the authored stretch give way to spaced bollards on the straight,
// a slim rail near the two turns, plain low precast outside them and compact chevron signs. Everything is drawn
// with the stretch's own material and baked light.
import * as THREE from 'three';
import { Buf, G, M, Rng, S, Xf, mergeBufs, scaleHex, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import type { LightField, Site } from '../../../lookdev/stretch/dress/site';
import { LOOKS, type Look } from './flag';

/** One module of the old barrier. `f` stands on the ground with +z toward the road. */
interface Piece { s: number; side: number; f: Xf; w: number; corner: boolean }
interface Board { s: number; side: number; left: boolean; f: Xf }

const GREEN = 0x3e5a4c, CONC = 0x8e8b84, GREY = 0x9a9da0;
/** The straight between the two turns, where `mixed` uses bollards. */
const STRAIGHT = [474, 622];
/** Chevron boards that keep a smaller sign. */
const SIGNS = [441, 462, 666, 686];

function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = (u[1] * v[2] - u[2] * v[1]) * toward[0] + (u[2] * v[0] - u[0] * v[2]) * toward[1] + (u[0] * v[1] - u[1] * v[0]) * toward[2];
  if (n >= 0) g.quad(a, b, c, d, ao0, ao1); else g.quad(b, a, d, c, ao0, ao1);
}

/** One slim rail on a post, with a lower rail and an amber collar now and then. */
function rail(g: G, w: number, i: number, last: boolean) {
  const h = w / 2, top = 0.9;
  g.flat(GREEN, 0.45, 0.03);
  g.rod([-h, top, 0], [h, top, 0], 0.036, 10);
  g.rod([-h, 0.48, 0], [h, 0.48, 0], 0.024, 8);
  for (const x of last ? [-h, h] : [-h]) g.rod([x, -0.15, 0], [x, top + 0.03, 0], 0.042, 10);
  if (i % 3 === 1) g.m(S.flat, 0xd8a030, 0.3, 0.4).rod([-h, top - 0.22, 0], [-h, top - 0.12, 0], 0.048, 10);
}

/** Grey bollard with a yellow and black band. */
function bollard(g: G, x: number) {
  g.flat(GREY, 0.5, 0.05).cyl(x, -0.15, 0, 0.1, 0.8, 12, 0.1, false);
  g.m(S.hazard, 0xc8a020, 0.25).cyl(x, 0.65, 0, 0.102, 0.26, 12, 0.102, false);
  g.flat(GREY, 0.5, 0.03).lathe(x, 0.91, 0, [[0.1, 0], [0.095, 0.06], [0.06, 0.1], [0, 0.11]], 12);
}

/** Low precast unit with sloped faces. */
function precast(g: G, w: number, i: number, rng: Rng) {
  const h = w / 2 - 0.015, H = 0.62, half: [number, number][] = [[0.24, -0.15], [0.24, 0.1], [0.12, 0.3], [0.09, H - 0.03], [0.06, H]];
  const ao = [0.45, 0.6, 0.85, 1, 1];
  g.m(M.concrete, scaleHex(CONC, rng.r(0.86, 1.02)));
  for (let k = 0; k < half.length - 1; k++) {
    const [z0, y0] = half[k]!, [z1, y1] = half[k + 1]!;
    for (const s of [1, -1]) {
      face(g, [-h, y0, s * z0], [h, y0, s * z0], [h, y1, s * z1], [-h, y1, s * z1], [0, 0.2, s], ao[k], ao[k + 1]);
      face(g, [s * h, y0, z0], [s * h, y0, -z0], [s * h, y1, -z1], [s * h, y1, z1], [s, 0, 0], 0.6, 0.8);
    }
  }
  g.top(-h, -0.06, h, 0.06, H);
  if (i % 2 === 0) g.m(S.flat, 0xd8a030, 0.3, 0.4).quad([-0.14, 0.42, 0.115], [0.14, 0.42, 0.115], [0.14, 0.49, 0.108], [-0.14, 0.49, 0.108]);
}

/** Compact chevron sign over the heads of the crowd. */
function chevrons(g: G, face: Rect) {
  const W = 1.2, y0 = 1.95, H = 0.76;
  g.metal(0x8a8c8e, 0.5); for (const x of [-0.8, 0.8]) g.rod([x, 0, -0.07], [x, y0 + H - 0.05, -0.07], 0.04, 8);
  g.flat(0x55585a, 0.6).bx(-W - 0.03, y0 - 0.03, -0.04, W + 0.03, y0 + H + 0.03, 0);
  g.board(face, 0.35, 0xd0ccc4).panel(-W, y0, W, y0 + H, 0.005);
}

/** Takes over the event hardware on South Bridge Road. In `dev` mode it exposes `__southbridgeEdges.set(on)`. */
export function southbridgeEdges(site: Site, mode: Look | 'dev') {
  const old = new G(); old.q = site.hi ? 1 : 0.55;
  const pieces: Piece[] = [], boards: Board[] = [];

  const make = (look: Look) => {
    const g = new G(); g.q = old.q;
    const rng = new Rng(390);
    const kind = (i: number) => {
      const p = pieces[i];
      if (!p) return null;
      if (look === 'mixed' && p.s > STRAIGHT[0] && p.s < STRAIGHT[1]) return 'posts';
      return p.corner ? 'precast' : 'rail';
    };
    pieces.forEach((p, i) => {
      g.f = p.f;
      const k = kind(i);
      if (k === 'precast') precast(g, p.w, i, rng);
      else if (k === 'rail') rail(g, p.w, i, kind(i + 1) !== 'rail' || pieces[i + 1]!.side !== p.side || pieces[i + 1]!.s - p.s > 3);
      else if (i % 2 === 0) bollard(g, 0);
    });
    for (const b of boards) if (SIGNS.includes(b.s)) { g.f = b.f; chevrons(g, site.img(b.left ? 'chevL' : 'chevR', 0)); }
    return g.b;
  };

  return {
    /** The pen for one module of barrier. */
    piece(s: number, side: number, f: Xf, w: number, corner: boolean) { pieces.push({ s, side, f, w, corner }); old.f = f; return old; },
    /** The pen for one chevron board. */
    board(s: number, side: number, left: boolean, f: Xf) { boards.push({ s, side, left, f }); old.f = f; return old; },
    /** Adds the new edges to the stretch's meshes before they are baked. */
    merge() {
      if (mode === 'dev') return;
      site.at(site.route.s0);
      const g = site.g('barrier');
      g.b = mergeBufs([g.b, make(mode)]);
    },
    /** Keeps every version beside the stretch's meshes in `dev` mode. */
    bind(root: THREE.Object3D, mat: THREE.Material, field: LightField) {
      if (mode !== 'dev') return () => {};
      const mesh = (b: Buf) => { field.bake(b); const m = new THREE.Mesh(b.geometry(), mat); m.name = 'southbridge-edges'; m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m); return m; };
      const before = mesh(old.b), made = new Map<Look, THREE.Mesh>(), stats: Record<string, number> = { before: old.b.tris };
      for (const l of LOOKS) { const b = make(l); stats[l] = b.tris; made.set(l, mesh(b)); }
      const show = (look: Look | null) => {
        before.visible = !look;
        for (const [l, m] of made) m.visible = l === look;
      };
      const set = (on: boolean) => show(on ? LOOKS[0] : null);
      set(true);
      const w = window as unknown as Record<string, unknown>;
      w.__southbridgeEdges = { set, show, stats };
      return () => { delete w.__southbridgeEdges; };
    },
  };
}
