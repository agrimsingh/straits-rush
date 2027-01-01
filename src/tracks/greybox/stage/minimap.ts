import type { Vec3 } from '../../../sim/kart';
import { PALETTE } from './hud-style';

export interface MapPath {
  points: readonly Vec3[];
  closed: boolean;
}

/** North-up track outline with racer dots. Index 0 is the player. */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private sx = 1;
  private ox = 0;
  private oz = 0;
  private static SIZE = 256;

  constructor(paths: readonly MapPath[]) {
    const S = Minimap.SIZE;
    this.canvas = document.createElement('canvas');
    this.base = document.createElement('canvas');
    this.canvas.width = this.canvas.height = this.base.width = this.base.height = S;
    this.ctx = this.canvas.getContext('2d')!;
    const pts = paths.flatMap((p) => p.points);
    if (!pts.length) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    this.sx = (S - 44) / Math.max(1, x1 - x0, z1 - z0);
    this.ox = S / 2 - ((x0 + x1) / 2) * this.sx;
    this.oz = S / 2 - ((z0 + z1) / 2) * this.sx;
    const c = this.base.getContext('2d')!;
    c.lineJoin = c.lineCap = 'round';
    for (const [w, col] of [[14, 'rgba(12,27,33,.7)'], [8, PALETTE.mist]] as const) {
      c.strokeStyle = col;
      paths.forEach((p, i) => {
        c.lineWidth = i === 0 ? w : w * 0.6;
        c.beginPath();
        p.points.forEach((q, n) => (n ? c.lineTo(this.x(q), this.y(q)) : c.moveTo(this.x(q), this.y(q))));
        if (p.closed) c.closePath();
        c.stroke();
      });
    }
    c.fillStyle = PALETTE.sail;
    c.fillRect(this.x(pts[0]) - 5, this.y(pts[0]) - 5, 10, 10);
  }

  private x(p: Vec3) {
    return p.x * this.sx + this.ox;
  }
  private y(p: Vec3) {
    return p.z * this.sx + this.oz;
  }

  draw(karts: readonly Vec3[]): void {
    const c = this.ctx;
    c.clearRect(0, 0, Minimap.SIZE, Minimap.SIZE);
    c.drawImage(this.base, 0, 0);
    for (let i = karts.length - 1; i >= 0; i--) {
      c.beginPath();
      c.arc(this.x(karts[i]), this.y(karts[i]), i === 0 ? 11 : 7, 0, Math.PI * 2);
      c.fillStyle = i === 0 ? PALETTE.beacon : PALETTE.channel;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = i === 0 ? PALETTE.ink : PALETTE.sail;
      c.stroke();
    }
  }
}
