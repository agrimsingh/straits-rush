// Structure for the authored decks, causeways, flyovers and off-street stretches the rebuilt street
// leaves bare. Rides on the street hook; `?decks=0` turns it off.
import type * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { extendMaterial } from '../../../render/lighting/shared';
import type { Ctx } from '../ctx';
import type { Layout } from '../street/layout';
import { HIDE, cutRows, type Cut } from '../street/yield';
import type { Trackside } from '../types';
import { bakeDecks } from './bake';
import { buildDecks, coverCityPaint, cutView, packDecks, syncCuts, type Decks } from './layout';
import { buildRelief, untag } from './relief';
import { patchDecks } from './shader';

export interface DeckHook {
  before(ctx: Ctx, l: Layout): void;
  after(ctx: Ctx, l: Layout): void;
  /** Fill the free rows of the packed layout and return the layout cuts should follow. */
  attach(kit: Trackside, l: Layout, data: Float32Array): Layout;
  /** Runs after cuts change the packed layout. */
  sync(data: Float32Array): void;
  readonly id: string;
  patch(src: string): string;
}

/** Take the modelled relief away wherever a decal cut takes the deck's finish. */
export function cutRelief(kit: Trackside, ctx: Ctx, l: Layout, d: Decks) {
  const k = kit as Trackside & { cut?: (c: Cut) => () => void }, cut = k.cut;
  if (!cut) return;
  const only: Layout = { ...l, rows: l.rows.map((r, i) => (d.rows[i]?.r ? r : { ...r, run: null })) };
  k.cut = (c) => {
    const undo = cut.call(kit, c), rows = cutRows(ctx, only, c);
    if (!rows.size) return undo;
    const drop = cut.call(kit, {
      layers: ['solid'], box: c.box,
      hit: (_x, _y, _z, v, g) => {
        const t = untag(g.attributes.aExt?.getW(v) ?? 0), bits = t ? rows.get(t[0]) ?? 0 : 0;
        return !!(bits & (HIDE.paint | (t?.[1] === 1 ? HIDE.left : t?.[1] === 2 ? HIDE.right : 0)));
      },
    });
    return () => { drop(); undo(); };
  };
}

export function deckHook(w: WorldContext): DeckHook | null {
  if (w.params.raw.get('decks') === '0') return null;
  let decks: Decks | null = null, built: Ctx | null = null;
  // The full shader is for high and up.
  const tier = budgetTier(w.quality), lean = tier === 'low' || tier === 'medium';
  return {
    before: coverCityPaint,
    after(ctx, l) {
      built = ctx; decks = buildDecks(ctx, l);
      if (!decks.covered) return;
      ctx.count('decks:metres', decks.covered);
      buildRelief(ctx, decks);
    },
    attach(kit, l, data) {
      if (!decks?.covered) return l;
      const d = decks, ctx = built!;
      packDecks(d, data);
      kit.group.userData.decks = { metres: d.covered, lean, stretches: d.stretches.map((r) => `${r.name}@${r.i0}-${r.i1}`) };
      void kit.ready?.then(() => {
        const done = new Set<unknown>();
        for (const o of kit.layers.road ?? []) {
          const m = (o as THREE.Mesh).material as THREE.Material;
          if (m.name !== 'trackside-scan-road') continue;
          // Before the street copies the decal bins.
          extendMaterial(m, {
            id: 'trackside-decks-bake', order: 69,
            apply: (s) => {
              const bins = s.uniforms.uBins?.value;
              if (!bins || !kit.bake || done.has(bins)) return;
              done.add(bins);
              bakeDecks(s.uniforms, kit.bake, ctx, d, lean);
            },
          });
        }
      });
      const view = cutView(l, d);
      cutRelief(kit, ctx, view, d);
      return view;
    },
    sync(data) { if (decks?.covered) syncCuts(decks, data); },
    get id() { return decks?.covered ? (lean ? '+decks-lean' : '+decks') : ''; },
    patch: (src) => (decks?.covered ? patchDecks(src, lean) : src),
  };
}
