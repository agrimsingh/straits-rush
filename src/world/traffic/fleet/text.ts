/** Single-channel text atlas: livery lettering, taxi signs, number plates, bus displays. */
import { Rng } from '../../../core/rng';
import { columns } from './font';

export const TW = 1536, TH = 1440;
export const DECAL = { w: 256, h: 80, cols: 6, y: 0 };            // 16 slots, 240 px
/** Double-width cell in the two spare decal slots. */
export const WIDE = { x: 1024, y: 160, w: 512, h: 80 };
export const PLATE = { w: 256, h: 60, cols: 6, y: 240, n: 60 };   // 600 px
export const DEST = { w: 256, h: 40, cols: 6, y: 840, n: 90 };
/** LED grid of a destination display; each dot is two texels. */
export const DOTS = [128, 20];
/** Share of a destination cell given to the route number (on the right, as on most local buses). */
export const DEST_SPLIT = 90 / 128;

export type PlateKind = 'car' | 'taxi' | 'van' | 'bike' | 'police' | 'bus';
export const PLATE_RANGES: Record<PlateKind, [number, number]> = {
  car: [0, 32], taxi: [32, 8], van: [40, 6], bike: [46, 6], police: [52, 3], bus: [55, 5],
};

export function plateText(kind: PlateKind, r: Rng) {
  const L = 'ABCDEFGHJKLMPRSTUXYZ';
  const ch = () => L[r.int(0, L.length)];
  const num = () => String(r.int(1000, 9999));
  switch (kind) {
    case 'car': return `S${'JKLMNP'[r.int(0, 6)]}${ch()}${num()}${ch()}`;
    case 'taxi': return `SH${'BCDEF'[r.int(0, 5)]}${num()}${ch()}`;
    case 'van': return `G${'BC'[r.int(0, 2)]}${ch()}${num()}${ch()}`;
    case 'bike': return `FB${'MNPQRST'[r.int(0, 7)]}${num()}${ch()}`;
    case 'police': return `QX${r.int(200, 999)}${ch()}`;
    case 'bus': return `SG${num()}${ch()}`;
  }
}

export function allPlates() {
  const r = new Rng('fleet-plates'), out: string[] = [];
  for (const k of Object.keys(PLATE_RANGES) as PlateKind[]) for (let i = 0; i < PLATE_RANGES[k][1]; i++) out.push(plateText(k, r));
  return out;
}

