// Records where the night crowds are drawn, without and with measured footing.
//   node tools/characters/it/nightfoot/measure.mjs --probe DIR --out DIR [--url URL] [--attach URL] [--only place,place] [--cams 8] [--secs 8]
// Writes DIR/<place>.bin: float32 rows of [t, id, walking, x, y, z, cam, side (0 before, 1 after)].
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AREAS } from './areas.mjs';
import { arg, open } from './page.mjs';

const out = arg('out', 'out/nightfoot-measure');
mkdirSync(out, { recursive: true });
const places = [...new Set(AREAS.map((a) => a.place))].filter((k) => !arg('only') || arg('only').split(',').includes(k));
const { browser, p } = await open(640, 360);

/** Camera spots spread over where most people go. */
function spots(place, n) {
  const grid = new Map();
  for (const a of AREAS) {
    const f = `${arg('probe')}/${a.id}.json`;
    if (a.place !== place || !existsSync(f)) continue;
    const J = JSON.parse(readFileSync(f, 'utf8')), [x0, z0, x1, z1] = a.box;
    const add = (x, y, z, w) => {
      if (x < x0 || x >= x1 || z < z0 || z >= z1) return;
      const k = Math.floor(x / 10) + ',' + Math.floor(z / 10), e = grid.get(k) ?? grid.set(k, { w: 0, x, y, z, best: 0 }).get(k);
      e.w += w; if (w > e.best) Object.assign(e, { x, y, z, best: w });
    };
    for (const e of J.paths) if (!e.cross && !e.kind && (!e.deck || e.authored)) for (const q of e.pts) add(q[0], q[1], q[2], e.density * 2);
    for (const s of J.slots) add(s[0], s[1], s[2], 0.3);
  }
  const all = [...grid.values()], pick = [];
  for (const e of all) e.sum = all.reduce((s, o) => s + (Math.abs(o.x - e.x) < 30 && Math.abs(o.z - e.z) < 30 ? o.w : 0), 0);
  all.sort((a, b) => b.sum - a.sum);
  for (const e of all) { if (pick.length < n && pick.every((o) => Math.hypot(o.x - e.x, o.z - e.z) > 70)) pick.push(e); }
  return pick.map((e) => [e.x, e.y, e.z]);
}

async function record({ cams, secs }) {
  const N = window.N, rows = [];
  N.both(true);
  for (let k = 0; k < cams.length; k++) {
    const [x, y, z] = cams[k], a = k * 1.7;
    await N.arrive([x, y + 1.7, z, x + Math.cos(a) * 10, y + 1.2, z + Math.sin(a) * 10], 110, 11 + k);
    for (let s = 0; s < secs * 15; s++) {
      N.quiet(1, 1 / 15);
      if (s % 3) continue;
      ['main', 'base'].forEach((side, w) => { for (const [px, py, pz, id, mv] of N.people(side)) rows.push(s / 15, id, mv, px, py, pz, k, w); });
    }
  }
  const u8 = new Uint8Array(Float32Array.from(rows).buffer);
  let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
  return btoa(s);
}

for (const place of places) {
  const cams = spots(place, +arg('cams', place === 'bay' ? '16' : '6'));
  const b = Buffer.from(await p.evaluate(record, { cams, secs: +arg('secs', '8') }), 'base64');
  writeFileSync(`${out}/${place}.bin`, b);
  writeFileSync(`${out}/${place}.json`, JSON.stringify(cams));
  console.log(place, cams.length, 'cameras', b.length / 32, 'samples');
}
await browser.close(); process.exit(0);
