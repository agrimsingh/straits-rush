/** Maps desktop menu art to the smaller copies baked by tools/phone/menus/bake.mjs. */
import baked from './baked.json';

const ROOT = '/__cursor/assets/';
const OUT = `${ROOT}phone/menus/`;

const full = new Map<string, string>();
const small = new Map<string, string>();

const put = (from: string, to: string) => { full.set(from, OUT + to); };
for (const f of baked.plates) put(`ui/impact/${f}`, `plate/${f}`);
for (const f of baked.thumbs) small.set(OUT + `plate/${f}`, OUT + `thumb/${f}`);
for (const f of baked.combos) { put(`ui/impact/${f}`, `combo/${f}`); small.set(OUT + `combo/${f}`, OUT + `thumb/${f}`); }
for (const f of baked.reacts) put(`ui/impact/${f}`, `combo/${f}`);
for (const f of baked.courses) put(`ui/courses/${f}`, `course/${f}`);
for (const r of baked.faces) put(`vehicles/ui/racer/${r}.webp`, `face/${r}.webp`);

function keyOf(src: string): string | null {
  const i = src.indexOf(ROOT);
  if (i < 0 || (i > 0 && !/^https?:\/\/[^/]+$/.test(src.slice(0, i)))) return null;
  const k = src.slice(i + ROOT.length), q = k.search(/[?#]/);
  return q < 0 ? k : k.slice(0, q);
}

/** The phone copy of a desktop image, or `src` when none was baked. */
export function phoneArt(src: string): string {
  const k = keyOf(src);
  return (k && full.get(k)) || src;
}

/** A thumbnail of the image, falling back to its phone copy. */
export function phoneThumb(src: string): string {
  const s = phoneArt(src);
  return small.get(s) ?? s;
}
