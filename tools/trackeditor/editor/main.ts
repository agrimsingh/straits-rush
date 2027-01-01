import { compileTrack, hostCompileOptions, type CompileOptions, type Track, type TrackKind, type TrackSpec } from '../../../src/sim/track';
import { provingSpec } from '../../../src/sim/track/fixtures/proving';
import { normPoint } from '../../../src/sim/track/layout';
import { loadWorld } from '../../../src/sim/world';
import { listSpecs } from '../../../src/tracks/registry';
import { City, worldTransform, type View } from './city';
import { Drive } from './drive';
import * as M from './model';
import { BRANCH_COLOR, drawTrack, FEATURE_COLOR, isIntrusion, KIND_COLOR, quad, sx, sy, type Layers } from './render';

type Tool = 'select' | 'point' | M.FeatureKind;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('map'), ctx = canvas.getContext('2d')!;
const back = document.createElement('canvas'), bctx = back.getContext('2d')!;
const KEY = 'straits-rush.track-editor';

const specs = [...listSpecs()].sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden) || (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
if (!specs.some((s) => s.id === provingSpec.id)) specs.push(provingSpec);

let hist = new M.History(M.newSpec());
let track: Track | null = null, feats: M.Placed[] = [], failure = '', compileMs = 0;
let sel: M.Sel | null = null, path = 'main', tool: Tool = 'select';
let city: City | null = null, cityNote = 'Loading city…', worldReady = false;
let drive: Drive | null = null, before: View | null = null;
const view: View = { x: 0, z: 0, k: 1, w: 800, h: 600 };
const layers: Layers = { corners: true, lines: false, labels: true };
let dpr = 1, dirty = true, backKey = '', cityRev = 0;
const redraw = () => { dirty = true; };
const spec = () => hist.spec;

// ------------------------------------------------------------ compile
const opts = (): CompileOptions => hostCompileOptions(spec());
function compile(quick = false) {
  const t0 = performance.now();
  try {
    track = compileTrack(M.clone(spec()), quick ? { ...opts(), geometryOnly: true } : opts());
    feats = M.placed(spec(), track.data); failure = '';
  } catch (e) { failure = e instanceof Error ? e.message : String(e); }
  compileMs = performance.now() - t0;
  if (!quick) slow = compileMs > 60;
  banner(failure && `Can't compile: ${failure}`);
  redraw();
  if (!quick) { panels(); try { localStorage.setItem(KEY, JSON.stringify(spec())); } catch { /* storage full */ } }
}
function banner(msg: string, ms = 0) {
  const b = $('banner'); b.textContent = msg; b.style.display = msg ? 'block' : 'none';
  if (msg && ms) setTimeout(() => { if (b.textContent === msg) banner(failure && `Can't compile: ${failure}`); }, ms);
}
function edit(f: () => void) { hist.push(); f(); compile(); }

function load(s: TrackSpec) {
  stopDrive();
  if (hist.canUndo) { hist.push(); hist.spec = M.clone(s); } else hist = new M.History(M.clone(s));
  sel = null; path = 'main'; track = null; feats = [];
  $<HTMLSelectElement>('pick').value = specs.some((q) => q.id === s.id) ? s.id : '';
  compile(); fit();
}
function fit() {
  if (track) {
    const b = track.data.bounds;
    view.x = (b.minX + b.maxX) / 2; view.z = (b.minZ + b.maxZ) / 2;
    view.k = Math.min(view.w / (b.maxX - b.minX + 120), view.h / (b.maxZ - b.minZ + 120));
  }
  redraw();
}

// ------------------------------------------------------------ panels
function el<K extends 'div' | 'p' | 'span' | 'label' | 'li' | 'button' | 'input' | 'select' | 'option' | 'a'>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag) as HTMLElementTagNameMap[K]; Object.assign(e as object, props); e.append(...kids); return e;
}
type Field = { key: string; label?: string; type?: 'number' | 'text' | 'check'; options?: readonly string[]; hint?: string; step?: number; min?: number };
function fields(box: HTMLElement, get: () => object, mut: () => object, list: Field[]) {
  for (const f of list) {
    const cur = (get() as Record<string, unknown>)[f.key];
    let inp: HTMLInputElement | HTMLSelectElement;
    if (f.options) {
      const s = el('select', {}, el('option', { value: '', textContent: f.hint ?? '(inherit)' }), ...f.options.map((o) => el('option', { value: o, textContent: o })));
      s.value = cur === undefined ? '' : String(cur); inp = s;
    } else {
      const i = el('input', { type: f.type === 'check' ? 'checkbox' : f.type ?? 'number' });
      if (f.type === 'check') i.checked = !!cur;
      else { i.value = cur === undefined ? '' : String(cur); i.placeholder = f.hint ?? ''; }
      if (i.type === 'number') { i.step = String(f.step ?? 1); if (f.min !== undefined) i.min = String(f.min); }
      inp = i;
    }
    inp.dataset.field = f.key;
    inp.addEventListener('change', () => {
      const v = f.type === 'check' ? ((inp as HTMLInputElement).checked || undefined) : inp.value === '' ? undefined : (f.options || f.type === 'text') ? inp.value : Number(inp.value);
      if (v === undefined && (f.key === 'x' || f.key === 'z' || f.key === 'at')) { inp.value = String(cur); return; }
      hist.push();
      const o = mut() as Record<string, unknown>;
      if (f.key === 'lift' && v !== undefined) delete o.y;
      if (f.key === 'y' && v !== undefined) delete o.lift;
      M.setField(o, f.key, v);
      compile();
    });
    box.append(el('label', { className: 'row' }, el('span', { textContent: f.label ?? f.key }), inp));
  }
}
const KINDS = Object.keys(KIND_COLOR) as TrackKind[];
const FEATURE_FIELDS: Record<M.FeatureKind, Field[]> = {
  boostPads: [{ key: 'width', hint: 'auto', min: 1 }, { key: 'length', hint: 'auto', min: 1 }, { key: 'duration', hint: 'auto', step: 0.1, min: 0 }, { key: 'mult', hint: 'auto', step: 0.05, min: 0 }],
  ramps: [{ key: 'width', hint: 'full road', min: 1 }, { key: 'length', hint: 'auto', min: 1 }, { key: 'height', hint: '1.2', step: 0.1, min: 0 }, { key: 'launch', hint: 'auto', min: 0 }, { key: 'boost', type: 'check' }, { key: 'glide', type: 'check' }],
  itemRows: [{ key: 'count', hint: 'auto', min: 1 }, { key: 'spacing', hint: '3', step: 0.5, min: 0.5 }, { key: 'double', type: 'check' }],
};

