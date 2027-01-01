// Runs in the page, driven by run.ts export: posts the stretch's geometry, lamps, route and street paint.
(async () => {
  const b = window.__tb, { R, sc, track: t, ts, ctx } = b;
  const up = (n, d) => fetch(window.__tup + '/' + n, { method: 'POST', body: d });
  const S0 = R.s0, S1 = R.s1;
  // Route table every metre, padded for the lamps beyond each end.
  const route = [];
  for (let s = S0 - 20; s <= S1 + 19; s++) {
    const c = R.p(s, 0), l = R.p(s, 1);
    route.push([s, ...c, l[0] - c[0], l[1] - c[1], l[2] - c[2], R.hw(s), R.rise(s), t.lineOffset(0, s), R.footY(s, 1) + (sc.inMedian(s, 1) ? 0.15 : 0.04), R.footY(s, -1) + (sc.inMedian(s, -1) ? 0.15 : 0.04)]);
  }
  // Solid triangles: pos, colour, id.
  const out = [];
  for (const g of sc.chunks.values()) {
    const B = g.b;
    for (let i = 0; i < B.ni; i++) { const o = B.idx[i] * 20, a = B.a; out.push(a[o], a[o + 1], a[o + 2], a[o + 8], a[o + 9], a[o + 10], a[o + 12]); }
  }
  await up('solid.bin', new Float32Array(out));
  // Buildings as a height field.
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of route) { x0 = Math.min(x0, r[1]); x1 = Math.max(x1, r[1]); z0 = Math.min(z0, r[3]); z1 = Math.max(z1, r[3]); }
  x0 -= 80; z0 -= 80; x1 += 80; z1 += 80;
  const W = Math.ceil((x1 - x0) / 2), H = Math.ceil((z1 - z0) / 2), hf = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i * 2 + 1, z = z0 + j * 2 + 1; hf[j * W + i] = ts.site.inBuilding(x, z, 0) ? Math.max(4, ts.site.roofAt?.(x, z) ?? 10) : 0; }
  await up('city.bin', hf);

  // Street paint, rasterised from the kit's own marking code.
  const THREE = await import((await (await fetch('/src/world/lookdev/trials/fixtures/road.ts')).text()).match(/from "([^"]*three[^"]*)"/)[1]);
  const { STREET_PARS, STREET_APPLY } = await import('/src/world/lookdev/trials/fixtures2/street.ts');
  const st = window.__fixturesCore.street();
  let wide = 0; for (const r of route) wide = Math.max(wide, r[7]);
  const HALF = Math.max(10, Math.ceil(wide + 0.5)), PW = 1024, PH = 2 ** Math.round(Math.log2((S1 - S0) * 32));
  const body = STREET_APPLY.replace('float pa = clamp(max(pw, max(py, pr)), 0.0, 1.0) * wear * keep;', 'float pa = clamp(max(pw, max(py, pr)), 0.0, 1.0) * wear * keep; mask = vec3(pw, py, pr) * stRow.w;');
  if (body === STREET_APPLY) throw new Error('paint anchor');
  const TN = Math.ceil(S1 - S0) + 4, tab = new Float32Array(TN * 4); for (let i = 0; i < TN; i++) tab[i * 4] = R.hw(S0 + i);
  const tt = new THREE.DataTexture(tab, TN, 1, THREE.RGBAFormat, THREE.FloatType); tt.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...st.u, tab: { value: tt } },
    vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${STREET_PARS}
uniform sampler2D tab; varying vec2 vQ; vec3 mask = vec3(0.0);
void main(){
  float d = (vQ.x * 2.0 - 1.0) * ${HALF}.0, s = ${S0.toFixed(2)} + vQ.y * ${(S1 - S0).toFixed(2)}; vec2 uv = vec2(d, s);
  vec2 dx = vec2(${((2 * HALF) / PW).toFixed(5)}, 0.0), dy = vec2(0.0, ${((S1 - S0) / PH).toFixed(5)}); float fx = dx.x, fy = dy.y, fw = max(fx, fy);
  float hw = texelFetch(tab, ivec2(int(s - ${S0.toFixed(2)}), 0), 0).r, line = 0.0, grain = 0.0, rubber = 0.0, street = 0.0;
  vec3 alb = vec3(0.1), vW = vec3(d, 0.0, s);
  ${body}
  gl_FragColor = vec4(clamp(mask, 0.0, 1.0), street);
}`,
  });
  const rt = new THREE.WebGLRenderTarget(PW, PH), scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  q.frustumCulled = false; scene.add(q);
  const rr = ctx.renderer, prev = rr.getRenderTarget();
  rr.setRenderTarget(rt); rr.render(scene, new THREE.Camera());
  const px = new Uint8Array(PW * PH * 4); rr.readRenderTargetPixels(rt, 0, 0, PW, PH, px); rr.setRenderTarget(prev);
  await up('paint.bin', px);

  // Kart silhouette for the shadow bake, in kart space (x right, y up, z forward).
  const race = ctx.race, pose = race.pose(race.focus), v = race.root.getObjectByName('vehicle-' + race.focus);
  const fx = -Math.sin(pose.heading), fz = -Math.cos(pose.heading), K = [], P = new THREE.Vector3();
  v.updateMatrixWorld(true);
  v.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    const G = m.geometry, I = G.index, n = I ? I.count : G.attributes.position.count, step = Math.max(1, Math.floor(n / 3 / 6000)) * 3;
    for (let i = 0; i < n; i += step) for (let k = 0; k < 3; k++) {
      m.getVertexPosition(I ? I.getX(i + k) : i + k, P); P.applyMatrix4(m.matrixWorld);
      const x = P.x - pose.pos.x, z = P.z - pose.pos.z;
      K.push(x * -fz + z * fx, P.y - pose.pos.y, x * fx + z * fz);
    }
  });
  await up('kart.bin', new Float32Array(K));
  const lay = ts.group.userData.street.shared.layout.rows;
  const lanes = []; for (let s = S0; s < S1; s++) { const r = lay[s]; lanes.push(r.run ? [r.left, r.laneW, r.run.groups[0].n] : null); }
  await up('scene.json', JSON.stringify({ s0: S0, s1: S1, paint: [PW, PH, HALF], site: window.__tsite?.bake ?? {}, route, lamps: sc.lamps, lights: sc.lights.filter((l) => !l.flood), hops: R.hops, city: [x0, z0, W, H], plants: sc.plants, fans: sc.fans.map((f) => [f.pos.x, f.pos.y, f.pos.z]), lanes, corners: R.corners(), rails: t.data.rails.filter((r) => r.path === 0 && r.s1 > S0 && r.s0 < S1).map((r) => r.points.map((p) => [p.x, p.y, p.z])) }));
  return [out.length / 21, K.length / 9, sc.lamps.length];
})()
