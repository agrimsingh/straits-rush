/** The full-screen city map. */
import './map.css';
import { fmtDist, fmtTime, h, text, timeLabel, toggle } from '../core/dom';
import { navItem, type NavEvent } from '../core/nav';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { button } from '../core/widgets';
import { errandKind, goldFor } from './cruise';
import { bbox, clamp, project, wrapAngle, type Box } from './geom';
import { glyphSvg } from './icons';
import { LAYERS, repeats, type Course, type LayerId, type Marker, type PlayerPose } from './model';
import type { Train } from './mrt';
import { districtAt } from './places';
import { kit } from './shared';
import { markerColor, Painter } from './render';

/** Hints given up first when the bar is tight. */
const SPARE = ['tabNext', 'zoomIn', 'alt2'];
type Zone = 'map' | 'list' | 'card';
interface Cam { x: number; z: number; s: number }
const on = (v: unknown) => v !== undefined && v !== null && v !== '0' && v !== 'false' && v !== false;
const ic = (n: string) => h('span.mp-icw', { html: glyphSvg(n) });

/** Remembered between openings. */
const memory: { layers: Record<LayerId, boolean> | null; scale: number } = { layers: null, scale: 0 };

export async function createMapScreen(ui: Ui, params: Record<string, any>, handle: ScreenHandle): Promise<Screen> {
  const K = kit(ui), M = K.model;
  // Give real data a brief head start; otherwise open on the sketch and swap in.
  if (!M.settled) await Promise.race([M.loaded, new Promise((r) => setTimeout(r, ui.demo ? 8000 : 600))]);
  if (ui.demo) await Promise.race([M.roadsReady, new Promise((r) => setTimeout(r, 5000))]);
  M.refresh();
  const still = () => ui.settings.value.reducedMotion;
  const roaming = ui.flow.roaming;
  const me: PlayerPose | null = M.player();
  /** Opened during a race: a view of the course only. */
  const course = !roaming && M.edge?.mode === 'race' ? M.edge.bounds : null;
  const downtown = { x: 0, z: -200 };
  const origin = me ?? { x: downtown.x, z: downtown.z };

  const layers: Record<LayerId, boolean> = { ...(memory.layers && !ui.demo ? memory.layers : { tracks: true, mrt: false, landmarks: true, errands: true, collectibles: true }) };
  if (params.mrt !== undefined) layers.mrt = on(params.mrt);
  if (course) for (const k of Object.keys(layers) as LayerId[]) layers[k] = false;
  let diagram = params.mode === 'diagram' || params.mode === 'schematic' || on(params.diagram) || params.mrt === 'diagram';
  let tab: LayerId | 'all' = 'all';
  let sel: Marker | null = null, hover: Marker | null = null, line: string | null = null;
  let zone: Zone = 'map', query = '', t = 0, dirty = true, disposed = false;
  let trains: Train[] = [], trainClock = -1;
  const painter = new Painter(M, K.pal);

  // ---------- DOM
  const baseC = h('canvas.mp-base'), overC = h('canvas.mp-over');
  const bg = baseC.getContext('2d', { alpha: false })!, g = overC.getContext('2d')!;
  const reticle = h('div.mp-reticle');
  const where = h('div.mp-where');
  const view = navItem(h('div.mp-view', { 'data-noclick': '', 'aria-label': 'City map' }, baseC, overC, where), { id: 'view', group: 'view', onFocus: () => setZone('map') });
  view.setAttribute('role', 'application');
  view.appendChild(reticle);

  const subtitle = h('div.mp-sub');
  const tabs = h('div.mp-tabs', { role: 'tablist' });
  const search = h('input.mp-search', { type: 'search', placeholder: 'Find a place', 'aria-label': 'Find a place', autocomplete: 'off', spellcheck: 'false' });
  const searchWrap = h('label.mp-searchwrap', null, ic('search'), search);
  const list = h('div.mp-list', { role: 'list' });
  const closeBtn = h('button.mp-iconbtn.mp-close', { type: 'button', 'aria-label': 'Close map', html: glyphSvg('back'), onclick: () => { ui.sfx('back'); close(); } });
  const attr = h('div.mp-attr', null, '© OpenStreetMap contributors (ODbL) · Rail: LTA DataMall, Singapore Open Data Licence');
  const fold = h('button.mp-fold', { type: 'button', 'aria-label': 'Show or hide the list', 'aria-expanded': 'true', html: glyphSvg('fold'), onclick: () => setFold(!el.classList.contains('is-folded')) });
  const side = h('aside.mp-side', null, fold, h('header.mp-head', null, closeBtn, h('div', null, h('h1', null, course ? 'Course map' : 'City map'), subtitle)), searchWrap, tabs, list, attr);

  if (course) list.after(h('div.mp-edgekey', null, ...[['in', 'Course'], ['line', 'Edge of the course'], ['out', 'Out of bounds']].map(([k, t]) => h('div', null, h(`i.${k}`), t))));
  const card = h('section.mp-card');
  const bar = h('div.mp-bar');
  const legend = h('div.mp-legend');
  const scaleBar = h('i'), scaleTxt = h('span');
  const foot = h('div.mp-foot', null, h('div.mp-scale', null, scaleBar, scaleTxt, h('b.mp-north', null, 'N')));
  const tool = (icon: string, label: string, fn: () => void) => h('button.mp-iconbtn', { type: 'button', title: label, 'aria-label': label, html: glyphSvg(icon), onclick: fn });
  const tools = h('div.mp-tools', null, tool('plus', 'Zoom in', () => zoomBy(1.6)), tool('minus', 'Zoom out', () => zoomBy(1 / 1.6)),
    me ? tool('locate', 'Centre on me', () => { setDiagram(false); fly({ x: me.x, z: me.z, s: Math.max(goal.s, 0.45) }); ui.sfx('select'); }) : null,
    tool('fit', course ? 'Show whole course' : 'Show whole city', () => { fly(overview()); ui.sfx('select'); }));
  const stage = h('div.mp-stage', null, view, bar, legend, h('div.mp-dock', null, tools, foot), card);
  const el = h('div.mp-screen', { 'data-zone': zone, class: course ? 'is-course' : '' }, stage, side);

  // ---------- camera
  let W = 800, H = 600, dpr = 1, U = 1, OX = 400, OY = 300, mobile = false, sheet = 0;
  const cam: Cam = { x: 0, z: 0, s: 0.3 };
  const goal: Cam = { ...cam };
  let vel = { x: 0, y: 0 }, saved: Cam | null = null;
  const diagramBox = (): Box => {
    const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const s of M.net.stations) { b.x0 = Math.min(b.x0, s.sx); b.x1 = Math.max(b.x1, s.sx); b.z0 = Math.min(b.z0, s.sz); b.z1 = Math.max(b.z1, s.sz); }
    return b;
  };
  const limits = () => (diagram ? diagramBox() : M.city.bounds);
  const usable = () => ({ w: Math.max(200, W - (mobile ? 0 : 60)), h: Math.max(160, H - (mobile ? sheet + 70 : 120)) });
  const fitBox = (b: Box, pad = 1.1, max = 1.4): Cam => { const u = usable(); return { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, s: clamp(Math.min(u.w / ((b.x1 - b.x0) * pad), u.h / ((b.z1 - b.z0) * pad)), 0.05, max) }; };
  const minS = () => (diagram ? Math.min(0.3, overview().s * 0.7) : clamp(Math.min(W / (limits().x1 - limits().x0), H / (limits().z1 - limits().z0)) * 0.8, 0.08, 0.4));
  const maxS = () => (diagram ? 1.2 : 3);
  const overview = (): Cam => {
    if (diagram) {
      if (mobile) return fitBox(diagramBox(), 1.05);
      const L = rectOf(legend), left = W > H * 1.6 ? L.r * 0.8 : 90 * U, right = 90 * U;
      return fitIn(diagramBox(), { x: left, y: 125 * U, w: W - left - right, h: H - 235 * U }, 1);
    }
    if (course) return fitBox({ x0: course.minX, z0: course.minZ, x1: course.maxX, z1: course.maxZ }, 1.2, 2);
    const B = M.city.bounds;
    return fitBox({ x0: Math.max(B.x0, -1750), x1: Math.min(B.x1, 1900), z0: Math.max(B.z0, -1900), z1: Math.min(B.z1, 1450) }, mobile ? 0.9 : 1);
  };
  let loose = false; // a framed course may push the centre past the city edge
  const bound = (c: Cam) => { const b = limits(); c.s = clamp(c.s, minS(), maxS()); const mx = loose ? W / 2 / c.s : 0, mz = loose ? H / 2 / c.s : 0; c.x = clamp(c.x, b.x0 - mx, b.x1 + mx); c.z = clamp(c.z, b.z0 - mz, b.z1 + mz); return c; };
  let anchor: { px: number; py: number; x: number; z: number } | null = null;
  const fly = (c: Partial<Cam>, now = false, free = false) => { loose = free; Object.assign(goal, c); bound(goal); anchor = null; vel = { x: 0, y: 0 }; if (now || still()) Object.assign(cam, goal); dirty = true; };
  const zoomBy = (k: number, px = OX, py = OY) => {
    const s = clamp(goal.s * k, minS(), maxS());
    const x = goal.x + (px - OX) / goal.s, z = goal.z + (py - OY) / goal.s;
    goal.s = s; goal.x = x - (px - OX) / s; goal.z = z - (py - OY) / s; bound(goal);
    anchor = px === OX && py === OY ? null : { px, py, x, z };
    if (still()) Object.assign(cam, goal);
    dirty = true;
  };
  const mpos = (m: Marker) => (diagram && m.station ? { x: m.station.sx, z: m.station.sz } : { x: m.x, z: m.z });
  /** Fit a box inside a screen rectangle. */
  const fitIn = (b: Box, r: { x: number; y: number; w: number; h: number }, max: number): Cam => {
    const s = clamp(Math.min(r.w / Math.max(50, b.x1 - b.x0), r.h / Math.max(50, b.z1 - b.z0)), 0.05, max);
    const ss = diagram ? s : clamp(s, minS(), maxS());
    return { x: (b.x0 + b.x1) / 2 - (r.x + r.w / 2 - OX) / ss, z: (b.z0 + b.z1) / 2 - (r.y + r.h / 2 - OY) / ss, s: ss };
  };
  const rectOf = (n: HTMLElement) => { const v = view.getBoundingClientRect(), b = n.getBoundingClientRect(); return { x: b.left - v.left, y: b.top - v.top, r: b.right - v.left, b: b.bottom - v.top }; };
  /** Show a whole course in the part of the map the card and controls leave clear. */
  const frameCourse = (co: Course, max: number) => {
    const e = co.entry, b = { x0: Math.min(co.b.x0, e.x), z0: Math.min(co.b.z0, e.z), x1: Math.max(co.b.x1, e.x), z1: Math.max(co.b.z1, e.z) };
    for (const x of co.extra) bbox(x.l, b);
    const c = rectOf(card), top = rectOf(bar).b, pad = 48 * Math.max(U, 0.8);
    if (mobile) { const y = layers.mrt ? rectOf(legend).b + 25 : Math.max(120, top + 25); fly(fitIn(b, { x: 30, y, w: W - (tools.offsetWidth ? 90 : 60), h: Math.max(100, c.y - y - 30) }, 1.2)); return; }
    const x1 = c.x - pad, y0 = top + pad * 0.8, y1 = rectOf(tools).y - pad * 0.7;
    const beside = { x: pad, y: y0, w: x1 - pad, h: y1 - y0 };
    let r = beside;
    if (layers.mrt) {
      const L = rectOf(legend);
      const a = { x: L.r + pad, y: y0, w: x1 - L.r - pad, h: y1 - y0 }, d = { x: pad, y: L.b + pad * 0.7, w: x1 - pad, h: y1 - L.b - pad * 0.7 };
      r = fitIn(b, a, max).s >= fitIn(b, d, max).s ? a : d;
      if (r.w < 160 || r.h < 120) r = beside;
    }
    fly(fitIn(b, { ...r, w: Math.max(160, r.w), h: Math.max(120, r.h) }, max), false, true);
  };
  const frameSel = (m: Marker, keep = false) => {
    // Hopping between markers only zooms out, so the scale stays steady.
    if (m.course && !diagram) { frameCourse(m.course, keep ? Math.min(goal.s, 1.2) : 1.2); return; }
    const p = mpos(m);
    // Keep the selection beside the card on narrow desktop layouts.
    const c = rectOf(card), limit = c.x - 40;
    fly({ x: p.x + (!mobile && limit < OX + 60 ? (OX - Math.max(limit - 60, OX * 0.6)) / goal.s : 0), z: p.z });
  };

  const measure = () => {
    const r = view.getBoundingClientRect();
    if (!r.width || !r.height) return;
    mobile = matchMedia('(max-width: 760px) and (min-height: 500px)').matches;
    W = r.width; H = r.height; dpr = clamp(devicePixelRatio || 1, 1, 2);
    for (const c of [baseC, overC]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    U = clamp(innerHeight / 1080, 0.78, 1.4);
    if (mobile) U = 0.82;
    fitBar(); placeOrigin(); lastBase = ''; dirty = true;
  };
  const placeOrigin = () => {
    if (mobile) { const top = (sel && el.classList.contains('has-sel') ? card : side).getBoundingClientRect().top; sheet = Math.max(0, view.getBoundingClientRect().bottom - top); stage.style.setProperty('--mp-sheet', `${sheet}px`); OX = W / 2; OY = (H - sheet) / 2 + 35; }
    else { OX = W / 2; OY = H / 2 + 10; }
    reticle.style.transform = `translate(${OX}px, ${OY}px)`;
  };

  // ---------- zones and selection
  const primaryOfCard = () => card.querySelector<HTMLElement>('[data-nav-primary]') ?? card.querySelector<HTMLElement>('[data-nav]');
  function setZone(z: Zone) { if (zone !== z) { zone = z; el.dataset.zone = z; handle.refresh(); dirty = true; } }
  const focusZone = (z: Zone) => {
    setZone(z);
    if (z === 'map') handle.focus.focus(view, false);
    else if (z === 'card') { const p = primaryOfCard(); if (p) handle.focus.focus(p, false); else focusZone('map'); }
    else { const row = (sel && rows.get(sel.id)) || rows.values().next().value || tabs.querySelector<HTMLElement>('[data-nav]'); if (row) { silent = true; handle.focus.focus(row); silent = false; } }
  };
  let silent = false, back: Zone = 'map';
  const keys = () => ui.input.device === 'keyboard' || ui.input.device === 'gamepad';

  function select(m: Marker | null, o: { fly?: boolean; keep?: boolean } = {}) {
    const changed = m !== sel;
    sel = m;
    for (const [id, r] of rows) toggle(r, 'is-sel', id === m?.id);
    toggle(el, 'has-sel', !!m);
    if (changed || !card.firstChild) renderCard();
    if (mobile && changed) {
      // Shift the view without a jump while the sheet changes height.
      const oy = OY; placeOrigin(); goal.z -= (OY - oy) / goal.s; cam.z -= (OY - oy) / cam.s;
    }
    if (m && o.fly) frameSel(m, o.keep);
    dirty = true; handle.refresh(); remeasure = true;
  }
  let remeasure = false;
  const enterCard = (from: Zone) => { if (!sel) return; back = from; focusZone('card'); handle.refresh(); };
  const leaveCard = () => { const to = back; back = 'map'; if (to === 'map' && sel && !sel.course) frameSel(sel); focusZone(to); };

  // ---------- list
  const rows = new Map<string, HTMLElement>();
  let totals = M.totals();
  const hasErrands = () => totals.some((t) => t.errands > 0) || M.markers().some((m) => m.kind === 'errand');
  const layerLabel = (id: LayerId) => (id === 'errands' && hasErrands() ? 'Errands' : LAYERS.find((l) => l.id === id)!.label);
  const layerIcon = (id: LayerId) => (id === 'errands' && hasErrands() ? 'errand' : LAYERS.find((l) => l.id === id)!.icon);
  const avail = () => LAYERS.filter((l) => l.id !== 'collectibles' && l.id !== 'tracks' || (l.id === 'collectibles' && totals.some((t) => t.collectibles > 0)) || M.markers().some((m) => m.layer === l.id));
  const tabIds = (): (LayerId | 'all')[] => ['all', ...avail().map((l) => l.id)];
  const dist = (m: Marker) => Math.hypot(m.x - origin.x, m.z - origin.z);

  const pillRow = (codes: string[]) => h('span.mp-pills', null, codes.map((c) => { const L = M.net.lineOfCode(c); return h('span.mp-pill', { style: `background:${L.color};color:${L.text}` }, c); }));
  const pips = (n: number) => h('span.mp-pips', { 'aria-label': `Difficulty ${n} of 3` }, [1, 2, 3].map((i) => h('i', { class: i <= n ? 'on' : '' })));
  const badgeEl = (m: Marker) => m.rival ? h('span.mp-badge', { 'data-kind': 'rival', style: `--c:${markerColor(m, K.pal)}`, html: glyphSvg('duel') }) : h('span.mp-badge', { class: m.done ? (m.done === 'gold' ? 'is-done is-gold' : 'is-done') : '', 'data-kind': m.builtIn && m.kind === 'custom' ? 'place' : m.kind, style: `--c:${markerColor(m, K.pal)}`, html: glyphSvg(m.done ? 'check' : m.glyph) });

  const buildTabs = () => {
    tabs.replaceChildren(...tabIds().map((id) => navItem(h('button.mp-tab', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), 'data-sfx': 'tab', 'data-on': id === tab ? '1' : null },
      id === 'all' ? null : ic(layerIcon(id)), h('span', null, id === 'all' ? 'All' : layerLabel(id))), { id: `tab:${id}`, group: 'tabs', onConfirm: () => setTab(id) })));
  };
  const listed = (): Marker[] => {
    const q = query.trim().toLowerCase();
    let l = M.markers();
    if (q) l = l.filter((m) => `${m.name} ${m.district ?? ''} ${m.station?.codes.join(' ') ?? ''}`.toLowerCase().includes(q));
    else if (tab !== 'all') l = l.filter((m) => m.layer === tab);
    else l = l.filter((m) => m.layer !== 'mrt' && (layers[m.layer] || m.layer === 'tracks') && (!m.builtIn || m.layer !== 'errands' || !hasErrands()) && m.pri >= (M.markers().length > 30 ? 25 : 0) && (m.glyph !== 'tower' || m.pri >= 40));
    return l.map((m) => [m, dist(m)] as const).sort((a, b) => a[1] - b[1]).map((a) => a[0]);
  };
  /** Slim stand-in for the badge: line colours for stations, a striped outline of each course. */
  const rowMark = (m: Marker, uniform: boolean) => {
    if (m.station) return h('span.mp-stripes', null, (m.station.lines.length ? m.station.lines : ['']).map((l) => h('i', { style: `background:${M.net.line(l).color}` })));
    if (m.course) {
      const c = m.course, k = 30 / Math.max(c.b.x1 - c.b.x0, c.b.z1 - c.b.z0, 1), cx = (c.b.x0 + c.b.x1) / 2, cz = (c.b.z0 + c.b.z1) / 2;
      let d = '';
      for (let i = 0; i < c.line.length; i += 2) d += `${i ? 'L' : 'M'}${(18 + (c.line[i] - cx) * k).toFixed(1)} ${(18 + (c.line[i + 1] - cz) * k).toFixed(1)}`;
      return h('span.mp-shape', { style: `--c:${c.color}`, html: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="${d}${c.closed ? 'Z' : ''}"/></svg>` });
    }
    return uniform ? null : badgeEl(m);
  };
  let uniform = false;
  const themeOf = (m: Marker) => (m.ref ? M.cruiseView?.errand?.(m.ref)?.theme : undefined);
  const rowFor = (m: Marker, grouped = false) => {
    const area = grouped || repeats(m.district, m.name) ? '' : m.district!;
    const line2 = m.course ? [`${fmtDist(m.course.info.length || m.course.len)} ${m.course.closed ? 'circuit' : 'sprint'}`, area].filter(Boolean).join(' · ') : area;
    const kindTag = grouped && m.errand ? (m.rival ? 'Roaming rival' : errandKind(m.errand, themeOf(m))?.[0]) : '';
    const sub = m.station ? pillRow(m.station.codes) : line2 || kindTag ? h('span.mp-rowsub', null, line2 || kindTag!) : null;
    const row = navItem(h('button.mp-row', { type: 'button', role: 'listitem' }, rowMark(m, uniform), h('span.mp-rowtext', null, h('b', null, m.name), sub),
      m.difficulty ? pips(m.difficulty) : null, M.isWaypoint(m) ? h('span.mp-wpflag', { html: glyphSvg('pin'), title: 'Waypoint' }) : null, h('span.mp-dist', null, fmtDist(dist(m)))), {
      id: `row:${m.id}`, group: 'list',
      onFocus: () => { setZone('list'); if (silent || !keys()) return; if (diagram && !m.station) setDiagram(false); select(m, { fly: true }); },
      onConfirm: () => { if (diagram && !m.station) setDiagram(false); select(m, { fly: true }); if (ui.input.device !== 'mouse') enterCard('list'); else back = 'list'; },
    });
    rows.set(m.id, row);
    if (m === sel) row.classList.add('is-sel');
    return row;
  };
  const buildList = () => {
    const had = handle.focus.current && list.contains(handle.focus.current) ? handle.focus.current.dataset.nav : null;
    rows.clear();
    totals = M.totals();
    const l = listed(), kids: HTMLElement[] = [];
    uniform = l.length > 3 && l.every((m) => m.glyph === l[0].glyph && !m.done);
    const graded = l.filter((m) => !m.rival && (m.kind === 'errand' || m.kind === 'collectible'));
    const cards = tab === 'collectibles', tally = (t: (typeof totals)[number]) => (cards ? [t.collected, t.collectibles] : [t.passed, t.errands]);
    const byName = new Map(totals.filter((t) => tally(t)[1] > 0).map((t) => [t.name, t]));
    const sum = [...byName.values()].reduce((a, t) => [a[0] + tally(t)[0], a[1] + tally(t)[1]], [0, 0]);
    const grouping = tab === 'errands' || cards;
    const progress = byName.size && grouping ? `${sum[0]}/${sum[1]} ${cards ? 'found' : 'cleared'}` : graded.length ? `${graded.filter((m) => m.done).length}/${graded.length} cleared` : '';
    text(subtitle, course ? ui.race!.track.def.name : progress && tab !== 'all' ? `${ui.catalog.mode('freeroam').name} · ${progress}` : ui.catalog.mode('freeroam').name);
    if ((graded.length || (byName.size && !query)) && grouping) {
      const PLACES = 'Places to visit', RIVALS = 'Roaming rivals', groups = new Map<string, Marker[]>();
      for (const m of l) { const k = m.rival ? RIVALS : m.builtIn ? PLACES : m.district ?? 'Elsewhere'; (groups.get(k) ?? groups.set(k, []).get(k)!).push(m); }
      if (!query) for (const k of byName.keys()) if (!groups.has(k)) groups.set(k, []);
      const rank = ([k, ms]: [string, Marker[]]) => (k === PLACES ? 2 : k === RIVALS ? -1 : ms.length ? 0 : 1);
      for (const [k, ms] of [...groups].sort((a, b) => rank(a) - rank(b))) {
        const c = ms.filter((m) => m.kind === 'errand' || m.kind === 'collectible'), t = byName.get(k);
        const [d, n] = t && !query ? tally(t) : [c.filter((m) => m.done).length, c.length];
        const left = t && !query ? n - (cards ? t.collected + ms.filter((m) => !m.done).length : t.discovered) : 0;
        kids.push(h('div.mp-group', { class: ms.length ? '' : 'idle' }, h('span', null, k), n && k !== RIVALS ? h('span.mp-count', { class: d === n ? 'full' : '' }, d === n ? ic('check') : null, `${d}/${n}`) : null), ...ms.map((m) => rowFor(m, k !== PLACES)));
        if (left > 0) kids.push(h('div.mp-hintrow', null, cards ? `${left} still hidden here` : `${left} more to discover here`));
      }
    } else kids.push(...l.map((m) => rowFor(m)));
    if (!l.length) kids.push(h('div.mp-empty', null, query ? 'Nothing by that name. Try a shorter one.' : 'Nothing here yet. Go have a look around.'));
    list.replaceChildren(...kids);
    if (!had) list.scrollTop = 0;
    if (had) focusZone('list');
  };
  const setTab = (id: LayerId | 'all') => {
    tab = id;
    if (id !== 'all') layers[id] = true;
    if (diagram && id !== 'mrt') { diagram = false; if (saved) fly(saved, true); }
    for (const b of tabs.children as HTMLCollectionOf<HTMLElement>) { const a = b.dataset.nav === `tab:${id}`; b.setAttribute('aria-selected', String(a)); a ? b.setAttribute('data-on', '1') : b.removeAttribute('data-on'); if (a) tabs.scrollTo({ left: b.offsetLeft - tabs.offsetLeft - 40 }); }
    buildBar(); buildList(); dirty = true; handle.refresh();
  };
  const setFold = (v: boolean) => {
    const oy = OY; toggle(el, 'is-folded', v); fold.setAttribute('aria-expanded', String(!v));
    if (v) outsideSearch();
    placeOrigin(); goal.z -= (OY - oy) / goal.s; cam.z -= (OY - oy) / cam.s; remeasure = dirty = true;
  };
  search.addEventListener('focus', () => { if (el.classList.contains('is-folded')) setFold(false); });
  search.addEventListener('input', () => { query = search.value; buildList(); });
  const outsideSearch = () => { if (document.activeElement === search) search.blur(); };

  // ---------- layer bar
  const setDiagram = (v: boolean) => {
    if (v === diagram) return;
    if (v) { saved = { ...goal }; diagram = true; layers.mrt = true; if (sel && !sel.station) select(null); if (tab !== 'mrt') setTab('mrt'); fly(overview(), true); }
    else { diagram = false; if (sel?.travel === false) select(null); fly(saved ?? overview(), true); if (sel) fly(mpos(sel), true); }
    syncMode(); buildBar(); dirty = true; handle.refresh();
  };
  const syncMode = () => { toggle(el, 'is-diagram', diagram); };
  let hasGifts = false;
  try { hasGifts = ui.has('rewards') && !!M.cruiseView?.rewards?.().length; } catch { hasGifts = false; }
  const openGifts = () => ui.open('rewards');
  const buildBar = () => {
    const chips = avail().map((l) => navItem(h('button.mp-chip', { type: 'button', role: 'switch', 'aria-checked': String(layers[l.id]), 'data-sfx': 'toggle' }, ic(layerIcon(l.id)), h('span', null, layerLabel(l.id)), h('i.mp-tick', { html: glyphSvg('check') })), {
      id: `layer:${l.id}`, group: 'bar',
      onConfirm: () => { layers[l.id] = !layers[l.id]; if (!layers[l.id]) { if (tab === l.id) setTab('all'); if (sel?.layer === l.id) select(null); } memory.layers = { ...layers }; buildBar(); buildList(); dirty = true; },
    }));
    const mode = navItem(h('button.mp-chip.mp-chip--mode', { type: 'button', 'data-sfx': 'tab' }, ic(diagram ? 'map' : 'diagram'), h('span', null, diagram ? 'Street map' : 'MRT diagram')), { id: 'mode', group: 'bar', onConfirm: () => setDiagram(!diagram) });
    const gifts = !diagram && hasGifts ? navItem(h('button.mp-chip.mp-chip--gifts', { type: 'button' }, ic('gift'), h('span', null, 'Rewards')), { id: 'rewards', group: 'bar', onConfirm: openGifts }) : null;
    bar.replaceChildren(...(diagram ? [] : chips), ...(gifts ? [gifts] : []), mode);
    fitBar(); buildLegend();
  };
  /** Tighten the layer chips when they overflow, and start panels below them. */
  function fitBar() {
    if (!bar.isConnected || !bar.firstElementChild) return;
    const wraps = () => (bar.lastElementChild as HTMLElement).offsetTop > (bar.firstElementChild as HTMLElement).offsetTop + 4;
    bar.classList.remove('tight');
    if (!mobile && wraps()) bar.classList.add('tight');
    stage.style.setProperty('--mp-under', !mobile && wraps() ? `${Math.ceil(bar.offsetTop + bar.offsetHeight + 10)}px` : '0px');
  }
  const clockEl = h('span.mp-clock'), liveEl = h('span.mp-live');
  const buildLegend = () => {
    legend.replaceChildren(h('div.mp-legend-head', null, liveEl, clockEl), h('div.mp-lines', null, [...M.net.lines.values()].map((L) =>
      navItem(h('button.mp-line', { type: 'button', 'aria-pressed': String(line === L.id), title: L.name, style: `--c:${L.color};--t:${L.text}` }, h('b', null, L.id), h('span', null, L.name.replace(/ Line$/, ''))), { id: `line:${L.id}`, group: 'bar', onConfirm: () => { line = line === L.id ? null : L.id; buildLegend(); dirty = true; refocus(`line:${L.id}`); } }))));
    toggle(el, 'has-rail', diagram || layers.mrt);
  };
  const refocus = (id: string) => { if (!keys()) return; const n = el.querySelector<HTMLElement>(`[data-nav="${id}"]`); if (n) handle.focus.focus(n, false); };

  // ---------- card
  const depEl = h('div.mp-deps');
  const act = (icon: string, label: string, fn: () => void, primary = false, id = label) => {
    const b = button(label, fn, { icon: glyphSvg(icon), primary, id: `act:${id}`, group: 'card', kind: primary ? 'primary' : '', cls: 'mp-act' });
    b.appendChild(h('kbd.sr-key.mp-actkey', null, ui.input.glyph('confirm')));
    return b;
  };
  const renderDeps = () => {
    if (!sel?.station) return;
    const d = M.departures(sel.station).slice(0, 6);
    const sig = d.map((x) => `${x.line}${x.to}${x.eta < 30 ? 0 : Math.ceil(x.eta / 60)}`).join();
    if (depEl.dataset.sig === sig && depEl.firstChild) return;
    depEl.dataset.sig = sig;
    depEl.replaceChildren(...(d.length ? [h('div.mp-dephead', null, 'Next trains')] : []), ...(d.length ? d.map((x) => { const L = M.net.line(x.line); return h('div.mp-dep', null, h('span.mp-pill', { style: `background:${L.color};color:${L.text}` }, L.id), h('span', null, /wise$/i.test(x.to) ? x.to : `to ${x.to}`), h('b', null, x.eta < 30 ? 'Arriving' : `${Math.ceil(x.eta / 60)} min`)); }) : [h('div.mp-note', null, 'No trains right now. First ones leave around 5:30.')]));
  };
  const destVerb = (m: Marker) => (m.destKind === 'ride' || m.destKind === 'boat' ? 'Ride' : m.destKind === 'venue' ? 'Go inside' : 'Go there');
  const renderCard = () => {
    const m = sel;
    if (!m) { card.replaceChildren(); return; }
    const acts: HTMLElement[] = [];
    const wpOn = M.isWaypoint(m);
    const wp = act('pin', wpOn ? 'Clear waypoint' : 'Set waypoint', () => { M.toggleWaypoint(m); const keep = keys() && zone === 'card'; renderCard(); buildListKeep(); if (keep) refocus('act:wp'); }, false, 'wp');
    const go = m.travel !== false ? act('go', roaming ? (m.dest && m.id.startsWith('dest:') ? destVerb(m) : 'Travel') : 'Start here', () => void M.travel(m), true, 'travel') : null;
    const canWp = !(m.station && m.travel === false);
    if (m.course || (m.trackId && ui.catalog.track(m.trackId))) {
      const id = m.trackId!;
      acts.push(act('track', ui.catalog.mode('race').name, () => void M.race(id, 'race'), true, 'race'), act('timer', ui.catalog.mode('timetrial').name, () => void M.race(id, 'timetrial'), false, 'trial'));
      if (go) { delete go.dataset.navPrimary; go.classList.remove('sr-btn--primary'); acts.push(go); }
      acts.push(wp);
      if (m.course) acts.push(act('route', 'See route', () => { setDiagram(false); frameSel(m); focusZone('map'); freeLook = true; }, false, 'route'));
    } else if (M.canStart(m)) {
      acts.push(act(m.rival ? 'duel' : 'errand', m.rival ? (m.done ? 'Rematch' : 'Start duel') : m.done ? 'Replay errand' : 'Start errand', () => void M.startErrand(m), true, 'errand'));
      if (go && roaming) { delete go.dataset.navPrimary; go.classList.remove('sr-btn--primary'); acts.push(go); }
      acts.push(wp);
    } else {
      if (M.canVisit(m)) { acts.push(act('mrt', m.station!.interior ? 'Ride from here' : 'Go to entrance', () => void M.visit(m), true, 'visit')); if (go) { delete go.dataset.navPrimary; go.classList.remove('sr-btn--primary'); } }
      else if (m.dest && !m.id.startsWith('dest:')) { acts.push(act(m.station ? 'mrt' : m.destKind === 'ride' || m.destKind === 'boat' ? 'ride' : m.destKind === 'viewpoint' ? 'aerial' : 'interior', destVerb(m), () => void M.enter(m), true, 'enter')); if (go) { delete go.dataset.navPrimary; go.classList.remove('sr-btn--primary'); } }
      if (go) acts.push(go);
      if (canWp) { if (!acts.length) { wp.dataset.navPrimary = '1'; wp.classList.add('sr-btn--primary'); } acts.push(wp); }
    }
    const kindLabel = m.station ? (m.station.lines.length > 1 ? 'MRT interchange' : 'MRT station') : m.kind === 'track' ? 'Track' : m.kind === 'errand' ? (m.rival ? 'Duel' : errandKind(m.errand, themeOf(m))?.[0] ?? 'Errand') : m.kind === 'collectible' ? 'Postcard' : m.kind === 'interior' ? 'Venue' : m.kind === 'landmark' ? 'Landmark' : m.kind === 'transit' ? 'Ride' : m.id === 'spot' ? 'Dropped pin' : 'Place';
    let facts: (Node | string | null)[] = [];
    if (m.course) {
      const c = m.course.info, best = ui.records.best(c.id, ui.flow.sel.speedClass === 'expert' ? 'expert' : 'standard', ui.settings.assisted) ?? ui.records.best(c.id);
      facts = [`${fmtDist(c.length || m.course.len)} ${c.layout === 'circuit' ? 'circuit' : 'sprint'}`, c.layout === 'circuit' ? `${c.laps} lap${c.laps === 1 ? '' : 's'}` : null, timeLabel(c.timeOfDay) || null, m.course.extra.some((e) => e.air) ? 'Airborne stretches' : null, best ? `Best ${fmtTime(best.time)}` : null];
    } else if (m.kind === 'errand' && m.ref) {
      const e = M.cruiseView?.status?.(m.ref), gold = e ? goldFor(e) : null, score = e?.objective.type === 'stunts';
      const secs = (v: number) => fmtTime(v, Number.isInteger(v) ? 0 : 1);
      facts = e ? [`${secs(e.time)} limit`, gold !== null ? `Gold ${score ? `${gold} pts` : secs(Math.round(gold * 10) / 10)}` : null, e.best != null ? `Best ${score ? `${e.best} pts` : fmtTime(e.best, 2)}` : null] : [];
    } else facts = [m.radius ? `Somewhere within ${Math.round(m.radius)} m` : null, ...(m.facts ?? []), m.station?.exits.length ? `${m.station.exits.length} exits` : null, m.station?.crowding !== undefined ? (m.station.crowding > 0.66 ? 'Crowded' : m.station.crowding > 0.33 ? 'Busy' : 'Quiet') : null];
    facts = facts.filter(Boolean);
    depEl.replaceChildren(); delete depEl.dataset.sig; renderDeps();
    card.replaceChildren(
      h('button.mp-iconbtn.mp-cardx', { type: 'button', 'aria-label': 'Dismiss', html: glyphSvg('close'), onclick: () => { ui.sfx('back'); select(null); if (zone === 'card') focusZone('map'); } }),
      h('div.mp-cardhead', null, badgeEl(m), h('div', null, h('div.mp-kicker', null, kindLabel, (m.travel === false && m.station) || m.course ? null : h('span', null, ` · ${fmtDist(dist(m))}`)), h('h2', null, m.name), repeats(m.district, m.name) ? null : h('div.mp-where2', null, m.district!), m.done ? h('div.mp-earned', { class: m.done === 'gold' ? 'is-gold' : '' }, ic('check'), m.rival ? (m.done === 'gold' ? 'Won with gold' : 'Duel won') : m.done === 'gold' ? 'Gold earned' : m.kind === 'collectible' ? 'Found' : 'Cleared') : null)),
      m.station ? pillRow(m.station.codes) : '',
      m.difficulty ? h('div.mp-facts', null, h('span', null, 'Difficulty ', pips(m.difficulty))) : '',
      m.description ? h('p.mp-desc', null, m.description) : '',
      facts.length ? h('div.mp-facts', null, facts.map((f) => h('span', null, f))) : '',
      m.station ? depEl : '',
      h('div.mp-acts', { class: acts.length > 2 ? 'many' : '' }, acts));
  };
  const buildListKeep = () => { const st = list.scrollTop; buildList(); list.scrollTop = st; };

  const spot = (x: number, z: number): Marker | null => {
    ({ x, z } = M.inside({ x, z }));
    if (diagram || course || !M.city.contains(x, z)) return null;
    const land = M.city.onLand(x, z), a = M.city.arrival(x, z);
    const name = M.city.streetAt(x, z, 60) ?? districtAt(x, z)?.name ?? 'Dropped pin';
    return { id: 'spot', kind: 'custom', layer: 'errands', glyph: 'pin', pri: 0, name, x, z, district: districtAt(x, z)?.name, travel: !!a && land, arrive: a ? { x: a.x, z: a.z, heading: a.heading } : undefined };
  };

  // ---------- pointer
  const ptrs = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number; moved: boolean; t: number; lx: number; ly: number } | null = null, pinch = 0;
  const local = (e: { clientX: number; clientY: number }) => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const toWorld = (px: number, py: number) => ({ x: cam.x + (px - OX) / cam.s, z: cam.z + (py - OY) / cam.s });
  const panBy = (dx: number, dy: number) => { goal.x = cam.x - dx / cam.s; goal.z = cam.z - dy / cam.s; bound(goal); cam.x = goal.x; cam.z = goal.z; anchor = null; dirty = true; };
  const hitCourse = (px: number, py: number) => {
    if (diagram || !layers.tracks) return null;
    const w = toWorld(px, py);
    for (const c of M.courseList()) if (project(c.line, c.c, w.x, w.z).d * cam.s < 10) return M.markers().find((m) => m.course === c) ?? null;
    return null;
  };
  view.addEventListener('pointerdown', (e) => {
    outsideSearch();
    const p = local(e); view.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, p);
    Object.assign(goal, cam); anchor = null; vel = { x: 0, y: 0 }; freeLook = false;
    if (ptrs.size === 1) drag = { ...p, moved: false, t: performance.now(), lx: p.x, ly: p.y };
    else if (drag) { drag.moved = true; pinch = 0; }
  });
  view.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!ptrs.has(e.pointerId)) {
      if (e.pointerType !== 'mouse') return;
      const m = painter.pick(p.x, p.y, 16);
      if (m !== hover) { hover = m; dirty = true; toggle(view, 'is-point', !!m); }
      return;
    }
    ptrs.set(e.pointerId, p);
    if (ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (pinch && drag) { panBy(cx - drag.lx, cy - drag.ly); zoomBy(d / pinch, cx, cy); Object.assign(cam, goal); }
      pinch = d; if (drag) { drag.lx = cx; drag.ly = cy; }
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 5) return;
    drag.moved = true; toggle(view, 'is-drag', true);
    const now = performance.now(), dx = p.x - drag.lx, dy = p.y - drag.ly, dt = Math.max(8, now - drag.t) / 1000;
    vel = { x: clamp(vel.x * 0.6 + (dx / dt) * 0.4, -1800, 1800), y: clamp(vel.y * 0.6 + (dy / dt) * 0.4, -1800, 1800) };
    panBy(dx, dy); drag.lx = p.x; drag.ly = p.y; drag.t = now;
  });
  const up = (e: PointerEvent) => {
    if (!ptrs.delete(e.pointerId)) return;
    toggle(view, 'is-drag', false);
    if (ptrs.size) { const [r] = ptrs.values(); if (drag) { drag.lx = r.x; drag.ly = r.y; } vel = { x: 0, y: 0 }; return; }
    if (drag && !drag.moved && e.type === 'pointerup') {
      const p = local(e), m = painter.pick(p.x, p.y, e.pointerType === 'mouse' ? 16 : 26) ?? hitCourse(p.x, p.y);
      back = 'map';
      if (m) {
        ui.sfx('select');
        const at = mpos(m), px = (at.x - cam.x) * cam.s + OX, py = (at.z - cam.z) * cam.s + OY;
        select(m, { fly: mobile || !!m.course });
        const c = rectOf(card);
        if (!mobile && !m.course && px > c.x - 30 && py < c.b + 30) fly({ x: at.x - (c.x - 80 - OX) / goal.s, z: goal.z });
      }
      else if (sel) { ui.sfx('back'); select(null); }
      else { const w = toWorld(p.x, p.y), s = spot(w.x, w.z); if (s) { ui.sfx('select'); select(s); } }
    }
    if (drag && (performance.now() - drag.t > 80 || still())) vel = { x: 0, y: 0 };
    drag = null;
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('pointerleave', () => { if (hover) { hover = null; dirty = true; } });
  view.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); const d = e.deltaY * (e.deltaMode === 1 ? 33 : 1); zoomBy(Math.exp(-clamp(d, -240, 240) * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y); }, { passive: false });
  view.addEventListener('dblclick', (e) => { const p = local(e); zoomBy(2, p.x, p.y); });
  view.addEventListener('contextmenu', (e) => {
    e.preventDefault(); if (diagram) return;
    const p = local(e), w = toWorld(p.x, p.y), m = painter.pick(p.x, p.y) ?? spot(w.x, w.z);
    if (m) { M.toggleWaypoint(m); ui.sfx('select'); select(m, { fly: !!m.course }); renderCard(); buildListKeep(); }
  });

  // ---------- navigation
  let freeLook = false, panning = 0, tap = 0;
  const close = () => {
    const depth = (ui as any).stack?.length ?? 2;
    if (!ui.race && depth <= 1 && ui.has('home')) ui.reset('home'); else handle.close();
  };
  const cycleRail = () => {
    ui.sfx('toggle');
    if (diagram) { setDiagram(false); layers.mrt = false; if (tab === 'mrt') setTab('all'); if (sel?.station) select(null); }
    else if (layers.mrt) { if (sel?.station) select(null); setDiagram(true); }
    else layers.mrt = true;
    memory.layers = { ...layers }; buildBar(); dirty = true; handle.refresh();
  };
  const DIRS: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const candidates = () => painter.shown.map((s) => s.m);
  const hop = (d: [number, number]) => {
    const from = sel && !freeLook ? mpos(sel) : { x: goal.x, z: goal.z };
    const curH = Math.atan2(d[1], d[0]);
    let best: Marker | null = null, bs = Infinity;
    for (const m of candidates()) {
      if (m === sel) continue;
      const p = mpos(m), dx = (p.x - from.x) * goal.s, dy = (p.z - from.z) * goal.s, len = Math.hypot(dx, dy);
      if (len < 4) continue;
      const a = Math.abs(wrapAngle(Math.atan2(dy, dx) - curH));
      if (a > 0.95) continue;
      const s = len * (1 + a * 2.2);
      if (s < bs) { bs = s; best = m; }
    }
    return best;
  };
  const onNav = (e: NavEvent): boolean => {
    const a = e.action, cur = handle.focus.current;
    if (document.activeElement === search) {
      if (a === 'down' || a === 'confirm') { const r = rows.values().next().value; search.blur(); if (r) { handle.focus.focus(null); handle.focus.focus(r); } return true; }
      if (a === 'back') { if (query) { search.value = query = ''; buildList(); } search.blur(); focusZone('map'); return true; }
      return true;
    }
    if (a === 'map') { if (!ui.race && ((ui as any).stack?.length ?? 2) <= 1) return true; ui.sfx('back'); close(); return true; }
    if (a === 'zoomIn' || a === 'zoomOut') { if (e.device !== 'gamepad') zoomBy(a === 'zoomIn' ? 1.5 : 1 / 1.5); return true; }
    if (course && (e.code === 'Tab' || a === 'alt' || a === 'alt2' || a === 'tabPrev' || a === 'tabNext' || a === 'confirm')) return true;
    if (e.code === 'Tab') { ui.sfx('tab'); focusZone(zone === 'map' ? 'list' : 'map'); return true; }
    if (a === 'alt') { ui.sfx('tab'); focusZone(zone === 'list' ? 'map' : 'list'); if (zone === 'map' && sel) frameSel(sel); return true; }
    if (a === 'alt2') { cycleRail(); if (zone !== 'map') focusZone(zone); return true; }
    if (a === 'tabPrev' || a === 'tabNext') {
      const ids = tabIds(), i = ids.indexOf(tab);
      ui.sfx('tab'); setTab(ids[(i + (a === 'tabNext' ? 1 : ids.length - 1)) % ids.length]);
      if (zone === 'list') focusZone('list');
      return true;
    }
    if (zone === 'map') {
      if (a in DIRS) {
        if (e.device === 'gamepad' && (e.button ?? -1) >= 12) { const m = hop(DIRS[a]); if (m) { ui.sfx('move'); freeLook = false; select(m, { fly: true, keep: true }); return true; } fly({ x: goal.x + (DIRS[a][0] * 120) / goal.s, z: goal.z + (DIRS[a][1] * 120) / goal.s }); if (sel) select(null); return true; }
        if (e.device === 'keyboard' && !e.repeat && !ui.input.held.has(e.code ?? '')) { const m = hop(DIRS[a]); if (m) { select(m, { fly: true, keep: true }); } return true; }
        if (!e.repeat) tapPending = DIRS[a];
        return true;
      }
      if (a === 'confirm') {
        if (e.device === 'mouse') return true;
        if (!sel) { const s = painter.pick(OX, OY, 60) ?? spot(cam.x, cam.z); if (!s) { ui.sfx('error'); return true; } select(s); }
        ui.sfx('select'); enterCard('map'); return true;
      }
      if (a === 'back') {
        if (sel && (freeLook || sel.id === 'spot' || !keys())) { ui.sfx('back'); freeLook = false; select(null); return true; }
        if (!ui.race) { ui.sfx('back'); close(); return true; }
        return false;
      }
      return false;
    }
    if (zone === 'card') {
      if (a === 'back') { ui.sfx('back'); leaveCard(); return true; }
      if (a in DIRS) {
        const items = [...card.querySelectorAll<HTMLElement>('[data-nav]')], i = items.indexOf(cur!);
        if (i < 0) { focusZone('card'); return true; }
        if (handle.focus.move(a as 'up')) ui.sfx('move');
        else if (a === 'left') { ui.sfx('back'); leaveCard(); }
        else if (a === 'down' || a === 'right' || a === 'up') { const n = items[(i + (a === 'up' ? items.length - 1 : 1)) % items.length]; handle.focus.focus(n, false); ui.sfx('move'); }
        return true;
      }
      return false;
    }
    // list and bar
    if (a === 'back') { ui.sfx('back'); focusZone('map'); if (sel) frameSel(sel, true); return true; }
    if (a in DIRS && cur) {
      const grp = cur.dataset.navGroup;
      if (grp === 'list') {
        const items = [...rows.values()], i = items.indexOf(cur);
        if (a === 'up' || a === 'down') {
          const n = items[i + (a === 'down' ? 1 : -1)];
          if (n) { handle.focus.focus(n); ui.sfx('move'); }
          else if (a === 'up') { const b = tabs.querySelector<HTMLElement>('[data-on]') ?? (tabs.firstElementChild as HTMLElement); handle.focus.focus(b); ui.sfx('move'); }
          return true;
        }
        if (a === 'right') { ui.sfx('move'); if (sel) frameSel(sel, true); focusZone('map'); }
        return true;
      }
      if (grp === 'tabs') {
        if (a === 'down') { const r = rows.values().next().value; if (r) { handle.focus.focus(r); ui.sfx('move'); } return true; }
        if (a === 'up') { const b = bar.querySelector<HTMLElement>('[data-nav]'); if (b) { handle.focus.focus(b); ui.sfx('move'); } return true; }
      }
      if (grp === 'bar' && a === 'down') {
        if (!handle.focus.move('down') || handle.focus.current?.dataset.navGroup !== 'bar') { focusZone('list'); }
        ui.sfx('move'); return true;
      }
    }
    return false;
  };
  let tapPending: [number, number] | null = null;
  el.addEventListener('keydown', (e) => { if (e.key === '/' && document.activeElement !== search) { e.preventDefault(); search.focus(); } });

  // ---------- frame loop
  let lastBase = '', acc = 0, slow = 0, seenRev = M.cruise?.revision ?? 0;
  let reticleOn = false, blocked: { x: number; y: number; w: number; h: number }[] = [], blockKey = '';
  const measureBlocked = () => {
    const r = view.getBoundingClientRect();
    blocked = [...(bar.children as any as HTMLElement[]), hasRail() ? legend : null, tools, diagram ? null : foot, sel ? card : null, mobile ? side.firstElementChild : null].filter(Boolean).map((n) => { const b = n!.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height }; }).filter((b) => b.w > 0);
    if (mobile) blocked.push({ x: 0, y: H - sheet, w: W, h: sheet });
    reticleOn = zone === 'map' && keys() && !sel;
    trimHints();
  };
  const hasRail = () => diagram || layers.mrt;
  /** Drop optional hints until the rest fit beside the scale. */
  const trimHints = () => {
    const ft = ui.root.querySelector<HTMLElement>('.sr-footer');
    if (!ft || mobile || !hintSig || ui.top !== 'map' || trimmed === ft.textContent) return;
    const edge = view.getBoundingClientRect().left + 12;
    for (let i = 0; i < 3 && ft.firstElementChild && ft.firstElementChild.getBoundingClientRect().left < edge; i++) { dropped++; handle.refresh(); }
    trimmed = ft.textContent ?? '';
  };
  let hintSig = '', dropped = 0, trimmed = '\u0000';

  const steer = (dt: number) => {
    const I = ui.input, held = (a: string, b: string) => (I.held.has(a) || I.held.has(b) ? 1 : 0);
    if (I.device === 'gamepad') { const z = I.axes.rt - I.axes.lt; if (Math.abs(z) > 0.1) zoomBy(Math.exp(z * dt * 1.8)); }
    let x = I.axes.rx * 0.9, y = I.axes.ry * 0.9;
    if (zone === 'map') {
      if (document.activeElement !== search) { x += held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA'); y += held('ArrowDown', 'KeyS') - held('ArrowUp', 'KeyW'); }
      x += I.axes.x; y += I.axes.y;
      if (!x && !y && tapPending && tap === 0) { // press shorter than a frame
        const m = hop(tapPending); tapPending = null; if (m) { ui.sfx('move'); select(m, { fly: true, keep: true }); }
      }
    } else tapPending = null;
    const len = Math.hypot(x, y);
    if (len > 0.05 && t > 0.15) {
      if (tapPending && I.device === 'keyboard' && tap < 0.16) { tap += dt; return; }
      tapPending = null;
      if (!panning) { if (zone === 'map') { freeLook = false; if (sel) select(null); } goal.x = cam.x; goal.z = cam.z; anchor = null; }
      panning += dt;
      const n = Math.max(1, len), sp = (520 + 700 * Math.min(1, panning / 0.8)) * Math.max(0.8, U);
      panBy((-x / n) * sp * dt, (-y / n) * sp * dt);
    } else {
      if (tapPending) { const m = hop(tapPending); tapPending = null; if (m) { ui.sfx('move'); freeLook = false; select(m, { fly: true, keep: true }); } }
      tap = 0;
      if (panning) { panning = 0; if (zone === 'map') { const m = painter.pick(OX, OY, 70 * U); if (m) { ui.sfx('move'); select(m, { fly: true, keep: true }); } } }
    }
  };

  const draw = (dt: number) => {
    // Ease toward the goal.
    const k = still() ? 1 : 1 - Math.exp(-dt * 11);
    if (Math.hypot(vel.x, vel.y) > 20 && !drag) { panBy(vel.x * dt, vel.y * dt); const dcy = Math.exp(-dt * 5); vel.x *= dcy; vel.y *= dcy; }
    const ds = Math.abs(Math.log(goal.s / cam.s)), dd = Math.hypot(goal.x - cam.x, goal.z - cam.z) * cam.s;
    if (ds > 0.001 || dd > 0.3) {
      cam.s = Math.exp(Math.log(cam.s) + (Math.log(goal.s) - Math.log(cam.s)) * k);
      if (anchor) { cam.x += (anchor.x - (anchor.px - OX) / cam.s - cam.x) * 0.9; cam.z += (anchor.z - (anchor.py - OY) / cam.s - cam.z) * 0.9; bound(cam); }
      else { cam.x += (goal.x - cam.x) * k; cam.z += (goal.z - cam.z) * k; }
      dirty = true;
    } else if (cam.s !== goal.s || cam.x !== goal.x || cam.z !== goal.z) { Object.assign(cam, goal); anchor = null; dirty = true; }

    const rail = hasRail();
    acc += dt; slow += dt;
    if (slow > 0.5 || trainClock < 0) {
      slow = 0;
      if (rail) {
        const c = ((M.clock() % 86400) + 86400) % 86400;
        text(clockEl, `${String(Math.floor(c / 3600)).padStart(2, '0')}:${String(Math.floor((c % 3600) / 60)).padStart(2, '0')}`);
        text(liveEl, M.net.live ? 'Live' : M.trains().length ? 'Timetable' : 'Service ended'); toggle(liveEl, 'is-live', M.net.live);
      }
      if (sel?.station) renderDeps();
      if (M.followRivals()) dirty = true;
      measureBlocked();
      const rv = M.cruise?.revision ?? 0;
      if (rv !== seenRev) { seenRev = rv; onModel(); }
    }
    const anim = !still() && (rail || !!sel);
    if (rail && (trainClock < 0 || acc > 0.05 || (dirty && acc > 0.016))) { trains = M.trains(); trainClock = M.clock(); }
    if (anim && acc > (sel ? 1 / 31 : 1 / 21)) dirty = true;
    if (!dirty && !K.base.missing) return;
    dirty = false; acc = 0;
    if (!diagram) {
      const bk = `${cam.x},${cam.z},${cam.s},${OX},${OY},${M.city.version}`;
      if (bk !== lastBase || K.base.missing) { lastBase = bk; K.base.draw(bg, { x: cam.x, z: cam.z, rotation: 0, scale: cam.s, w: W, h: H }, dpr, first || ui.demo ? Infinity : 9, OX, OY); }
    }
    const bkey = `${W}x${H}|${sel?.id}|${rail}|${diagram}|${zone}|${ui.input.device}|${bar.childElementCount}`;
    if (bkey !== blockKey || remeasure) { blockKey = bkey; remeasure = false; measureBlocked(); }
    const here = !diagram && zone === 'map' && keys() ? [M.city.streetAt(cam.x, cam.z, 50), districtAt(cam.x, cam.z)?.name].filter(Boolean).join(' · ') : '';
    text(where, here);
    const cover = reticleOn && here ? [...blocked, { x: OX - 20, y: OY - 20, w: 40, h: 40 }, { x: OX - here.length * 4.6 * U - 8, y: OY + 24, w: here.length * 9.2 * U + 16, h: 28 * U }] : blocked;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, overC.width, overC.height);
    painter.draw(g, { x: cam.x, z: cam.z, rot: 0, scale: cam.s, w: W, h: H, ox: OX, oy: OY, dpr, u: U }, {
      layers, focus: tab === 'all' ? (diagram ? 'mrt' : null) : tab, sel, hover, diagram, player: me, t: still() ? undefined : t,
      trains: rail ? trains : undefined, waypoint: M.waypoint, errand: M.cruise?.active ? ui.race?.sim.entities : undefined, route: me ? M.guidance(me) : null, blocked: cover, highlightLine: rail ? line : null,
    });
    first = false;
    toggle(reticle, 'is-on', zone === 'map' && keys() && !sel);
    if (!diagram) {
      const target = 130 * U / cam.s, nice = [20, 50, 100, 200, 250, 500, 1000, 2000, 5000].reduce((a, b) => (b <= target ? b : a), 20);
      text(scaleTxt, nice >= 1000 ? `${nice / 1000} km` : `${nice} m`);
      const wpx = `${Math.round(nice * cam.s)}px`; if (scaleBar.style.width !== wpx) scaleBar.style.width = wpx;
    }
  };
  let first = true, keyFor = '';

  const onModel = () => {
    if (disposed) return;
    const id = sel?.id; if (id && id !== 'spot') sel = M.marker(id) ?? null;
    totals = M.totals(); buildTabs(); buildBar(); buildListKeep(); renderCard(); toggle(el, 'has-sel', !!sel); lastBase = ''; dirty = true;
    if (zone === 'card') { const keep = back; focusZone('card'); back = keep; }
  };
  const onPal = (p: typeof K.pal) => { painter.pal = p; painter.clearText(); lastBase = ''; dirty = true; };
  M.listeners.add(onModel); K.subs.add(onPal);
  void document.fonts?.ready.then(() => { painter.clearText(); fitBar(); dirty = true; });
  const ro = new ResizeObserver(() => measure());

  buildTabs(); buildBar(); buildList(); syncMode();

  let started = false;
  const start = () => {
    started = true; measure(); ro.observe(view);
    if (diagram) { layers.mrt = true; saved = { ...fitBox({ x0: -1750, x1: 1900, z0: -1900, z1: 1450 }) }; setTab('mrt'); }
    const home = overview();
    fly(me && !diagram && !course ? { x: me.x, z: me.z, s: memory.scale && !ui.demo ? memory.scale : Math.max(home.s, mobile ? 0.3 : home.s * 1.25) } : home, true);
    if (params.tab && tabIds().includes(params.tab)) setTab(params.tab);
    const id = params.select ?? params.marker ?? params.track ?? params.trackId ?? params.focus ?? params.station;
    const m = id ? M.marker(String(id)) ?? M.marker(`track:${M.course(String(id))?.info.id}`) : null;
    if (params.x !== undefined || typeof params.at === 'string') {
      const n = (v: any, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
      const [ax, az] = typeof params.at === 'string' ? params.at.split(',') : [params.x, params.z];
      fly({ x: n(ax, goal.x), z: n(az, goal.z), s: n(params.zoom, goal.s) }, true);
    } else if (params.zoom) fly({ s: Number(params.zoom) || goal.s }, true);
    if (m) { if (!diagram) layers[m.layer] = true; select(m, { fly: true }); if (params.zoom) fly({ s: Number(params.zoom) }, true); Object.assign(cam, goal); }
    buildBar(); buildList();
    focusZone('map');
    if (m && (params.actions === undefined || on(params.actions))) enterCard('map');
    if (params.zone === 'list') focusZone('list');
    if (m && on(params.route)) { freeLook = true; focusZone('map'); }
    draw(0);
    handle.refresh();
  };
  queueMicrotask(() => { if (!started && el.isConnected && !disposed) start(); });

  (el as any).mpState = () => ({ cam: { ...cam }, goal: { ...goal }, zone, sel: sel?.id ?? null, diagram, tab, shown: painter.shown.map((s) => ({ id: s.m.id, x: s.x, y: s.y })) });

  return {
    el, onNav,
    update(dt) {
      if (!started) start();
      t += dt;
      if (ui.input.device !== keyFor) { keyFor = ui.input.device; for (const k of card.querySelectorAll('.mp-actkey')) k.textContent = ui.input.glyph('confirm'); }
      if (handle.focus.current && handle.focus.current !== view && zone === 'map' && ui.input.device !== 'mouse') {
        const c = handle.focus.current; if (c.isConnected) setZone(card.contains(c) ? 'card' : 'list');
      }
      if (handle.focus.current && !handle.focus.current.isConnected) { const z = zone; if (keys()) focusZone(z); else { handle.focus.focus(null); setZone('map'); } }
      steer(dt); draw(dt);
    },
    hints(): Hint[] {
      const rail: Hint = { action: 'alt2', label: diagram ? 'Hide MRT' : layers.mrt ? 'Diagram' : 'Show MRT' };
      if (mobile || ui.input.device === 'touch') return [];
      if (course) return [{ action: 'move', label: 'Pan' }, { action: 'zoomIn', label: 'Zoom' }, { action: 'back', label: 'Back' }];
      if (zone !== 'map') hintSig = '';
      if (zone === 'card') {
      const out: Hint[] = [{ action: 'confirm', label: 'Select' }];
      if (ui.input.device === 'gamepad') out.push({ action: 'alt', label: 'List' }, { action: 'tabNext', label: 'Category' });
      out.push({ action: 'back', label: back === 'map' ? 'Map' : 'Back' });
      return out;
    }
      if (zone === 'list') return [{ action: 'move', label: 'Browse' }, { action: 'confirm', label: 'Choose' }, { action: 'tabNext', label: 'Category' }, { action: 'back', label: 'Map' }];
      const full: Hint[] = [{ action: 'move', label: 'Pan' }, { action: 'zoomIn', label: 'Zoom' }, { action: 'confirm', label: sel ? 'Choose' : diagram ? 'Select' : 'Pin' }, { action: 'alt', label: 'List' }, rail, { action: 'tabNext', label: 'Category' }, { action: 'back', label: 'Close' }];
      const sig = `${ui.input.device}|${Math.round(W)}|${full.map((x) => x.label)}`;
      if (sig !== hintSig) { hintSig = sig; dropped = 0; trimmed = '\u0000'; remeasure = true; dirty = true; }
      return full.filter((x) => !SPARE.slice(0, dropped).includes(x.action));
    },
    onResume() { dirty = true; remeasure = true; },
    dispose() { disposed = true; ro.disconnect(); M.listeners.delete(onModel); K.subs.delete(onPal); if (course) return; memory.layers = { ...layers }; if (!diagram) memory.scale = goal.s; },
  };
}
