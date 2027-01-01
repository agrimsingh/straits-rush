// Driver installed in the game page as window.__evalCapture.
// `installDriver` is serialized into the page: it must stay self-contained.

export interface FramePlan {
  /** Sim ticks to advance. */
  k: number;
  /** Pose [x, y, z, tx, ty, tz, fov?]. */
  c?: number[];
  /** Settle streaming before this frame. */
  s?: 1;
}

export interface SetupPlan {
  cam?: unknown;
  view?: string;
  fov?: number;
  time?: string;
  weather?: string;
  env?: Record<string, unknown>;
  hud?: boolean;
  tick: number;
  teleport?: unknown;
  follow?: number;
  warmup: number;
  before?: string;
  focusCamera?: boolean;
  /** Restore the page's initial camera, env, HUD and focus first. */
  reset?: boolean;
}

export function installDriver(cfg: { hz: number; inputs: { tick: number; kart?: number; input: any }[] | null; step?: string }) {
  const W = window as any;
  if (W.__evalCapture) { if (cfg.inputs) throw new Error('scripted input must be given on the first capture call for a session'); W.__evalCapture.setStep(cfg.step); return W.__evalCapture.tick() as number; }
  const g = W.__game;
  if (typeof g.step !== 'function') throw new Error('window.__game has no step()');
  const app = g.app ?? {};
  const ctx = g.ctx ?? app.ctx ?? {};
  const dt = 1 / cfg.hz;
  const direct = 'camOverride' in app;
  const compile = (src: string, names: string) => (0, eval)(`(async (${names}) => { return (${src}\n); })`);
  const run = async (src: string) => {
    let fn: () => unknown;
    try { fn = compile(src, ''); } catch { fn = (0, eval)(`(async () => { ${src}\n })`); }
    return fn();
  };

  if (!g.getState?.().manual && g.setManual) g.setManual(true);
  const race = () => ctx.race ?? app.session ?? null;
  const cam0 = () => g.camera ?? ctx.camera;
  const extra0: Record<string, unknown> = {};
  const env0 = { timeOfDay: ctx.env?.timeOfDay, weather: ctx.env?.weather };
  const base = { cam: app.camOverride ?? null, fov: cam0()?.fov, hud: ctx.params?.hud ?? true, focus: race()?.focus ?? 0 };

  let tick = 0, ii = 0, focusCam = false, settled: number[] | null = null, perFrame = false, envDirty = false;
  let userStep: ((t: number, i: number, dt: number) => unknown) | null = null;
  const hooked = new WeakSet<object>();
  let owner: number | undefined;

  const applyInputs = (upto: number) => {
    const ev = cfg.inputs;
    if (!ev) return;
    owner ??= race()?.focus;
    while (ii < ev.length && ev[ii].tick <= upto) {
      const e = ev[ii++];
      g.setInput(e.input, e.kart ?? owner);
    }
  };

  // Per-tick input so short presses survive low frame rates.
  let live = 0;
  const hook = () => {
    if (!cfg.inputs) return;
    const r = race();
    if (!r || hooked.has(r)) return;
    hooked.add(r);
    const orig = r.step;
    if (typeof orig !== 'function') { perFrame = true; return; }
    r.step = function () { applyInputs(live++); return orig.call(r); };
  };

  if (Array.isArray(app.systems)) app.systems.unshift({ id: 'eval-capture', update(f: any) { if (focusCam && app.camOverride && f.focus) f.focus.copy(cam0().position); } });

  const resetHistory = () => { try { ctx.services?.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ } };

  const pin = async (c: number[]) => {
    const pose = { pos: { x: c[0], y: c[1], z: c[2] }, target: { x: c[3], y: c[4], z: c[5] }, fov: c[6] ?? undefined };
    if (!direct) { await g.setCamera(pose, false); return; }
    app.camOverride = pose;
    const cam = cam0();
    cam.position.set(c[0], c[1], c[2]); cam.up.set(0, 1, 0); cam.lookAt(c[3], c[4], c[5]);
    const fov = c[6] ?? ctx.params?.fov;
    if (fov && cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  };

  const advance = (k: number) => {
    if (k <= 0) { g.render?.(1); return; }
    hook();
    live = tick;
    if (cfg.inputs && (perFrame || !race())) applyInputs(tick);
    g.step(k * dt);
    tick += k;
  };

  /** Advance without paying for a render per step, except the last moments. */
  const fastForward = (to: number) => {
    let left = to - tick;
    if (left <= 0) return;
    const pipe = ctx.services?.get('pipeline');
    const tail = Math.round(cfg.hz / 10), chunk = 4, coarse = 12;
    if (pipe && left > tail) {
      const quiet = Object.create(pipe); quiet.render = () => {};
      ctx.services.provide('pipeline', quiet);
      try {
        while (left > tail) { const n = Math.min(left - tail, left > cfg.hz * 2 ? coarse : chunk); advance(n); left -= n; }
      } finally { if (ctx.services.get('pipeline') === quiet) ctx.services.provide('pipeline', pipe); }
    }
    const n = pipe ? chunk : coarse;
    while (left > 0) { const m = Math.min(left, n); advance(m); left -= m; }
  };

  const here = () => { const p = cam0().position; return [p.x, p.y, p.z]; };
  const moved = () => { if (!settled) return true; const p = here(); return Math.hypot(p[0] - settled[0], p[1] - settled[1], p[2] - settled[2]) > 15; };
  const settle = async () => { await g.settle?.(); settled = here(); };

  const needRace = (what: string) => { const r = race(); if (!r) throw new Error(`${what} needs a loaded race`); return r; };
  const checkKart = (r: any, i: number) => { const n = (g.sim ?? r.sim)?.karts?.length; if (n !== undefined && i >= n) throw new Error(`kart ${i} does not exist (${n} karts)`); };

  // ---- readback ----
  let sink = '', buf: Uint8Array | null = null, rw = 0, rh = 0;
  const grab = () => {
    const r = g.renderer ?? ctx.renderer, gl = r.getContext() as WebGL2RenderingContext;
    if (gl.isContextLost() || W.__evalGl?.lost()) throw new Error('WebGL context lost on the game canvas');
    r.setRenderTarget(null);
    const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pbo = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    const row = gl.getParameter(gl.PACK_ROW_LENGTH), sr = gl.getParameter(gl.PACK_SKIP_ROWS), sp = gl.getParameter(gl.PACK_SKIP_PIXELS);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    if (row) gl.pixelStorei(gl.PACK_ROW_LENGTH, 0);
    if (sr) gl.pixelStorei(gl.PACK_SKIP_ROWS, 0);
    if (sp) gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0);
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!buf) { rw = w; rh = h; buf = new Uint8Array(w * h * 4); }
    if (w !== rw || h !== rh) throw new Error(`canvas resized during capture (${rw}x${rh} -> ${w}x${h})`);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    if (row) gl.pixelStorei(gl.PACK_ROW_LENGTH, row);
    if (sr) gl.pixelStorei(gl.PACK_SKIP_ROWS, sr);
    if (sp) gl.pixelStorei(gl.PACK_SKIP_PIXELS, sp);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    return buf;
  };

  // Keep CSS animations on the capture clock when the DOM is captured.
  const born = new WeakMap<Animation, number>();
  const syncDom = () => {
    for (const a of document.getAnimations?.() ?? []) {
      if (!born.has(a)) { born.set(a, tick); a.pause(); }
      try { a.currentTime = ((tick - born.get(a)!) * 1000) / cfg.hz; } catch { /* ignore */ }
    }
  };

  const hudShown = () => {
    if (ctx.params?.debug?.size) return true;
    if (ctx.params?.hud) return true;
    const canvas = (g.renderer ?? ctx.renderer)?.domElement, host = canvas?.parentElement;
    for (const el of Array.from(document.body.children) as HTMLElement[]) {
      if (el === host || el === canvas || el === ctx.ui || ['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(el.tagName)) continue;
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden') return true;
    }
    return false;
  };

  W.__evalCapture = {
    setStep(src?: string) { userStep = src ? compile(src, 't, i, dt') : null; },
    async setup(p: SetupPlan) {
      const r = race();
      let cut = false;
      if (p.reset) {
        if (direct && app.camOverride !== base.cam) {
          app.camOverride = base.cam; cut = true;
          const cam = cam0();
          if (cam && base.fov && cam.fov !== base.fov) { cam.fov = base.fov; cam.updateProjectionMatrix(); }
        }
        if (r && r.focus !== base.focus) { g.follow(base.focus); cut = true; }
        if (envDirty) { await g.setEnv({ ...extra0, ...env0 }); envDirty = false; }
      }
      focusCam = !!p.focusCamera && !ctx.sandbox;
      // Same default as the engine: no HUD behind a pinned camera.
      const hud = p.hud ?? (p.reset ? base.hud && !(p.cam || p.view !== undefined) : undefined);
      if (hud !== undefined && g.setHud && (ctx.params?.hud !== hud || (!hud && ctx.ui && ctx.ui.style.display !== 'none'))) g.setHud(hud);
      if (p.time !== undefined || p.weather !== undefined || p.env) {
        for (const k of Object.keys(p.env ?? {})) if (!(k in extra0) && ctx.env && k in ctx.env) extra0[k] = structuredClone(ctx.env[k]);
        await g.setEnv({ ...p.env, ...(p.time !== undefined ? { time: p.time } : {}), ...(p.weather !== undefined ? { weather: p.weather } : {}) });
        envDirty = true; cut = true;
      }
      if (p.follow !== undefined) {
        const rr = needRace('--follow'); checkKart(rr, p.follow);
        if (rr.focus !== p.follow) g.follow(p.follow);
        cut = true;
      }
      if (p.view !== undefined) {
        cut = true;
        if (typeof app.setView === 'function') { if (!app.setView(p.view)) throw new Error(`unknown view '${p.view}'`); }
        else if ((await g.setView(p.view)) === false) throw new Error(`unknown view '${p.view}'`);
        if (p.fov && app.camOverride) app.camOverride = { ...app.camOverride, fov: p.fov };
      }
      if (p.cam === null) { if (direct) app.camOverride = null; else await g.setCamera(null, false); cut = true; }
      else if (p.cam !== undefined) {
        const c: any = p.cam;
        if (direct && c && c.pos && c.target) await pin([c.pos.x, c.pos.y, c.pos.z, c.target.x, c.target.y, c.target.z, p.fov ?? c.fov]);
        else {
          await g.setCamera(c, false, p.fov);
          if (direct && !app.camOverride) throw new Error(`invalid camera '${JSON.stringify(c)}'`);
        }
        cut = true;
      }
      if (p.teleport !== undefined) { const i = p.follow ?? needRace('--teleport').focus; await g.teleport(p.teleport, i, false); try { ctx.services?.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ } cut = true; }
      hook();
      if (p.tick < tick) throw new Error('cannot rewind the capture timeline');
      if (p.tick > tick) { fastForward(p.tick); }
      if (cfg.inputs) applyInputs(tick);
      if (p.before) { await run(p.before); cut = true; }
      g.render?.(1);
      if (p.tick > 0 || p.teleport !== undefined || moved()) await settle();
      if (cut) resetHistory();
      g.render?.(Math.max(1, p.warmup));
      return tick;
    },
    async frames(o: { f: FramePlan[]; i: number; fps: number }) {
      for (let j = 0; j < o.f.length; j++) {
        const f = o.f[j];
        if (f.c) await pin(f.c);
        if (f.s) await settle();
        if (userStep) await userStep((o.i + j) / o.fps, o.i + j, 1 / o.fps);
        advance(f.k);
        if (sink) await fetch(sink, { method: 'POST', mode: 'no-cors', body: new Blob([grab() as any]) }); // Blob bodies upload far faster than typed arrays
        else syncDom();
      }
      return tick;
    },
    /** Start raw readback to `url`; returns the buffer size or null when the canvas can't be read. */
    sink(url: string) {
      buf = null; sink = '';
      if (!url) return null;
      const r = g.renderer ?? ctx.renderer;
      const gl = r?.getContext?.();
      if (!gl || typeof gl.drawBuffers !== 'function') return null;
      rw = gl.drawingBufferWidth; rh = gl.drawingBufferHeight;
      if (!rw || !rh) return null;
      buf = new Uint8Array(rw * rh * 4); sink = url;
      return { width: rw, height: rh };
    },
    hud: hudShown,
    tick: () => tick,
    errors() { return (app.errors ?? g.getState?.().errors ?? []).map((e: any) => (typeof e === 'string' ? e : `[${e.source}] ${e.message}`)); },
    state() {
      const s = g.getState?.() ?? {};
      const r = s.race, c = ctx.camera ?? g.camera;
      let pose: any = app.camOverride ?? null;
      if (!pose && s.camera?.pos) {
        const [x, y, z] = s.camera.pos, [a, b, d] = s.camera.dir;
        pose = { pos: { x, y, z }, target: { x: x + a * 20, y: y + b * 20, z: z + d * 20 }, fov: s.camera.fov };
      }
      const t = r ? race()?.track : null;
      return {
        time: tick * dt, renderTime: app.frame?.time, frame: s.frame, quality: s.quality, hud: !!ctx.params?.hud,
        camera: { ...s.camera, pose, pinned: !!app.camOverride, aspect: c?.aspect },
        env: s.env, perf: s.perf, errors: W.__evalCapture.errors(),
        race: r ? { track: r.track, mode: r.mode, focus: r.focus, tick: r.tick, time: r.time, status: r.status, kart: r.karts?.[r.focus], trackLength: t?.length } : null,
      };
    },
  };
  W.__evalCapture.setStep(cfg.step);
  settled = here();
  return tick;
}
