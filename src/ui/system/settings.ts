/** Settings overlay. Params: tab=<id>, layout=keyboard|gamepad, focus=<row id>. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import { GAME_TITLE } from '../../core/brand';
import { icon } from '../brand';
import { append, h, text, toggle } from '../core/dom';
import { navItem } from '../core/nav';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { controlGroups, type Alts, type Cap, type ControlGroup, type ControlRow, type RawBindings } from './bindings';
import { hudPreview, lightPad, mixer, padDiagram, steerCurve } from './diagram';
import { backBtn, backHome, btn, eyebrow, scrollBox, wireFocus, type Row } from './kit';
import { defaultOf, describeDefault, optRow, tabs, tierFacts, val, type Val, type OptDef, type TabDef } from './options';
import { autoTier, honours, qualityChoice, resetSettings, safe, tierName } from './support';

const inputMods = import.meta.glob<{ DEFAULT_BINDINGS?: RawBindings; BINDING_PRESETS?: Record<string, RawBindings> }>('../../input/bindings.ts', { eager: true });
const exploreInstalled = Object.keys(import.meta.glob('../../explore/api.ts')).length > 0;

export function liveBindings(ui: Ui): RawBindings | null {
  const own = safe<RawBindings>(() => ui.svc('kartInput')?.bindings);
  if (Array.isArray(own?.actions)) return own!;
  const m = Object.values(inputMods)[0];
  const preset = ui.ctx.params.raw.get('padpreset');
  return (preset && m?.BINDING_PRESETS && Object.hasOwn(m.BINDING_PRESETS, preset) ? m.BINDING_PRESETS[preset] : m?.DEFAULT_BINDINGS) ?? null;
}

let lastTab = 'graphics';

function capEl(c: Cap, pad: boolean) {
  const face = typeof c.pad === 'number' && c.pad < 4;
  return h(`kbd.sy-cap${pad ? '.sy-cap--pad' : ''}${face ? '.sy-cap--face' : ''}`, null, c.label);
}
function capsEl(a: Alts, pad: boolean, hold?: string, max = 3) {
  if (!a.length) return h('span.sy-caps.is-none', null, '—');
  const out: (Node | string)[] = [];
  if (hold) out.push(h('span.sy-hold', null, hold));
  a.slice(0, max).forEach((alt, i) => { if (i) out.push(h('span.sy-or', null, 'or')); out.push(h('span.sy-combo', null, alt.map((c) => capEl(c, pad)))); });
  return h('span.sy-caps', null, out);
}

export function recordCount(ui: Ui) {
  const classes = [...new Set(['standard', 'expert', ...ui.catalog.speedClasses.map((c) => c.id)])];
  let runs = 0, wins = 0;
  safe(() => {
    for (const t of ui.catalog.allTracks) for (const c of classes) runs += ui.records.list(t.id, c, false).length + ui.records.list(t.id, c, true).length;
    for (const c of ui.catalog.cups) if (classes.some((k) => ui.records.trophy(c.id, k)?.place === 1)) wins++;
  });
  return { runs, wins };
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const countText = (n: { runs: number; wins: number }) => [n.runs && plural(n.runs, 'time'), n.wins && `${plural(n.wins, 'cup')} won`].filter(Boolean).join(' · ');

export function settingsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const all = (isPhone() && phoneHud.tabs ? phoneHud.tabs(ui, tabs(ui)) : tabs(ui)).map((t) => ({ ...t, list: t.opts().filter((o) => honours(ui, o.key)) }));
  const T = all.filter((t) => t.list.length || t.id === 'controls' || t.id === 'interface');
  let tab = T.find((t) => t.id === p.tab) ?? T.find((t) => t.id === (ui.demo ? 'graphics' : lastTab)) ?? T[0];
  let view: 'keyboard' | 'gamepad' = p.layout === 'gamepad' || p.layout === 'keyboard' ? p.layout : ui.input.device === 'gamepad' ? 'gamepad' : 'keyboard';
  let rows: Row[] = [];
  let redrawInfo: () => void = () => {};

  const prevKey = h('kbd.sr-key'), nextKey = h('kbd.sr-key');
  const keys = () => { text(prevKey, ui.input.glyph('tabPrev')); text(nextKey, ui.input.glyph('tabNext')); };
  keys();
  // Tabs are focusable and follow focus, so the filled tab always matches the page.
  const tabBtns = T.map((t) => {
    const b = navItem(h('button.sy-tab', { type: 'button', role: 'tab', 'data-tab': t.id, 'data-silent': '1', 'data-noclick': '',
      // Passing over a tab with the mouse must not switch it.
      onpointermove: (e: Event) => e.stopPropagation(),
      onclick: () => { if (onTab()) hd.focus.focus(b, false); else if (t !== tab) go(t); } }, icon(t.icon), h('span', null, t.label)),
      { id: `tab:${t.id}`, group: 'tabs', onFocus: () => { if (t !== tab) go(t, true); syncHints(); }, onConfirm: () => enterList() });
    (b as unknown as Row).act = 'Open';
    return b;
  });
  const curTab = () => tabBtns[T.indexOf(tab)];
  const onTab = () => hd.focus.current?.dataset.navGroup === 'tabs';
  const enterList = () => { const f = listItems()[0]; if (f) { hd.focus.focus(f); ui.sfx('move'); } };
  const listItems = () => hd.focus.items().filter((e) => e.dataset.navGroup === 'rows');
  const tabRow = h('div.sy-tabrow', null, tabBtns);
  const list = h('div.sy-list.sr-scroll', { role: 'tabpanel' });
  const info = h('aside.sy-info');
  const el = h(`div.sy-settings${ui.race ? '.in-play' : ''}`, { 'aria-label': 'Settings' },
    h('header.sy-head', null, backBtn(ui), h('div.sy-titles', null, eyebrow(ui.race ? 'Paused' : GAME_TITLE), h('h1', null, 'Settings')),
      h('nav.sy-tabs', { role: 'tablist' }, h('span.sy-tabkey', { onclick: () => step(-1) }, prevKey), h('span.sy-more.sy-more--l', { onclick: () => step(-1) }, icon('left')), tabRow, h('span.sy-more.sy-more--r', { onclick: () => step(1) }, icon('right')), h('span.sy-tabkey', { onclick: () => step(1) }, nextKey))),
    h('div.sy-split', null, scrollBox(list), info));
  const edges = () => { const n = tabRow.parentElement!; toggle(n, 'more-l', tabRow.scrollLeft > 4); toggle(n, 'more-r', tabRow.scrollLeft + tabRow.clientWidth < tabRow.scrollWidth - 4); };
  tabRow.addEventListener('scroll', edges, { passive: true });
  wireFocus(el, (r) => hd.focus.focus(r, false));

  const current = () => hd.focus.current as Row | null;
  let hintSig = '';
  const hintsNow = (): Hint[] => {
    const c = current(), out: Hint[] = [];
    if (c && c.act !== '') out.push({ action: 'confirm', label: c.act ?? 'Select' });
    else if (c) out.push({ action: 'move', label: c.dataset.passive ? 'Scroll' : 'Adjust' });
    out.push({ action: 'tabNext', label: 'Next tab' });
    if (tab.id === 'controls') out.push({ action: 'alt2', label: view === 'gamepad' ? 'Keyboard' : 'Gamepad' });
    if (tab.list.length) out.push({ action: 'alt', label: 'Reset tab…' });
    out.push({ action: 'back', label: 'Back' });
    return out;
  };
  const syncHints = () => { const s = hintsNow().map((x) => x.label).join(); if (s !== hintSig) { hintSig = s; hd.refresh(); } };

  const show = (title: string, desc: Val<string>, extra?: () => (Node | false | null)[], kicker?: string, narrow = false) => {
    redrawInfo = () => { info.replaceChildren(); append(info, [eyebrow(kicker ?? tab.label), h('h2', null, title), h('p', { class: narrow ? 'sy-filler' : '' }, val(desc)), ...(extra?.() ?? [])]); };
    redrawInfo(); syncHints();
  };

  const facts = (f: [string, string][]) => f.length ? h('dl.sy-facts', null, f.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))) : null;
  const curve = (s: number) => h('figure.sy-fig', null, steerCurve(s), h('figcaption', null, h('span', null, 'Stick'), h('span', null, 'Steering')));
  function extraFor(d: OptDef): (Node | false | null)[] {
    const S = ui.settings.value;
    const out: (Node | false | null)[] = [];
    if (d.key === 'quality') {
      const c = qualityChoice(ui), q = c === 'auto' ? autoTier(ui) || ui.ctx.quality?.tier : c;
      const f = tierFacts(q, ui.ctx.quality);
      if (f.length) out.push(h('div.sy-sub', null, eyebrow(`${tierName(q)} tier`), facts(f)));
    }
    if (tab.id === 'audio') out.push(mixer(tab.list.filter((o) => o.key.startsWith('volume')).map((o) => ({ id: o.key, label: o.label.replace('City a', 'A').replace('Interface', 'Menus'), v: ui.settings.get(o.key) })), d.key, S.muted));
    if (d.key === 'steerSensitivity') out.push(curve(S.steerSensitivity));
    if (d.key === 'hudScale' || d.key === 'showTimer' || d.key === 'showMinimap' || d.key === 'showSpeed') out.push(hudPreview(ui, S.hudScale, S.showTimer, S.showMinimap, honours(ui, 'showSpeed') && S.showSpeed));
    if (d.key === 'colorSafe') out.push(h('div.sy-swatches', null, h('span.sr-gain', null, icon('up'), '−0.84'), h('span.sr-loss', null, icon('down'), '+0.62')));
    if (tab.id === 'assists') out.push(h('p.sy-aside-note', null, icon('info'), 'Steering assist and cruise throttle keep Clock Run times on a separate list.'));
    if (defaultOf(d.key) !== undefined) out.push(facts([['Default', describeDefault(d)]]));
    return out;
  }

  const describe = (d: OptDef) => show(d.label, () => val(d.desc) ?? '', () => extraFor(d), d.section);
  const intronic = () => show(tab.label, tab.intro);

  let busy = false;
  async function reset() {
    if (busy || !tab.list.length) return;
    busy = true;
    const t = tab;
    const ok = await ui.confirm({ title: `Reset ${t.label.toLowerCase()} settings?`, body: 'Everything on this tab returns to its default. Other tabs stay as they are.', confirm: 'Reset' });
    busy = false;
    if (!ok) return;
    resetSettings(ui, t.list.map((o) => o.key));
    refresh();
    ui.toast({ text: `${t.label} settings reset`, icon: 'restart' });
  }
  async function clearRecords() {
    if (busy) return;
    busy = true;
    const n = countText(recordCount(ui));
    const what = ui.records.cupBook?.() ? 'Clock Run time, echo, cup trophy and saved cup' : 'Clock Run time, echo and cup trophy';
    const ok = await ui.confirm({ title: 'Clear all records?', body: `This permanently deletes every ${what} on this device${n ? ` (${n})` : ''}. Your settings stay as they are.`, confirm: 'Clear records', danger: true });
    busy = false;
    if (!ok) return;
    try { ui.records.clear(); ui.emit('records'); ui.toast({ text: 'Records cleared', sub: 'Clean slate. Go set a new time.', icon: 'trash' }); }
    catch (e) { console.warn('[ui] clear records', e); ui.toast({ text: 'Records could not be cleared', tone: 'bad' }); }
    drawRecords();
  }

  let recordsRow: HTMLButtonElement | null = null;
  function drawRecords() {
    const s = recordsRow?.querySelector('.sr-btn-sub');
    if (s) text(s, [countText(recordCount(ui)), ui.flow.savedCup?.() && 'Cup in progress'].filter(Boolean).join(' · ') || 'No records yet');
  }

  function setView(v: typeof view) {
    if (v === view) return;
    view = v;
    const id = current()?.dataset.nav, top = list.scrollTop;
    build();
    list.scrollTop = top;
    const again = hd.focus.items().find((e) => e.dataset.nav === id);
    hd.focus.focus(again ?? listItems()[0] ?? null, !again);
  }

  function controlList() {
    if (isPhone() && phoneHud.controls?.(ui, list, (t, d, k) => show(t, d, undefined, k))) return;
    const mapPad = Object.entries(ui.input.padPlay).find(([, a]) => a === 'map');
    const groups: ControlGroup[] = controlGroups({ bindings: liveBindings(ui), style: ui.input.padStyle, explore: exploreInstalled || !!ui.svc('explore'), map: ui.has('map'), mapPad: mapPad ? Number(mapPad[0]) : 8, extra: ui.catalog.controls });
    const pad = view === 'gamepad';
    const seg = (v: 'keyboard' | 'gamepad', l: string) => h('span.sy-seg-opt', { class: v === view ? 'is-on' : '', 'data-v': v, role: 'tab', 'aria-selected': String(v === view) }, icon(v), l);
    const pick = h('div.sy-seg', { role: 'tablist', 'aria-label': 'Controls layout', 'data-noclick': '' }, seg('keyboard', 'Keyboard'), seg('gamepad', 'Gamepad')) as unknown as Row;
    pick.act = 'Switch'; pick.redraw = () => {}; pick.dataset.sfx = 'toggle';
    navItem(pick, { id: 'view', group: 'rows', onAdjust: (d) => setView(d > 0 ? 'gamepad' : 'keyboard'), onConfirm: () => setView(pad ? 'keyboard' : 'gamepad'),
      onFocus: () => show('Controls', pad ? 'Move down the list to see each action on the controller.' : 'Browse the list to read what each control does. Arrow keys and WASD both work.', () => [pad && padDiagram()], 'Layout') });
    pick.addEventListener('click', (e) => { hd.focus.focus(pick, false); const o = (e.target as Element).closest<HTMLElement>('[data-v]'); if (o && o.dataset.v !== view) { ui.sfx('toggle'); setView(o.dataset.v as typeof view); } });
    append(list, [h('div.sy-section', null, eyebrow('Layout')), pick]);
    for (const g of groups) {
      const vis = g.rows.filter((r) => (pad ? r.pad : r.keys).length);
      if (!vis.length) continue;
      const ic = g.name === 'Driving' ? 'kart' : g.name === 'On foot' ? 'walk' : g.name === 'Aerial camera' ? 'aerial' : 'compass';
      list.appendChild(h('div.sy-section', null, eyebrow(g.name, ic)));
      for (const r of vis) list.appendChild(controlItem(r, g.name, pad));
    }
  }
  const alsoOn = (r: ControlRow, pad: boolean) => {
    const other = pad ? r.keys : r.pad;
    return other.length ? `On ${pad ? 'keyboard' : 'gamepad'}: ${other.slice(0, 3).map((a) => a.map((c) => c.label).join(' ')).join(' or ')}.` : `Only on ${pad ? 'gamepad' : 'keyboard'}.`;
  };
  function controlItem(r: ControlRow, group: string, pad: boolean): HTMLElement {
    const row: Row = h('div.sy-row.sy-bind', { 'data-noclick': '', 'data-passive': '1', role: 'listitem' }, h('span.sy-row-label', null, h('span', null, r.label)), capsEl(pad ? r.pad : r.keys, pad, pad ? r.padHold ?? r.hold : r.hold)) as unknown as Row;
    row.act = ''; row.redraw = () => {};
    row.addEventListener('click', () => hd.focus.focus(row, false));
    return navItem(row, { id: `b:${r.id}`, group: 'rows', onFocus: () => show(r.label, r.note ?? alsoOn(r, pad), () => {
      const fig = pad ? padDiagram() : null;
      if (fig) lightPad(fig, r.pad.flat());
      return [fig, h('div.sy-bindinfo', null, h('div', null, eyebrow('Keyboard', 'keyboard'), capsEl(r.keys, false, r.hold, 4)), h('div', null, eyebrow('Gamepad', 'gamepad'), capsEl(r.pad, true, r.padHold ?? r.hold, 4)))];
    }, group, !r.note) });
  }

  function build() {
    list.replaceChildren(); rows = []; recordsRow = null; hintSig = '';
    el.dataset.tab = tab.id;
    tabBtns.forEach((b, i) => { const on = T[i].id === tab.id; toggle(b, 'is-on', on); b.setAttribute('aria-selected', String(on)); });
    let sec = '';
    const resetRow = () => {
      const label = `Reset ${tab.label.toLowerCase()}`;
      list.appendChild(h('div.sy-foot', null, btn(label, 'restart', () => void reset(), { id: 'reset', kind: 'ghost', onFocus: () => show(label, `Puts every ${tab.label.toLowerCase()} setting back to its default.`) })));
    };
    for (const d of tab.list) {
      const s = d.section ?? tab.label;
      if (s !== sec) { sec = s; list.appendChild(h('div.sy-section', null, eyebrow(s))); }
      const row = optRow(ui, d, () => describe(d), { icon: tab.id === 'audio' || tab.id === 'assists' });
      if (d.key.startsWith('volume')) row.classList.add('sy-vol');
      rows.push(row); list.appendChild(row);
    }
    toggle(list, 'is-muted', tab.id === 'audio' && ui.settings.value.muted);
    if (tab.id === 'assists') {
      const o = h('div.sy-card', null, icon('assist'), h('div', null, h('b', null, 'Same rewards, your way'), h('p', null, 'Assists never hold back points or trophies. You can switch them from the pause menu too.')));
      list.appendChild(o);
    }
    if (tab.id === 'controls') controlList();
    if (tab.list.length) resetRow();
    if (tab.id === 'interface') {
      recordsRow = btn('Clear records', 'trash', () => void clearRecords(), { id: 'clear', kind: 'danger', sub: ' ', onFocus: () => show('Clear records', `Deletes every saved ${ui.records.cupBook?.() ? 'Clock Run time, echo, cup trophy and saved cup' : 'Clock Run time, echo and cup trophy'} on this device. This cannot be undone.`, undefined, 'Saved data') });
      drawRecords();
      list.append(h('div.sy-section', null, eyebrow('Saved data')), recordsRow);
    }
    intronic();
  }

  function go(t: TabDef & { list: OptDef[] }, keep = onTab()) {
    tab = t as typeof tab;
    ui.sfx('tab');
    if (!keep) hd.focus.focus(null);
    build(); list.scrollTop = 0;
    hd.focus.focus(keep ? curTab() : listItems()[0] ?? null, false);
    list.scrollTop = 0;
    reveal();
  }
  function reveal() { const on = curTab(), row = on.parentElement!; row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; edges();
  }
  const step = (d: number) => go(T[(T.indexOf(tab) + d + T.length) % T.length]);
  const refresh = () => { for (const r of rows) r.redraw(); toggle(list, 'is-muted', tab.id === 'audio' && ui.settings.value.muted); redrawInfo(); };

  build();
  requestAnimationFrame(reveal);
  const want = (p.focus && ui.demo ? el.querySelector<HTMLElement>(`[data-nav="${CSS.escape(String(p.focus))}"]`) : null) ?? list.querySelector<HTMLElement>('[data-nav]');
  if (want) { want.dataset.navPrimary = '1'; if (p.focus && ui.demo) requestAnimationFrame(() => { list.scrollTop = Math.max(0, want.offsetTop - list.clientHeight / 3); }); }

  const offs: (() => void)[] = [ui.on('settings', () => queueMicrotask(refresh)), ui.on('device', keys)];
  const offA = safe<() => void>(() => ui.svc('perfAdaptive')?.onChange?.(() => { if (tab.id === 'graphics') refresh(); }));
  if (typeof offA === 'function') offs.push(offA);

  return {
    el,
    hints: () => { const x = hintsNow(); hintSig = x.map((y) => y.label).join(); return x; },
    onNav(e) {
      const a = e.action;
      if (a === 'tabNext' || a === 'tabPrev') { step(a === 'tabNext' ? 1 : -1); return true; }
      if (a === 'alt' && tab.list.length) { void reset(); return true; }
      if (a === 'alt2' && tab.id === 'controls') { ui.sfx('toggle'); setView(view === 'gamepad' ? 'keyboard' : 'gamepad'); return true; }
      if (onTab()) {
        if (a === 'left' || a === 'right') { step(a === 'right' ? 1 : -1); return true; }
        if (a === 'down') { enterList(); return true; }
        if (a === 'up') return true;
      }
      if (a === 'left' || a === 'right') {
        const c = current();
        if (c?.getAttribute('aria-disabled') === 'true') { ui.sfx('error'); return true; }
        if (c && !c.classList.contains('sy-row') && !c.classList.contains('sy-seg')) return true;
      }
      if (a === 'up' || a === 'down') {
        // A strictly vertical list: move in document order so headers never trap focus.
        const items = listItems(), i = items.indexOf(hd.focus.current!);
        if (i < 0) { hd.focus.ensure(); return true; }
        const n = i + (a === 'down' ? 1 : -1);
        if (n < 0) { hd.focus.focus(curTab()); ui.sfx('move'); return true; }
        if (n >= items.length) return true;
        hd.focus.focus(items[n]); ui.sfx('move');
        if (n === 0) list.scrollTop = 0; else if (n === items.length - 1) list.scrollTop = list.scrollHeight;
        return true;
      }
      return backHome(ui, e);
    },
    onResume: () => { refresh(); keys(); },
    dispose: () => { offs.forEach((f) => safe(f)); if (!ui.demo) lastTab = tab.id; },
  };
}
