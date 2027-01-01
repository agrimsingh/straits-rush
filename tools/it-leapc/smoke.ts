// Builds the rooftop and air-course kit without a browser and prints its size.
import fs from 'node:fs';
import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/skyline-glide/track';
import { parseKit } from '../../src/world/trackside/it/street-b/kit';
import { Site } from '../../src/world/trackside/it/leap-c/site';
import { layDeck, roomAt } from '../../src/world/trackside/it/leap-c/deck';
import { laySky } from '../../src/world/trackside/it/leap-c/sky';
import { layLanding } from '../../src/world/trackside/it/leap-c/landing';
import { VARIANTS } from '../../src/world/trackside/it/leap-c/plan';

export default async function () {
  const b = fs.readFileSync('public/__cursor/assets/tracks/it-street-b/kit.bin');
  const kit = await parseKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  for (const v of VARIANTS) {
    const t0 = performance.now();
    const S = new Site(trackOf(def)!, kit, v, { ground: () => 1, afloat: () => true, shared: true });
    layDeck(S); laySky(S); layLanding(S);
    let n = 0, f = 0; const rows: string[] = [];
    for (const [k, c] of S.chunks) {
      c.near.bake(); c.far.bake();
      if (c.near.P.some((x) => !Number.isFinite(x)) || c.near.N.some((x) => !Number.isFinite(x))) console.log('NaN in', k);
      n += c.near.I.length / 3; f += c.far.I.length / 3; rows.push(`${k}:${c.near.I.length / 3}/${c.far.I.length / 3}`);
    }
    console.log(v, Math.round(performance.now() - t0), 'ms near', n, 'far', f, '\n', rows.join(' '));
    if (v === VARIANTS[0]) { const r: string[] = []; for (let s = 2130; s < 2437; s += 6) r.push(`${s}:${roomAt(S, s, 1).toFixed(1)}/${roomAt(S, s, -1).toFixed(1)}`); console.log(r.join(' ')); }
  }
}
