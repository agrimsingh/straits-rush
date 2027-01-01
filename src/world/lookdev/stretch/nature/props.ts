// Fittings and garden structures seen in photos of the Heritage Gardens path.
import * as THREE from 'three';
import { sunReceiver } from '../sunshade';
import { Scan } from './assets';
import { GLOW, Mesh, SOLID, WATER, UP, scale3, scanCode, v3, type C3, type V } from './mesh';

const DARK: C3 = [0.035, 0.035, 0.04], PLUM: C3 = [0.07, 0.02, 0.065], BLUE: C3 = [0.02, 0.12, 0.5], WHITE: C3 = [0.62, 0.62, 0.6];
const paint = (m: Mesh, c: C3, code = SOLID) => { m.code = code; m.tint = c; m.ao = 1; };
const up = (o: V, h: number) => v3(o.x, o.y + h, o.z);
/** Rotation that turns local +Z toward (dx, dz). */
export const facing = (dx: number, dz: number) => Math.atan2(dx, dz);
const local = (o: V, rot: number) => (x: number, y: number, z: number) => v3(o.x + x * Math.cos(rot) + z * Math.sin(rot), o.y + y, o.z - x * Math.sin(rot) + z * Math.cos(rot));

// ---- sign faces, drawn once into a small atlas
const SIGNS = {
  info: [0, 0, 96, 640],
  dir0: [96, 0, 416, 128], dir1: [96, 128, 416, 128], dir2: [96, 256, 416, 128],
  board: [512, 0, 512, 512],
  pylon: [96, 384, 160, 512],
  wc: [256, 384, 128, 384],
  chevL: [512, 512, 384, 140], chevR: [512, 652, 384, 140], ban0: [512, 792, 256, 116], ban1: [768, 792, 256, 116],
} as const;
type Sign = keyof typeof SIGNS;

