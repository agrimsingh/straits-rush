/** ?trafficDebug=1 shows lanes, signal states, and stand-in bodies when no fleet is present. */
import * as THREE from 'three';
import { CLASSES } from '../sim/classes';
import type { FleetRenderer } from '../sim/shared';
import type { Link, Net } from './net';
import { at, sample } from './path';

const COL: Record<string, number> = { car: 0xbfc4c8, taxi: 0x1f6fb5, bus: 0x3aa335, van: 0xe8e8e8, rider: 0xd23b8c, police: 0x203060, ambulance: 0xffe0e0 };

export function debugFleet(root: THREE.Group): FleetRenderer {
  const N = 800;
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }), N);
  const lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  for (const m of [body, lamp]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color()); root.add(m); }
  body.castShadow = true;
  const o = new THREE.Object3D(); o.rotation.order = 'YXZ'; const c = new THREE.Color();
  return {
    draw(views, n) {
      n = Math.min(n, N);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const v = views[i], C = CLASSES[v.cls], f = Math.max(0.01, v.fade);
        o.position.set(v.x, v.y + 0.1, v.z); o.rotation.set(v.pitch, v.heading, 0); o.scale.set(C.width * f, C.height * f, C.length * f); o.updateMatrix();
        body.setMatrixAt(i, o.matrix); body.setColorAt(i, c.setHex(COL[C.kind] ?? 0x888888));
        if (v.brake > 0.5) {
          o.position.set(v.x + Math.sin(v.heading) * (C.length / 2), v.y + 0.8, v.z + Math.cos(v.heading) * (C.length / 2)); o.scale.set(C.width, 0.2, 0.1); o.updateMatrix();
          lamp.setMatrixAt(k, o.matrix); lamp.setColorAt(k++, c.setRGB(3, 0, 0));
        }
      }
      body.count = n; lamp.count = k;
      for (const m of [body, lamp]) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    },
    dispose() { root.remove(body, lamp); for (const m of [body, lamp]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } },
  };
}

export class DebugLanes {
  private mesh: THREE.Mesh | null = null;
  private sig: THREE.InstancedMesh;
  private heads: Link[] = [];
  private cx = 1e9; private cz = 1e9;
  constructor(private net: Net, private root: THREE.Group) {
    this.sig = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), new THREE.MeshBasicMaterial(), 600);
    this.sig.frustumCulled = false; this.sig.setColorAt(0, new THREE.Color()); root.add(this.sig);
  }
  update(x: number, z: number, t: number) {
    if (Math.hypot(x - this.cx, z - this.cz) > 100) this.build(x, z);
    const c = new THREE.Color();
    this.heads.forEach((l, i) => { const s = this.net.src.signals[l.mv!.j.sig].state(l.group, t); this.sig.setColorAt(i, s === 2 ? c.setRGB(0, 3, 0.3) : s === 1 ? c.setRGB(3, 1.2, 0) : c.setRGB(3, 0, 0)); });
    this.sig.instanceColor!.needsUpdate = true;
  }
  private build(x: number, z: number) {
    this.cx = x; this.cz = z;
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); }
    const P: number[] = [];
    const strip = (l: Link, w: number) => {
      const p = l.path.p;
      for (let i = 0; i + 5 < p.length; i += 3) {
        const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], d = Math.hypot(dx, dz) || 1, nx = (dz / d) * w, nz = (-dx / d) * w;
        const a = [p[i] + nx, p[i + 1] + 0.06, p[i + 2] + nz], b = [p[i] - nx, p[i + 1] + 0.06, p[i + 2] - nz], c = [p[i + 3] + nx, p[i + 4] + 0.06, p[i + 5] + nz], e = [p[i + 3] - nx, p[i + 4] + 0.06, p[i + 5] - nz];
        P.push(...a, ...b, ...c, ...b, ...e, ...c);
      }
    };
    this.heads = [];
    const m = new THREE.Matrix4(), q = sample();
    for (const s of this.net.segsNear(x, z, 600)) for (const l of s.lanes.filter(() => Math.hypot(s.a.x - x, s.a.z - z) < 480)) {
      strip(l, 1.75);
      for (const n of l.next) strip(n, 1.7);
      const n = l.next[0];
      if (n && n.group >= 0 && this.heads.length < 600) {
        at(l.path, l.stop, q);
        this.sig.setMatrixAt(this.heads.length, m.makeTranslation(q.x + q.dz * 1.2, q.y + 3, q.z - q.dx * 1.2));
        this.heads.push(n);
      }
    }
    this.sig.count = this.heads.length; this.sig.instanceMatrix.needsUpdate = true;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2c2d30, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.receiveShadow = true; this.root.add(this.mesh);
  }
}
