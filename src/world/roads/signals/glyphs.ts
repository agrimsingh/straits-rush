// Lens masks: disc, arrows, pedestrian figures.

export const GLYPHS = 18; // 8..17 are the digits 0..9

type C2 = CanvasRenderingContext2D;

function arrow(c: C2) {
  // pointing right, in -1..1
  c.beginPath();
  const p = [[-0.78, -0.16], [0.12, -0.16], [0.12, -0.62], [0.82, 0], [0.12, 0.62], [0.12, 0.16], [-0.78, 0.16]];
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath(); c.fill();
}
function limb(c: C2, w: number, pts: number[][]) {
  c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
}
function headAt(c: C2, x: number, y: number, r: number) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

export function manStop(c: C2) {
  headAt(c, 0, -0.66, 0.15);
  limb(c, 0.3, [[0, -0.34], [0, 0.1]]);
  limb(c, 0.12, [[-0.09, 0.12], [-0.1, 0.78]]); limb(c, 0.12, [[0.09, 0.12], [0.1, 0.78]]);
  limb(c, 0.1, [[-0.2, -0.38], [-0.27, 0.12]]); limb(c, 0.1, [[0.2, -0.38], [0.27, 0.12]]);
}
export function manWalk(c: C2) {
  headAt(c, 0.06, -0.66, 0.15);
  limb(c, 0.24, [[0.02, -0.34], [-0.06, 0.08]]);
  limb(c, 0.13, [[-0.04, 0.1], [0.2, 0.42], [0.4, 0.76]]);
  limb(c, 0.13, [[-0.08, 0.1], [-0.2, 0.46], [-0.46, 0.74]]);
  limb(c, 0.1, [[0.04, -0.36], [0.24, -0.12], [0.46, -0.04]]);
  limb(c, 0.1, [[-0.02, -0.36], [-0.3, -0.2], [-0.4, 0.06]]);
}

export function paintGlyphs(): HTMLCanvasElement {
  const S = 128, cv = document.createElement('canvas');
  cv.width = S * GLYPHS; cv.height = S;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, S);
  c.fillStyle = c.strokeStyle = '#fff';
  for (let i = 0; i < GLYPHS; i++) {
    c.save(); c.translate(i * S + S / 2, S / 2); c.scale(S / 2, S / 2);
    switch (i) {
      case 1: arrow(c); break;
      case 2: c.scale(-1, 1); arrow(c); break;
      case 3: c.rotate(-Math.PI / 2); arrow(c); break;
      case 4: manStop(c); break;
      case 5: manWalk(c); break;
      default:
        if (i >= 8) { c.scale(0.01, 0.01); c.font = '700 190px "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.scale(0.62, 1); c.fillText(String(i - 8), 0, 10); }
        else c.fillRect(-1, -1, 2, 2);
    }
    c.restore();
  }
  return cv;
}
