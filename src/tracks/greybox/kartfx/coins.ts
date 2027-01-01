import * as THREE from 'three';
import type { CoinState } from '../../../sim/kart/types';
import { Kit, clamp, glow, metal, withEnvFallback } from './shared';

export interface CoinField {
  root: THREE.Group;
  update(coins: readonly CoinState[], dt: number): void;
  dispose(): void;
}

const RADIUS = 0.24;

/** One twisted vane of the cat's eye. */
function vane(angle: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1;
    const a = angle + u * 1.1;
    const r = RADIUS * 0.78 * Math.sqrt(Math.max(0, 1 - u * u));
    pos.push(0, u * RADIUS * 0.8, 0, Math.cos(a) * r, u * RADIUS * 0.8, Math.sin(a) * r);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const back = idx.slice();
  for (let i = 0; i < back.length; i += 3) idx.push(back[i], back[i + 2], back[i + 1]);
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.getAttribute('normal'), P = g.getAttribute('position');
  for (let i = 0; i < N.count; i++) N.setXYZ(i, Math.cos(angle) * 0.5 + P.getX(i) * 2, P.getY(i) * 2, Math.sin(angle) * 0.5 + P.getZ(i) * 2);
  g.normalizeNormals();
  return g;
}

function coreGeometry() {
  const k = new Kit();
  for (let i = 0; i < 3; i++) {
    k.add(vane((i / 3) * Math.PI * 2), glow(0x18c0b0, 0.35));
    k.add(vane((i / 3) * Math.PI * 2 + 0.5).scale(0.8, 0.95, 0.8), glow(0xffb020, 0.35));
  }
  k.ball(glow(0x9ff5ea, 0.4), [0, 0, 0], [0.05, 0.15, 0.05]);
  const brass = { ...metal(0xd9a844, 0.25), glow: 0.12 };
  k.add(new THREE.TorusGeometry(RADIUS * 1.38, 0.018, 8, 40), brass, [0, 0, 0], [0.5, 0, 0.35]);
  return k.build();
}

export function createCoinField(): CoinField {
  const root = new THREE.Group();
  root.name = 'guli';
  const coreGeo = coreGeometry();
  const shellGeo = new THREE.SphereGeometry(RADIUS, 24, 16);

  const coreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 });
  coreMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 surf;\nvarying vec4 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSurf.w;');
  };
  coreMat.customProgramCacheKey = () => 'greybox-kartfx-guli-core';

  const uTime = { value: 0 };
  // Faked glass: clear centre, reflective rim and a glint once a second.
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xbff7f0, roughness: 0.05, metalness: 0, transparent: true, depthWrite: false });
  shellMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = 0.0;\n#ifdef USE_INSTANCING\nvSeed = fract(instanceMatrix[3].x * 0.173 + instanceMatrix[3].z * 0.311);\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vSeed;')
      .replace('#include <opaque_fragment>', `
        float fr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
        vec3 gp = normalize(vViewPosition + vec3(-0.6, 0.8, 0.0));
        float glint = pow(max(0.0, dot(normalize(normal), gp)), 90.0);
        float beat = pow(max(0.0, sin((uTime + vSeed) * 6.2832)), 24.0);
        outgoingLight = mix(vec3(0.25, 0.75, 0.7), outgoingLight, 0.7) + glint * (1.5 + beat * 10.0) + fr * beat * 0.8;
        diffuseColor.a = clamp(0.18 + fr * 0.85 + glint, 0.0, 1.0);
        #include <opaque_fragment>`);
  };
  shellMat.customProgramCacheKey = () => 'greybox-kartfx-guli-shell';

  let cap = 0;
  let core: THREE.InstancedMesh | null = null;
  let shell: THREE.InstancedMesh | null = null;
  const free = () => {
    for (const m of [core, shell]) if (m) { root.remove(m); m.dispose(); }
  };
  const grow = (n: number) => {
    free();
    cap = Math.max(32, 1 << Math.ceil(Math.log2(n)));
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = withEnvFallback(new THREE.InstancedMesh(g, mat, cap));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
      root.add(m);
      return m;
    };
    core = mk(coreGeo, coreMat);
    shell = mk(shellGeo, shellMat);
    shell.instanceMatrix = core.instanceMatrix;
    shell.renderOrder = 2;
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const pop = new Map<number, number>();
  let t = 0;

  return {
    root,
    update(coins, dt) {
      dt = clamp(dt || 0, 0, 0.1);
      t += dt;
      uTime.value = t;
      if (coins.length > cap) grow(coins.length);
      if (!core || !shell) return;
      let n = 0;
      for (let i = 0; i < coins.length; i++) {
        const c = coins[i];
        if (c.respawn > 0) { pop.set(c.id, 0); continue; }
        let g = 1;
        const a = pop.get(c.id);
        if (a !== undefined) {
          g = a + dt * 3;
          if (g >= 1) { pop.delete(c.id); g = 1; }
          else pop.set(c.id, g);
        }
        // Ease out with a little overshoot when returning.
        const h = g - 1;
        s.setScalar(g >= 1 ? 1 : 1 + 2.7 * h * h * h + 1.7 * h * h);
        const ph = c.id * 0.6;
        p.set(c.x, c.y + Math.sin(t * 2.2 + ph) * 0.06, c.z);
        q.setFromAxisAngle(Y, t * 1.8 + ph);
        core.setMatrixAt(n++, m4.compose(p, q, s));
      }
      core.count = shell.count = n;
      core.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      free();
      core = shell = null;
      cap = 0;
      root.removeFromParent();
      for (const r of [coreGeo, shellGeo, coreMat, shellMat]) r.dispose();
    },
  };
}
