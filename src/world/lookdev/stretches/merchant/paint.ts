import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import { BAKE_GLSL, type Baked, type Run } from './layout';
import { COMMON, LIFT, PAINT_GLSL, lightFor } from './road';

const PAD = 0.12;

/** Painted lines as ribbons in world space, so their edges stay straight and crisp at any distance. */
export function paintGeometry(run: Run): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], line: number[] = [], ext: number[] = [], idx: number[] = [];
  for (const l of run.survey.lines) {
    // A negative width marks a closed outline.
    const col = l[0]!, hw = Math.abs(l[1]!) / 2, loop = l[1]! < 0;
    const P: { x: number; y: number; z: number; d: number; s: number }[] = [];
    const put = (d: number, s: number) => { const w = run.p(s, d, LIFT + 0.003); P.push({ x: w[0], y: w[1], z: w[2], d, s }); };
    for (let i = 2; i + 3 < l.length; i += 2) {
      const d0 = l[i]!, s0 = l[i + 1]!, d1 = l[i + 2]!, s1 = l[i + 3]!;
      const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 1.5));
      for (let k = i === 2 ? 0 : 1; k <= n; k++) put(d0 + ((d1 - d0) * k) / n, s0 + ((s1 - s0) * k) / n);
    }
    const Q = P.filter((p, i) => i === 0 || Math.hypot(p.x - P[i - 1]!.x, p.z - P[i - 1]!.z) > 0.01);
    if (Q.length < 2 || Q.every((p) => p.s < run.s0 || p.s > run.s1)) continue;
    const acc = [0];
    for (let i = 1; i < Q.length; i++) acc.push(acc[i - 1]! + Math.hypot(Q[i]!.x - Q[i - 1]!.x, Q[i]!.z - Q[i - 1]!.z));
    const L = acc[acc.length - 1]!;
    const dir = (i: number) => { const a = Q[i]!, b = Q[i + 1]!, m = acc[i + 1]! - acc[i]!; return [(b.x - a.x) / m, (b.z - a.z) / m] as const; };
    const base = pos.length / 3, W = hw + PAD;
    Q.forEach((p, i) => {
      const A = dir(Math.max(0, i - 1)), B = dir(Math.min(Q.length - 2, i));
      let tx = A[0] + B[0], tz = A[1] + B[1]; const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
      const mitre = 1 / Math.max(0.5, tx * A[0] + tz * A[1]);
      const end = loop ? 0 : i === 0 ? -PAD : i === Q.length - 1 ? PAD : 0;
      const n = run.at(p.s).n;
      for (const sd of [-1, 1]) {
        pos.push(p.x + tx * end - tz * W * sd * mitre, p.y, p.z + tz * end + tx * W * sd * mitre);
        nrm.push(...n); uv.push(p.d, p.s - run.s0);
        line.push(sd * W, acc[i]! + end + (loop ? 1 : 0), hw, loop ? L + 2 : L); const q = run.at(p.s); ext.push(col, Math.min(q.l - p.d, q.r + p.d));
      }
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(line, 4));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(ext, 2));
  g.setIndex(idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function paintMaterial(wear: Baked, len: number, rich: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.name = 'merchant-paint';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: `merchant-paint-${rich ? 1 : 0}`,
    uniforms: { ...pbrUniforms, stWear: { value: wear.tex }, stWearL: { value: wear.layout }, stWearS: { value: wear.span }, stLen: { value: len } },
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLine; attribute vec2 aCol; varying vec2 vSt; varying vec4 vLine; varying vec2 vCol;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = uv; vLine = aLine; vCol = aCol;');
      s.fragmentShader = lightFor(s.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}${BAKE_GLSL}${PAINT_GLSL}\nvarying vec2 vSt; varying vec4 vLine; varying vec2 vCol; uniform float stLen;`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
{
  vec2 p = vSt, gx = dFdx(p), gy = dFdy(p);
  vec2 aa = fwidth(vLine.xy) * 0.5 + 0.002;
  float k = stBand(vLine.x, vLine.z, aa.x) * stBand(vLine.y - vLine.w * 0.5, vLine.w * 0.5, aa.y);
  if (k < 0.01 || p.y < 0.0 || p.y > stLen || vCol.y < 0.0) discard;
  vec3 w = vec3(step(vCol.x, 0.5), step(0.5, vCol.x) * step(vCol.x, 1.5), step(1.5, vCol.x));
  vec4 c = stInk(w, p, gx, gy, stWearAt(p, gx, gy).b);
  diffuseColor = vec4(c.rgb, c.a * k);
  roughnessFactor = 0.78;
}`), rich);
    },
  });
  return m;
}
