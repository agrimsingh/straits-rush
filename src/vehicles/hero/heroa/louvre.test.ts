import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIT } from '../../core/fit';
import { decodeLod, parse, type HeroHeader } from './format';
import { heroMaterial } from './material';
import { louvreShader, rivalView } from '../../karts/louvre/hero';

const file = 'public/__cursor/assets/vehicles/hero/heroa/louvre-kart.bin';
const read = () => { const b = readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };

describe('hero Louvre', () => {
  it('patches every anchor of the shared hero shader', () => {
    const m = heroMaterial([new THREE.Texture(), new THREE.Texture()], true);
    const lib = THREE.ShaderLib.physical;
    const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
    louvreShader(sh);
    for (const s of ['vLvSpoke = abs', 'hA.b', 'lvBlur =']) expect(sh.vertexShader + sh.fragmentShader).toContain(s);
  });

  it.skipIf(!existsSync(file))('stays in budget, clears the driver and gives rivals a small atlas', async () => {
    const buf = read(), f = parse(buf);
    [32000, 6500, 1700, 64000, 23000].forEach((max, i) => expect(f.header.lods[i].indices / 3).toBeLessThanOrEqual(max));
    const r = parse<HeroHeader>(rivalView(buf));
    expect(r.header.res).toBe(0);
    expect(r.header.tex[0][1]).toBeLessThan(f.header.tex[0][1]);
    expect(r.data.length).toBe(f.data.length);

    const g = await decodeLod(f, f.header.lods[0], (j) => j);
    const P = g.attributes.position, J = g.attributes.skinIndex, t = FIT.tailChannel, up = FIT.clearance.upper;
    let tail = 0, upper = 0;
    for (let i = 0; i < P.count; i++) {
      if (J.getX(i) !== 0) continue;
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (Math.abs(x) < t.halfWidth && z > 0.55 && y > t.floorY + 0.01 && y < t.hoopY) tail++;
      // The steering column and dashboard reach into the front of this volume.
      if (Math.abs(x) < up.max[0] && y > up.min[1] + 0.01 && z > -0.2 && z < up.max[2] && !(Math.abs(x) < 0.32 && z > 0.3)) upper++;
    }
    expect({ tail, upper }).toEqual({ tail: 0, upper: 0 });
  });
});
