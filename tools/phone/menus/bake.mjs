// Bakes phone-sized menu art from the desktop set, with each plate's colour grade applied.
// usage: node tools/phone/menus/bake.mjs [assetRoot]     needs dwebp and cwebp on PATH
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(process.argv[2] ?? 'public/__cursor/assets');
const OUT = path.join(ROOT, 'phone/menus');
const LIST = 'src/phone/menus/baked.json';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'menus-'));
const M = JSON.parse(fs.readFileSync('src/ui/redesign/plates.json', 'utf8'));

const PLATE = [1152, 648];
const THUMB = [320, 180];
const COMBO = [640, 405];
const REACT = [512, 324];
const COMBO_THUMB = [240, 152];
const FACE = [160, 160];

// CSS filter functions, as in the Filter Effects spec.
const contrast = (c) => (v) => v.map((x) => (x - 0.5) * c + 0.5);
const bright = (b) => (v) => v.map((x) => x * b);
const mat = (m) => ([r, g, b]) => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
const sat = (s) => mat([0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s]);
const sepia = (a) => { const k = 1 - a; return mat([0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k]); };
const hue = (deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return mat([0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072]); };
const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

const radial = (stops) => (u, v) => {
  // ellipse at 88% -5%, farthest-corner
  const rx = 0.88 * Math.SQRT2, ry = 1.05 * Math.SQRT2;
  return ramp(stops, Math.hypot((u - 0.88) / rx, (v + 0.05) / ry));
};
function ramp(stops, t) {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a);
    return [0, 1, 2, 3].map((j) => ca[j] + (cb[j] - ca[j]) * k);
  }
  return stops.at(-1)[1];
}
const LOOKS = {
  day: { f: [contrast(1.18), sat(1.15), sepia(0.22), bright(1.05)], glow: radial([[0, [255, 230, 180, 0.45]], [0.3, [255, 190, 110, 0.14]], [0.6, [255, 190, 110, 0]]]) },
  golden: { f: [contrast(1.15), sat(1.25), sepia(0.35), hue(-8)], glow: radial([[0, [255, 170, 80, 0.6]], [0.35, [255, 120, 60, 0.2]], [0.65, [255, 120, 60, 0]]]) },
  dusk: { f: [contrast(1.12), sat(1.2)], glow: (u, v) => ramp([[0, [255, 120, 90, 0.22]], [0.5, [255, 120, 90, 0]]], v) },
  night: { f: [contrast(1.1), sat(1.12)] },
  course: { f: [contrast(1.1), sat(1.12)] },
  garage: { f: [] },
};

let seq = 0;
async function bake(src, dst, [w, h], q, look) {
  const from = path.join(ROOT, src), to = path.join(OUT, dst);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const enc = ['-quiet', '-q', String(q), '-alpha_q', '70', '-m', '5', '-sharp_yuv'];
  const L = look && LOOKS[look];
  if (!L || (!L.f.length && !L.glow)) { await run('cwebp', [...enc, '-resize', String(w), String(h), from, '-o', to]); return; }
  const tmp = path.join(TMP, `${seq++}.ppm`);
  await run('dwebp', ['-quiet', '-ppm', '-resize', String(w), String(h), from, '-o', tmp]);
  const buf = fs.readFileSync(tmp), head = buf.length - w * h * 3;
  for (let y = 0, i = head; y < h; y++) for (let x = 0; x < w; x++, i += 3) {
    let v = [buf[i] / 255, buf[i + 1] / 255, buf[i + 2] / 255];
    for (const f of L.f) v = f(v).map(clamp);
    if (L.glow) { const g = L.glow(x / w, y / h); if (g[3] > 0) v = v.map((c, j) => c + (1 - c) * (g[j] / 255) * g[3]); }
    for (let j = 0; j < 3; j++) buf[i + j] = Math.round(clamp(v[j]) * 255);
  }
  fs.writeFileSync(tmp, buf);
  await run('cwebp', [...enc, tmp, '-o', to]);
  fs.rmSync(tmp);
}

const jobs = [], list = { plates: [], thumbs: [], combos: [], reacts: [], courses: [], faces: [] };
const add = (kind, name, ...a) => { if (kind) list[kind].push(name); jobs.push(() => bake(...a)); };
const has = (p) => fs.existsSync(path.join(ROOT, p));

const seen = new Set();
for (const [id, p] of Object.entries(M.plates)) {
  const src = `ui/impact/${p.file}`;
  if (seen.has(p.file) || !has(src)) continue;
  seen.add(p.file);
  add('plates', p.file, src, `plate/${p.file}`, PLATE, 72, p.look ?? 'day');
  if (id.startsWith('course-')) add('thumbs', p.file, src, `thumb/${p.file}`, THUMB, 68, p.look ?? 'day');
}
for (const [r, ks] of Object.entries(M.combos)) for (const k of ks) {
  const f = `${r}.${k}.webp`, src = `ui/impact/${f}`;
  if (!has(src)) continue;
  add('combos', f, src, `combo/${f}`, COMBO, 72);
  add(null, f, src, `thumb/${f}`, COMBO_THUMB, 70);
  const g = `${r}.${k}.react.webp`;
  if (M.reactions.includes(`${r}.${k}`) && has(`ui/impact/${g}`)) add('reacts', g, `ui/impact/${g}`, `combo/${g}`, REACT, 68);
}
const courses = JSON.parse(fs.readFileSync(path.join(ROOT, 'ui/courses/manifest.json'), 'utf8')).courses;
for (const c of Object.values(courses)) if (c.hero && has(`ui/courses/${c.hero}`)) add('courses', c.hero, `ui/courses/${c.hero}`, `course/${c.hero}`, [960, 540], 68, 'day');
const veh = JSON.parse(fs.readFileSync(path.join(ROOT, 'vehicles/ui/manifest.json'), 'utf8'));
for (const r of veh.racer) if (has(`vehicles/ui/racer/${r}.webp`)) add('faces', r, `vehicles/ui/racer/${r}.webp`, `face/${r}.webp`, FACE, 75);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) await j(); }));
fs.rmSync(TMP, { recursive: true, force: true });
fs.writeFileSync(LIST, JSON.stringify(list) + '\n');
console.log(Object.entries(list).map(([k, v]) => `${k} ${v.length}`).join(', '));
