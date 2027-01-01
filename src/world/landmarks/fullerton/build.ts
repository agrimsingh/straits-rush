import { defineBuild, SignAtlas } from '../_kit/kit';
import { loadAtlas } from './fullerton-mat/atlas';
import { reseed } from './geom';
import type { Part } from './parts';
import { part as body } from './body/index';
import { part as roof } from './roof/index';
import { part as grounds } from './grounds/index';
import { part as one } from './one/index';
import { part as waterboat } from './waterboat/index';

const PARTS: Part[] = [body, roof, grounds, one, waterboat];

export default defineBuild({
  async build(b, lod, ctx) {
    await loadAtlas();
    reseed();
    for (const p of PARTS) await p.build(b, lod, ctx);
    const specs = PARTS.flatMap((p) => p.signs ?? []);
    const atlas = specs.length ? SignAtlas.create(specs) : null;
    if (!atlas) return;
    let base = 0;
    for (const p of PARTS) { const o = base; p.placeSigns?.(atlas, (i) => o + i, lod); base += p.signs?.length ?? 0; }
    b.add(atlas.mesh());
  },
});
