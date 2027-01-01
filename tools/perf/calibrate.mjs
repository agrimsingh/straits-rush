// GPU and CPU calibration for the machine running the benchmark.
// Usage: node tools/perf/calibrate.mjs [--out out/perf/calibration.json]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const PAGE = `<!doctype html><canvas id=c width=1920 height=1080></canvas>
<script type=importmap>{"imports":{"three":"/three.module.js"}}</script>
<script type=module>
import * as THREE from 'three';
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const r3 = (v) => Math.round(v * 1000) / 1000;

function raw() {
  const gl = new OffscreenCanvas(16, 16).getContext('webgl2');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const info = {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    samplers: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
    timerQuery: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    compressed: ['WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_astc', 'EXT_texture_compression_bptc', 'WEBGL_compressed_texture_etc'].filter((e) => gl.getExtension(e)),
  };
  gl.getExtension('EXT_color_buffer_float');
  return { gl, info };
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, '#version 300 es\\nprecision highp float;\\n' + s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function target(gl, w, h, fmt = gl.RGBA16F) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { t, f, fmt };
}
function sync(gl, t) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
  if (t.fmt === gl.RGBA8) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
}
function timed(gl, t, fn, runs = 7) {
  for (let i = 0; i < 3; i++) { fn(); sync(gl, t); }
  const a = [];
  for (let i = 0; i < runs; i++) { const s = performance.now(); fn(); sync(gl, t); a.push(performance.now() - s); }
  return med(a);
}
const FS_VS = 'void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1);}';

function micro(gl) {
  const W = 1920, H = 1080;
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.viewport(0, 0, W, H);
  const a = target(gl, W, H), b = target(gl, W, H);
  // ALU: 4 independent FMA chains, 128 iterations x 4 vec4 FMA = 2048 FMA = 4096 flop per pixel.
  const ITER = 128;
  const alu = program(gl, FS_VS, 'uniform int n; uniform float k; out vec4 o; void main(){ vec4 x=vec4(gl_FragCoord.xyxy*.001),y=x.yxwz+.1,z=x*.7,w=x*.3; vec4 m=vec4(k),c=vec4(.01); vec4 h=m*2.; for(int i=0;i<n;i++){ x=x*h+c; y=y*m+w.yzwx*.5; z=z*h+c; w=w*m+y.zwxy*.5; } o=(x+y+z+w)*.001; }');
  gl.useProgram(alu); gl.uniform1f(gl.getUniformLocation(alu, 'k'), 0.49); gl.uniform1i(gl.getUniformLocation(alu, 'n'), ITER);
  const N = 10;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  const aluMs = timed(gl, a, () => { for (let i = 0; i < N; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); });
  gl.disable(gl.BLEND);
  const gflops = (W * H * N * ITER * 32) / (aluMs / 1000) / 1e9;

  // Bandwidth: ping-pong copy of RGBA16F (8 B read + 8 B write per pixel).
  const copy = program(gl, FS_VS, 'uniform sampler2D s; out vec4 o; void main(){ o=texelFetch(s, ivec2(gl_FragCoord.xy), 0)+.001; }');
  gl.useProgram(copy); gl.uniform1i(gl.getUniformLocation(copy, 's'), 0);
  const C = 60;
  const copyMs = timed(gl, b, () => { for (let i = 0; i < C; i++) { const src = i % 2 ? b : a, dst = i % 2 ? a : b; gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.drawArrays(gl.TRIANGLES, 0, 3); } });
  const gbps = (W * H * C * 16) / (copyMs / 1000) / 1e9;

  // Sync overhead.
  const syncMs = timed(gl, a, () => { gl.clear(gl.COLOR_BUFFER_BIT); }, 21);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { gflops: Math.round(gflops), gbps: Math.round(gbps), fullscreenPassMs: r3(copyMs / C), syncMs: r3(syncMs) };
}

