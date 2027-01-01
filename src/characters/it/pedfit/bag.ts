/** A soft carried tote: tapered body with rounded corners, a darker opening and two looped handles. Node-safe. */

export interface BagMesh { pos: number[]; nrm: number[]; ao: number[]; index: number[] }

export function tote(): BagMesh {
  const m: BagMesh = { pos: [], nrm: [], ao: [], index: [] };
  const v = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    m.pos.push(x, y, z); m.nrm.push(nx / l, ny / l, nz / l); m.ao.push(ao);
    return m.ao.length - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    const P = m.pos, N = m.nrm;
    const ux = P[c * 3]! - P[a * 3]!, uy = P[c * 3 + 1]! - P[a * 3 + 1]!, uz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const wx = P[d * 3]! - P[b * 3]!, wy = P[d * 3 + 1]! - P[b * 3 + 1]!, wz = P[d * 3 + 2]! - P[b * 3 + 2]!;
    const s = (uy * wz - uz * wy) * (N[a * 3]! + N[c * 3]!) + (uz * wx - ux * wz) * (N[a * 3 + 1]! + N[c * 3 + 1]!) + (ux * wy - uy * wx) * (N[a * 3 + 2]! + N[c * 3 + 2]!);
    if (s >= 0) m.index.push(a, b, c, a, c, d); else m.index.push(a, c, b, a, d, c);
  };
  const SEG = 16, sq = (t: number) => Math.sign(t) * Math.abs(t) ** 0.45;
  // y, half thickness, half length, occlusion
  const rows = [[-0.43, 0.0, 0.0, 0.6], [-0.43, 0.05, 0.13, 0.7], [-0.41, 0.062, 0.15, 0.8], [-0.3, 0.066, 0.16, 0.92], [-0.2, 0.052, 0.165, 1], [-0.13, 0.04, 0.168, 1], [-0.125, 0.034, 0.16, 0.8], [-0.16, 0.02, 0.14, 0.35], [-0.17, 0, 0, 0.3]];
  rows.forEach(([y, hx, hz, ao], i) => {
    const inner = i >= 7;
    for (let k = 0; k < SEG; k++) {
      const t = (k / SEG) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const sag = i > 3 && i < 7 ? -0.012 * Math.abs(c) : 0;
      const ny = i === 0 ? -1 : i === 1 ? -0.6 : inner ? 1 : 0.1, f = inner ? -1 : 1;
      v(sq(c) * hx!, y! + sag, sq(s) * hz!, c * f, ny, s * f, ao!);
    }
    if (i) for (let k = 0; k < SEG; k++) { const a = (i - 1) * SEG, b = i * SEG, k1 = (k + 1) % SEG; quad(a + k, a + k1, b + k1, b + k); }
  });
  for (const sx of [-1, 1]) {
    const N = 8, o = m.ao.length;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI, s = Math.sin(t);
      const x = sx * 0.036 * (1 - s) ** 1.4, y = -0.14 + 0.145 * s ** 0.7, z = -0.065 * Math.cos(t) * (1 - 0.3 * s);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
        v(x + c * 0.005, y + d * s * 0.008, z - d * Math.cos(t) * 0.008, c, d * s, -d * Math.cos(t), 0.8);
      }
      if (i) for (let k = 0; k < 4; k++) { const a = o + (i - 1) * 4, b = o + i * 4, k1 = (k + 1) % 4; quad(a + k, a + k1, b + k1, b + k); }
    }
  }
  // A modest size, so the bag doesn't cover the legs.
  for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] = m.pos[i]! * 0.85; m.pos[i + 1] = m.pos[i + 1]! * 0.82; m.pos[i + 2] = m.pos[i + 2]! * 0.78; }
  return m;
}
