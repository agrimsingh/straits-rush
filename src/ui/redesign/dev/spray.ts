/** Wake and spray for water cut-outs and plates, anchored to each kart's skis. */
import * as THREE from 'three';

export interface Ski { x: number; z0: number; z1: number; w: number; side: number; rear: boolean }

/**
 * Footprints of the four skis in the frame given by `toLocal`, found from the lowest geometry near
 * each wheel. Body roll can hide one side in the bodywork, so each axle mirrors its cleaner side.
 */
export function findSkis(root: THREE.Object3D, skip: THREE.Object3D | undefined, toLocal: THREE.Matrix4, wheels: readonly (readonly number[])[]) {
  const pts: THREE.Vector3[][] = [[], [], [], []], v = new THREE.Vector3(), m = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o === skip) return;
    const mesh = o as THREE.Mesh, pos = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
    if (pos) {
      m.multiplyMatrices(toLocal, mesh.matrixWorld);
      const stride = Math.max(1, Math.floor(pos.count / 40000));
      for (let i = 0; i < pos.count; i += stride) {
        mesh.getVertexPosition(i, v); v.applyMatrix4(m);
        if (v.y > 0.3) continue;
        const q = (v.z > 0 ? 2 : 0) + (v.x > 0 ? 1 : 0), w = wheels[q];
        if (Math.abs(v.x - w[0]) < 0.25 && Math.abs(v.z - w[2]) < 0.4) pts[q].push(v.clone());
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  const lows = pts.map((q) => q.reduce((a, p) => Math.min(a, p.y), Infinity));
  const low = Math.min(...lows);
  const skis: Ski[] = [];
  for (const a of [0, 2]) {
    const q = lows[a] <= lows[a + 1] ? a : a + 1, w = wheels[q];
    const foot = pts[q].filter((p) => p.y < lows[q] + 0.04);
    const b = foot.length >= 4 ? new THREE.Box3().setFromPoints(foot) : new THREE.Box3(new THREE.Vector3(w[0] - 0.09, 0, w[2] - 0.14), new THREE.Vector3(w[0] + 0.09, 0, w[2] + 0.14));
    const x = Math.abs(b.min.x + b.max.x) / 2, half = THREE.MathUtils.clamp((b.max.x - b.min.x) / 2, 0.06, 0.14);
    const z = THREE.MathUtils.clamp((b.min.z + b.max.z) / 2, w[2] - 0.08, w[2] + 0.08), l = THREE.MathUtils.clamp((b.max.z - b.min.z) / 2 + 0.08, 0.2, 0.26);
    for (const side of [-1, 1]) skis.push({ x: side * x, z0: z - l, z1: z + l, w: Math.min(half, 0.1), side, rear: a === 2 });
  }
  return { skis, low: Number.isFinite(low) ? low : 0 };
}

const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** Foam on the water, in kart space. `lean` bends the trails sideways, in metres per metre. */
export function wake(skis: Ski[], lean: number) {
  const N = 1024, size = 6, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, k = N / size, r = rng(11);
  g.translate(N / 2, N / 2); g.scale(k, k);
  // Contact shade right under each ski.
  g.filter = `blur(${0.06 * k}px)`; g.fillStyle = 'rgba(8,18,24,.45)';
  for (const s of skis) { g.beginPath(); g.ellipse(s.x, (s.z0 + s.z1) / 2, s.w + 0.06, (s.z1 - s.z0) / 2 + 0.06, 0, 0, 7); g.fill(); }
  g.filter = 'none';
  const fleck = (x: number, z: number, dx: number, len: number, w: number, a: number) => {
    g.fillStyle = `rgba(244,248,250,${a})`;
    g.beginPath(); g.ellipse(x, z, w, len, -Math.atan(dx + lean), 0, 7); g.fill();
  };
  for (const s of skis) {
    const reach = s.rear ? 1.3 : 0.9, len = s.z1 - s.z0;
    // Collar of foam hugging the ski.
    for (let i = 0; i < 120; i++) {
      const e = i % 2 ? 1 : -1, t = r();
      fleck(s.x + e * (s.w + r() * 0.04), s.z0 - 0.12 + t * (len + 0.12), e * 0.1, 0.03 + r() * 0.05, 0.012 + r() * 0.02, 0.3 + r() * 0.45);
    }
    // Churned trail behind it.
    for (let i = 0; i < 260; i++) {
      const t = r() ** 1.5, d = t * reach, spread = s.w * (0.7 + t * 1.5);
      fleck(s.x + lean * d + (r() + r() - 1) * spread, s.z1 - 0.05 + d, (r() - 0.5) * 0.2, 0.02 + r() * 0.06, 0.01 + r() * 0.025, (1 - t) * (0.2 + r() * 0.5));
    }
    // Outer arm of the V.
    for (let i = 0; i < 140; i++) {
      const t = r() ** 1.2, d = t * reach, open = 0.38;
      fleck(s.x + s.side * (s.w + d * open) + lean * d + (r() - 0.5) * (0.03 + t * 0.14), s.z0 + 0.08 + d, s.side * open, 0.02 + r() * 0.05, 0.01 + r() * 0.02, (1 - t) * (0.2 + r() * 0.45));
    }
  }
  const o = document.createElement('canvas'); o.width = o.height = N;
  const og = o.getContext('2d')!; og.filter = 'blur(3px)'; og.drawImage(c, 0, 0);
  const tex = new THREE.CanvasTexture(o); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = 2;
  return mesh;
}

let soft: THREE.Texture | undefined;
function dot() {
  if (soft) return soft;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, '#fff'); f.addColorStop(0.3, '#fff'); f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  return (soft = new THREE.CanvasTexture(c));
}