export class Signs {
  pos: number[] = []; uv: number[] = []; idx: number[] = []; lit: number[] = [];
  face(k: Sign, bl: V, br: V, tr: V, tl: V, lit = 1) {
    const [x, y, w, h] = SIGNS[k], u0 = x / 1024, u1 = (x + w) / 1024, v0 = 1 - (y + h) / 1024, v1 = 1 - y / 1024, b = this.pos.length / 3;
    for (const p of [bl, br, tr, tl]) { this.pos.push(p.x, p.y, p.z); this.lit.push(lit); }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1); this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#1c1a22'; g.fillRect(0, 0, 1024, 1024);
    const text = (s: string, x: number, y: number, px: number, col = '#f2f2f2', bold = false) => { g.fillStyle = col; g.font = `${bold ? 'bold ' : ''}${px}px Arial, sans-serif`; g.fillText(s, x, y); };
    'INFORMATION'.split('').forEach((ch, i) => { g.textAlign = 'center'; text(ch, 48, 120 + i * 48, 50, '#ffffff', true); });
    g.textAlign = 'left';
    g.strokeStyle = '#ff3b30'; g.lineWidth = 9; g.beginPath(); g.arc(48, 40, 14, 0, 6.3); g.moveTo(30, 70); g.lineTo(66, 60); g.stroke();
    g.fillStyle = '#1c2f6e'; g.fillRect(96, 0, 416, 384);
    const dirs = [['Cloud Forest', 'Flower Dome'], ["Children's Garden", 'Satay by the Bay'], ['Visitor Services', 'More Dining']];
    dirs.forEach((d, i) => { text(d[0], 116, i * 128 + 54, 36); text(d[1], 116, i * 128 + 100, 36); text('→', 450, i * 128 + 80, 54); });
    g.fillStyle = '#2a1630'; g.fillRect(512, 0, 512, 512);
    text('Malay Garden', 540, 62, 44, '#ffffff', true); text('Taman Melayu', 540, 100, 26, '#cfc6d6');
    g.fillStyle = '#4f9a45'; g.fillRect(540, 124, 456, 360);
    g.strokeStyle = '#e6e2d0'; g.lineWidth = 22; g.beginPath(); g.moveTo(560, 470); g.bezierCurveTo(700, 300, 760, 380, 980, 200); g.stroke();
    g.fillStyle = '#8a3d8f'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(600 + ((i * 97) % 340), 170 + ((i * 61) % 280), 22, 0, 6.3); g.fill(); }
    g.fillStyle = '#d8642a'; g.fillRect(820, 360, 120, 60);
    g.fillStyle = '#2b2b30'; g.fillRect(96, 384, 160, 512);
    for (let i = 0; i < 9; i++) text(['→', 'Gardens', '←', 'Grove', '→', 'Exit', '←', 'WC', '→'][i], 112, 440 + i * 46, 30);
    g.fillStyle = '#1c1a22'; g.fillRect(256, 384, 128, 384);
    g.strokeStyle = '#eeeeee'; g.lineWidth = 7; g.beginPath(); g.arc(320, 470, 16, 0, 6.3); g.moveTo(320, 500); g.lineTo(290, 600); g.lineTo(350, 600); g.closePath(); g.moveTo(310, 600); g.lineTo(310, 650); g.moveTo(330, 600); g.lineTo(330, 650); g.stroke();
    for (const [y, d] of [[512, -1], [652, 1]]) {
      g.fillStyle = '#b3261e'; g.fillRect(512, y, 384, 140); g.fillStyle = '#f4f1ea';
      for (let i = 0; i < 3; i++) {
        const cx = 576 + i * 128, X = (k: number) => cx + k * d;
        g.beginPath(); g.moveTo(X(-40), y + 14); g.lineTo(X(0), y + 14); g.lineTo(X(46), y + 70); g.lineTo(X(0), y + 126); g.lineTo(X(-40), y + 126); g.lineTo(X(6), y + 70); g.closePath(); g.fill();
      }
    }
    g.textAlign = 'center';
    g.fillStyle = '#1d4f3a'; g.fillRect(512, 792, 256, 116); g.fillStyle = '#e8c25a'; g.fillRect(512, 890, 256, 10); text('GARDEN RUSH', 640, 862, 32, '#f4f1ea', true);
    g.fillStyle = '#e6e2d8'; g.fillRect(768, 792, 256, 116); g.fillStyle = '#b3261e'; g.fillRect(768, 890, 256, 10); text('CANOPY CUP', 896, 862, 32, '#1d4f3a', true);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('aLit', new THREE.Float32BufferAttribute(this.lit, 1)); geo.setIndex(this.idx); geo.computeVertexNormals();
    // x daylight gain, y lamp gain, z share of the daylight gain that only direct sun gives.
    const gain = { value: new THREE.Vector3(0.5, 0, 0) };
    const mat = new THREE.ShaderMaterial({
      name: 'nature-signs', lights: true,
      uniforms: { ...sunReceiver.lightUniforms(), nMap: { value: tex }, nSign: gain },
      vertexShader: `${sunReceiver.vpars}attribute float aLit; varying float vLit; varying vec2 vUv;
void main() {
  vLit = aLit; vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;${sunReceiver.vbody('w.xyz', 'normal')}}`,
      fragmentShader: `${sunReceiver.fpars}uniform sampler2D nMap; uniform vec3 nSign; varying float vLit; varying vec2 vUv;
void main() {
  float day = nSign.x * (1.0 - nSign.z * (1.0 - ldSunVis()));
  gl_FragColor = vec4(texture2D(nMap, vUv).rgb * (day + nSign.y * vLit), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'nature-signs'; mesh.matrixAutoUpdate = false; mesh.userData.noReflection = true; mesh.receiveShadow = true;
    return { mesh, gain: gain.value, dispose() { geo.dispose(); mat.dispose(); tex.dispose(); } };
  }
}

/** Short dark bollard with a shielded lamp under its cap. */
export function bollard(m: Mesh, o: V, c: C3) {
  paint(m, DARK);
  m.tube([up(o, -0.6), up(o, 0.82)], [0.09, 0.09], 10);
  m.tube([up(o, 0.92), up(o, 1.0), up(o, 1.02)], [0.095, 0.095, 0.01], 10);
  paint(m, scale3(c, 5), GLOW);
  m.tube([up(o, 0.82), up(o, 0.92)], [0.08, 0.08], 10);
}

/** Slim black post that curves over the path. Returns the lamp head. */
export function lampPost(m: Mesh, o: V, dx: number, dz: number, c: C3, H = 6.5) {
  const L = local(o, facing(dx, dz));
  const pts = [L(0, -0.6, 0), L(0, H - 1.6, 0)];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * 1.75; pts.push(L(0, H - 1.6 + Math.sin(a) * 1.6, (1 - Math.cos(a)) * 1.5)); }
  paint(m, DARK); m.tube(pts, pts.map((_, i) => 0.08 - i * 0.004), 8);
  const head = pts[pts.length - 1];
  m.tube([head, up(head, -0.12)], [0.08, 0.16], 8);
  paint(m, scale3(c, 14), GLOW); m.tube([up(head, -0.12), up(head, -0.16)], [0.14, 0.01], 8);
  return head;
}

/** Concealed spike light in a bed. */
export function spike(m: Mesh, o: V, c: C3) {
  paint(m, DARK); m.tube([up(o, -0.1), up(o, 0.3)], [0.05, 0.07], 6);
  paint(m, scale3(c, 4), GLOW); m.tube([up(o, 0.3), up(o, 0.32)], [0.06, 0.01], 6);
}

export function infoPylon(m: Mesh, s: Signs, o: V, rot: number) {
  const L = local(o, rot);
  paint(m, [0.03, 0.025, 0.035]); m.box(up(o, -0.4), 0.5, 3.0, 0.3, rot);
  s.face('info', L(-0.17, 0.5, 0.16), L(0.17, 0.5, 0.16), L(0.17, 2.5, 0.16), L(-0.17, 2.5, 0.16), 3);
  s.face('info', L(0.17, 0.5, -0.16), L(-0.17, 0.5, -0.16), L(-0.17, 2.5, -0.16), L(0.17, 2.5, -0.16), 3);
}

export function signpost(m: Mesh, s: Signs, o: V, rot: number) {
  const L = local(o, rot);
  paint(m, [0.02, 0.05, 0.2]);
  for (const x of [-0.5, 0.5]) m.tube([L(x, -0.5, 0), L(x, 3.1, 0)], [0.045, 0.045], 6);
  (['dir0', 'dir1', 'dir2'] as const).forEach((k, i) => {
    const y = 2.75 - i * 0.34;
    m.box(L(0, y, 0), 0.95, 0.3, 0.05, rot);
    s.face(k, L(-0.46, y + 0.01, 0.03), L(0.46, y + 0.01, 0.03), L(0.46, y + 0.29, 0.03), L(-0.46, y + 0.29, 0.03), 2);
    s.face(k, L(0.46, y + 0.01, -0.03), L(-0.46, y + 0.01, -0.03), L(-0.46, y + 0.29, -0.03), L(0.46, y + 0.29, -0.03), 2);
  });
}

export function mapBoard(m: Mesh, s: Signs, o: V, rot: number) {
  const L = local(o, rot);
  paint(m, [0.4, 0.4, 0.4]); m.box(up(o, -0.3), 1.5, 0.5, 0.4, rot);
  paint(m, [0.06, 0.02, 0.07]); m.box(up(o, 0.2), 1.3, 2.0, 0.2, rot);
  paint(m, BLUE); m.box(L(0.7, 0.2, 0), 0.12, 2.0, 0.22, rot);
  s.face('board', L(-0.6, 0.9, 0.11), L(0.6, 0.9, 0.11), L(0.6, 2.1, 0.11), L(-0.6, 2.1, 0.11), 0.6);
}

export function wayPylon(m: Mesh, s: Signs, o: V, rot: number, edge: C3 = DARK) {
  const L = local(o, rot);
  paint(m, edge); m.box(up(o, -0.4), 0.4, 2.2, 0.16, rot);
  s.face('pylon', L(-0.17, 0.5, 0.09), L(0.17, 0.5, 0.09), L(0.17, 1.7, 0.09), L(-0.17, 1.7, 0.09), 1);
}

/** Plum steel arch of the Malay Garden, spanning `w` along local X. */
export function arch(m: Mesh, o: V, rot: number, w = 5, h = 4.6) {
  const L = local(o, rot), pts: V[] = [L(-w / 2, -0.5, 0)];
  for (let i = 0; i <= 14; i++) { const a = Math.PI * (1 - i / 14); pts.push(L((Math.cos(a) * w) / 2, h - w / 2 + (Math.sin(a) * w) / 2, 0)); }
  pts.push(L(w / 2, -0.5, 0));
  paint(m, PLUM); m.tube(pts, pts.map(() => 0.13), 8);
}

/** Kampong shelter: hipped thatch-coloured roof on plum posts. */
export function shelter(m: Mesh, o: V, rot: number, c: C3) {
  const L = local(o, rot), W = 3.2, D = 2.4, e = 2.7;
  paint(m, PLUM);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.tube([L(x * (W - 0.6), -0.5, z * (D - 0.5)), L(x * (W - 0.6), e + 0.3, z * (D - 0.5))], [0.1, 0.1], 6);
  m.box(L(0, e - 0.1, 0), W * 2, 0.16, D * 2, rot);
  const A = L(-W, e, D), B = L(W, e, D), C = L(W, e, -D), E = L(-W, e, -D), r0 = L(-1.4, e + 1.7, 0), r1 = L(1.4, e + 1.7, 0);
  paint(m, [0.75, 0.62, 0.42], scanCode(Scan.Palm));
  const uv: [number, number, number, number] = [0, 0, 5, 2.5];
  m.quad(A, B, r1, r0, uv, 0.8); m.quad(C, E, r0, r1, uv, 0.8); m.quad(B, C, r1, r1, uv, 0.8); m.quad(E, A, r0, r0, uv, 0.8);
  paint(m, [0.12, 0.08, 0.05]); m.box(L(0, 0.4, -1), 3.5, 0.08, 0.5, rot);
  paint(m, scale3(c, 3), GLOW); m.box(L(0, e - 0.16, 0), 1.2, 0.06, 0.3, rot);
}

/** Washroom block: low dark roof over timber slats. Front faces local +Z. */
export function washroom(m: Mesh, s: Signs, o: V, rot: number) {
  const L = local(o, rot);
  paint(m, [0.1, 0.06, 0.04]); m.box(L(0, -0.5, -0.5), 9, 3.4, 4, rot, 0.6);
  paint(m, [0.16, 0.1, 0.06]); for (let i = 0; i < 30; i++) { m.box(L(-4.4 + i * 0.3, 0, 1.52), 0.12, 2.8, 0.06, rot, 0.6); m.box(L(-4.4 + i * 0.3, 0, -2.52), 0.12, 2.8, 0.06, rot, 0.6); }
  for (let i = 0; i < 13; i++) for (const x of [-4.52, 4.52]) m.box(L(x, 0, -2.3 + i * 0.3), 0.06, 2.8, 0.12, rot, 0.6);
  paint(m, [0.2, 0.2, 0.21]); m.box(L(0, 2.9, 0), 11.5, 0.35, 6.5, rot);
  paint(m, [0.45, 0.45, 0.44]); m.box(L(0, 2.86, 0), 11.3, 0.05, 6.3, rot);
  m.box(L(-3, -0.3, 2.2), 0.9, 2.9, 0.5, rot);
  s.face('wc', L(-3.25, 0.8, 2.46), L(-2.75, 0.8, 2.46), L(-2.75, 2.3, 2.46), L(-3.25, 2.3, 2.46), 0.8);
  for (const x of [-5, 0, 5]) { paint(m, DARK); m.tube([L(x, -0.3, 2.8), L(x, 2.9, 2.8)], [0.07, 0.07], 6); }
}

/** White garden wall along local X with an optional round opening. */
export function wall(m: Mesh, o: V, rot: number, len: number, h: number, hole = 0, holeY = 1.6) {
  const L = local(o, rot), T = 0.18, RED: C3 = [0.3, 0.07, 0.06];
  const half = hole ? hole + 0.5 : 0;
  paint(m, WHITE);
  for (const sg of [-1, 1]) {
    const seg = len / 2 - half;
    if (seg > 0.05) m.box(L(sg * (half + seg / 2), -0.8, 0), seg, h + 0.8, T * 2, rot, 0.7);
  }
  if (!hole) { paint(m, [0.08, 0.08, 0.09]); m.box(L(0, h, 0), len + 0.1, 0.14, 0.5, rot); return; }
  const N = 40, top = Math.max(h, holeY + hole + 0.6);
  // Rays from the centre of the opening to the outline of the panel.
  const rim = (i: number) => { const a = (i / N) * 6.2832; return [Math.cos(a), Math.sin(a)]; };
  const outer = (cx: number, cy: number) => {
    const tx = Math.abs(cx) > 1e-4 ? half / Math.abs(cx) : 1e9, ty = cy > 1e-4 ? (top - holeY) / cy : cy < -1e-4 ? (-0.8 - holeY) / cy : 1e9;
    const t = Math.min(tx, ty); return [cx * t, holeY + cy * t];
  };
  for (let i = 0; i < N; i++) {
    const [ax, ay] = rim(i), [bx, by] = rim(i + 1), A = outer(ax, ay), B = outer(bx, by);
    const ia = (z: number, r = hole) => L(ax * r, holeY + ay * r, z), ib = (z: number, r = hole) => L(bx * r, holeY + by * r, z);
    paint(m, WHITE);
    m.quad(ia(T), L(A[0], A[1], T), L(B[0], B[1], T), ib(T));
    m.quad(ib(-T), L(B[0], B[1], -T), L(A[0], A[1], -T), ia(-T));
    paint(m, RED);
    m.quad(ia(T), ib(T), ib(-T), ia(-T));
    m.quad(ia(T + 0.02), ia(T + 0.02, hole + 0.12), ib(T + 0.02, hole + 0.12), ib(T + 0.02));
    m.quad(ib(-T - 0.02), ib(-T - 0.02, hole + 0.12), ia(-T - 0.02, hole + 0.12), ia(-T - 0.02));
  }
  paint(m, [0.08, 0.08, 0.09]); m.box(L(0, top, 0), half * 2 + 0.1, 0.14, 0.5, rot);
  for (const sg of [-1, 1]) { const seg = len / 2 - half; if (seg > 0.05) m.box(L(sg * (half + seg / 2), h, 0), seg, 0.14, 0.5, rot); }
}

/** Moon gate of the Chinese Garden: a round opening under an arched crown, with red trim and small round windows. */
export function moonGate(m: Mesh, o: V, rot: number, wing = 3) {
  const L = local(o, rot), T = 0.2, RED: C3 = [0.16, 0.03, 0.035], R0 = 2.3, Y0 = 1.9, R1 = 3.1, H = 2.7, half = 4.6, end = half + wing;
  // Crown concentric with the opening, easing down into the wall tops.
  const crown = (x: number) => {
    const c = Y0 + Math.sqrt(Math.max(0, R1 * R1 - x * x)) - (Math.abs(x) > R1 ? 9 : 0), k = 0.9;
    const h = Math.max(k - Math.abs(c - H), 0) / k;
    return Math.max(c, H) + h * h * k * 0.25;
  };
  const foot = Math.sqrt(R0 * R0 - Y0 * Y0), xs: number[] = [];
  for (let x = -end; x < -R0 - 0.01; x += 0.3) xs.push(x);
  for (let i = 0; i <= 40; i++) xs.push(-R0 * Math.cos((i / 40) * Math.PI));
  for (let x = R0 + 0.3; x < end; x += 0.3) xs.push(x);
  xs.push(end);
  const hi = (x: number) => (Math.abs(x) < R0 ? Y0 + Math.sqrt(R0 * R0 - x * x) : Y0), lo = (x: number) => (Math.abs(x) < R0 ? Y0 - Math.sqrt(R0 * R0 - x * x) : Y0);
  const slab = (x0: number, x1: number, b0: number, b1: number, t0: number, t1: number) => {
    m.quad(L(x0, b0, T), L(x1, b1, T), L(x1, t1, T), L(x0, t0, T));
    m.quad(L(x1, b1, -T), L(x0, b0, -T), L(x0, t0, -T), L(x1, t1, -T));
  };
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], ca = crown(a), cb = crown(b);
    paint(m, WHITE);
    slab(a, b, hi(a), hi(b), ca, cb);
    if (Math.max(lo(a), lo(b)) > 0) slab(a, b, -0.8, -0.8, Math.max(lo(a), -0.7), Math.max(lo(b), -0.7));
    paint(m, RED);
    m.quad(L(a, ca, T), L(b, cb, T), L(b, cb, -T), L(a, ca, -T));
    for (const z of [T + 0.02, -T - 0.02]) { const [p, q, cp, cq] = z > 0 ? [a, b, ca, cb] : [b, a, cb, ca]; m.quad(L(p, cp - 0.08, z), L(q, cq - 0.08, z), L(q, cq + 0.02, z), L(p, cp + 0.02, z)); }
  }
  paint(m, RED);
  const a0 = -Math.asin(Y0 / R0), N = 48;
  const ring = (i: number, r: number, z: number) => { const a = a0 + ((Math.PI - 2 * a0) * i) / N; return L(Math.cos(a) * r, Y0 + Math.sin(a) * r, z); };
  for (let i = 0; i < N; i++) {
    m.quad(ring(i, R0, T), ring(i + 1, R0, T), ring(i + 1, R0, -T), ring(i, R0, -T));
    m.quad(ring(i, R0, T + 0.02), ring(i, R0 + 0.12, T + 0.02), ring(i + 1, R0 + 0.12, T + 0.02), ring(i + 1, R0, T + 0.02));
    m.quad(ring(i + 1, R0, -T - 0.02), ring(i + 1, R0 + 0.12, -T - 0.02), ring(i, R0 + 0.12, -T - 0.02), ring(i, R0, -T - 0.02));
  }
  for (const sg of [-1, 1]) {
    paint(m, WHITE); m.box(L(sg * (end - 0.05), -0.8, 0), 0.1, H + 0.8, T * 2, rot);
    m.box(L(sg * (foot + 0.3), -0.8, 0), 0.6, 0.8, T * 2, rot);
    // Round window, drawn dark behind a red ring.
    for (const z of [T + 0.01, -T - 0.01]) for (let i = 0; i < 20; i++) {
      const q = (k: number, r: number, dz = 0) => L(sg * 3.3 + Math.cos((k / 20) * 6.2832) * r, 1.0 + Math.sin((k / 20) * 6.2832) * r, z + Math.sign(z) * dz);
      const [i0, i1] = z > 0 ? [i, i + 1] : [i + 1, i];
      paint(m, [0.02, 0.03, 0.015]); m.quad(q(i0, 0), q(i0, 0.5), q(i1, 0.5), q(i1, 0.001));
      paint(m, RED); m.quad(q(i0, 0.48, 0.03), q(i0, 0.6, 0.03), q(i1, 0.6, 0.03), q(i1, 0.48, 0.03));
    }
  }
}

/** Shallow pond with a stone rim. */
export function pond(m: Mesh, o: V, rot: number, w: number, d: number) {
  const L = local(o, rot);
  paint(m, [0.03, 0.04, 0.025], WATER); m.quad(L(-w / 2, 0.2, d / 2), L(w / 2, 0.2, d / 2), L(w / 2, 0.2, -d / 2), L(-w / 2, 0.2, -d / 2));
  paint(m, [0.6, 0.6, 0.6], scanCode(Scan.Paving));
  for (const sg of [-1, 1]) { m.box(L(0, -0.6, (sg * d) / 2), w + 0.3, 0.85, 0.3, rot); m.box(L((sg * w) / 2, -0.6, 0), 0.3, 0.85, d, rot); }
}

/** Low kerb following a polyline. */
export function kerb(m: Mesh, pts: V[], h = 0.1, tint: C3 = [0.9, 0.9, 0.9]) {
  paint(m, tint, scanCode(Scan.Paving));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), len = Math.hypot(d.x, d.z);
    if (len < 0.01) continue;
    const s = v3(-d.z / len, 0, d.x / len).multiplyScalar(0.09), A = (p: V, k: number, y: number) => p.clone().addScaledVector(s, k).addScaledVector(UP, y);
    const uv: [number, number, number, number] = [0, 0, len / 2, 0.3];
    m.quad(A(a, 1, -0.5), A(b, 1, -0.5), A(b, 1, h), A(a, 1, h), uv, 0.6);
    m.quad(A(b, -1, -0.5), A(a, -1, -0.5), A(a, -1, h), A(b, -1, h), uv, 0.6);
    m.quad(A(a, 1, h), A(b, 1, h), A(b, -1, h), A(a, -1, h), uv);
  }
}