function inspector() {
  const box = $('insp'); box.replaceChildren();
  const s = sel;
  if (!s) { box.append(el('div', { className: 'dim', textContent: 'Click a control point, pad, ramp or item row. Double-click the map to add a point.' })); return; }
  if (s.type === 'point') {
    const p = M.pointAt(spec(), s.path, s.i);
    if (!p) { sel = null; return inspector(); }
    const tp = track?.data.paths.find((q) => q.id === s.path);
    const m = tp ? tp.samples.reduce((a, b) => (Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < Math.hypot(a.pos.x - p.x, a.pos.z - p.z) ? b : a)) : null;
    box.append(el('p', { textContent: `${s.path} · point ${s.i}${p.id ? ` · ${p.id}` : ''}` }));
    fields(box, () => p, () => M.editPoint(spec(), s.path, s.i), [
      { key: 'x', step: 0.5 }, { key: 'z', step: 0.5 },
      { key: 'width', hint: m ? `inherit (${M.r1(m.halfWidth * 2)})` : 'inherit', min: 2 },
      { key: 'lift', hint: 'interpolate', step: 0.5 },
      ...(p.y !== undefined ? [{ key: 'y', step: 0.5 }] : []),
      { key: 'radius', hint: 'default', min: 0 },
      { key: 'kind', options: KINDS, hint: m ? `(inherit: ${m.kind})` : '(inherit)' },
      { key: 'bank', hint: 'auto' }, { key: 'pin', type: 'check' },
    ]);
    if (m) box.append(el('p', { className: 'dim', textContent: `Compiled: s ${Math.round(m.s)} m, y ${m.pos.y.toFixed(1)} m, grade ${(m.grade * 100).toFixed(1)}%` }));
  } else {
    const f = M.featureList(spec(), s.kind, s.extra)[s.i];
    if (!f) { sel = null; return inspector(); }
    box.append(el('p', { textContent: `${M.FEATURE_LABEL[s.kind]} on ${f.path ?? 'main'}${s.extra ? ' (added to generated)' : ''}` }));
    const get = () => f;
    if (typeof f.at === 'number') fields(box, get, get, [{ key: 'at', label: s.kind === 'ramps' ? 'lip at' : 'at' }]);
    else box.append(el('div', { className: 'row' }, el('span', { textContent: 'at' }), el('span', { className: 'dim', textContent: `${JSON.stringify(f.at)} (drag to move)` })));
    fields(box, get, get, [{ key: 'offset', hint: '0 (+ left)', step: 0.5 }, ...FEATURE_FIELDS[s.kind]]);
  }
  box.append(el('button', { id: 'del', textContent: 'Delete', onclick: remove }));
}

