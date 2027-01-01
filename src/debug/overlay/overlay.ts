/** Perf and state panel. */
import './overlay.css';
import { headingToBearing, TILE_SIZE, tileId, toLat, toLon } from '../../core/geo';
import { QUALITY_TIERS, type QualityTier } from '../../core/quality';
import type { FrameInfo, GameSystem, RaceSession, RenderPipeline, WorldContext } from '../../core/world-types';
import { ALL_VIEWS, canon, VIEWS, type ViewId } from './flags';
import { DebugViews } from './views';

type Err = { source: string; message: string };
interface Perf { fps: number; frameMs: number; simMs: number; updateMs: number; renderMs: number; drawCalls: number; triangles: number }

const N = 600;
export function percentiles(buf: Float32Array, n: number, qs: number[]) {
  if (!n) return qs.map(() => 0);
  const a = buf.slice(0, n).sort();
  return qs.map((q) => a[Math.min(n - 1, Math.floor(q * n))]);
}
const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const big = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', txt?: string, parent?: HTMLElement) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; parent?.appendChild(e); return e; }
const set = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };

export class Overlay {
  private app: any;
  private views: DebugViews;
  private root: HTMLElement; private body: HTMLElement; private fpsEl: HTMLElement; private msEl: HTMLElement;
  private graph: HTMLCanvasElement; private g: CanvasRenderingContext2D;
  private panes = new Map<string, HTMLElement>(); private tabsEl: Record<string, HTMLElement> = {};
  private chips = new Map<ViewId, HTMLButtonElement>();
  private rows = new Map<string, HTMLElement>();
  private errEl: HTMLElement; private sysEl: HTMLElement; private kartEl: HTMLElement; private qual: HTMLSelectElement; private follow: HTMLSelectElement;
  private bar: HTMLElement;
  private ms = new Float32Array(N); private count = 0; private head = 0; private lastT = 0;
  private avg = { sim: 0, upd: 0, rnd: 0 };
  private shown = false; private compact = false; private page = 'perf';
  private raf = 0; private refreshAt = 0;
  private timing = new Map<string, number>(); private unhookSys: (() => void)[] = []; private sysFrames = 0;
  private pipe: { p: RenderPipeline; orig: RenderPipeline['render']; own: boolean; wrap: RenderPipeline['render'] } | null = null;
  private frameNo = 0;
  private gpu = '';

