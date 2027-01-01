/** Browse and equip the cosmetic rewards earned in free roam. */
import './rewards.css';
import { esc, h } from '../core/dom';
import { navItem, type NavEvent } from '../core/nav';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { cruiseService, liveCruise, previewCruise, type Cruise, type Livery, type Reward, type RewardKind, type RewardSlot } from './cruise';
import { glyphSvg } from './icons';
import { kit } from './shared';

const TABS: [RewardKind, string][] = [['livery', 'Liveries'], ['paint', 'Paints'], ['horn', 'Horns'], ['trim', 'Trims']];
const ONE: Record<RewardKind, string> = { livery: 'Livery', paint: 'Paint', horn: 'Horn', trim: 'Trim' };
const slotOf = (k: RewardKind): RewardSlot => (k === 'trim' || k === 'horn' ? k : 'body');
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const ic = (n: string) => h('span.mp-rw-ic', { html: glyphSvg(n) });
/** District rewards repeat the district in brackets. */
const short = (r: Reward) => (r.need.type === 'district' ? r.name.replace(/\s*\([^)]*\)$/, '') : r.name);

/** Side view of a kart in the given colours. */
function kartSvg(l: Livery, striped: boolean) {
  const a = esc(l.primary ?? '#5d7378'), b = esc(l.secondary ?? '#c9d3d4'), t = esc(l.trim ?? '#e8e4da');
  const wheel = (x: number, r: number) => `<circle cx="${x}" cy="${132 - r}" r="${r}" fill="#0a1418" stroke="${t}" stroke-width="3"/><circle cx="${x}" cy="${132 - r}" r="${r * 0.45}" fill="${t}"/>`;
  return `<svg viewBox="0 0 280 140" aria-hidden="true"><ellipse cx="140" cy="133" rx="128" ry="6" fill="rgba(0,0,0,.4)"/>
<path d="M34 92 44 58" stroke="${t}" stroke-width="6"/><path d="M18 50h52l-6 12H22z" fill="${b}" stroke="${t}" stroke-width="3"/>
<path d="M92 92 84 52q0-8 8-8h10l14 40z" fill="#16262c"/>
<path d="M22 112V96l30-10 70-4 40-12h26l74 30v12z" fill="${a}" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>
<path d="${striped ? 'M150 84l14-4-14 32h-14zM176 78l14 2-16 32h-14zM204 86l12 5-10 21h-12z' : 'M40 100l120-12 96 14-4 6-92-10-120 10z'}" fill="${b}"/>
<path d="M22 112h240v6H22zM150 72l-12-18" fill="${t}" stroke="${t}" stroke-width="4" stroke-linecap="round"/>
${wheel(62, 24)}${wheel(218, 19)}</svg>`;
}
const WAVES: Record<string, number[]> = { chime: [3, 8, 5, 10, 6, 9, 4], toot: [6, 10, 10, 4, 10, 10, 6], bell: [10, 8, 6, 5, 4, 3, 2], honk: [9, 9, 9, 2, 9, 9, 9] };
const hornSvg = (v = '') => `<svg viewBox="0 0 140 80" aria-hidden="true">${(WAVES[v] ?? WAVES.chime).map((n, i) => `<rect x="${18 + i * 16}" y="${40 - n * 3.2}" width="9" height="${n * 6.4}" rx="4" fill="currentColor"/>`).join('')}</svg>`;

