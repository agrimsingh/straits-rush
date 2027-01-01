/** Draws the seated Event Plaza audience beside the promenade layer. `?audience=0` leaves the plaza as it was. */
import { freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { CrowdBuffer, CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { gates } from '../duskgap/gate';
import { measured } from '../nightfoot/index';
import { Batch, IA, Shadows, store } from '../promenade/batch';
import type { Decoded, Manifest } from '../promenade/data';
import { promenadeMaterial, shadowMaterial } from '../promenade/material';
import { Audience, LIMIT, PLAZA } from './audience';
import { Casting } from './casting';
import { audienceLevel, LEVELS } from './config';
import { AUDIENCE_MOTION } from './motion';
import { repose } from './repose';

const CUTS = [11, 24, 50], CAPS = [36, 110, 300, 1500], IB = 4;

export interface Stats { visible: number; draws: number; triangles: number; perLod: number[] }

/** The promenade bodies with the seated ones added, or null when the audience is off. The original bodies keep their indices. */
export function audienceBodies(ctx: WorldContext, M0: Manifest, D0: Decoded) {
  const level = audienceLevel(ctx.params.raw);
  if (!level && !ctx.params.raw.has('audience')) return null;
  const { M, D } = repose(M0, D0);
  if (M.bodies.length === M0.bodies.length) return null;
  if (ctx.env.night > 0.2) void measured(ctx);
  const G = store(M, D);
  freeMesh(D0, 'promenade');
  return { level, M, G };
}

/** Returns a function that attaches an audience to a layer. */
export function prepareAudience(ctx: WorldContext, B0: NonNullable<ReturnType<typeof audienceBodies>>, tex: THREE.Texture, U0: Record<string, THREE.IUniform>) {
  const { level, M, G } = B0, mat = promenadeMaterial(tex, U0, AUDIENCE_MOTION);

  return (group: THREE.Object3D, redraw: () => void) => {
    const kq = [0.5, 1, 1.5, 2][ctx.quality.level] ?? 1, tris = CAPS.map((_, l) => Math.max(...G.ranges.map((r) => r[l]!.tris)));
    const batches = CAPS.map((c, l) => {
      const B = new Batch(tris[l]!, Math.ceil(c * kq), mat, `audience-${l}`), data = new Float32Array(B.cap * IB);
      const buf = new THREE.InstancedBufferAttribute(data, IB).setUsage(THREE.DynamicDrawUsage);
      B.geo.setAttribute('aB0', buf);
      group.add(B.mesh);
      return { B, data, buf };
    });
    const shadows = new Shadows(600, shadowMaterial(U0));
    group.add(shadows.mesh);
    const aud = new Audience(new Casting(M.bodies), LEVELS[level || 1]!);
    let on = level > 0, asked = false;
    const kept: number[] = [];
    /** While the day crowd gives way, each party comes over together with the visitor it follows. */
    const handOver = (b: CrowdBuffer) => {
      const gate = gates.bay, L = aud.all;
      kept.length = 0;
      for (const v of L) {
        const lead = v.group.m[0]!, w = lead !== v ? lead.share : v.slot >= 0 ? gate.of(b, v.slot) : gate.extra(v.uid, v.x, v.y, v.z);
        v.share = w;
        if (v.slot < 0 || w <= 0) continue;
        const uid = b.uid[v.slot]!;
        if (v !== lead) { gate.claimed.add(uid); if (w < 1) gate.h.mixing.set(uid, Math.min(0.98, Math.max(0.02, w))); }
        mine[v.slot] = 1; kept.push(v.slot);
      }
      return kept;
    };
    const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.2), order = new Float64Array(8192);
    const mine = new Uint8Array(3072);

    const hide = () => { for (const { B } of batches) { B.n = 0; B.flush(); } shadows.n = 0; shadows.flush(); };
    const info = {
      /** 0 hands back to the plain promenade layer. */
      set(l: number) { on = l > 0; aud.seats = LEVELS[l] ?? LEVELS[1]!; aud.reset(); hide(); redraw(); },
      census: () => aud.census(), audience: aud,
    };
    const W = globalThis as { __audience?: unknown };
    W.__audience = info;

    return {
      hide,
      /** Whether slot `i` of the buffer last drawn sits here. */
      has: (i: number) => mine[i] === 1,
      owns: (x: number, z: number) => on && aud.owns(x, z),
      /** Returns the slots of `b` drawn here. */
      draw(b: CrowdBuffer, f: CrowdRenderFrame, shadow: number, st: Stats): number[] {
        mine.fill(0);
        const host = on ? crowdHosts.get(ctx) : undefined;
        if (!host) return [];
        const cam = f.camera, e = cam.position;
        if (!asked && Math.hypot(e.x - PLAZA[0], e.z - PLAZA[1]) < LIMIT + 80) { asked = true; void measured(ctx).then((R) => aud.measure(R)); }
        aud.update(b, host.sim, e.x, e.z, f.time, f.dt);
        const mixed = gates.bay.mixed;
        if (!mixed) for (const i of aud.taken) mine[i] = 1;
        const taken = mixed ? handOver(b) : aud.taken;
        for (const { B } of batches) B.n = 0;
        shadows.n = 0;
        const L = aud.list;
        let m = 0;
        if (L.length) {
          cam.updateMatrixWorld();
          frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        }
        for (let i = 0; i < L.length && m < order.length; i++) {
          const v = L[i]!;
          if (mixed && v.share <= 0) continue;
          ball.center.set(v.x, v.y + 0.5, v.z);
          const d = ball.center.distanceTo(e);
          if (d < LIMIT && (d < 4 || frustum.intersectsSphere(ball))) order[m++] = Math.floor(d * 20) * 8192 + i;
        }
        order.subarray(0, m).sort();
        const zoom = Math.min(1.6, Math.max(0.8, 55 / cam.fov));
        for (let o = 0; o < m; o++) {
          const d = Math.floor(order[o]! / 8192) / 20, v = L[order[o]! % 8192]!;
          let l = 0;
          while (l < 3 && (d >= CUTS[l]! * zoom || batches[l]!.B.n >= batches[l]!.B.cap)) l++;
          const { B, data: X } = batches[l]!;
          if (B.n >= B.cap) break;
          if (d < 70 || v.fresh) aud.attend(v, f.dt);
          const R = G.ranges[v.k]![l]!, A = B.data, q = B.n * IB, a = B.n++ * IA;
          // A dithered figure caught mid-fade reads as broken up close.
          const fade = (d < 25 ? Math.min(1, v.fade * 1.6) : v.fade) * (mixed ? v.share : 1);
          const ka = Math.sin(v.x * 0.11 + 1.3) * 3 + Math.cos(v.z * 0.09) * 3;
          A[a] = v.x; A[a + 1] = v.y; A[a + 2] = v.z; A[a + 3] = v.scale;
          A[a + 4] = v.yaw; A[a + 5] = v.seed; A[a + 6] = R.first; A[a + 7] = R.tris;
          A[a + 8] = v.k; A[a + 9] = 0; A[a + 10] = 0; A[a + 11] = v.gain;
          A[a + 12] = 0; A[a + 13] = fade; A[a + 14] = 1; A[a + 15] = ka;
          X[q] = v.look; X[q + 1] = v.nod; X[q + 2] = v.twist; X[q + 3] = v.gest;
          if (d < 40 && shadow > 0) {
            const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
            shadows.add(v.x + fx * 0.2, v.y, v.z + fz * 0.2, ka, 0.7, 0.7, shadow * 1.2 * fade);
            // A tighter, darker patch right under the seat.
            if (d < 25) shadows.add(v.x + fx * 0.12, v.y, v.z + fz * 0.12, ka, 0.42, 0.42, shadow * 1.3 * fade);
          }
          st.visible++; st.perLod[l]!++; st.triangles += R.tris;
        }
        for (const { B, buf } of batches) {
          B.flush();
          if (B.n) { st.draws++; buf.clearUpdateRanges(); buf.addUpdateRange(0, B.n * IB); buf.needsUpdate = true; }
        }
        shadows.flush(); if (shadows.n) st.draws++;
        return taken;
      },
      dispose() {
        for (const { B } of batches) B.dispose();
        shadows.dispose(); mat.dispose();
        if (W.__audience === info) delete W.__audience;
      },
    };
  };
}