  constructor(private ctx: WorldContext, private extra: Err[]) {
    this.app = ctx.game; this.views = new DebugViews(ctx);
    const r = (this.root = el('div', 'db-root'));
    r.setAttribute('data-noclick', '');
    // Keep clicks in the panel away from the game.
    for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel', 'keyup']) r.addEventListener(ev, (e) => e.stopPropagation());
    r.addEventListener('keydown', (e) => { if (e.code !== 'Backquote') e.stopPropagation(); });

    const head = el('div', 'db-head', '', r);
    this.fpsEl = el('b', 'db-fps', '–', head); el('span', 'db-unit', 'fps', head); this.msEl = el('span', 'db-ms', '', head);
    const fold = el('button', 'db-x', '×', head); fold.title = 'Close (`)'; fold.onclick = () => this.flag('stats', false);
    this.drag(head);
    this.graph = el('canvas', 'db-graph', '', r); this.graph.width = 600; this.graph.height = 96; this.g = this.graph.getContext('2d')!;
    this.body = el('div', 'db-body', '', r);
    const tabs = el('div', 'db-tabs', '', this.body);
    for (const [id, label] of [['perf', 'Frame'], ['sys', 'Systems'], ['kart', 'Kart'], ['err', 'Errors']]) {
      const t = (this.tabsEl[id] = el('button', 'db-tab', label, tabs)); t.onclick = () => this.show(id);
      this.panes.set(id, el('div', 'db-pane', '', this.body));
    }
    const P = this.panes.get('perf')!;
    const group = (host: HTMLElement, title: string, keys: [string, string][]) => { el('div', 'db-h', title, host); const g = el('div', 'db-grid', '', host); for (const [k, l] of keys) { el('span', '', l, g); this.rows.set(k, el('span', 'db-v', '', g)); } return g; };
    group(P, 'Frame time ms', [['pct', 'p50 / p95 / p99'], ['worst', 'avg / max'], ['cpu', 'sim / update / render']]);
    group(P, 'Renderer', [['draw', 'draw calls'], ['tri', 'triangles'], ['res', 'geo / tex / prog'], ['mem', 'JS heap'], ['px', 'resolution'], ['gpu', 'GPU']]);
    group(P, 'World', [['tiles', 'tiles'], ['load', 'pending assets'], ['pos', 'x, y, z'], ['ll', 'lat, lon'], ['tile', 'tile / bearing'], ['env', 'env']]);
    this.sysEl = el('div', 'db-list', '', this.panes.get('sys')!);
    const K = this.panes.get('kart')!;
    const kr = el('div', 'db-row', '', K); el('span', 'db-l', 'Follow', kr); this.follow = el('select', 'db-sel', '', kr);
    this.follow.onchange = () => { const gg = (window as any).__game, i = Number(this.follow.value); if (gg?.follow) gg.follow(i); else if (ctx.race) ctx.race.focus = i; this.follow.blur(); };
    this.bar = el('div', 'db-inputs', '', K); for (let i = 0; i < 3; i++) el('i', '', '', el('span', '', '', this.bar));
    this.kartEl = group(K, 'State', [['k.mode', 'mode'], ['k.speed', 'speed'], ['k.surf', 'surface'], ['k.s', 's / lateral'], ['k.drift', 'drift'], ['k.boost', 'boost'], ['k.air', 'air / slip'], ['k.prog', 'lap / cp / place'], ['k.items', 'coins / items'], ['k.fx', 'effects'], ['k.race', 'race']]);
    this.errEl = el('div', 'db-list db-errs', '', this.panes.get('err')!);

    el('div', 'db-h', 'Views', this.body);
    const vs = el('div', 'db-chips', '', this.body);
    for (const [id, label] of VIEWS) { const b = el('button', 'db-chip', label, vs); b.dataset.v = id; b.onclick = () => { this.flag(id, !this.views.has(id)); b.blur(); }; this.chips.set(id, b); }
    const foot = el('div', 'db-row db-foot', '', this.body);
    this.qual = el('select', 'db-sel', '', foot); this.qual.title = 'Quality';
    for (const q of QUALITY_TIERS) el('option', '', q, this.qual).value = q;
    this.qual.onchange = () => { ctx.setQuality(this.qual.value as QualityTier); this.qual.blur(); };
    const btn = (l: string, fn: () => void, title: string) => { const b = el('button', 'db-chip', l, foot); b.title = title; b.onclick = () => { fn(); b.blur(); }; };
    btn('Copy cam', () => { const c = this.camParam(); void navigator.clipboard?.writeText(c).catch(() => {}); console.log(c); set(this.msEl, 'copied'); }, 'Copy ?cam= parameter');
    btn('Reset', () => { this.count = this.head = 0; }, 'Reset statistics');
    (window as any).__debugOverlay = this;
  }

