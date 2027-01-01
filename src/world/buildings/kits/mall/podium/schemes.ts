// Generated podiums for buildings without a survey. Proportions come from the measured set in surveyed.ts.
import { Rng, clamp, shadeHex } from '../../../core/geom';
import type { Building, Edge, Part } from '../../../core/types';
import { knob, styleOf } from '../styles';
import { depthBehind } from './build';
import type { Board, Canopy, Cladding, Entrance, Face, Glazing, Ground, Layer, Podium } from './types';

export const SCHEMES = ['fins', 'slots', 'bays', 'bands', 'ribbon'] as const;
export type Scheme = (typeof SCHEMES)[number];

const BY_STYLE: Record<string, Scheme[]> = {
  clad: ['bays', 'bands', 'bays'], atrium: ['fins', 'bays'], tropical: ['fins', 'ribbon'], strata: ['ribbon', 'bands'], granite: ['slots', 'bays'],
};

const r1 = (v: number) => Math.round(v * 10) / 10;

function scheme(S: Scheme, g: number, top: number, r: Rng, glaze: number): Pick<Podium, 'clad' | 'rear' | 'finish' | 'glaze' | 'far'> & { ground: Ground; ent: Entrance['kind']; can: Canopy['kind'] } {
  const H = top - g, floors = Math.max(1, Math.round(H / 4.6)), fl = H / floors;
  const shop: Glazing = { interior: 'shop', rooms: 'shop', lit: 0.8, emit: 0.7, warm: 0.6, split: [3, 1] };
  const office: Glazing = { reflect: 1.2, interior: 'office', lit: 0.45, emit: 0.7, warm: 0.5 };
  const base: Ground = { h: g, open: r1(Math.min(g - 1.1, 4.2)), recess: 2.8, unit: 10, pier: 1.4, reveal: 0.55, setback: 0.6, wall: 'dark', soffit: '#a4a29c', sign: 'mixed', mix: 'mall', food: 0.55, signed: 0.85 };
  const rear: Cladding = { layers: [{ kind: 'bays', h0: g, pitch: 9, w: 4, win: [1.2, Math.min(fl - 0.8, 3.2)], storey: fl, depth: 0.45 }] };
  const solid = (h0: number, h1?: number, o: Partial<Layer> = {}): Layer => ({ kind: 'solid', h0, h1, ...o });
  switch (S) {
    case 'fins': return {
      finish: { mat: 'metal', scan: 'aluminium', panel: [2, 4.5], ledge: { mat: 'metal', scan: 'steel-dark', col: '#5a5e62' } }, glaze: { ...office, reflect: 1.4, floor: r1(fl), bay: 3, split: [2, 1] },
      ground: { ...base, open: r1(g - 1), recess: 2.4, unit: 12, pier: 1.6, reveal: 0.7, pierMat: 'stone', sign: 'letters', mix: 'boutique', food: 0.7, beam: 0.3, soffitMat: 'metal' },
      clad: { layers: [{ kind: 'fins', h0: g, pitch: r.pick([1.8, 2.2, 2.6]), w: 0.6, depth: 1, mat: 'metal' }] },
      rear: { layers: [{ kind: 'curtain', h0: g }] }, far: { pattern: 'fins', win: [0.6, 0.9], bay: 2.2, floor: r1(fl), sill: 0.05 }, ent: 'glazed', can: 'glass',
    };
    case 'slots': {
      const pitch = r.pick([5.5, 6.25, 7]), a = g + Math.min(2.4, H * 0.15), c = top - Math.min(1.4, H * 0.1);
      return {
        finish: { mat: 'granite', panel: [1.5, 1.4], ledge: { mat: 'stone', scan: 'limestone' } }, glaze: { ...office, floor: 4.4, split: [2, 2], open: 0.9 },
        ground: { ...base, open: r1(g - 1), recess: 2, unit: pitch * 2, pier: 2, reveal: 0.8, wall: 'wall', pierMat: 'granite', sign: 'letters', mix: 'city', food: 0.6, beam: 0.4 },
        clad: { layers: [solid(g, a, { out: 0.7 }), { kind: 'bays', h0: a, h1: c, pitch, w: r1(pitch * clamp(glaze * 0.8, 0.3, 0.5)), win: [0.5, c - a - 0.5], depth: 0.7, hood: 0.6, surround: [0.4, 0.3] }, solid(c, undefined, { out: 0.7 })], courses: [{ h: a - 0.3, th: 0.6, out: 1.2 }, { h: top - 0.9, th: 0.9, out: 1.5 }] },
        rear, far: { pattern: 'vertical', win: [0.35, 0.9], bay: pitch, floor: 4.4, sill: 0.05 }, ent: 'portal', can: 'slab',
      };
    }
    case 'bays': {
      const pitch = r.pick([9, 10, 12]), a = g + 2, c = Math.min(top - 1, a + 4.5);
      const layers: Layer[] = [solid(g, a, { out: 0.6, plates: 0 }), { kind: 'bays', h0: a, h1: c, pitch, w: pitch - 1.8, depth: 0.6, hood: 0.8, mullion: 2.8, glaze: shop }];
      if (top - c > 6) layers.push({ kind: 'checker', h0: c, h1: c + 2, out: 0.6 }, { kind: 'bays', h0: c + 2, h1: top - 1.5, pitch, w: r1(pitch * clamp(glaze + 0.2, 0.4, 0.8)), win: [0.6, top - c - 4.1], depth: 0.6, glaze: { ...office, floor: 4.5, split: [3, 2] } }, solid(top - 1.5, undefined, { out: 0.6 }));
      else layers.push(solid(c, undefined, { out: 0.6 }));
      return {
        finish: { mat: 'stone', panel: [1.5, 1], ledge: { mat: 'metal', scan: 'bronze', col: '#7a6a58' } }, glaze: office,
        ground: { ...base, open: r1(g - 0.45), recess: 2.6, unit: pitch, pier: 1.4, sign: 'board', fascia: 1.5, beam: 0.2, signed: 0.95 },
        clad: { layers, piers: { pitch, w: 1.5, out: 1.5, h0: g, col: 'trim', stripe: 'accent' } },
        rear, far: { win: [0.7, 0.6], bay: pitch, floor: 6, sill: 0.2 }, ent: 'glazed', can: 'glass',
      };
    }
    case 'bands': {
      const layers: Layer[] = [], n = Math.max(1, Math.round(H / 6)), st = H / n;
      for (let i = 0; i < n; i++) {
        const y = g + i * st;
        const hot = i === 0 && n > 1;
        layers.push(solid(y, y + st * 0.2, { out: 0.6, plates: 0 }), { kind: 'ribbon', h0: y + st * 0.2, h1: y + st * 0.55, margin: 1.5, mullion: 2, depth: 0.6, hood: 0.8 }, solid(y + st * 0.55, i === n - 1 ? undefined : y + st, { out: hot ? 0.8 : 0.6, col: hot ? 'accent' : 'wall', mat: hot ? 'metal' : undefined }));
      }
      return {
        finish: { mat: 'paint', scan: 'panel', panel: [2.4, 1.2] }, glaze: { ...office, split: [4, 1] },
        ground: { ...base, recess: 3, unit: 8.5, pier: 1.6, wall: '#70706e', head: '#8c8c8a', pierCol: 'wall', pierMat: 'paint', columns: { kind: 'square', w: 1.3, col: 'wall', mat: 'paint' }, mix: 'city', food: 0.6 },
        clad: { layers }, rear, far: { pattern: 'ribbon', win: [0.95, 0.4], bay: 6, floor: r1(st), sill: 0.2 }, ent: 'portal', can: 'slab',
      };
    }
    case 'ribbon': {
      const n = Math.max(1, Math.round(H / 3.6)), st = H / n;
      return {
        finish: { mat: 'concrete', panel: [3, 1.2] }, glaze: { ...office, floor: r1(st), bay: 3.2, split: [2, 1], open: 0.55 },
        ground: { ...base, recess: 3, unit: 8, pier: 1, canopy: { kind: 'slab', h: g, depth: 1.6, th: 0.5, col: 'trim', mat: 'concrete', ribs: 4 }, wall: 'wall', pierCol: 'trim', pierMat: 'concrete', columns: { kind: 'square', w: 0.8, col: 'trim', mat: 'concrete' }, sign: 'board', mix: 'city', food: 0.6, awning: 0 },
        clad: { layers: [{ kind: 'bays', h0: g, pitch: 16, w: 15, win: [st * 0.35, st * 0.85], storey: st, depth: 0.6, hood: 1, mullion: 2.5, glaze: { split: [6, 1] } }], piers: { pitch: 16, w: 1, out: 1.3, h0: g, col: 'trim', mat: 'concrete' } },
        rear, far: { pattern: 'ribbon', win: [0.95, 0.5], bay: 4, floor: r1(st), sill: 0.35 }, ent: 'recessed', can: 'slab',
      };
    }
    default: { const x: never = S; throw new Error(`unknown scheme ${String(x)}`); }
  }
}

