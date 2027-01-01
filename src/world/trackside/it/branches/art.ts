// Small wayfinding plates for each branch, painted up from the foot of the kit's sign atlas,
// clear of the layers that paint down from the kit's own cells.
import { rng } from '../../geo';
import type { Atlas, Cell } from '../../textures';
import { SPONSORS } from '../../themes';
import type { Art } from '../leap/art';

export interface Signs extends Art {
  /** Plate before the exit of each branch. */
  exit: Record<string, Cell>;
}

export interface Scheme { bg: string; fg: string; acc: string }
export interface Label { id: string; side: number; scheme: Scheme }

const SIZE = 2048;
const SANS = '"Helvetica Neue", Arial, sans-serif';
type C2 = CanvasRenderingContext2D;

function text(c: C2, s: string, x: number, y: number, maxW: number, size: number, col: string, weight = 700) {
  c.save(); c.translate(x, y);
  c.font = `${weight} ${size}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col;
  const m = c.measureText(s).width; c.scale(Math.min(1, maxW / Math.max(1, m)), 1);
  c.fillText(s, 0, size * 0.05); c.restore();
}
function poly(c: C2, p: number[], col: string) {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  c.closePath(); c.fill();
}
const fill = (c: C2, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
/** Arrow pointing up and to the right. */
function arrow(c: C2, x: number, y: number, r: number, col: string, left: boolean) {
  c.save(); c.translate(x, y); if (left) c.scale(-1, 1); c.rotate(-Math.PI / 4);
  poly(c, [-r, -r * 0.16, r * 0.15, -r * 0.16, r * 0.15, -r * 0.55, r, 0, r * 0.15, r * 0.55, r * 0.15, r * 0.16, -r, r * 0.16], col); c.restore();
}

/** `used` rows below the kit's cells belong to another layer. */
export function paintSigns(atlas: Atlas, labels: Label[], used: number, sponsors: { bg: string }[] = SPONSORS, base?: Art): Signs {
  const img = atlas.texture.image as HTMLCanvasElement | undefined;
  const c = img && typeof img.getContext === 'function' ? img.getContext('2d') : null;
  const low = Math.min(...[atlas.plain, atlas.marshal, ...atlas.sponsors].map((k) => k.v0));
  const top = Math.ceil((1 - low) * SIZE) + 8, floor = top + used;
  const R = rng(911);
  // Where the launch layer fills the foot of the atlas, use the corner it leaves empty.
  const corner = used > 500 && SIZE - top >= 600;
  const x0 = corner ? 1544 : 0;
  let cx = x0, cy = corner ? top + 600 : SIZE, rowH = 0;
  const cell = (w: number, h: number, draw: (k: C2, w: number, h: number) => void, or: Cell | null): Cell | null => {
    if (cx + w > SIZE) { cx = x0; cy -= rowH; rowH = 0; }
    if (cy - Math.max(h, rowH) < (corner ? top + 480 : floor)) return or;
    const x = cx, y = cy - h; cx += w; rowH = Math.max(rowH, h);
    if (c) {
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(c, w, h);
      for (let i = 0; i < 10; i++) { c.fillStyle = `rgba(40,34,28,${0.02 + R() * 0.03})`; c.fillRect(R() * w, 0, 2 + R() * 20, h); }
      c.restore();
    }
    return { u0: (x + 3) / SIZE, u1: (x + w - 3) / SIZE, v0: 1 - (y + h - 3) / SIZE, v1: 1 - (y + 3) / SIZE, aspect: w / h };
  };
  const exit: Record<string, Cell> = {};
  for (const l of labels) {
    const s = l.scheme, left = l.side <= 0;
    exit[l.id] = cell(320, 112, (k, w, h) => {
      fill(k, s.bg, 0, 0, w, h);
      k.strokeStyle = s.fg; k.lineWidth = 3; k.strokeRect(8, 8, w - 16, h - 16);
      arrow(k, left ? 56 : w - 56, h / 2, 30, s.acc, left);
      text(k, 'Main course', left ? 196 : 124, 44, 200, 34, s.fg);
      text(k, 'Merge ahead', left ? 196 : 124, 80, 190, 22, s.acc, 500);
    }, left ? atlas.chevronL : atlas.chevronR)!;
  }
  if (c) atlas.texture.needsUpdate = true;
  const boards = atlas.sponsors.length ? atlas.sponsors : [atlas.brand];
  const art: Art = base ?? {
    boards, tones: boards.map((_, i) => parseInt((sponsors[i % sponsors.length]?.bg ?? '#555555').slice(1), 16)),
    launch: atlas.title, leap: atlas.brand, deck: atlas.brand, up: atlas.marshal, left: atlas.chevronL2, right: atlas.chevronR2,
    count: [150, 100, 50, 25].map((d) => atlas.dist[d] ?? atlas.brand), signal: atlas.marshal, timing: atlas.brand, chequer: atlas.marshal,
  };
  return { ...art, exit };
}
