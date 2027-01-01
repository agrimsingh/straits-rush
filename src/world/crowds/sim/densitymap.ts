/** Top-down density preview for captures. Loaded on demand through the dev server. */
import { City } from './city';
import { CityStream } from './stream';
import { CrowdSim } from './crowd';
import { HOTSPOTS } from './hotspots';
import type { CrowdHost } from './host';

const COL = ['#3a3d42', '#2f3f33', '#4a463e', '#444444', '#16283a', '#24262b', '#141519', '#4a463e', '#33363a'];

export async function densityMap(host: CrowdHost, box: [number, number, number, number], hours: number[], W = 1600, H = 900, cols = hours.length) {
  const city = new City(host.sim.city!.src, host.sim.ground), st = new CityStream(city);
  const [x0, z0, x1, z1] = box;
  await st.ensure((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
  const rows = Math.ceil(hours.length / cols), pw = W / cols, ph = H / rows, top = 44;
  const base = document.createElement('canvas'), sc = Math.min(pw / (x1 - x0), (ph - top) / (z1 - z0));
  base.width = Math.ceil((x1 - x0) / 2); base.height = Math.ceil((z1 - z0) / 2);
  const bg = base.getContext('2d')!, img = bg.createImageData(base.width, base.height);
  const rgb = COL.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (let j = 0; j < base.height; j++) for (let i = 0; i < base.width; i++) {
    const x = x0 + i * 2, z = z0 + j * 2, c = city.cell(x, z), v = rgb[c === 4 && city.onDeck(x, z) ? 7 : Math.max(0, c)], o = (j * base.width + i) * 4;
    img.data[o] = v[0]; img.data[o + 1] = v[1]; img.data[o + 2] = v[2]; img.data[o + 3] = 255;
  }
  bg.putImageData(img, 0, 0);
  const counts: number[] = [];
  hours.forEach((h, k) => {
    const ox = (k % cols) * pw + (pw - (x1 - x0) * sc) / 2, oy = Math.floor(k / cols) * ph + top + (ph - top - (z1 - z0) * sc) / 2;
    const sim = new CrowdSim({ seed: 3, capacity: 30000, ground: host.sim.ground });
    sim.unlimited = true; sim.radius = Math.hypot(x1 - x0, z1 - z0); sim.setCity(city);
    sim.setEnv(h, 0, 1); sim.setFocus((x0 + x1) / 2, 4, (z0 + z1) / 2); sim.update(0);
    g.fillStyle = COL[4]; g.fillRect((k % cols) * pw + 2, Math.floor(k / cols) * ph, pw - 4, ph);
    g.drawImage(base, ox, oy, (x1 - x0) * sc, (z1 - z0) * sc);
    g.globalCompositeOperation = 'lighter';
    const r = Math.max(1.8, sc * 0.8);
    g.fillStyle = sc > 2 ? 'rgba(255,190,90,0.9)' : 'rgba(255,160,70,0.7)';
    let n = 0;
    for (let i = 0; i < sim.buf.count; i++) {
      const x = sim.buf.x[i], z = sim.buf.z[i];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      n++; g.beginPath(); g.arc(ox + (x - x0) * sc, oy + (z - z0) * sc, r, 0, 7); g.fill();
    }
    sim.clearAmbient();
    g.globalCompositeOperation = 'source-over';
    counts.push(n);
    g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif';
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    g.fillText(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}  ·  ${n} people`, (k % cols) * pw + 14, Math.floor(k / cols) * ph + 30);
    g.font = '13px sans-serif'; g.fillStyle = '#cfd8e3';
    for (const q of HOTSPOTS) if (q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1) g.fillText(q.id, Math.min(ox + (q.x - x0) * sc + 6, (k % cols) * pw + pw - 70), oy + (q.z - z0) * sc - 6);
  });
  return { url: cv.toDataURL('image/jpeg', 0.9), counts };
}