function panels() {
  inspector();
  const d = track?.data, issues = d?.issues ?? [];
  const hits = issues.filter(isIntrusion).length;
  $('issues-h').textContent = `Warnings (${issues.length})${hits ? ` · ${hits} intrusion${hits > 1 ? 's' : ''}` : ''}`;
  const sorted = [...issues].sort((a, b) => Number(isIntrusion(b)) - Number(isIntrusion(a)));
  $('issues').replaceChildren(...(issues.length ? sorted.map((i) => el('li', {
    className: isIntrusion(i) ? 'error' : i.level, textContent: i.message, title: i.code,
    onclick: () => { if (track && i.s !== undefined) { const q = track.pointAt(i.path ?? 0, i.s); view.x = q.x; view.z = q.z; view.k = Math.max(view.k, 1.5); redraw(); } },
  })) : [el('li', { className: 'dim', textContent: worldReady ? 'None' : 'None yet. Loading the world for intrusion checks…' })]));

  if (!M.pathIds(spec()).includes(path)) path = 'main';
  $('paths').replaceChildren(...M.pathIds(spec()).map((id) => {
    const p = d?.paths.find((q) => q.id === id), b = spec().branches?.find((q) => q.id === id);
    const dot = el('span', { className: 'dot' }); dot.style.background = b ? BRANCH_COLOR[b.kind] : '#f0d9b0';
    const info = [b?.kind, p && `${Math.round(p.length)} m`, `${M.pointsOf(spec(), id).length} pts`, p?.branch && `gain ${p.branch.timeGain.toFixed(1)} s`].filter(Boolean).join(' · ');
    return el('li', { className: id === path ? 'on' : '', onclick: () => { path = id; sel = null; panels(); redraw(); } }, dot, id, el('div', { className: 'dim', textContent: info }));
  }));

  const box = $('track'); box.replaceChildren();
  if (d) box.append(el('p', { className: 'dim', textContent: `${Math.round(d.lapLength)} m lap · ${d.corners.length} corners · ${d.pads.length} pads · ${d.ramps.length} ramps · ${d.itemRows.length} item rows · ${Math.round(compileMs)} ms` }));
  fields(box, spec, spec, [{ key: 'id', type: 'text' }, { key: 'name', type: 'text' }, { key: 'laps', min: 1, hint: '3' }]);
  fields(box, () => spec().defaults ?? {}, () => (spec().defaults ??= {}), [{ key: 'width', label: 'def. width', hint: '16', min: 2 }, { key: 'kind', label: 'def. kind', options: KINDS, hint: '(default)' }]);
  fields(box, () => spec().smooth ?? {}, () => (spec().smooth ??= {}), [{ key: 'mode', label: 'smoothing', options: ['fillet', 'spline', 'follow'], hint: '(auto)' }, { key: 'radius', label: 'def. radius', hint: '35', min: 0 }]);
  for (const k of ['boostPads', 'itemRows'] as const) if (!spec()[k] && d) {
    box.append(el('button', { textContent: `Edit generated ${k === 'boostPads' ? 'pads' : 'item rows'}`, title: 'Turns the generated ones into an editable list', onclick: () => edit(() => { M.freezeAuto(spec(), k, d); sel = null; }) }), ' ');
  }
  $<HTMLButtonElement>('undo').disabled = !hist.canUndo; $<HTMLButtonElement>('redo').disabled = !hist.canRedo;
}

