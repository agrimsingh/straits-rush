/** Generated asphalt grain, worn paint and tyre marks. */
import { installPhoneGrit } from '../../phone/menus/grit';
import { isPhone } from '../../phone/mode';

function rng(s: number) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; }

export function installGrit(root: HTMLElement) {
  if (isPhone()) { installPhoneGrit(root); return; }
  const r = rng(77);
  // asphalt
  const [a, g] = canvas(256, 256), im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = 30 + r() * 22 + (r() > 0.97 ? 40 : 0); im.data.set([v, v, v + 2, 255], i); }
  g.putImageData(im, 0, 0);
  root.style.setProperty('--asphalt', `url(${a.toDataURL('image/jpeg', 0.8)})`);
  // wear mask for paint
  const [w, m] = canvas(512, 256);
  m.fillStyle = '#000'; m.fillRect(0, 0, 512, 256); m.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1500; i++) { m.globalAlpha = 0.1 + r() * 0.3; const s = r() * 1.8 + 0.4; m.fillRect(r() * 512, r() * 256, s * (r() > 0.8 ? 5 : 1), s); }
  for (let i = 0; i < 14; i++) { m.globalAlpha = 0.14; m.fillRect(r() * 512, r() * 256, 40 + r() * 120, 1 + r() * 2); }
  root.style.setProperty('--wear', `url(${w.toDataURL()})`);
  // tyre marks
  const [t, k] = canvas(1024, 400);
  const skid = (y0: number, bend: number, alpha: number) => {
    for (const off of [0, 70]) for (let j = 0; j < 26; j++) {
      k.strokeStyle = `rgba(12,12,12,${alpha * (0.3 + r())})`; k.lineWidth = 1 + r() * 2.5; k.setLineDash([20 + r() * 200, r() * 12]);
      const y = y0 + off + j * 1.3; k.beginPath(); k.moveTo(-20, y); k.bezierCurveTo(300, y - bend, 650, y + bend, 1050, y - bend * 0.6); k.stroke();
    }
  };
  skid(120, 90, 0.4); skid(230, -60, 0.3);
  k.globalCompositeOperation = 'destination-in'; k.setLineDash([]);
  const fade = k.createLinearGradient(0, 0, 1024, 0); fade.addColorStop(0, 'transparent'); fade.addColorStop(0.15, '#000'); fade.addColorStop(0.6, '#000'); fade.addColorStop(1, 'transparent');
  k.fillStyle = fade; k.fillRect(0, 0, 1024, 400);
  root.style.setProperty('--skid', `url(${t.toDataURL()})`);
}
