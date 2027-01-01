import * as THREE from 'three';
import type { BuildingIndex } from '../../../buildings/api';

const TOWERS = ['w97585681', 'w97585687', 'w97585679', 'w97585684', 'w97585685', 'w97585682', 'w97585683'];

/** The Pinnacle@Duxton towers are mapped only as caps, which leaves their skybridges floating. Fill in the shafts. */
export function pinnacle(b: BuildingIndex, root: THREE.Group): (() => void) | null {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [];
  for (const id of TOWERS) {
    const info = b.getBuilding(id); if (!info) continue;
    const cap = info.parts.reduce((a, c) => (c.maxY > a.maxY ? c : a), info.parts[0]); if (!cap) continue;
    if (info.parts.some((p) => p.maxY - p.minY > 60)) continue;
    const fp = cap.footprint, y0 = info.groundY, y1 = cap.minY + 0.5;
    let area = 0; fp.forEach((p, i) => { const q = fp[(i + 1) % fp.length]; area += p[0] * q[1] - q[0] * p[1]; });
    let u = 0;
    fp.forEach((p, i) => {
      let q = fp[(i + 1) % fp.length], a = p; if (area > 0) [a, q] = [q, p];
      const dx = q[0] - a[0], dz = q[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.1) return;
      const n = [-dz / l, 0, dx / l];
      const V = [[a[0], y0, a[1], u, 0], [q[0], y0, q[1], u + l, 0], [q[0], y1, q[1], u + l, y1 - y0], [a[0], y1, a[1], u, y1 - y0]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(V[k][0], V[k][1], V[k][2]); uv.push(V[k][3], V[k][4]); nor.push(...n); }
      u += l;
    });
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.MeshStandardMaterial({ color: 0x9a9c9c, roughness: 0.8 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTw = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTw;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec2 c = vTw / vec2(3.6, 3.0), i = floor(c), f = fract(c); float h = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453);
  float w = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.8);
  float fin = step(0.5, fract(vTw.x / 7.2)); diffuseColor.rgb *= mix(1.0, 0.4, w) * (0.8 + 0.25 * fin);
  #ifdef SR_LIT
  totalEmissiveRadiance = vec3(1.0, 0.75, 0.5) * w * step(0.62, h) * srNight * 0.2;
  #endif
}`);
  };
  m.customProgramCacheKey = () => 'dress-towers';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'dress-towers'; root.add(mesh);
  return () => m.dispose();
}