function remove() {
  const s = sel; if (!s) return;
  if (s.type === 'feature') { edit(() => { M.deleteFeature(spec(), s); sel = null; }); return; }
  const trial = M.clone(spec()), err = M.deletePoint(trial, s.path, s.i);
  if (err) { banner(err, 3000); return; }
  edit(() => { M.deletePoint(spec(), s.path, s.i); sel = null; });
}
function select(s: M.Sel | null) { sel = s; if (s?.type === 'point') path = s.path; panels(); redraw(); }
function setTool(t: Tool) {
  tool = t;
  document.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  canvas.style.cursor = t === 'select' ? 'default' : 'crosshair';
  help();
}
function help() {
  $('help').textContent = drive ? (drive.auto ? 'Autopilot · wheel zooms · Esc stops' : 'WASD / arrows drive · Space drift · R respawn · Esc stops')
    : tool === 'select' ? 'Drag points or features (zoom in on dense paths) · drag map to pan · wheel zooms · double-click adds a point · Del removes'
    : tool === 'point' ? `Click to add a point to ${path} · Esc done` : `Click the track to place: ${M.FEATURE_LABEL[tool]} · Esc done`;
}

// ------------------------------------------------------------ input
const same = (a: M.Sel | null, b: M.Sel | null) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
const toWorld = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, wx: (x - view.w / 2) / view.k + view.x, wz: (y - view.h / 2) / view.k + view.z }; };

/** Indices of the points shown for a path: dense paths are thinned until zoomed in. */
function shown(id: string): number[] {
  const P = M.pointsOf(spec(), id), out: number[] = [], gap = P.length > 60 ? 16 : 0;
  if (gap && view.k < 0.6) return sel?.type === 'point' && sel.path === id && P[sel.i] ? [sel.i] : [];
  let lx = -1e9, ly = -1e9;
  P.forEach((q, i) => {
    const p = normPoint(q), x = sx(view, p.x), y = sy(view, p.z);
    const keep = !gap || p.id || p.kind || (sel?.type === 'point' && sel.path === id && sel.i === i);
    if (keep || Math.hypot(x - lx, y - ly) >= gap) { out.push(i); lx = x; ly = y; }
  });
  return out;
}
function hitTest(x: number, y: number): { sel: M.Sel | null; feat?: M.Placed } {
  let best: M.Sel | null = null, bd = 10;
  for (const id of M.pathIds(spec())) shown(id).forEach((i) => {
    const p = normPoint(M.pointsOf(spec(), id)[i]), d = Math.hypot(sx(view, p.x) - x, sy(view, p.z) - y) - (id === path ? 2 : 0);
    if (d < bd) { bd = d; best = { type: 'point', path: id, i }; }
  });
  const dense = best && M.pointsOf(spec(), (best as { path: string }).path).length > 60 && !same(best, sel);
  if ((best && !dense) || !track) return { sel: best };
  let feat: M.Placed | undefined; bd = 14;
  for (const f of feats) {
    const q = quad(track, f, 7 / view.k), cx = q.reduce((a, b) => a + b[0], 0) / 4, cz = q.reduce((a, b) => a + b[1], 0) / 4;
    const d = Math.hypot(sx(view, cx) - x, sy(view, cz) - y) - Math.min(8, (f.width * view.k) / 2);
    if (d < bd) { bd = d; feat = f; }
  }
  return feat ? { sel: feat.sel, feat } : { sel: best };
}
function addPoint(x: number, z: number) {
  const p = track?.data.paths.find((q) => q.id === path);
  const ends: [number, number][] | undefined = p?.branch ? [p.samples[0], p.samples[p.samples.length - 1]].map((m) => [m.pos.x, m.pos.z]) : undefined;
  edit(() => { sel = { type: 'point', path, i: M.insertPoint(spec(), path, x, z, ends) }; });
}
function addFeature(kind: M.FeatureKind, x: number, z: number) {
  if (!track) return;
  const n = M.nearest(track, x, z), hw = track.sampleAt(n.path, n.s).halfWidth;
  if (n.dist > hw + 20 / view.k) { banner('Click on the track to place that', 2000); return; }
  const id = track.data.paths[n.path].id;
  edit(() => { sel = M.addFeature(spec(), kind, id, n.s, Math.max(-hw, Math.min(hw, n.offset))); });
}

