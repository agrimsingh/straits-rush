// Tileable masks of everyday use, drawn once: R hand smudges and wipe marks, G shoe scuffs,
// B fine scratches, A soft mottling.
import * as THREE from 'three';

export async function wearTexture(N = 1024, pause: () => Promise<unknown> = async () => {}) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.lineCap = 'round'; return g; };
  let s = 4241;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const k = N / 1024;
  // Draw at every wrapped position that touches the tile.
  const wrap = (g: CanvasRenderingContext2D, x: number, y: number, r: number, f: () => void) => {
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      if (x + ox + r < 0 || x + ox - r > N || y + oy + r < 0 || y + oy - r > N) continue;
      g.save(); g.translate(x + ox, y + oy); f(); g.restore();
    }
  };
  const blob = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number, rot: number) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(rx, ry);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
  };

  const A = mk();
  A.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 44; i++) {
    const x = rnd() * N, y = rnd() * N, rot = (rnd() - 0.5) * 1.6, a = 0.45 + rnd() * 0.5, n = 1 + Math.floor(rnd() * 3), drag = rnd() < 0.3 ? 4 + rnd() * 10 : 0;
    const jit = Array.from({ length: n }, () => [rnd() * 8, rnd() * 10, 0.6 + rnd() * 0.5, (rnd() - 0.5) * 0.8]);
    wrap(A, x, y, 70 * k, () => {
      A.rotate(rot); A.scale(k, k);
      for (let j = 0; j < n; j++) blob(A, j * 16 + jit[j][0], jit[j][1], 8, 10 + drag, a * jit[j][2], jit[j][3]);
      if (n > 2) blob(A, 16, 48, 20, 18, a * 0.45, 0);
    });
  }
  for (let i = 0; i < 9; i++) {
    const x = rnd() * N, y = rnd() * N, r = (90 + rnd() * 120) * k, a0 = rnd() * 6, w = (30 + rnd() * 40) * k;
    wrap(A, x, y, r + w, () => {
      for (let j = 0; j < 6; j++) { A.strokeStyle = 'rgba(255,255,255,0.05)'; A.lineWidth = w * (1 - j * 0.14); A.beginPath(); A.arc(0, 0, r, a0, a0 + 1.3); A.stroke(); }
    });
  }

  await pause();
  const B = mk();
  B.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 75; i++) {
    const x = rnd() * N, y = rnd() * N, rot = rnd() * 6.28, len = 25 + rnd() * 80, bend = (rnd() - 0.5) * 30, n = 3 + Math.floor(rnd() * 6), a = 0.3 + rnd() * 0.55;
    const st = Array.from({ length: n }, () => [(rnd() - 0.5) * 22, 1.2 + rnd() * 5, 0.5 + rnd() * 0.5, rnd()]);
    wrap(B, x, y, 110 * k, () => {
      B.rotate(rot); B.scale(k, k);
      for (const [o, w, l, v] of st) { B.strokeStyle = `rgba(255,255,255,${a * (0.4 + v * 0.6)})`; B.lineWidth = w; B.beginPath(); B.moveTo(-len * l / 2, o); B.quadraticCurveTo(0, o + bend, len * l / 2, o); B.stroke(); }
    });
  }

  await pause();
  const C = mk();
  C.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 160; i++) {
    const x = rnd() * N, y = rnd() * N, rot = (rnd() - 0.5) * 0.9, len = (8 + rnd() * 60) * k, a = 0.15 + rnd() * 0.5;
    wrap(C, x, y, len, () => { C.rotate(rot); C.strokeStyle = `rgba(255,255,255,${a})`; C.lineWidth = Math.max(1, k); C.beginPath(); C.moveTo(-len / 2, 0); C.lineTo(len / 2, 0); C.stroke(); });
  }

  await pause();
  const D = mk();
  D.fillStyle = '#808080'; D.fillRect(0, 0, N, N);
  for (let i = 0; i < 75; i++) {
    const x = rnd() * N, y = rnd() * N, r = (30 + rnd() * 110) * k, v = rnd() < 0.5 ? 0 : 255, a = 0.15 + rnd() * 0.2;
    wrap(D, x, y, r, () => { const gr = D.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); D.fillStyle = gr; D.fillRect(-r, -r, r * 2, r * 2); });
  }

  const out = new Uint8Array(N * N * 4);
  const L = [A, B, C, D];
  for (let c = 0; c < 4; c++) { await pause(); const d = L[c].getImageData(0, 0, N, N).data; for (let i = 0; i < N * N; i++) out[i * 4 + c] = d[i * 4]; }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
