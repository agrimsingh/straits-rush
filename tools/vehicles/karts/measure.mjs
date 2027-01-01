// Colour statistics of a subject crop, for comparing renders with reference photos.
//   node tools/vehicles/karts/measure.mjs <image>[@x,y,w,h] ...   (crop in 0..1 fractions)
// sat: mean HSV saturation. p90sat: 90th percentile saturation. contrast: p95 - p5 luma (0..255).
// rb: mean red / mean blue of near-neutral pixels (white balance; >1 warm).
import { execFileSync } from 'node:child_process';

const N = 160;
export function measure(arg) {
  const [file, c = '0,0,1,1'] = arg.split('@');
  const [x, y, w, h] = c.split(',').map(Number);
  const px = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y},scale=${N}:${N}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const L = [], S = [];
  let r0 = 0, b0 = 0, sum = 0, ssum = 0;
  for (let i = 0; i < px.length; i += 3) {
    const r = px[i], g = px[i + 1], b = px[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, s = mx > 12 ? (mx - mn) / mx : 0;
    L.push(l); S.push(s); sum += l; ssum += s;
    if (s < 0.35 && l > 40 && l < 235) { r0 += r; b0 += b; }
  }
  L.sort((a, b) => a - b); S.sort((a, b) => a - b);
  const q = (a, t) => a[Math.floor(t * (a.length - 1))];
  return { file, luma: +(sum / L.length).toFixed(0), sat: +(ssum / S.length).toFixed(3), p90sat: +q(S, 0.9).toFixed(2), contrast: +(q(L, 0.95) - q(L, 0.05)).toFixed(0), p5: +q(L, 0.05).toFixed(0), p95: +q(L, 0.95).toFixed(0), rb: b0 ? +(r0 / b0).toFixed(2) : 0 };
}
if (process.argv[1]?.endsWith('measure.mjs')) for (const a of process.argv.slice(2)) console.log(JSON.stringify(measure(a)));