type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class TextAtlas {
  canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  g: C2 | null = null;
  private keys = new Map<string, number>();
  private used = 0;
  private slots: string[] = new Array(DEST.n).fill('');
  private stamp = new Float64Array(DEST.n);
  evictions = 0;
  get full() { return this.used >= DEST.n; }
  dirty = false;

  constructor() {
    if (typeof OffscreenCanvas !== 'undefined') this.canvas = new OffscreenCanvas(TW, TH);
    else if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = TW; c.height = TH; this.canvas = c; }
    this.g = (this.canvas?.getContext('2d') as C2 | null) ?? null;
    if (this.g) this.drawStatic(this.g);
  }

  private cell(g: C2, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#000'; g.fillRect(x, y, w, h);
    g.translate(x, y);
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
    fn(w, h);
    g.restore();
  }
  private fit(g: C2, s: string, x: number, y: number, maxW: number, px: number, weight = '700', family = 'Arial, Helvetica, sans-serif', style = '') {
    g.font = `${style} ${weight} ${px}px ${family}`;
    const w = g.measureText(s).width;
    g.save(); g.translate(x, y);
    if (w > maxW) g.scale(maxW / w, 1);
    g.fillText(s, 0, 0);
    g.restore();
  }

  private drawStatic(g: C2) {
    g.fillStyle = '#000'; g.fillRect(0, 0, TW, TH);
    const d = (i: number, fn: (w: number, h: number) => void) => this.cell(g, (i % DECAL.cols) * DECAL.w, DECAL.y + Math.floor(i / DECAL.cols) * DECAL.h, DECAL.w, DECAL.h, fn);
    // Slot 0 doubles as the taxi roof sign.
    d(0, (w, h) => this.fit(g, 'TAXI', w / 2, h / 2 + 2, w - 40, 62, '900'));
    d(1, (w, h) => { this.fit(g, 'ComfortDelGro', w / 2, h * 0.42, w - 16, 40, '700', 'Georgia, serif'); g.fillRect(20, h * 0.74, w - 40, 5); });
    d(2, (w, h) => this.fit(g, 'GrabCab', w / 2, h / 2, w - 30, 52, '800'));
    d(3, (w, h) => this.fit(g, 'TransCab', w / 2, h / 2, w - 24, 46, '800', 'Arial, sans-serif', 'italic'));
    d(4, (w, h) => this.fit(g, 'STRIDES PREMIER', w / 2, h / 2, w - 16, 32, '800'));
    d(5, (w, h) => this.fit(g, 'PRIME TAXI', w / 2, h / 2, w - 40, 36, '700'));
    d(6, (w, h) => this.fit(g, 'POLICE', w / 2, h / 2 + 2, w - 20, 58, '800'));
    d(7, (w, h) => this.fit(g, 'SG BUS', w / 2, h / 2 + 3, w - 16, 70, '900'));
    // owner marking of a goods vehicle; the firm is invented
    d(9, (w, h) => { this.fit(g, 'HUP SENG TRADING', w / 2, h * 0.3, w - 12, 34, '800'); this.fit(g, '18 KALLANG WAY  S349001', w / 2, h * 0.74, w - 12, 26, '700'); });
    d(8, (w, h) => { this.fit(g, 'SCDF', w / 2, h * 0.3, w - 16, 50, '900', 'Arial, sans-serif', 'italic'); this.fit(g, 'AMBULANCE 995', w / 2, h * 0.8, w - 12, 30, '900'); });
    d(10, (w, h) => this.fit(g, 'GrabFood', w / 2, h / 2, w - 30, 44, '800'));
    d(11, (w, h) => this.fit(g, 'foodpanda', w / 2, h / 2, w - 30, 44, '800'));
    d(12, (w, h) => this.fit(g, 'SBS Transit', w / 2, h / 2, w - 16, 44, '800'));
    d(13, (w, h) => this.fit(g, 'SMRT Buses', w / 2, h / 2, w - 16, 44, '800'));
    d(14, (w, h) => this.fit(g, 'Tower Transit', w / 2, h / 2, w - 16, 44, '800'));
    d(15, (w, h) => this.fit(g, 'Go-Ahead', w / 2, h / 2, w - 16, 44, '800'));
    this.cell(g, WIDE.x, WIDE.y, WIDE.w, WIDE.h, (w, h) => {
      g.font = '900 88px "Helvetica Neue", Arial, sans-serif';
      const mt = g.measureText('AMBULANCE'), capH = mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent;
      g.textBaseline = 'alphabetic';
      g.filter = 'blur(1px)'; // a soft ramp lets the shader rebuild a crisp edge
      g.translate(w / 2, h / 2); g.scale((w - 16) / mt.width, (h - 14) / capH);
      g.fillText('AMBULANCE', 0, (mt.actualBoundingBoxAscent - mt.actualBoundingBoxDescent) / 2);
    });
    allPlates().forEach((p, i) => this.cell(g, (i % PLATE.cols) * PLATE.w, PLATE.y + Math.floor(i / PLATE.cols) * PLATE.h, PLATE.w, PLATE.h,
      (w, h) => {
        // fill the plate with tall, evenly weighted characters
        g.font = '800 62px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
        const tw = g.measureText(p).width;
        g.translate(w / 2, h / 2 + 3); g.scale(Math.min(1, (w - 18) / tw), 1);
        g.fillText(p, 0, 0);
      }));
  }

  reset() { this.keys.clear(); this.used = 0; this.slots.fill(''); }

  touch(i: number, frame: number) { this.stamp[i] = frame; }

  /** Slot for a display, drawing it on first sight and recycling the stalest slot when full. */
  dest(route: string, destination: string, create = true, frame = 0): number {
    const key = route + '|' + destination;
    const hit = this.keys.get(key);
    if (hit !== undefined) { if (create) this.stamp[hit] = frame; return hit; }
    if (!create) return -1;
    let i: number;
    if (this.used < DEST.n) i = this.used++;
    else {
      i = 0;
      for (let k = 1; k < DEST.n; k++) if (this.stamp[k] < this.stamp[i]) i = k;
      if (this.stamp[i] >= frame - 1) return -1;
      this.keys.delete(this.slots[i]);
      this.evictions++;
    }
    this.keys.set(key, i); this.slots[i] = key; this.stamp[i] = frame;
    const g = this.g;
    if (g) {
      this.cell(g, (i % DEST.cols) * DEST.w, DEST.y + Math.floor(i / DEST.cols) * DEST.h, DEST.w, DEST.h, (w, h) => {
        void w; void h;
        const [DW, DH] = DOTS, split = Math.round(DW * DEST_SPLIT);
        const put = (cols: number[], x0: number, width: number, y0: number, sx: number, sy: number) => {
          const n = cols.length, fitW = Math.min(n * sx, width), left = x0 + Math.floor((width - fitW) / 2);
          for (let x = 0; x < fitW; x++) {
            let c = 0;
            const i0 = Math.floor((x * n) / fitW), i1 = Math.max(i0 + 1, Math.floor(((x + 1) * n) / fitW));
            for (let i = i0; i < i1; i++) c |= cols[i];
            for (let y = 0; y < 7; y++) if (c & (1 << y)) g.fillRect((left + x) * 2, (y0 + y * sy) * 2, 2, sy * 2);
          }
        };
        const rw = DW - split - 4;
        const rc = columns(route);
        put(rc.length * 2 <= rw * 1.15 ? rc : columns(route, true), split + 2, rw, 3, rc.length * 2 <= rw * 1.15 ? 2 : 1, 2);
        const t = destination.toUpperCase().replace(/\s+/g, ' ').trim(), maxW = split - 6;
        const one = columns(t), words = t.split(' ');
        if (one.length <= maxW) put(one, 2, maxW, 3, 1, 2);
        else if (words.length > 1) {
          let best = 1, diff = 1e9;
          for (let k = 1; k < words.length; k++) { const dd = Math.abs(words.slice(0, k).join(' ').length - t.length / 2); if (dd < diff) { diff = dd; best = k; } }
          put(columns(words.slice(0, best).join(' ')), 2, maxW, 2, 1, 1);
          put(columns(words.slice(best).join(' ')), 2, maxW, 11, 1, 1);
        } else put(one, 2, maxW, (DH - 14) / 2, 1, 2);
      });
      this.dirty = true;
    }
    return i;
  }
  lookup(route: string) {
    for (const [k, v] of this.keys) if (k.startsWith(route + '|')) return v;
    return -1;
  }
}

export const DEFAULT_DESTS = [
  { route: '106', destination: 'Bukit Batok Int', operator: 'TTS' },
  { route: '10', destination: 'Tampines Int', operator: 'SBST' },
  { route: '196', destination: 'Bedok Int', operator: 'SBST' },
  { route: '75', destination: 'Gali Batu Ter', operator: 'SMRT' },
  { route: '36', destination: 'Changi Airport', operator: 'GAS' },
  { route: '97', destination: 'Jurong East Int', operator: 'TTS' },
  { route: '133', destination: 'Ang Mo Kio Int', operator: 'SBST' },
  { route: '857', destination: 'Yishun Int', operator: 'TTS' },
];
