// Rebuilt real streets inside the race corridor, on by default; `?street=0` turns it off.
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { extendMaterial } from '../../../render/lighting/shared';
import { planFor } from '../../roads/markings/route-layout';
import type { Roads } from '../../roads/sim/api';
import { plantLine } from '../../vegetation/api';
import { Ctx, type Style } from '../ctx';
import { deckHook } from '../decks';
import type { DressingLayer, GroundCut, Planting, Trackside, TracksideOptions } from '../types';
import { composeFields } from './detail/atlas';
import { packDetail } from './detail/items';
import { planDetail, type Detail } from './detail/marks';
import { injectDetail } from './detail/shader';
import { behindEdges, buildEdges, planEdges, rowAt, type EdgeRun } from './edges';
import { patchFinish } from './finish';
import { STEP, TEXELS, buildLayout, packLayout, type Layout } from './layout';
import { patchStreet } from './shader';
import { followCuts, type Beside } from './yield';

export interface StreetHook { options(o: TracksideOptions): TracksideOptions; attach(kit: Trackside): () => void }

export function streetHook(w: WorldContext): StreetHook | null {
  const roads = w.world.services.get('roads') as Roads | undefined;
  if (!roads?.city) return null;
  let layout: Layout | null = null, built: Ctx | null = null, detail: Detail | null = null, edges: EdgeRun[] = [], ms = 0;
  const cuts: GroundCut[] = [], beds: Planting[] = [], decks = deckHook(w);

  const before = (ctx: Ctx) => {
    if (!ctx.hero?.whole || ctx.theme.id === 'garden') return;
    const t0 = performance.now();
    built = ctx;
    const plan = planFor(roads.city), l = (layout = buildLayout(ctx, roads.city, plan, (x, z, y) => roads.surfaceKind(x, z, y)));
    detail = planDetail(ctx, l, plan);
    for (const [k, c] of Object.entries(detail.counts)) ctx.count(`street:${k}`, c);
    ms = performance.now() - t0;
    decks?.before(ctx, l);
    const pi = ctx.paths[0]!, S = pi.p.samples, made = new Map<Style, Style>();
    S.forEach((q, i) => {
      const row = rowAt(l, q.s), st = pi.styles[i]!;
      if (!row.run) return;
      let n = made.get(st);
      if (!n) made.set(st, (n = { ...st, surface: st.surface === 'markings' ? 'asphalt' : st.surface, shoulder: 'asphalt', hidePaint: true, off: new Set(st.off), offL: new Set(st.offL), offR: new Set(st.offR) }));
      pi.styles[i] = n;
    });
    if (!ctx.opts.cutGround) {
      // Flatten city kerbs and medians under the rebuilt surface and a little past its ends.
      const near = (s: number) => [-12, -6, 0, 6, 12].some((o) => rowAt(l, s + o).run);
      let part: typeof S = [];
      const flush = () => {
        if (part.length > 1) {
          const P = (q: (typeof S)[number], sg: number): [number, number] => { const p = Ctx.pt(q, sg * (Ctx.edge(q, sg) - 0.3)); return [p[0], p[2]]; };
          const ys = part.map((q) => q.pos.y);
          cuts.push({ ring: [...part.map((q) => P(q, 1)), ...part.map((q) => P(q, -1)).reverse()], minY: Math.min(...ys) - 1, maxY: Math.max(...ys) + 3, keepStructure: true });
        }
        part = [];
      };
      for (const q of S) {
        if (!q.solid || q.kind !== 'road' || !near(q.s) || Math.abs(q.pos.y - ctx.ground(q.pos.x, q.pos.z, q.pos.y)) >= 1.5) { flush(); continue; }
        part.push(q);
        if (part.length > 20) { flush(); part.push(q); }
      }
      flush();
    }
  };
  const barriers = (ctx: Ctx) => {
    if (!layout) return;
    edges = planEdges(ctx, layout);
    const pi = ctx.paths[0]!, kept = [...pi.styles];
    for (const e of edges) for (const i of e.idx.slice(0, -1)) {
      const st = pi.styles[i]!, key = e.side > 0 ? 'offL' : 'offR';
      pi.styles[i] = { ...st, [key]: new Set<DressingLayer>([...st[key], 'barriers']) };
    }
    // Later passes still see a barrier here, so signs and trackside kit stay.
    return () => { kept.forEach((st, i) => { pi.styles[i] = st; }); };
  };
  const after = (ctx: Ctx) => {
    if (!layout) return;
    ctx.cuts.push(...cuts);
    const k = ctx.planting.length;
    buildEdges(ctx, edges);
    beds.push(...ctx.planting.slice(k));
    ctx.count('street:metres', layout.covered);
    decks?.after(ctx, layout);
  };

  return {
    options: (o) => ({ ...o, street: { before, barriers }, dress: (c) => { o.dress?.(c); after(c); } }),
    attach(kit) {
      if (!layout?.runs.length) return () => {};
      const l = layout, data = packLayout(l), n = l.rows.length, extra = detail?.items.length ? packDetail(data, TEXELS, l, detail.items, composeFields(detail.keys)) : null;
      if (extra) for (let i = 0; i < n; i++) data[(i * TEXELS + 4) * 4 + 1] = extra.data[(i * extra.width + 4) * 4 + 1]!;
      kit.group.userData.street = { metres: l.covered, runs: l.runs.length, layoutMs: Math.round(ms), railings: edges.length, detail: detail?.counts };
      const merged = new Map<THREE.Texture, { tex: THREE.DataTexture; top: number }>();
      const copy = ({ tex, top }: { tex: THREE.DataTexture; top: number }) => {
        const out = tex.image.data as Float32Array, w = tex.image.width * 4;
        for (let i = 0; i < n; i++) out.set(data.subarray(i * TEXELS * 4, (i + 1) * TEXELS * 4), (top + i) * w);
        tex.needsUpdate = true;
      };
      // The road shader is at the sampler limit, so the layout rides below the kit's decal bins.
      const below = (bins: THREE.DataTexture) => {
        let m = merged.get(bins);
        if (!m) {
          const { width, height } = bins.image, src = bins.image.data as Float32Array, W = extra ? extra.width : width, out = new Float32Array(W * (height + n) * 4);
          for (let i = 0; i < height; i++) out.set(src.subarray(i * width * 4, (i + 1) * width * 4), i * W * 4);
          if (extra) out.set(extra.data, height * W * 4);
          m = { tex: new THREE.DataTexture(out, W, height + n, THREE.RGBAFormat, THREE.FloatType), top: height };
          copy(m); merged.set(bins, m);
        }
        return m;
      };
      // Beds and masks follow the edges they stand behind, so they are held here and not by the host.
      const own = new Set(beds), held = (kit.planting ?? []) as Planting[], first = held.findIndex((p) => own.has(p));
      if (first >= 0) held.splice(first, beds.length);
      const beside: Beside[] = beds.map((p, i) => ({ at: p.points[p.points.length >> 1]!, show: () => { const h = plantLine(p.species, p.points, { flip: p.flip, seed: first + i + 1 }); return () => h.remove(); } }));
      behindEdges(built!, edges).forEach((m, i) => {
        const owner = `track:${built!.track.id}:street-edges:${i}`, [x, z] = m.corridor.path[m.corridor.path.length >> 1]!;
        beside.push({ at: [x, m.minY + 1.5, z], show: () => { w.exclusions.addMask(owner, { ...m, appliesTo: ['furniture'] }); return () => w.exclusions.removeOwner(owner); } });
      });
      const followed = decks?.attach(kit, l, data) ?? l;
      // Stretches that redraw the road read the uncut layout; hidden so serialising userData skips it.
      Object.defineProperty(kit.group.userData.street, 'shared', { value: { layout: l, data: data.slice(), extra: extra && { data: extra.data, width: extra.width } } });
      const unfollow = followCuts(kit, built!, followed, data, () => { decks?.sync(data); merged.forEach(copy); }, beside);
      let gone = false;
      void kit.ready?.then(() => {
        if (gone) return;
        const solids = new Set<THREE.Material>();
        for (const o of kit.layers.solid ?? []) { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.name === 'trackside-scan-solid') solids.add(m); }
        for (const m of solids) extendMaterial(m, { id: 'trackside-street-finish', order: 70, apply: (s) => { s.fragmentShader = patchFinish(s.fragmentShader); } });
        for (const o of kit.layers.road ?? []) {
          const m = (o as THREE.Mesh).material as THREE.Material;
          if (m.name !== 'trackside-scan-road') continue;
          extendMaterial(m, {
            id: 'trackside-street' + (decks?.id ?? ''), order: 70,
            apply: (s) => {
              const bins = s.uniforms.uBins?.value as THREE.DataTexture | undefined, src = patchStreet(s.fragmentShader);
              if (!bins || src === s.fragmentShader) return;
              const x = below(bins);
              s.uniforms.uBins = { value: x.tex };
              s.uniforms.uStreetN = { value: new THREE.Vector3(n, STEP, x.top) };
              // Decks look for the street body as written, so they go in first.
              const withDecks = decks ? decks.patch(src) : src;
              s.fragmentShader = extra ? injectDetail(withDecks) : withDecks;
            },
          });
        }
      });
      return () => { gone = true; unfollow(); merged.forEach((x) => x.tex.dispose()); };
    },
  };
}
