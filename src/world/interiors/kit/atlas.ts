import * as THREE from 'three';

export type Rect = [number, number, number, number];
export const CJK = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Heiti SC",sans-serif';
export const SANS = '"Arial Narrow","Helvetica Neue",Arial,sans-serif';

/** Shelf-packed canvas atlas. Returned rects are [u0,v0,u1,v1]. */
export class Atlas {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  private x = 0; private y = 0; private row = 0;
  constructor(readonly W = 4096, readonly H = 4096) {
    this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d')!;
  }
  draw(w: number, h: number, f: (g: CanvasRenderingContext2D, w: number, h: number) => void): Rect {
    const pad = 4;
    if (this.x + w + pad * 2 > this.W) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h + pad * 2 > this.H) throw new Error('atlas full');
    const x = this.x + pad, y = this.y + pad;
    this.x += w + pad * 2; this.row = Math.max(this.row, h + pad * 2);
    const g = this.g;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(g, w, h); g.restore();
    return [(x + 1) / this.W, 1 - (y + h - 1) / this.H, (x + w - 1) / this.W, 1 - (y + 1) / this.H];
  }
  texture(aniso = 4) {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
}

export const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** Draw text shrunk to fit a width. */
export function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, font = SANS, weight = 700, align: CanvasTextAlign = 'center') {
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `${weight} ${Math.max(6, (size * maxW) / w)}px ${font}`;
  g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(text, x, y, maxW);
}