  private camParam() {
    const c = this.ctx.camera, e = c.matrixWorld.elements, p = c.position;
    return `cam=${[p.x, p.y, p.z, p.x - e[8] * 50, p.y - e[9] * 50, p.z - e[10] * 50].map(f1).join(',')}&fov=${f1(c.fov)}`;
  }
  private drag(h: HTMLElement) {
    h.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      const b = this.root.getBoundingClientRect(), ox = e.clientX - b.left, oy = e.clientY - b.top;
      h.setPointerCapture(e.pointerId);
      const mv = (m: PointerEvent) => Object.assign(this.root.style, { left: `${Math.max(0, m.clientX - ox)}px`, top: `${Math.max(0, m.clientY - oy)}px` });
      const upf = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', upf); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', upf);
    });
  }
  private show(id: string) {
    this.page = id;
    for (const [k, p] of this.panes) { p.style.display = k === id ? '' : 'none'; this.tabsEl[k].classList.toggle('on', k === id); }
    this.hookSystems(id === 'sys'); this.refreshAt = 0;
  }

  /** Set a flag through the game, clearing aliases on the way. */
  private flag(id: string, on: boolean) {
    if (!on) {
      const all = this.ctx.params.debug.has('all') && id !== 'stats';
      if (all) { this.ctx.game.setDebug('all', false); for (const v of ALL_VIEWS) if (v !== id) this.ctx.game.setDebug(v, true); }
      for (const f of [...this.ctx.params.debug]) { const c = canon(f); if (c === id || (id === 'stats' && c === 'fps')) this.ctx.game.setDebug(f, false); }
      if (id !== 'stats') return;
      const s = (window as any).__ui?.settings; if (this.compact && s?.value?.showFps) s.set('showFps', false);
      return;
    }
    this.ctx.game.setDebug(id, true);
  }

  sync(compact: boolean) {
    const want = new Set<string>();
    for (const f of this.ctx.params.debug) { const c = canon(f); if (c) want.add(c); }
    if (want.has('all')) ALL_VIEWS.forEach((v) => want.add(v));
    for (const [v] of VIEWS) { this.views.set(v, want.has(v)); this.chips.get(v)!.classList.toggle('on', want.has(v)); }
    if (this.views.active) this.hookPipe(); else this.unhookPipe();
    this.compact = compact || (!want.has('stats') && want.has('fps'));
    this.root.classList.toggle('db-compact', this.compact);
    const open = want.has('stats') || want.has('fps');
    if (open && !this.shown) {
      this.shown = true; document.body.appendChild(this.root); this.lastT = 0; this.count = this.head = 0;
      this.show(this.ctx.params.raw.get('dbtab') ?? this.page); this.refresh();
      this.raf = requestAnimationFrame(this.loop);
    } else if (!open && this.shown) { this.shown = false; cancelAnimationFrame(this.raf); this.hookSystems(false); this.root.remove(); }
  }

  /** Draw debug geometry after the pipeline, keeping the scene's own counters intact. */
  private hookPipe() {
    const p = this.ctx.services.get('pipeline');
    if (!p || this.pipe?.p === p) return;
    this.unhookPipe();
    const orig = p.render, own = Object.prototype.hasOwnProperty.call(p, 'render'), R = this.ctx.renderer;
    const wrap: RenderPipeline['render'] = (dt, views, time) => {
      orig.call(p, dt, views, time);
      if (!this.views.scene.children.length) return;
      const info = R.info.render, calls = info.calls, tris = info.triangles, auto = R.autoClear, tm = R.toneMapping, sm = R.shadowMap.autoUpdate;
      try {
        R.setRenderTarget(null); R.autoClear = false; R.toneMapping = 0; R.shadowMap.autoUpdate = false;
        const cam = views[0]?.camera ?? this.ctx.camera; this.views.render(cam);
      } finally { R.autoClear = auto; R.toneMapping = tm; R.shadowMap.autoUpdate = sm; info.calls = calls; info.triangles = tris; }
    };
    try { p.render = wrap; this.pipe = { p, orig, own, wrap }; } catch { this.fallbackAttach(); }
  }
  private attached = false;
  private fallbackAttach() { if (!this.attached) { this.attached = true; this.ctx.scene.add(this.views.scene); } }
  private unhookPipe() {
    const h = this.pipe; if (!h) return;
    if (h.p.render === h.wrap) { if (h.own) h.p.render = h.orig; else delete (h.p as any).render; }
    this.pipe = null;
  }

  private hookSystems(on: boolean) {
    this.unhookSys.forEach((f) => f()); this.unhookSys = []; this.timing.clear(); this.sysFrames = 0;
    if (!on) return;
    const wrap = (o: any, key: string, name: string) => {
      const fn = o?.[key]; if (typeof fn !== 'function') return;
      const own = Object.prototype.hasOwnProperty.call(o, key), T = this.timing;
      T.set(name, T.get(name) ?? 0);
      const w = function (this: unknown, ...a: unknown[]) { const t = performance.now(); try { return fn.apply(this, a); } finally { T.set(name, (T.get(name) ?? 0) + performance.now() - t); } };
      try { o[key] = w; } catch { return; }
      this.unhookSys.push(() => { if (o[key] === w) { if (own) o[key] = fn; else delete o[key]; } });
    };
    for (const s of (this.app.systems ?? []) as GameSystem[]) if (s.id !== 'debug-overlay') { wrap(s, 'update', s.id); wrap(s, 'lateUpdate', s.id); }
    wrap(this.app.streamer, 'update', 'streamer'); wrap(this.app.landmarks, 'update', 'landmarks');
  }

  raceChanged() { this.views.reset(this.ctx.race); this.follow.replaceChildren(); this.refreshAt = 0; }
  raceEnded() { this.views.reset(null); }

  frame(f: FrameInfo) {
    if (!this.shown && !this.views.active) return;
    this.frameNo = f.frame;
    if (this.views.active) { if (!this.attached) this.hookPipe(); this.views.frame(f); }
    if (!this.shown) return;
    const now = performance.now(), p: Perf | undefined = this.app.perf;
    // In manual mode time is stepped, so sample the work itself.
    const dt = this.app.manual ? (p ? p.simMs + p.updateMs + p.renderMs : f.dt * 1000) : this.lastT ? now - this.lastT : 0;
    this.lastT = now;
    if (dt > 0 && dt < 2000) { this.ms[this.head] = dt; this.head = (this.head + 1) % N; if (this.count < N) this.count++; }
    if (p) { const k = this.avg.rnd ? 0.1 : 1; this.avg.sim += (p.simMs - this.avg.sim) * k; this.avg.upd += (p.updateMs - this.avg.upd) * k; this.avg.rnd += (p.renderMs - this.avg.rnd) * k; }
    this.sysFrames++;
    if (this.app.manual) this.refresh();
  }
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (t >= this.refreshAt) { this.refreshAt = t + 250; this.refresh(); }
  };

  private row(k: string, v: string, warn = false) { const e = this.rows.get(k)!; set(e, v); if (e.classList.contains('warn') !== warn) e.classList.toggle('warn', warn); }

  private refresh() {
    const ctx = this.ctx, p: Perf = this.app.perf ?? { fps: 0, frameMs: 0, simMs: 0, updateMs: 0, renderMs: 0, drawCalls: ctx.renderer.info.render.calls, triangles: ctx.renderer.info.render.triangles };
    const n = Math.min(this.count, 60); let sum = 0;
    for (let i = 1; i <= n; i++) sum += this.ms[(this.head - i + N) % N];
    const avg = n ? sum / n : 0, target = 1000 / (ctx.quality.targetFps || 60);
    set(this.fpsEl, avg ? String(Math.round(1000 / avg)) : '–');
    this.fpsEl.dataset.s = avg > target * 1.6 ? 'bad' : avg > target * 1.15 ? 'mid' : 'ok';
    set(this.msEl, `${f1(avg)} ms · ${ctx.quality.tier}${ctx.game.paused ? ' · paused' : ''}${this.app.manual ? ' · manual' : ''}`);
    this.drawGraph(target);
    if (this.compact) return;
    if (this.qual.value !== ctx.quality.tier) this.qual.value = ctx.quality.tier;
    const errs = this.errors();
    set(this.tabsEl.err, errs.length ? `Errors ${errs.length}` : 'Errors'); this.tabsEl.err.classList.toggle('bad', errs.length > 0);

    if (this.page === 'perf') {
      const [a, b, c] = percentiles(this.ms, this.count, [0.5, 0.95, 0.99]);
      let tot = 0, max = 0; for (let i = 0; i < this.count; i++) { tot += this.ms[i]; if (this.ms[i] > max) max = this.ms[i]; }
      this.row('pct', `${f1(a)} / ${f1(b)} / ${f1(c)}`, b > target * 1.25); this.row('worst', `${f1(this.count ? tot / this.count : 0)} / ${f1(max)}`);
      this.row('cpu', `${f2(this.avg.sim)} / ${f2(this.avg.upd)} / ${f2(this.avg.rnd)}`, this.avg.sim + this.avg.upd + this.avg.rnd > target);
      this.row('draw', String(p.drawCalls), p.drawCalls > 1200); this.row('tri', big(p.triangles), p.triangles > 6.5e6);
      const info = ctx.renderer.info; this.row('res', `${info.memory.geometries} / ${info.memory.textures} / ${info.programs?.length ?? 0}`);
      const mem = (performance as any).memory; this.row('mem', mem ? `${Math.round(mem.usedJSHeapSize / 1048576)} MB of ${Math.round(mem.jsHeapSizeLimit / 1048576)}` : 'n/a');
      const cv = ctx.renderer.domElement; this.row('px', `${cv.width}×${cv.height} @${f2(ctx.renderer.getPixelRatio())}`);
      if (!this.gpu) { try { const gl = ctx.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \(|\)$/g, '').replace(/ANGLE Metal Renderer: /, ''); } catch { this.gpu = '?'; } }
      this.row('gpu', this.gpu);
      const s = ctx.streamer.stats(); this.row('tiles', `${s.loaded} loaded · ${s.pending} pending · ${s.memoryMB} MB`, (s.errors ?? 0) > 0);
      this.row('load', String(ctx.assets?.pending ?? 0));
      const cam = ctx.camera, f: any = this.app.frame?.focus ?? cam.position, e = cam.matrixWorld.elements;
      this.row('pos', `${f1(f.x)}, ${f1(f.y)}, ${f1(f.z)}`); this.row('ll', `${toLat(f.z).toFixed(5)}, ${toLon(f.x).toFixed(5)}`);
      this.row('tile', `${tileId(Math.floor(f.x / TILE_SIZE), Math.floor(f.z / TILE_SIZE))} / ${Math.round(headingToBearing(Math.atan2(e[8], e[10])))}°`);
      const h = ((ctx.env.timeOfDay % 24) + 24) % 24;
      this.row('env', `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} ${ctx.env.weather}${ctx.env.indoor ? ` in ${f1(ctx.env.indoor)}` : ''} #${this.frameNo}`);
    } else if (this.page === 'sys') {
      const fr = Math.max(1, this.sysFrames), list = [...this.timing].map(([k, v]) => [k, v / fr] as const).sort((x, y) => y[1] - x[1]).slice(0, 16);
      for (const k of this.timing.keys()) this.timing.set(k, 0); this.sysFrames = 0;
      const top = Math.max(1, list[0]?.[1] ?? 1);
      this.sysEl.replaceChildren(...(list.length ? list.map(([k, v]) => { const d = el('div', 'db-sys'); d.style.setProperty('--w', `${(v / top) * 100}%`); el('span', '', k, d); el('span', 'db-v', `${f2(v)} ms`, d); return d; }) : [el('div', '', 'No timings available')]));
    } else if (this.page === 'kart') this.kart(ctx.race);
    else {
      const sig = String(errs.length);
      if (this.errEl.dataset.n !== sig) { this.errEl.dataset.n = sig; this.errEl.replaceChildren(...(errs.length ? errs.slice(-20).reverse().map((e) => { const d = el('div'); el('b', '', e.source, d); d.append(' ' + e.message); return d; }) : [el('div', '', 'No errors.')])); }
    }
  }
  private errors(): Err[] { return [...((this.app.errors ?? []) as Err[]), ...this.extra, ...this.views.errors.map((m) => ({ source: 'debug', message: m }))]; }

  private kart(r: RaceSession | null) {
    this.kartEl.style.opacity = r ? '' : '0.4';
    if (!r) { for (const k of this.rows.keys()) if (k.startsWith('k.')) this.row(k, '–'); return; }
    const ks = r.sim.karts;
    if (this.follow.length !== ks.length) this.follow.replaceChildren(...ks.map((k, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: `${i} ${k.name} (${k.kind})` })));
    if (this.follow.value !== String(r.focus)) this.follow.value = String(r.focus);
    const k = ks[r.focus]; if (!k) return;
    const [thr, brk, st] = this.bar.querySelectorAll<HTMLElement>('i'), inp = k.prevInput;
    thr.style.transform = `scaleX(${inp?.throttle ?? 0})`; brk.style.transform = `scaleX(${inp?.brake ?? 0})`; st.style.left = `${(50 - k.steer * 46).toFixed(0)}%`;
    this.row('k.mode', `${k.mode}${this.ctx.game.traversal ? ` · ${this.ctx.game.traversal.id}` : ''}${k.attachment ? ` · ${k.attachment}` : ''}${k.stuckTime > 0.5 ? ` · stuck ${f1(k.stuckTime)}s` : ''}`, k.stuckTime > 0.5 || k.mode === 'respawn');
    this.row('k.speed', `${f1(k.speed)} m/s · ${Math.round(k.speed * 3.6)} km/h`);
    this.row('k.surf', `${k.surface}${k.offroad > 0 ? ` off ${f2(k.offroad)}` : ''} @${f2(k.groundY)}`);
    this.row('k.s', `${f1(k.s)} / ${f1(k.lateral)}${k.route && k.route !== 'main' ? ` ${k.route}` : ''}`);
    this.row('k.drift', k.drift.active || k.drift.hopping ? `${k.drift.hopping ? 'hop' : k.drift.dir > 0 ? 'left' : 'right'} L${k.drift.level} ${f2(k.drift.charge)}` : '–');
    this.row('k.boost', k.boost.time > 0 ? `${k.boost.source} ${f2(k.boost.time)}s ×${f2(k.boost.power)}` : '–');
    this.row('k.air', `${f2(k.airTime)}s / ${f2(k.slipstream)}${k.trick ? ' trick' : ''}`);
    const g = k.progress; this.row('k.prog', `${g.lap + 1}/${r.sim.status.laps} · ${g.checkpoint} · P${g.place}${g.wrongWay ? ' WRONG WAY' : ''}${g.finished ? ' done' : ''}`, g.wrongWay);
    this.row('k.items', `${k.coins} · ${k.items.map((i) => (i ? `${i.id}×${i.count}` : '–')).join(' | ')}`);
    this.row('k.fx', k.effects.map((e) => `${e.kind} ${f1(e.time)}`).join(', ') || '–');
    const S = r.sim.status; this.row('k.race', `${r.track.def.id} · ${r.sim.config.mode} · ${S.phase} ${f1(S.clock)}s`);
  }

  private drawGraph(target: number) {
    const g = this.g, W = this.graph.width, H = this.graph.height, n = 200, top = target * 3, bw = W / n;
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < Math.min(n, this.count); i++) {
      const v = this.ms[(this.head - 1 - i + N) % N], h = Math.max(1, Math.min(H, (v / top) * H));
      g.fillStyle = v > target * 2 ? '#FF6A4D' : v > target * 1.25 ? '#FFB21E' : '#5BD39A';
      g.fillRect(W - (i + 1) * bw, H - h, bw - 0.6, h);
    }
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, H - H / 3, W, 1.5);
  }

  dispose() { this.shown = false; cancelAnimationFrame(this.raf); this.hookSystems(false); this.unhookPipe(); this.views.clear(); this.views.scene.removeFromParent(); this.root.remove(); delete (window as any).__debugOverlay; }
}