export function generated(b: Building, part: Part): Podium {
  const p = part.p, style = styleOf(p.style), r = new Rng(b.seed ^ 0x90d1);
  const want = String(p.x.podium ?? 'auto'), pick = r.pick(BY_STYLE[style] ?? BY_STYLE.clad);
  const S = (SCHEMES as readonly string[]).includes(want) ? (want as Scheme) : pick;
  const g = r1(clamp(S === 'slots' ? 6 : S === 'fins' ? 5.4 : S === 'ribbon' ? 4.2 : 4.8, 3.6, part.top - 4));
  const { ent, can, ...Q } = scheme(S, g, part.top, r, knob(p, 'glaze'));
  const G = Q.ground;
  // bound the unit count on long perimeters
  const live = part.edges.filter((e) => e.ctx.abut < 2 && e.len >= 4.5 && (e.front || e.rank >= 0.5 || (e.ctx.roadClass >= 2 && e.ctx.road < 40)));
  const len = live.reduce((a, e) => a + e.len, 0), cap = part.index === b.main ? 32 : 14;
  if (len / G.unit > cap) G.unit = r1(len / cap);
  const front = part.edges.find((e) => e.front);
  G.recess = Math.min(G.recess, part.obb.hv * 0.25, front ? Math.max(0, depthBehind(part, front, front.len / 2) - 5) : 0);
  if (G.recess < 1.2) G.columns = undefined;

  const faces: Face[] = [], ranked = live.filter((e) => e.len >= 18 && !e.curved).sort((a, c) => (c.front ? 9 : 0) + c.rank * 2 + c.len / 80 - ((a.front ? 9 : 0) + a.rank * 2 + a.len / 80));
  let media = part.index === b.main ? Math.round(knob(p, 'media')) : 0;
  const depth = knob(p, 'canopy'), portal = String(p.x.portal ?? 'auto'), seen: Edge[] = [];
  for (const e of ranked) {
    if (seen.length >= 3) break;
    if (seen.some((q) => q.n[0] * e.n[0] + q.n[1] * e.n[1] > 0.5)) continue;
    seen.push(e);
    const first = seen.length === 1, w = clamp(G.unit * (first ? 1.5 : 1), 8, Math.min(18, e.len * 0.5));
    const clear = e.ctx.roadClass >= 3 && e.ctx.roadClass <= 4 ? Math.max(1.2, e.ctx.road - 0.5) : 8;
    const d = Math.min(first ? depth : Math.min(depth, 3.5), clear, 9);
    const canopy: Canopy | undefined = d > 0.8 ? { kind: d >= 6 ? 'slab' : can, h: G.h, depth: d, th: d >= 6 ? 1 : can === 'slab' ? 0.8 : 0.3, over: 1, col: can === 'slab' || d >= 6 ? 'trim' : undefined, mat: can === 'slab' ? Q.finish.mat : undefined, posts: d >= 6 ? { kind: 'round', w: 0.9, col: '#a0a2a2', mat: 'metal' } : undefined } : undefined;
    const kind = portal === 'none' ? 'flush' : portal === 'box' ? 'portal' : portal === 'flat' ? 'glazed' : first ? ent : 'portal';
    const E: Entrance = { kind, at: e.len / 2, w, top: Math.min(part.top - 0.5, g + 10), depth: kind === 'recessed' ? Math.max(G.recess, 3.5) : undefined, canopy, sign: !!p.label, ink: kind === 'glazed' ? '#e8e6e0' : '#3a3c40' };
    if (canopy && kind === 'flush') { canopy.kind = 'slab'; canopy.th = Math.max(canopy.th ?? 0, 0.9); canopy.col = 'trim'; }
    const boards: Board[] = [];
    if (media > 0 && e.len > 40 && part.top - g > 12) { media--; boards.push({ kind: 'billboard', at: e.len * 0.2, h: g + 4, w: 10, ht: Math.min(9, part.top - g - 6), out: 1.1 }); }
    faces.push({ edge: e.i, entrances: [E], boards });
  }
  const dock = part.edges.filter((e) => !live.includes(e) && !e.front && e.ctx.abut < 1 && e.len > 20).sort((a, c) => c.len - a.len)[0];
  if (dock && knob(p, 'dock') > 0) faces.push({ edge: dock.i, active: false, spans: [{ from: dock.len / 2 - 6, to: dock.len / 2 + 6, use: 'carpark', clad: Q.rear }, { to: dock.len / 2 - 6, clad: Q.rear }, { from: dock.len / 2 + 6, clad: Q.rear }] });
  return { ...Q, faces, pier: shadeHex(p.wall, 0.92), alt: shadeHex(p.wall, 0.93) };
}
