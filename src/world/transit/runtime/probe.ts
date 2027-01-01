/** Reflection probes captured once per level, GGX-prefiltered and box-projected in the station frame. */
import * as THREE from 'three';
import { setSecondaryPass } from '../../../render/lighting/shared';
import type { Shared } from '../kit/material';
import type { V3 } from '../kit/mesh';
import type { Frame } from '../walk';

export interface ProbeSite { at: V3; /** Half extents of the projection box around `at`, in station axes: x, down, up, z. */ box: [number, number, number, number] }

export class Probes {
  private rts: THREE.WebGLCubeRenderTarget[] = [];
  private cc = new THREE.Color();
  private src: THREE.WebGLCubeRenderTarget | null = null;
  private filter: THREE.PMREMGenerator | null = null;
  constructor(private sh: Shared, private f: Frame, private sites: ProbeSite[]) {}

  get pending() { return this.rts.length < this.sites.length; }

  /** Capture the next site. `show` makes the content around that site visible. */
  capture(r: THREE.WebGLRenderer, scene: THREE.Object3D, show: (at: V3) => void) {
    const s = this.sites[this.rts.length]; if (!s) return;
    const rt = (this.src ??= new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }));
    this.filter ??= new THREE.PMREMGenerator(r);
    const cam = new THREE.CubeCamera(0.2, 200, rt);
    const p = this.f.w(...s.at); cam.position.set(p.x, p.y, p.z); cam.updateMatrixWorld(true);
    show(s.at);
    const sm = r.shadowMap, sa = sm.autoUpdate, ac = r.autoClear, ca = r.getClearAlpha(), prev = r.getRenderTarget();
    r.getClearColor(this.cc);
    const mv = this.sh.uMirror.value as THREE.Vector4; mv.z = 0.75;
    this.off(); sm.autoUpdate = false; r.autoClear = true; r.setClearColor(0x303030, 1); setSecondaryPass(true);
    cam.update(r, scene as THREE.Scene);
    mv.z = 0;
    setSecondaryPass(false); r.setClearColor(this.cc, ca); r.autoClear = ac; sm.autoUpdate = sa;
    this.rts.push(this.filter.fromCubemap(rt.texture));
    r.setRenderTarget(prev);
    if (!this.pending) this.release();
  }

  /** Use the probe nearest a station-local point, strongly preferring the same level. */
  use(x: number, y: number, z: number) {
    let k = -1, best = 1e9;
    this.rts.forEach((_, i) => { const a = this.sites[i].at, d = Math.abs(a[1] - y) * 100 + Math.hypot(a[0] - x, a[2] - z); if (d < best) { best = d; k = i; } });
    if (k < 0) { this.off(); return; }
    const s = this.sites[k], p = this.f.w(...s.at);
    this.sh.uProbe.value = this.rts[k].texture;
    this.sh.uProbeAt.value.set(p.x, p.y, p.z, 1);
    this.sh.uProbeBox.value.set(...s.box);
  }
  off() { this.sh.uProbeAt.value.w = 0; }
  private release() { this.src?.dispose(); this.filter?.dispose(); this.src = null; this.filter = null; }
  dispose() { this.off(); this.release(); for (const t of this.rts) t.dispose(); this.rts = []; }
}
