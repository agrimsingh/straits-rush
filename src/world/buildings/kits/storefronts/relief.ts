// Modelled depth in front of pre-rendered rooms: set-back glazing, deep frames, hoods, sills and pilasters.
import { bevelBox, trimBox } from '../../core/detail';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../../core/sink';
import type { Hex, Material } from '../../core/types';
import type { Pen } from './draw';

const V = F_FRONT | F_LEFT | F_RIGHT, HZ = F_FRONT | F_TOP | F_BOTTOM, ALL = V | F_TOP, NOBACK = ALL | F_BOTTOM;

/** How far behind the wall face a glazed shop line sits. */
export function setback(P: Pen, base: number) {
  if (!P.deep || P.f.maxDepth < 2) return base;
  return Math.max(base, [0.45, 0.55, 0.65][(P.L.tenant.seed >>> 4) % 3]);
}

/** Roughness that sets each finish apart. */
const roughOf = (m: Material) => (m === 'metal' ? -0.35 : m === 'granite' ? -0.3 : m === 'tile' ? -0.15 : m === 'timber' ? 0.2 : 0.45);

/** Deep frames, a hood, sills and a surround that stand out from the glazing and cast shade across it. */
export function relief(P: Pen) {
  const L = P.L, T = L.tenant, g = P.g, f = P.fr;
  if (!P.deep || (!P.back && !P.bay) || !/glazing|timber|minimart|goldsmith|kopitiam|office|entrance|condo/.test(L.type)) return;
  const lobby = /office|entrance|condo/.test(L.type), wood = L.frameMat === 'timber', old = P.p.kit === 'shophouse' || P.p.kit === 'colonial';
  const [cm, cc] = T.clad, z = P.d, rec = -z, H = P.host;
  const top = Math.min(P.h1, P.ceil), foot = P.h0 + P.kick;
  const fin: [Material, Hex] = lobby ? ['metal', T.warm > 0.65 ? '#6a5640' : '#4a4a4a'] : wood ? ['timber', L.frame] : L.type === 'goldsmith' ? ['metal', '#b8964e'] : ['metal', L.frame];
  const use = (m: Material, c: Hex, spill = 0.03, ao = 1) => P.surf(m, c, spill * 2, ao, roughOf(m));
  const glazed = !!P.back && !P.bay && !P.back.open;

  if (glazed && top - foot > 1) {
    // thicken the mullions already on the line into deep sections
    // shop mullions stay near the 50–100 mm of real sections; lobby fins run deeper
    const out = lobby ? 0.3 : wood ? 0.12 : clamp(rec * 0.25, 0.12, 0.16), hw = 0.04;
    const [x0, , x1] = P.back!.box, a0 = Math.max(P.s0, x0), c0 = Math.min(P.s1, x1);
    const posts = P.posts.filter(([x]) => x > a0 + 0.1 && x < c0 - 0.1 && !(P.portal && x > P.da - 0.3 && x < P.db + 0.3)).sort((p, q) => p[0] - q[0]);
    const keep: [number, number, number][] = [];
    for (const p of posts) if (!keep.length || p[0] - keep[keep.length - 1][0] > (lobby ? 1.8 : 1.5)) keep.push(p);
    P.nearCast(() => {
      use(fin[0], fin[1]);
      for (const [x, b, t] of keep.slice(0, 12)) {
        const y0 = Math.max(b, foot), y1 = Math.min(t, top);
        if (y1 - y0 > 0.8) bevelBox(g, f, x - hw, y0, z, x + hw, y1, z + out, { bevel: 0.015, faces: V, aoIn: 0.45 });
      }
      // transom ledge, where the line has one
      if (P.h1 - P.dh > 0.4 && P.dh + 0.1 < top && T.line !== 'arch' && T.line !== 'grid') {
        trimBox(g, f, a0, P.dh - 0.05, z, c0, P.dh + 0.06, z + out * 0.85, HZ, 0.45);
      }
    });
  }

  if (glazed && !lobby) P.nearCast(() => {
    // a stone stall base fills the foot of the recess and projects past the wall
    const rise = Math.max(P.kick, 0.14), lip = old ? 0.04 : 0.1, stone = T.seed % 2 ? '#5c5a58' : '#8e887e';
    P.sides((a, c) => {
      if (c - a < 0.4) return;
      if (P.kick > 0.3 && !wood) {
        use(cm === 'metal' ? 'stone' : cm, shadeHex(cc, 0.92));
        trimBox(g, f, a, P.h0 - 0.1, z, c, foot - 0.06, z + 0.1, V, 0.5);
        use('granite', stone, 0.03);
        bevelBox(g, f, a, foot - 0.06, z, c, foot + 0.02, z + 0.22, { bevel: 0.015, faces: NOBACK, aoIn: 0.5 });
      } else if (!wood) {
        use('granite', stone, 0.03);
        bevelBox(g, f, a, P.h0 - 0.1, z, c, P.h0 + rise, Math.max(lip, z + 0.25), { bevel: 0.02, faces: ALL, aoIn: 0.55 });
      }
    });
  });

  if (glazed && rec > 0.3 && !lobby && P.ceil >= P.h1 - 0.05) P.nearIn(() => {
    // lined reveals: slats under the soffit and a contrasting dado on each cheek
    const soffit = wood ? shadeHex(L.frame, 1.15) : mixHex(cc, '#7a5a40', 0.6);
    use('timber', soffit, 0.06, 0.7);
    const n = clamp(Math.round(P.w / 0.45), 4, 14);
    for (let i = 0; i < n; i++) { const x = P.s0 + (P.w * (i + 0.5)) / n; trimBox(g, f, x - 0.05, P.h1 - 0.09, z, x + 0.05, P.h1, 0, F_LEFT | F_RIGHT | F_BOTTOM, 0.5); }
    use('granite', '#4e4c4a', 0.03);
    trimBox(g, f, P.s0, P.h0, z, P.s0 + 0.03, P.h0 + 0.9, 0, F_RIGHT | F_TOP | F_FRONT, 0.5);
    trimBox(g, f, P.s1 - 0.03, P.h0, z, P.s1, P.h0 + 0.9, 0, F_LEFT | F_TOP | F_FRONT, 0.5);
  });
  if (lobby) return;

  // A slim hood over exposed fronts with nothing else above them.
  const edge = P.part.edges[P.f.edge], clear = edge && edge.ctx.roadClass >= 3 ? edge.ctx.road - 0.5 : 1.5;
  const hy = Math.min(P.h1, P.ceil) - 0.02;
  if (!old && !P.covered && !H?.canopy && P.f.recess < 0.6 && clear > 0.8 && hy > 2.5 && (T.seed >>> 13) % 3 !== 0 && !H?.blocked(P.s0, hy - 0.2, 0.35, P.s1, hy + 0.1, 0.8)) {
    P.nearCast(() => {
      const o = 0.7, [hm, hc]: [Material, Hex] = wood ? ['timber', L.frame] : ['metal', T.seed % 2 ? '#3a3a3c' : '#6e5c46'];
      use(hm, hc, 0.02);
      bevelBox(g, f, P.s0, hy - 0.12, z, P.s1, hy, o, { bevel: 0.02, faces: ALL, aoIn: 0.5 });
      use('timber', '#8a6a4c', 0.1, 0.75);
      trimBox(g, f, P.s0 + 0.03, hy - 0.115, z, P.s1 - 0.03, hy, o - 0.03, F_BOTTOM, 0.5);
      use(hm, hc, 0.02);
      for (const x of [P.s0 + 0.1, P.s1 - 0.1]) trimBox(g, f, x - 0.03, hy - 0.3, 0, x + 0.03, hy - 0.12, 0.4, V | F_BOTTOM, 0.5);
    });
  }

  // Layered pilasters either side of modern fronts; older masonry keeps its own.
  const e = Math.min(0.24, P.s0, P.f.width - P.s1);
  if (old || e < 0.12) return;
  const face = H ? H.outmost(P.s0 - e, P.h0, P.s1 + e, P.h1, 0, 0.3) : 0, proj = face + 0.22;
  if (H?.blocked(P.s0 - e, 0.3, face + 0.12, P.s1 + e, P.h1, proj + 0.05)) return;
  P.nearCast(() => {
    for (const x of [P.s0 - e, P.s1]) {
      use('granite', '#4a4846', 0.02);
      bevelBox(g, f, x - 0.015, P.h0 - 0.2, face, x + e + 0.015, P.h0 + 0.45, proj + 0.03, { bevel: 0.015, faces: ALL, aoIn: 0.5 });
      use(cm, shadeHex(cc, 0.95));
      bevelBox(g, f, x, P.h0 + 0.45, face, x + e, P.h1, proj, { bevel: 0.02, faces: ALL, aoIn: 0.5 });
      // a raised strip in the frame's metal
      use(fin[0], fin[1], 0.03);
      trimBox(g, f, x + e * 0.35, P.h0 + 0.6, proj, x + e * 0.65, P.h1 - 0.15, proj + 0.035, ALL | F_BOTTOM, 0.6);
    }
  });
}
