// Photo/render pairing for the character capture script. Composes in the browser, so it needs no image library.
import { readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';

/**
 * A pairs file is JSON, or Markdown holding a ```json block:
 * [{ "name": "sun-bust", "photo": "/abs/or/relative.jpg", "crop": [x, y, w, h], "view": "bust", "char": "id", "set": "other-set",
 *    "light": "day", "clip": "", "turn": 0.3, "cam": [x,y,z,tx,ty,tz,fov], "query": "sun=1.2", "tint": { "top": "#222222" },
 *    "photoBox": [x,y,w,h], "renderBox": [x,y,w,h] }]
 * Boxes are fractions of the image. `crop` trims the photo; the *Box entries limit the tone measurement.
 */
export function readPairs(file) {
  const text = readFileSync(file, 'utf8');
  const m = /```json\s*\n([\s\S]*?)```/.exec(text);
  const list = JSON.parse(m ? m[1] : text);
  return (Array.isArray(list) ? list : list.pairs).map((p) => ({ ...p, photo: resolve(dirname(resolve(file)), p.photo) }));
}

const uri = (buf, ext) => `data:image/${ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg'};base64,${buf.toString('base64')}`;

/** Returns { jpg: Buffer, stats } with the photo on the left and the render on the right. */
export async function composePair(page, photo, render, o = {}) {
  const res = await page.evaluate(async ({ a, b, crop, pa, pb, label }) => {
    const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('bad image')); i.src = s; });
    const [A, B] = await Promise.all([load(a), load(b)]);
    const [cx, cy, cw, ch] = crop ?? [0, 0, 1, 1];
    const sx = cx * A.width, sy = cy * A.height, sw = cw * A.width, sh = ch * A.height;
    const H = 720, wa = Math.round((H * sw) / sh);
    // Trim the render's sides toward the photo's aspect, keeping the centre.
    const aspect = Math.max(sw / sh, 0.6), rw = Math.min(B.width, B.height * Math.max(aspect, 1)), wb = Math.round((H * rw) / B.height);
    const c = document.createElement('canvas'); c.width = wa + wb + 6; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, H);
    g.drawImage(A, sx, sy, sw, sh, 0, 0, wa, H);
    g.drawImage(B, (B.width - rw) / 2, 0, rw, B.height, wa + 6, 0, wb, H);
    const measure = (x0, w, box) => {
      const [bx, by, bw, bh] = box ?? [0, 0, 1, 1];
      const d = g.getImageData(x0 + bx * w, by * H, Math.max(1, bw * w), Math.max(1, bh * H)).data;
      const L = []; let r = 0, gg = 0, bl = 0, sat = 0, n = 0;
      for (let i = 0; i < d.length; i += 16) {
        const R = d[i], G = d[i + 1], Bl = d[i + 2], mx = Math.max(R, G, Bl), mn = Math.min(R, G, Bl);
        L.push(0.2126 * R + 0.7152 * G + 0.0722 * Bl); sat += mx ? (mx - mn) / mx : 0; r += R; gg += G; bl += Bl; n++;
      }
      L.sort((p, q) => p - q);
      const q = (f) => Math.round(L[Math.floor(f * (L.length - 1))]), f2 = (v) => +v.toFixed(2);
      return { p5: q(0.05), p50: q(0.5), p95: q(0.95), sat: f2(sat / n), rgb: [r, gg, bl].map((v) => Math.round(v / n)) };
    };
    const stats = { photo: measure(0, wa, pa), render: measure(wa + 6, wb, pb) };
    g.font = '16px sans-serif';
    for (const [x, t] of [[0, `Photo${label ? ' · ' + label : ''}`], [wa + 6, 'Render']]) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x, 0, g.measureText(t).width + 16, 26); g.fillStyle = '#fff'; g.fillText(t, x + 8, 18); }
    return { url: c.toDataURL('image/jpeg', 0.9), stats };
  }, { a: uri(readFileSync(photo), extname(photo).toLowerCase()), b: uri(render, '.jpg'), crop: o.crop, pa: o.photoBox, pb: o.renderBox, label: o.name });
  return { jpg: Buffer.from(res.url.split(',')[1], 'base64'), stats: res.stats };
}
