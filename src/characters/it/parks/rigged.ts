/**
 * Everyone in parks drawn with the batch and daylight shading of the fitted pedestrians. Sharing their shader
 * programs matters: some GPUs stall for milliseconds once a frame draws more than about 90 programs.
 */
import { freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { env } from '../../../render/lighting/shared';
import { loadAtlas } from '../../trial/r2/textures';
import { sample, type Baked } from '../pedfit/acts';
import { Batch, LOOK, LOOK2 } from '../pedfit/batch';
import { decode, type Manifest } from '../pedfit/format';
import { tailor } from '../pedfit/posture';
import type { Contact } from '../pedfit/contact';
import { BONE0 } from '../pedfit/shader';
import type { Decoded } from '../promenade/data';
import { ACT, type Manifest as GroundManifest } from './data';
import { GROUND_BONES, groundGeometry, groundPose } from './ground';

/** The daylight look of the fitted pedestrians, used when they have not set one. */
export function sharedLook() {
  if (LOOK.value.x === 1 && LOOK.value.y === 0.92) { LOOK.value.set(1.05, 1.1, 0.8, 1.0); LOOK2.value.set(1.0, 1.0, 1.4, 1.2); }
}

export async function loadRigged(r: THREE.WebGLRenderer, M: Manifest, bin: ArrayBuffer, alb: ArrayBuffer, msk: ArrayBuffer) {
  const [G, A, K] = await Promise.all([decode(M, bin), loadAtlas(r, alb, true, false, 1, false, true), loadAtlas(r, msk, false, false, 1, false, true)]);
  tailor(M, G);
  return { M, G, A, K };
}

const REACH = [10, 22], MOST = [10, 24];

export class Rigged {
  readonly batch: Batch;
  private pose = new Float32Array(22 * 8);
  private tuck = [0, 0];
  private per = [0, 0, 0];
  private casts = 0;
  shadows = true;

  constructor(R: Awaited<ReturnType<typeof loadRigged>>, root: THREE.Object3D, cascades: boolean, private kq: number, private feet: Contact) {
    sharedLook();
    this.batch = new Batch(R.M, R.G, R.A.tex, R.K.tex, Math.ceil(80 * kq), Math.ceil(120000 * kq), cascades);
    freeMesh(R.G, 'parks'); this.batch.settle();
    this.batch.mesh.name = 'parks-rigged'; this.batch.caster.name = 'parks-rigged-shadow';
    root.add(this.batch.mesh, this.batch.caster);
  }

  begin(x: number, y: number, z: number) { this.batch.begin(x, y, z); this.per.fill(0); this.casts = 0; }

  /** Draws person `i` facing `face`. Returns the triangles spent. */
  put(i: number, b: Baked, time: number, x: number, y: number, z: number, face: number, scale: number, fade: number, gain: number, d: number, who: object) {
    const B = this.batch;
    let l = 0;
    while (l < 2 && (d > REACH[l]! || this.per[l]! >= MOST[l]! * this.kq)) l++;
    const piece = B.bodies[i]![l]!;
    if (!B.fits(piece)) return 0;
    this.per[l]!++;
    sample(b, time, this.pose, this.tuck);
    const o = B.open(this.pose, this.tuck[0]!, this.tuck[1]!, who), D = B.inst, yaw = face + Math.PI;
    D.fill(0, o, o + 32);
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = yaw;
    D[o + 4] = scale; D[o + 5] = fade; D[o + 7] = gain; D[o + 20] = 1;
    B.add(piece);
    if (this.shadows && env.night < 0.5 && d < 26 && fade > 0.5 && this.casts < 40) { this.casts++; B.cast(B.bodies[i]![2]!); }
    if (d < 20) this.feet.add(this.pose, x, y, z, yaw, scale, fade * 0.9, true, 0);
    return piece.index.length / 3;
  }

  end() { return this.batch.end(); }
  dispose() { this.batch.dispose(); }
}

/** People resting on the grass and their things. */
export class Resting {
  readonly batch: Batch;
  private pose = new Float32Array(GROUND_BONES * 8);

  constructor(private M: GroundManifest, D: Decoded, tex: THREE.Texture, root: THREE.Object3D, cascades: boolean, cap: number, tris: number) {
    const S = groundGeometry(M, D);
    this.batch = new Batch(S.M, S.G, tex, tex, cap, tris, cascades);
    freeMesh(S.G, 'parks'); freeMesh(D, 'parks'); this.batch.settle();
    this.batch.mesh.name = 'parks-resting'; this.batch.caster.name = 'parks-resting-shadow';
    root.add(this.batch.mesh, this.batch.caster);
  }

  begin(x: number, y: number, z: number) { this.batch.begin(x, y, z); }

  /** Draws level `l` of body `k`, and its shadow when `cast`. Returns the triangles spent. */
  put(k: number, l: number, cast: boolean, time: number, seed: number, amp: number, turn: number, x: number, y: number, z: number, face: number, scale: number, fade: number, gain: number, sx: number, sz: number, shade: number, who: object) {
    const B = this.batch, body = this.M.bodies[k]!, piece = B.bodies[k]![l]!;
    if (!B.fits(piece)) return 0;
    groundPose(body, time, seed, amp, turn, this.pose);
    const o = B.open(null, 0, 0, who), D = B.inst, prop = body.act === ACT.prop;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = face;
    D[o + 4] = scale; D[o + 5] = fade; D[o + 6] = 0; D[o + 7] = gain;
    D[o + 8] = sx; D[o + 9] = sz; D[o + 10] = shade; D[o + 11] = prop ? 1 : 0;
    for (let b = 0; b < (prop ? 1 : GROUND_BONES); b++) {
      const i = b * 8, d = o + (BONE0 + b * 2) * 4;
      for (let j = 0; j < 7; j++) D[d + j] = this.pose[i + j]!;
      D[d + 7] = 1;
    }
    B.add(piece);
    if (cast) B.cast(B.bodies[k]![1]!);
    return piece.index.length / 3;
  }

  end() { return this.batch.end(); }
  dispose() { this.batch.dispose(); }
}