export function createRewards(ui: Ui, params: Record<string, any>, handle: ScreenHandle): Screen {
  const M = kit(ui).model, live = liveCruise(ui), svc = cruiseService(ui);
  // Outside a session, equip straight into the save.
  const src: Cruise | undefined = live ?? previewCruise(ui, M.dressPreview, true);
  const api = live && svc?.rewards ? svc : src;
  const all = (): Reward[] => { try { return api?.rewards?.() ?? []; } catch { return []; } };
  const load = () => api?.loadout?.() ?? { livery: {}, horn: null, equipped: {} as Record<string, string> };
  const districts = new Map((src?.districts?.() ?? []).map((d) => [d.id, d.name]));
  const credits = src?.credits ?? 0;
  const tabsOn = TABS.filter(([k]) => all().some((r) => r.kind === k));
  let tab: RewardKind = tabsOn.find(([k]) => k === params.tab)?.[0] ?? tabsOn[0]?.[0] ?? 'livery';
  let look: Reward | null = null;

  const need = (r: Reward) => {
    switch (r.need.type) {
      case 'credits': return `Earn ${num(r.want)} credits`;
      case 'district': return `Clear ${districts.get(r.need.district ?? '') ?? 'a district'}`;
      case 'golds': return `Win ${r.want} gold${r.want === 1 ? '' : 's'}`;
      case 'cards': return 'Find every postcard';
      default: return 'Keep cruising';
    }
  };
  const worn = (r: Reward) => load().equipped[slotOf(r.kind)] === r.id;
  const art = (r: Reward) => (r.kind === 'horn' ? hornSvg(r.horn) : kartSvg(r.kind === 'trim' ? { ...load().livery, ...r.livery } : r.livery ?? {}, r.kind === 'livery'));

  const tabs = h('div.mp-rw-tabs', { role: 'tablist' }), grid = h('div.mp-rw-grid'), side = h('aside.mp-rw-side');
  const list0 = all();
  const el = h('div.mp-rw', null,
    h('header.mp-rw-head', null, h('button.mp-rw-back', { type: 'button', 'aria-label': 'Back', html: glyphSvg('back'), onclick: () => { ui.sfx('back'); handle.close(); } }),
      h('div', null, h('h1', null, 'Rewards'), h('p', null, `${ui.catalog.mode('freeroam').name} · ${list0.filter((r) => r.unlocked).length}/${list0.length} unlocked`)),
      h('div.mp-rw-credits', null, h('b', null, num(credits)), h('span', null, 'credits earned'))),
    tabs, h('div.mp-rw-body', null, grid, side));

  const preview = () => {
    const L = load(), rs = all(), by = (s: string) => rs.find((r) => r.id === L.equipped[s]);
    const r = look, livery = { ...L.livery };
    if (r && slotOf(r.kind) === 'body') { delete livery.primary; delete livery.secondary; delete livery.trim; Object.assign(livery, r.livery, by('trim')?.livery); }
    else if (r?.livery) Object.assign(livery, r.livery);
    const body = r && slotOf(r.kind) === 'body' ? r : by('body');
    side.replaceChildren(
      h('div.mp-rw-stage', { html: kartSvg(livery, body?.kind === 'livery') }),
      r ? h('div.mp-rw-about', null, h('small', null, ONE[r.kind]), h('h2', null, short(r)), h('p', null, r.unlocked ? (worn(r) ? 'Equipped. Select again to take it off.' : 'Unlocked. Select to equip.') : `${need(r)} · ${num(r.have)}/${num(r.want)}`)) : '',
      h('dl.mp-rw-slots', null, ([['body', 'Body'], ['trim', 'Trim'], ['horn', 'Horn']] as const).map(([s, n]) => { const q = by(s); return h('div', null, h('dt', null, n), h('dd', null, q ? short(q) : 'Stock')); })),
      h('p.mp-rw-note', null, 'Credits add up as you finish errands. They are never spent.'));
  };
  const focusId = (id: string) => { const n = grid.querySelector<HTMLElement>(`[data-nav="${id}"]`) ?? grid.querySelector<HTMLElement>('[data-nav]'); if (n) handle.focus.focus(n); };
  const pick = (r: Reward) => {
    if (!r.unlocked) { ui.sfx('error'); look = r; preview(); return; }
    const ok = worn(r) ? api?.equip?.(null, slotOf(r.kind)) : api?.equip?.(r.id);
    if (!ok) { ui.sfx('error'); return; }
    ui.sfx('toggle'); look = r; build(); focusId(r.id);
  };
  const build = () => {
    const rs = all(), top = grid.scrollTop;
    tabs.replaceChildren(...tabsOn.map(([k, n]) => {
      const g = rs.filter((r) => r.kind === k);
      return h('button.mp-rw-tab', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => { ui.sfx('tab'); go(k); } }, n, h('span', null, `${g.filter((r) => r.unlocked).length}/${g.length}`));
    }));
    const shown = rs.filter((r) => r.kind === tab).sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
    grid.replaceChildren(...shown.map((r) => {
      const on = worn(r);
      return navItem(h('button.mp-rw-card', { type: 'button', class: [on && 'is-on', !r.unlocked && 'is-locked'].filter(Boolean).join(' '), 'data-silent': '1' },
        h('span.mp-rw-art', { html: art(r) }),
        h('b.mp-rw-name', null, short(r)),
        h('span.mp-rw-need', null, need(r)),
        r.unlocked ? h('span.mp-rw-state', null, on ? ic('check') : null, on ? 'Equipped' : 'Equip')
          : h('span.mp-rw-prog', null, ic('lock'), h('i', null, h('u', { style: `width:${(100 * r.have) / Math.max(1, r.want)}%` })), h('em', null, `${num(r.have)}/${num(r.want)}`))),
      { id: r.id, group: 'rewards', onConfirm: () => pick(r), onFocus: () => { look = r; preview(); handle.refresh(); } });
    }));
    if (!shown.length) grid.appendChild(h('p.mp-rw-empty', null, 'Rewards appear once you head out on a cruise.'));
    grid.scrollTop = top;
    preview();
  };
  const go = (k: RewardKind) => { tab = k; look = null; grid.scrollTop = 0; build(); grid.scrollTop = 0; focusId(''); };
  build();
  const first = params.focus && grid.querySelector<HTMLElement>(`[data-nav="${params.focus}"]`);
  if (first) first.dataset.navPrimary = '1';

  return {
    el,
    onNav(e: NavEvent) {
      if ((e.action === 'tabPrev' || e.action === 'tabNext') && tabsOn.length) {
        const i = tabsOn.findIndex(([k]) => k === tab);
        ui.sfx('tab'); go(tabsOn[(i + (e.action === 'tabNext' ? 1 : tabsOn.length - 1)) % tabsOn.length][0]);
        return true;
      }
    },
    hints(): Hint[] {
      const out: Hint[] = [{ action: 'move', label: 'Browse' }];
      if (look?.unlocked) out.push({ action: 'confirm', label: worn(look) ? 'Take off' : 'Equip' });
      out.push({ action: 'tabNext', label: 'Category' }, { action: 'back', label: 'Back' });
      return out;
    },
    dispose() { if (!live) M.refresh(); },
  };
}