function three() {
  const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, powerPreference: 'high-performance' });
  r.info.autoReset = false;
  const gl = r.getContext(); const px = new Uint8Array(4);
  const fin = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t = (scene, cam, n = 10) => {
    const run = () => { const s = performance.now(); for (let i = 0; i < n; i++) r.render(scene, cam); const cpu = (performance.now() - s) / n; fin(); return [(performance.now() - s) / n, cpu]; };
    run(); run();
    const a = []; for (let i = 0; i < 5; i++) a.push(run());
    return { ms: r3(med(a.map((v) => v[0]))), cpuMs: r3(med(a.map((v) => v[1]))) };
  };
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 1, 2000); cam.position.set(0, 0, 300);
  const base = () => { const s = new THREE.Scene(); const d = new THREE.DirectionalLight(0xffffff, 3); d.position.set(1, 2, 3); s.add(d, new THREE.HemisphereLight(0x88aaff, 0x443322, 1)); return s; };
  const out = {};
  out.empty = t(base(), cam);

  // Fill: one full-screen standard-material plane.
  { const s = base(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ roughness: 0.5 })); s.add(m); out.fill1080 = t(s, cam); }

  // Geometry: 30 overlapping displaced sheets; triangles spill past the frustum.
  for (const [name, seg] of [['geo150k', 0.5], ['geo600k', 1], ['geo2_4m', 2]]) {
    const s = base(); const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    for (let i = 0; i < 30; i++) {
      const g = new THREE.PlaneGeometry(260, 160, 100 * seg, 100 * seg);
      const P = g.attributes.position; for (let v = 0; v < P.count; v++) P.setZ(v, Math.sin(v * 0.37) * 3 + ((v * 7919) % 13) * 0.4);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(((i * 97) % 300) - 150, ((i * 61) % 160) - 80, -i * 4 - 60); m.rotation.set(0.6 * Math.sin(i), 0.8 * Math.cos(i), 0); s.add(m);
    }
    r.info.reset(); r.render(s, cam); const tris = r.info.render.triangles;
    out[name] = { ...t(s, cam, 6), tris };
    s.traverse((o) => o.geometry?.dispose());
  }

  // Instancing: 20k instances x 80 tris = 1.6M.
  {
    const s = base(); const g = new THREE.IcosahedronGeometry(1.5, 1);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 20000); const M = new THREE.Matrix4();
    for (let i = 0; i < 20000; i++) m.setMatrixAt(i, M.makeScale(2, 2, 2).setPosition(((i * 7919) % 500) - 250, ((i * 104729) % 290) - 145, -((i * 31) % 200)));
    s.add(m); out.instanced1600k = t(s, cam, 6);
  }

  // Draw calls: 1000 separate small meshes with distinct material instances / shared material.
  for (const shared of [true, false]) {
    const s = base(); const mat = new THREE.MeshStandardMaterial();
    for (let i = 0; i < 1000; i++) { const g = new THREE.SphereGeometry(4, 8, 6); const m = new THREE.Mesh(g, shared ? mat : new THREE.MeshStandardMaterial({ color: new THREE.Color(i / 1000, 0.5, 0.3) })); m.position.set(((i % 40) - 20) * 12, (Math.floor(i / 40) - 12) * 11, 0); m.updateMatrix(); m.matrixAutoUpdate = false; s.add(m); }
    out[shared ? 'draws1000shared' : 'draws1000unique'] = t(s, cam);
  }

  // Shadows: 2 cascades-ish cost: one 2048 shadow map over the 600k scene.
  {
    r.shadowMap.enabled = true;
    const s = base(); const d = s.children[0]; d.castShadow = true; d.shadow.mapSize.set(2048, 2048); Object.assign(d.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, far: 2000 }); d.position.set(100, 200, 500); d.shadow.camera.updateProjectionMatrix();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    for (let i = 0; i < 30; i++) { const g = new THREE.PlaneGeometry(260, 160, 100, 100); const P = g.attributes.position; for (let v = 0; v < P.count; v++) P.setZ(v, Math.sin(v * 0.37) * 3 + ((v * 7919) % 13) * 0.4); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.position.set(((i * 97) % 300) - 150, ((i * 61) % 160) - 80, -i * 4 - 60); m.rotation.set(0.6 * Math.sin(i), 0.8 * Math.cos(i), 0); s.add(m); }
    out.geo600kShadow = t(s, cam, 6);
    r.shadowMap.enabled = false;
  }

  // Shader compile: unique patched standard material.
  {
    const s = base(); const comp = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshStandardMaterial(); const seed = Math.random().toFixed(6);
      mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\\n diffuseColor.rgb *= ' + seed + ';'); };
      mat.customProgramCacheKey = () => seed;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat); s.add(m);
      const st = performance.now(); r.render(s, cam); fin(); comp.push(performance.now() - st); s.remove(m);
    }
    out.compileMs = r3(med(comp.slice(1)));
  }
  r.dispose();
  return out;
}

function cpu() {
  // Small mixed JS workload: typed arrays, objects, math.
  let acc = 0; const buf = new Float32Array(1 << 16); const objs = Array.from({ length: 2000 }, (_, i) => ({ x: i, y: i * 0.5, v: 1 }));
  const run = () => { const s = performance.now(); for (let k = 0; k < 400; k++) { for (let i = 0; i < buf.length; i++) buf[i] = buf[i] * 0.99 + (i & 7); for (const o of objs) { o.x += o.v * Math.sin(o.y); o.y += 0.01; } } acc += buf[5] + objs[3].x; return performance.now() - s; };
  run(); const a = []; for (let i = 0; i < 5; i++) a.push(run());
  return { cpuBenchMs: r3(med(a)), checksum: Math.round(acc), cores: navigator.hardwareConcurrency };
}

window.runCal = async () => {
  const { gl, info } = raw();
  return { info, micro: micro(gl), three: three(), cpu: cpu() };
};
window.ready = true;
</script>`;

export async function calibrate({ launchArgs } = {}) {
  const mac = process.platform === 'darwin';
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: launchArgs ?? [...(mac ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-background-timer-throttling'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error(e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
    await page.route('http://cal.local/**', (route) => {
      const p = new URL(route.request().url()).pathname;
      if (p === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const f = path.join(ROOT, 'node_modules/three/build', path.basename(p));
      return fs.existsSync(f) ? route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : route.fulfill({ status: 404 });
    });
    await page.goto('http://cal.local/');
    await page.waitForFunction('window.ready');
    const res = await page.evaluate('window.runCal()');
    return { date: new Date().toISOString(), host: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 2 ** 30) }, ...res };
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--out');
  const outFile = i > 0 ? process.argv[i + 1] : path.join(ROOT, 'out/perf/calibration.json');
  const res = await calibrate();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 2));
}