/** Droplets and mist thrown off the skis, as camera-facing quads in kart space. `cam` is in the same space. */
export function spray(skis: Ski[], lean: number, cam: THREE.Vector3) {
  const r = rng(29), P: number[] = [], U: number[] = [], A: number[] = [], I: number[] = [];
  const p = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3();
  const quad = (x: number, y: number, z: number, vx: number, vy: number, vz: number, len: number, w: number, a: number) => {
    p.set(x, y, z); n.subVectors(cam, p).normalize();
    d.set(vx, vy, vz); d.addScaledVector(n, -d.dot(n));
    if (d.lengthSq() < 1e-6) d.set(0, 1, 0);
    d.normalize(); s.crossVectors(d, n).multiplyScalar(w); d.multiplyScalar(len);
    const o = P.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x + d.x * i + s.x * j, y + d.y * i + s.y * j, z + d.z * i + s.z * j); U.push(i * 0.5 + 0.5, j * 0.5 + 0.5); A.push(1, 1, 1, a); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const throwOff = (x: number, z: number, vx: number, vy: number, vz: number, mist: boolean, gain: number) => {
    const T = (2 * vy) / 9.8, u = r() ** 1.3, t = T * u, w = mist ? 0.025 + r() * 0.04 : 0.005 + r() * 0.01;
    quad(x + (vx + lean * vz) * t, Math.max(0.01, vy * t - 4.9 * t * t), z + vz * t, vx, vy - 9.8 * t, vz,
      mist ? w * 1.6 : w * (1.2 + r() * 1.4), w, (mist ? 0.08 : 0.3 + r() * 0.45) * gain * (1 - 0.6 * u));
  };
  for (const k of skis) {
    const len = k.z1 - k.z0, power = k.rear ? 1 : 0.85;
    for (let i = 0; i < 650; i++) {
      const e = r() < 0.85 ? k.side : -k.side, f = (e === k.side ? 1 : 0.5) * power;
      throwOff(k.x + e * k.w, k.z0 + len * (0.05 + 0.95 * r()), e * (0.7 + r() * 1.5) * f, (0.8 + r() * 1.5) * f, 1.2 + r() * 2, i % 6 === 0, 1);
    }
    // Bow wave curling off the tip.
    for (let i = 0; i < 120; i++) {
      const e = i % 2 ? 1 : -1;
      throwOff(k.x + e * k.w * 0.6, k.z0 - 0.1 + r() * 0.15, e * (0.4 + r() * 0.8), 0.5 + r() * 0.8, 0.6 + r() * 1.2, i % 5 === 0, 1);
    }
    // Dense sheet where the ski cuts the water.
    for (let i = 0; i < 160; i++) {
      const e = i % 3 ? k.side : -k.side, u = r(), h = r() ** 1.5 * 0.12 * (0.4 + u);
      quad(k.x + e * (k.w + h), 0.012 + h, k.z0 - 0.1 + u * (len + 0.1), e * 0.5, 0.4, 1, 0.03 + r() * 0.05, 0.012 + r() * 0.02, 0.2 + r() * 0.35);
    }
    if (k.rear) for (let i = 0; i < 260; i++) throwOff(k.x + (r() - 0.5) * k.w * 1.6, k.z1 - 0.04, (r() - 0.5) * 1.0, 1.0 + r() * 1.3, 1.8 + r() * 1.6, i % 6 === 0, 0.9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(A, 4));
  geo.setIndex(I);
  const mat = new THREE.MeshBasicMaterial({ map: dot(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; mesh.frustumCulled = false;
  return mesh;
}

export function dropFx(o: THREE.Object3D) {
  o.traverse((c: any) => { c.geometry?.dispose(); if (c.material?.map !== soft) c.material?.map?.dispose(); c.material?.dispose(); });
  o.removeFromParent();
}
