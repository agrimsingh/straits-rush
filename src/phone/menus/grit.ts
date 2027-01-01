/** Small asphalt grain and tyre marks for the phone menus. */

function rng(s: number) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function paint(w: number, h: number, type: string, draw: (g: CanvasRenderingContext2D) => void): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  let out = 'none';
  if (g) { draw(g); out = `url(${c.toDataURL(type, 0.8)})`; }
  c.width = c.height = 0;
  return out;
}

let made: { asphalt: string; skid: string } | null = null;

export function installPhoneGrit(root: HTMLElement) {
  made ??= (() => {
    const r = rng(77);
    const asphalt = paint(128, 128, 'image/jpeg', (g) => {
      const im = g.createImageData(128, 128);
      for (let i = 0; i < im.data.length; i += 4) { const v = 30 + r() * 22 + (r() > 0.97 ? 40 : 0); im.data[i] = im.data[i + 1] = v; im.data[i + 2] = v + 2; im.data[i + 3] = 255; }
      g.putImageData(im, 0, 0);
    });
    const skid = paint(512, 200, 'image/png', (k) => {
      k.scale(0.5, 0.5);
      const mark = (y0: number, bend: number, alpha: number) => {
        for (const off of [0, 70]) for (let j = 0; j < 26; j += 2) {
          k.strokeStyle = `rgba(12,12,12,${Math.min(1, alpha * (0.5 + r()))})`; k.lineWidth = 2.5 + r() * 3; k.setLineDash([20 + r() * 200, r() * 12]);
          const y = y0 + off + j * 1.3; k.beginPath(); k.moveTo(-20, y); k.bezierCurveTo(300, y - bend, 650, y + bend, 1050, y - bend * 0.6); k.stroke();
        }
      };
      mark(120, 90, 0.4); mark(230, -60, 0.3);
      k.globalCompositeOperation = 'destination-in'; k.setLineDash([]);
      const fade = k.createLinearGradient(0, 0, 1024, 0); fade.addColorStop(0, 'transparent'); fade.addColorStop(0.15, '#000'); fade.addColorStop(0.6, '#000'); fade.addColorStop(1, 'transparent');
      k.fillStyle = fade; k.fillRect(0, 0, 1024, 400);
    });
    return { asphalt, skid };
  })();
  root.style.setProperty('--asphalt', made.asphalt);
  root.style.setProperty('--skid', made.skid);
  root.style.setProperty('--wear', 'none');
}
