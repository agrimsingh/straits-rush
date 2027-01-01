// A sample front built only from the shared kit-core helpers. Select it with `showcase: true` in a preview view.
import { PROFILES, bayGrid, bevelBlock, bevelBox, closeOnly, defineModule, louvres, modelledFacade, moulding, railing, revealBox, sillLip, stamp, surround } from '../core/detail';
import type { FacadeSpec } from '../core/facade';
import type { BuildCtx } from '../core/kit';
import { bakeOcclusion } from '../core/occlusion';
import { F_BACK, F_FRONT, F_LEFT, F_RIGHT, F_TOP, Sink, at, frameBetween, subFrame } from '../core/sink';
import type { MeshData, Surf } from '../core/sink';

export const SHOWCASE = frameBetween([6000, 6000], [6024, 5976], 4);

export function showcase(close: boolean): MeshData {
  const f = SHOWCASE, g = new Sink(6000, 6000); g.groundY = f.y; g.closeOn = close;
  const ctx = { g, close, lod: 0 } as unknown as BuildCtx;
  const base: FacadeSpec = { pattern: 'punched', mat: 'stone', bay: 3.6, floor: 3.6, win: [0.55, 0.62], sill: 0.22, recess: 0.3, split: [2, 2], group: 1,
    wall: '#c4b8a0', trim: '#d6ccb8', frame: '#5a4632', glass: '#4a5a60', wear: 0.1, lit: 0.9, warm: 0.6, glow: '#ffffff', glowMode: 'none', interior: 'hotel', groundY: f.y, height: 16, seed: 7 };
  const stone: Surf = { scan: 'limestone', color: '#c4b8a0' }, trim: Surf = { scan: 'marble', color: '#d6ccb8' }, bronze: Surf = { scan: 'bronze', color: '#8a6644' };
  const hotel = g.addFacade({ ...base, scan: 'limestone' });
  const office = g.addFacade({ ...base, pattern: 'mullion', mat: 'metal', bay: 1.5, win: [0.95, 0.85], split: [1, 1], wall: '#30363a', frame: '#9aa0a4', glass: '#5d6b78', interior: 'office', capDepth: 0.25 });
  const shop = g.addFacade({ ...base, interior: 'food', rooms: 'cafe', blinds: 0 });
  g.baseSlot = hotel;

  // ground floor: recessed shop bays between bevelled piers
  const grid = bayGrid(0, 0, 33.9, 4.6, 5.6);
  grid.each((c, i) => {
    const o = { s0: c.s0 + 0.5, h0: 0.5, s1: c.s1 - 0.5, h1: 3.8 };
    g.surf({ scan: 'granite-polished', color: '#4a4746' });
    g.rect(f, c.s0, 0, o.s0, 4.6); g.rect(f, o.s1, 0, c.s1, 4.6); g.rect(f, o.s0, 0, o.s1, o.h0); g.rect(f, o.s0, o.h1, o.s1, 4.6);
    g.surf(stone); revealBox(g, f, o, 0.6);
    if (i === 5) { g.surf('paint', '#202224'); g.rect(f, o.s0, o.h0, o.s1, o.h1, -0.6); g.surf({ scan: 'steel-dark', color: '#55585c' }); louvres(g, f, o, -0.3, 0.15, 0.15); }
    else {
      g.pane(f, shop, o.s0, o.h0, o.s1, o.h1, -0.6, { seed: i * 17 });
      g.surf(bronze);
      for (let k = 1; k < 3; k++) { const s = o.s0 + ((o.s1 - o.s0) * k) / 3; bevelBox(g, f, s - 0.04, o.h0, -0.6, s + 0.04, o.h1, -0.5, 0.015); }
      bevelBox(g, f, o.s0, 3.0, -0.6, o.s1, 3.08, -0.5, 0.015);
    }
    g.surf(trim); sillLip(g, f, o.s0, o.s1, o.h0); surround(g, f, o, 0.15, 0.06);
    g.surf(stone); bevelBox(g, f, c.s0 - 0.3, 0, 0, c.s0 + 0.3, 4.6, 0.25, { bevel: 0.05, faces: F_FRONT | F_LEFT | F_RIGHT | F_TOP });
  });
  g.surf(trim); moulding(g, f, 0, 33.9, 4.3, PROFILES.cornice(0.45, 0.5));

  // upper floors
  modelledFacade(ctx, f, hotel, 3.6, 0, 4.8, 21.6, 15.6, 0, 4.8, { depth: 0.4, bevel: 0.04, frame: bronze, reveal: stone, trim });
  modelledFacade(ctx, f, office, 1.5, 21.6, 4.8, 33.9, 15.6, 0, 4.8);
  g.surf(trim); moulding(g, f, 0, 21.6, 15.4, PROFILES.cornice(0.6, 0.7));
  const corbel = defineModule((m, q) => { bevelBox(m, q, -0.12, -0.4, 0, 0.12, 0, 0.3, 0.03); bevelBox(m, q, -0.1, -0.6, 0, 0.1, -0.4, 0.15, 0.03); }, trim);
  closeOnly(ctx, (q) => { for (let s = 0.9; s < 21.6; s += 1.8) stamp(q, corbel, f, s, 15.6); });

  // balcony with railing
  g.surf(stone); bevelBox(g, f, 7.4, 8.2, 0, 14.2, 8.5, 1.4, { bevel: 0.04, faces: F_FRONT | F_LEFT | F_RIGHT | F_TOP | 32 });
  g.surf(bronze); railing(g, subFrame(f, 0, 0, 1.3), 7.5, 14.1, 8.5);
  for (const s of [2, 19]) { const p = at(f, s, 0, 2.5); g.surf({ scan: 'concrete-board', color: '#a39f97' }); bevelBlock(g, p[0], f.y, p[2], 2, 0.6, 0.8, f.tx, f.tz, 0.05); }
  g.surf(stone); g.box(f, 0, 0, -12, 33.9, 15.6, 0, F_BACK | F_LEFT | F_RIGHT | F_TOP, 1);
  bakeOcclusion(g, 0, 0);
  return g.build();
}
