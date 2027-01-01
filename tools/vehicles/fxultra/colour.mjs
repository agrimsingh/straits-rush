// Measures saturation, contrast and white balance of image crops.
//   node tools/vehicles/fxultra/colour.mjs <image>[@x,y,w,h] ...      crops are fractions of the frame
//   node tools/vehicles/fxultra/colour.mjs --set=crops.json [--dir=.]  [{ name, old, new, ref, top? }] -> markdown table
// sat: mean HSV saturation (0..1). sat90: 90th percentile. chroma: mean max-min channel (0..255).
// con: RMS contrast of luma (0..1). p5/p95: luma percentiles (0..255).
// wb: white balance as mean R/B ratio; g: mean G over the average of R and B.
// A `top` fraction in a set entry limits colour numbers to the brightest share of the crop, for sparks and flame.
// Contrast and luma percentiles always cover the whole crop.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const S = 160;
function measure(spec, dir = '.', top = 1) {
  const [file, crop = '0,0,1,1'] = spec.split('@');
  const [x, y, w, h] = crop.split(',');
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', resolve(dir, file), '-vf', `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y},scale=${S}:${S}:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 });
  if (r.status) throw new Error(`${file}: ${r.stderr}`);
  const b = r.stdout, luma = (i) => 0.2126 * b[i * 3] + 0.7152 * b[i * 3 + 1] + 0.0722 * b[i * 3 + 2];
  const idx = Array.from({ length: b.length / 3 }, (_, i) => i).sort((p, q) => luma(q) - luma(p));
  const N = idx.length, n = Math.max(1, Math.round(N * top)), L = Float32Array.from(idx, luma), sat = new Float32Array(n);
  let R = 0, G = 0, B = 0, s = 0, ch = 0, l = 0;
  for (const q of L) l += q / N;
  for (let i = 0; i < n; i++) {
    const j = idx[i] * 3, r8 = b[j], g8 = b[j + 1], b8 = b[j + 2], hi = Math.max(r8, g8, b8), lo = Math.min(r8, g8, b8);
    R += r8; G += g8; B += b8; ch += hi - lo;
    sat[i] = hi ? (hi - lo) / hi : 0; s += sat[i];
  }
  let v = 0; for (const q of L) v += (q - l) ** 2;
  L.sort(); sat.sort();
  const at = (a, p) => a[Math.floor(p * (a.length - 1))];
  return { sat: s / n, sat90: at(sat, 0.9), chroma: ch / n, con: Math.sqrt(v / N) / 255, p5: at(L, 0.05), p95: at(L, 0.95), wb: R / Math.max(B, 1), g: (2 * G) / Math.max(R + B, 1) };
}
const fmt = (m) => [m.sat.toFixed(2), m.sat90.toFixed(2), m.chroma.toFixed(0), m.con.toFixed(2), `${m.p5.toFixed(0)}–${m.p95.toFixed(0)}`, m.wb.toFixed(2), m.g.toFixed(2)].join(' | ');
const args = process.argv.slice(2), opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
console.log('| Subject | Image | Saturation | Saturation p90 | Chroma | Contrast | Luma p5–p95 | R/B | G/(R,B) |\n|---|---|---|---|---|---|---|---|---|');
if (opt('set')) {
  for (const e of JSON.parse(readFileSync(opt('set'), 'utf8'))) for (const k of ['ref', 'old', 'new']) if (e[k]) console.log(`| ${e.name} | ${k} | ${fmt(measure(e[k], opt('dir'), e.top))} |`);
} else for (const a of args) console.log(`| ${a} | | ${fmt(measure(a))} |`);
