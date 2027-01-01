import * as THREE from 'three';
import type { MaterialService } from '../core/world-types';
import type { TrackRuntime } from '../sim/trackTypes';

export function ribbon(t: TrackRuntime, route?: string, s0 = 0, s1 = t.length, step = 4): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const n = Math.ceil((s1 - s0) / step);
  for (let i = 0; i <= n; i++) {
    const s = Math.min(s1, s0 + i * step), m = t.sampleAt(s, route);
    for (const sg of [-1, 1]) { const p = t.pointAt(s, sg * m.halfWidth, route); pos.push(p.x, p.y, p.z); }
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const routes = (t: TrackRuntime) => [ribbon(t), ...(t.def.shortcuts ?? []).map((s) => ribbon(t, s.id, s.sStart, s.sEnd))];

export function greyboxRoad(t: TrackRuntime, mats: MaterialService): THREE.Group {
  const g = new THREE.Group();
  for (const r of routes(t)) { const m = new THREE.Mesh(r, mats.get('asphalt', { side: THREE.DoubleSide })); m.receiveShadow = true; g.add(m); }
  for (const [list, color] of [[t.def.boostPads, 0xff8800], [t.def.ramps, 0x2266ff]] as const) for (const z of list ?? []) {
    const { sStart, sEnd, lateralMin = -4, lateralMax = 4 } = z.shape;
    if (sStart === undefined || sEnd === undefined) continue;
    const m = t.sampleAt((sStart + sEnd) / 2), p = t.pointAt(m.s, (lateralMin + lateralMax) / 2);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(lateralMax - lateralMin, sEnd - sStart).rotateX(-Math.PI / 2), mats.get('paint', { color, emissive: color, emissiveIntensity: 0.5 }));
    mesh.position.set(p.x, p.y + 0.05, p.z); mesh.rotation.y = m.heading; g.add(mesh);
  }
  return g;
}
export function collisionView(t: TrackRuntime): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true, depthTest: false, transparent: true, opacity: 0.4 });
  for (const r of routes(t)) { const m = new THREE.Mesh(r, mat); m.renderOrder = 999; g.add(m); }
  for (const l of t.racingLines) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.points.map((p) => new THREE.Vector3(p.x, p.y + 0.5, p.z))), new THREE.LineBasicMaterial({ color: 0xff00ff, depthTest: false }));
    line.renderOrder = 1000; g.add(line);
  }
  return g;
}