let drag: { x: number; y: number; vx: number; vz: number; what: M.Sel | null; moved: boolean; ox: number; oz: number; lead: number; feat?: M.Placed } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  (document.activeElement as HTMLElement | null)?.blur?.();
  const { x, y, wx, wz } = toWorld(e);
  canvas.setPointerCapture(e.pointerId);
  drag = { x, y, vx: view.x, vz: view.z, what: null, moved: false, ox: 0, oz: 0, lead: 0 };
  if (drive || e.button !== 0) return;
  if (tool === 'point') { addPoint(wx, wz); drag = null; return; }
  if (tool !== 'select') { addFeature(tool, wx, wz); drag = null; return; }
  const h = hitTest(x, y);
  select(h.sel);
  drag.what = h.sel; drag.feat = h.feat;
  if (h.feat?.auto) banner(h.feat.kind === 'ramps' || h.feat.id.endsWith('-boost') ? 'Generated by another part of the track' : 'Generated automatically. Use the "Edit generated" button to change it.', 2500);
  if (h.sel?.type === 'point') { const p = M.pointAt(spec(), h.sel.path, h.sel.i)!; drag.ox = p.x - wx; drag.oz = p.z - wz; }
  if (h.sel?.type === 'feature' && h.feat && track) {
    const l = track.locateOn(h.feat.path, wx, track.pointAt(h.feat.path, h.feat.s).y, wz, h.feat.s);
    const P = track.data.paths[h.feat.path]; let dl = h.feat.s - l.s;
    if (P.closed) dl -= Math.round(dl / P.length) * P.length;
    drag.lead = dl;
    drag.ox = h.feat.offset - l.offset;
  }
});
canvas.addEventListener('pointermove', (e) => {
  const { x, y, wx, wz } = toWorld(e);
  if (!drive) $('status').textContent = `x ${wx.toFixed(0)}  z ${wz.toFixed(0)}${opts().groundHeight ? `  ground ${opts().groundHeight!(wx, wz).toFixed(1)}` : ''}`;
  if (!drag) return;
  if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 3) return;
  const w = drag.what;
  if (!drag.moved && w) hist.push();
  drag.moved = true;
  if (!w) { if (!drive) { view.x = drag.vx - (x - drag.x) / view.k; view.z = drag.vz - (y - drag.y) / view.k; } redraw(); return; }
  if (w.type === 'point') {
    const p = M.editPoint(spec(), w.path, w.i); p.x = M.r1(wx + drag.ox); p.z = M.r1(wz + drag.oz);
    redraw();
    if (!pending) pending = window.setTimeout(() => { pending = 0; if (drag) compile(slow); }, 30);
  } else if (track && drag.feat) {
    const f = M.featureList(spec(), w.kind, w.extra)[w.i], pi = drag.feat.path, P = track.data.paths[pi];
    const l = track.locateOn(pi, wx, track.pointAt(pi, drag.feat.s).y, wz);
    let s = l.s + drag.lead;
    s = P.closed ? ((s % P.length) + P.length) % P.length : Math.max(0, Math.min(P.length, s));
    f.at = M.r1(s);
    if (w.kind === 'boostPads' || (w.kind === 'ramps' && (f as { width?: number }).width)) f.offset = M.r1(Math.max(-l.halfWidth, Math.min(l.halfWidth, l.offset + drag.ox)));
    drag.feat.s = s; drag.feat.offset = f.offset ?? 0;
    redraw();
  }
});
let pending = 0, slow = false;
const end = () => {
  if (drag?.moved && drag.what) compile();
  drag = null;
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
canvas.addEventListener('dblclick', (e) => { if (drive || tool !== 'select') return; const { x, y, wx, wz } = toWorld(e); if (!hitTest(x, y).sel) addPoint(wx, wz); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { x, y, wx, wz } = toWorld(e);
  view.k = Math.max(0.02, Math.min(30, view.k * Math.exp(-e.deltaY * 0.0015)));
  if (!drive) { view.x = wx - (x - view.w / 2) / view.k; view.z = wz - (y - view.h / 2) / view.k; }
  redraw();
}, { passive: false });

function undo(redo = false) { if (redo ? hist.redo() : hist.undo()) { sel = null; compile(); } }
const HOT: Record<string, Tool> = { KeyV: 'select', KeyP: 'point', KeyB: 'boostPads', KeyR: 'ramps', KeyI: 'itemRows' };
addEventListener('keydown', (e) => {
  if ($<HTMLDialogElement>('dlg').open) return;
  if (drive) { if (e.code === 'Escape') stopDrive(); else { drive.key(e.code, true); e.preventDefault(); } return; }
  if ((e.target as HTMLElement).matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); undo(e.shiftKey || e.code === 'KeyY'); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Delete' || e.code === 'Backspace') remove();
  else if (e.code === 'Escape') { setTool('select'); select(null); }
  else if (e.code === 'KeyF') fit();
  else if (e.code === 'KeyT') startDrive(false);
  else if (HOT[e.code]) setTool(HOT[e.code]);
});
addEventListener('keyup', (e) => drive?.key(e.code, false));
addEventListener('blur', () => drive?.keys.clear());

// ------------------------------------------------------------ test drive
function startDrive(auto: boolean) {
  if (drive) { stopDrive(); return; }
  compile();
  if (!track || failure) return;
  let from: { t: Track; path: number; s: number } | undefined;
  if (sel?.type === 'point') {
    const p = M.pointAt(spec(), sel.path, sel.i)!, pi = track.data.paths.findIndex((q) => q.id === (sel as { path: string }).path);
    if (pi >= 0) { const m = track.data.paths[pi].samples.reduce((a, b) => (Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < Math.hypot(a.pos.x - p.x, a.pos.z - p.z) ? b : a)); from = { t: track, path: pi, s: m.s }; }
  } else if (sel) { const f = feats.find((q) => same(q.sel, sel)); if (f) from = { t: track, path: f.path, s: f.path ? Math.max(0, f.s - 80) : f.s - 80 }; }
  try { drive = new Drive(M.clone(spec()), opts(), auto, from); } catch (e) { banner(`Can't start: ${e instanceof Error ? e.message : e}`, 4000); return; }
  before = { ...view }; view.k = 2.5;
  $(auto ? 'auto' : 'drive').classList.add('on'); $(auto ? 'auto' : 'drive').textContent = 'Stop';
  help();
}
function stopDrive() {
  if (!drive) return;
  drive = null;
  if (before) Object.assign(view, { x: before.x, z: before.z, k: before.k });
  for (const [id, t] of [['drive', 'Test drive'], ['auto', 'Autopilot']]) { $(id).classList.remove('on'); $(id).textContent = t; }
  $('status').textContent = ''; help(); redraw();
}

// ------------------------------------------------------------ draw
function draw() {
  const key = `${spec().inCity},${view.x},${view.z},${view.k},${view.w},${view.h},${dpr},${cityRev}`;
  if (key !== backKey) {
    backKey = key;
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.fillStyle = '#1d2126'; bctx.fillRect(0, 0, view.w, view.h);
    worldTransform(bctx, view, dpr);
    if (city && spec().inCity !== false) city.draw(bctx, view);
    else {
      const g = view.k > 2 ? 10 : view.k > 0.3 ? 50 : 250, x0 = view.x - view.w / 2 / view.k, z0 = view.z - view.h / 2 / view.k, x1 = 2 * view.x - x0, z1 = 2 * view.z - z0;
      bctx.strokeStyle = '#2b3138'; bctx.lineWidth = 1 / view.k; bctx.beginPath();
      for (let x = Math.floor(x0 / g) * g; x < x1; x += g) { bctx.moveTo(x, z0); bctx.lineTo(x, z1); }
      for (let z = Math.floor(z0 / g) * g; z < z1; z += g) { bctx.moveTo(x0, z); bctx.lineTo(x1, z); }
      bctx.stroke();
    }
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (city && layers.labels && spec().inCity !== false) city.labels(bctx, view);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(back, 0, 0);
  if (track) drawTrack(ctx, track, view, dpr, layers, feats, path, (f) => same(f.sel, sel));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (drive) {
    worldTransform(ctx, view, dpr);
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1; ctx.beginPath(); drive.trail.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); ctx.stroke();
    const k = drive.kart, r = Math.max(1, 3 / view.k);
    ctx.translate(k.pos.x, k.pos.z); ctx.rotate(-k.heading); ctx.scale(r, r);
    ctx.fillStyle = '#00e5ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.lineTo(2.2, 2.5); ctx.lineTo(0, 1.5); ctx.lineTo(-2.2, 2.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else {
    for (const id of [...M.pathIds(spec()).filter((q) => q !== path), path]) {
      const P = M.pointsOf(spec(), id).map(normPoint), act = id === path;
      if (act && P.length <= 60) {
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath();
        P.forEach((p, i) => (i ? ctx.lineTo(sx(view, p.x), sy(view, p.z)) : ctx.moveTo(sx(view, p.x), sy(view, p.z))));
        if (id === 'main' && spec().closed !== false) ctx.closePath();
        ctx.stroke(); ctx.setLineDash([]);
      }
      const r = !act ? 3.5 : P.length > 60 ? 3 : 5;
      shown(id).forEach((i) => {
        const p = P[i];
        const on = sel?.type === 'point' && sel.path === id && sel.i === i, x = sx(view, p.x), y = sy(view, p.z);
        ctx.fillStyle = on ? '#ff8a2a' : p.kind ? KIND_COLOR[p.kind] : '#fff'; ctx.strokeStyle = on ? '#fff' : '#111'; ctx.lineWidth = on ? 2.5 : 1.5;
        ctx.beginPath(); ctx.arc(x, y, on ? 8 : r, 0, 7); ctx.fill(); ctx.stroke();
        if (act && layers.labels && p.id && (view.k > 1.2 || on)) { ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#cfd6de'; ctx.fillText(p.id, x + 9, y - 6); }
      });
    }
  }
  // scale bar
  const m = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((q) => q * view.k > 70) ?? 5000;
  ctx.fillStyle = '#e3e7ec'; ctx.fillRect(12, 24, m * view.k, 3); ctx.font = '11px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`${m} m   N ↑${cityNote ? `   ${cityNote}` : ''}`, 12, 18);
}
let last = performance.now();
function frame(now: number) {
  const dt = (now - last) / 1000; last = now;
  if (drive) {
    drive.advance(dt);
    const k = drive.kart; view.x = k.pos.x; view.z = k.pos.z; dirty = true;
    $('status').textContent = `${Math.round(k.speed * 3.6)} km/h · ${k.mode} · y ${k.pos.y.toFixed(1)} · ${drive.time.toFixed(1)} s`;
  }
  if (dirty) { dirty = false; draw(); }
  requestAnimationFrame(frame);
}
function resize() {
  const r = $('stage').getBoundingClientRect(); dpr = devicePixelRatio || 1; view.w = r.width; view.h = r.height;
  canvas.width = back.width = Math.round(r.width * dpr); canvas.height = back.height = Math.round(r.height * dpr); redraw();
}
new ResizeObserver(resize).observe($('stage'));

// ------------------------------------------------------------ wiring
const pick = $<HTMLSelectElement>('pick');
pick.append(el('option', { value: '', textContent: '(custom track)' }), ...specs.map((s) => el('option', { value: s.id, textContent: `${s.name}${s.hidden ? ' (hidden)' : ''}` })));
pick.onchange = () => { const s = specs.find((q) => q.id === pick.value); if (s) load(s); pick.blur(); };
$('new').onclick = () => load(M.newSpec(Math.round(view.x), Math.round(view.z)));
const file = $<HTMLInputElement>('file');
const openFile = async (f?: File) => { if (!f) return; try { load(M.parseSpec(await f.text())); } catch (e) { banner(`Can't open ${f.name}: ${e instanceof Error ? e.message : e}`, 5000); } };
$('open').onclick = () => file.click();
file.onchange = () => { void openFile(file.files?.[0]); file.value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); void openFile(e.dataTransfer?.files[0]); });
$('export').onclick = () => {
  const a = el('a', { href: URL.createObjectURL(new Blob([M.format(spec()) + '\n'], { type: 'application/json' })), download: `${spec().id || 'track'}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const dlg = $<HTMLDialogElement>('dlg'), text = $<HTMLTextAreaElement>('text');
$('json').onclick = () => { text.value = M.format(spec()); $('dlg-err').textContent = ''; dlg.showModal(); };
$('close').onclick = () => dlg.close();
$('copy').onclick = () => { void navigator.clipboard.writeText(text.value); };
$('apply').onclick = () => {
  try { const s = M.parseSpec(text.value); stopDrive(); const other = s.id !== spec().id; hist.push(); hist.spec = s; sel = null; compile(); if (other) fit(); dlg.close(); }
  catch (e) { $('dlg-err').textContent = e instanceof Error ? e.message : String(e); }
};
document.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => (b.onclick = () => { stopDrive(); setTool(b.dataset.tool as Tool); }));
$('undo').onclick = () => undo(); $('redo').onclick = () => undo(true); $('fit').onclick = fit;
$('drive').onclick = () => startDrive(false); $('auto').onclick = () => startDrive(true);
for (const k of Object.keys(layers) as (keyof Layers)[]) {
  const i = el('input', { type: 'checkbox', checked: layers[k] });
  i.onchange = () => { layers[k] = i.checked; cityRev++; redraw(); i.blur(); };
  $('layers').append(el('label', {}, i, ` ${k === 'lines' ? 'racing line' : k}`));
}

const legend = (label: string, col: string) => { const d = el('span', { className: 'dot' }); d.style.background = col; return el('span', {}, d, label); };
$('legend').append(legend('pad', FEATURE_COLOR.boostPads), legend('ramp', FEATURE_COLOR.ramps), legend('items', FEATURE_COLOR.itemRows), ...(['road', 'deck', 'bridge', 'water', 'glide'] as const).map((k) => legend(k, KIND_COLOR[k])));
resize(); setTool('select');
const want = new URLSearchParams(location.search).get('track');
let first = specs.find((s) => s.id === want);
if (!first) { try { const saved = localStorage.getItem(KEY); if (saved) first = M.parseSpec(saved); } catch { /* ignore a bad draft */ } }
load(first ?? specs[0]);
requestAnimationFrame(frame);
City.load(() => { cityRev++; redraw(); }).then((c) => {
  city = c; cityNote = c ? 'Loading world…' : 'No city data (run npm run sync-assets)'; cityRev++; redraw();
}).catch((e) => { cityNote = `City data failed: ${e?.message ?? e}`; redraw(); }).then(() => loadWorld()).then(() => {
  worldReady = true; if (city) cityNote = '';
  compile();
});

// Handle for browser tests and the console.
Object.assign(window, { editor: { view, get spec() { return spec(); }, get track() { return track; }, get sel() { return sel; }, get feats() { return feats; }, get drive() { return drive; }, get city() { return city; }, get worldReady() { return worldReady; }, load, fit, select, redraw } });
