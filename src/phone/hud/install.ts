/** Loaded before the engine on phones: page setup, styles and the hooks the shared UI calls. */
import { h } from '../../ui/core/dom';
import { navItem } from '../../ui/core/nav';
import type { Ui } from '../../ui/core/types';
import type { OptDef, TabDef } from '../../ui/system/options';
import { hasPad, phoneAssist, phoneFeature, phoneScreen, phoneTabs, TOUCH_CONTROLS, trimCatalog } from './content';
import { EVENT_CSS } from './eventStyle';
import { hudScale, type Insets } from './plan';
import { phoneHud } from './hooks';
import { HUD_CSS } from './hudStyle';
import { MENU_CSS } from './menuStyle';
import { PAGE_CSS } from './pageStyle';
import { RESULTS_CSS } from './resultsStyle';
import { SYSTEM_CSS } from './systemStyle';

export const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';

/** Safe-area insets in px, refreshed on resize. */
export const insets: Insets = { l: 0, r: 0, t: 0, b: 0 };

function declared(ui: Ui, key: string): boolean {
  if (key === 'renderScale' || key === 'dynamicResolution') {
    const look = ui.svc('phoneLook');
    if (look && (key === 'renderScale' ? typeof look.setRenderScale === 'function' : !!look.dyn)) return true;
  }
  const d = ui.svc('settingsTarget')?.supports;
  try { return typeof d === 'function' ? !!d(key) : d instanceof Set ? d.has(key) : Array.isArray(d) ? d.includes(key) : !!d?.[key]; } catch { return false; }
}

function controls(ui: Ui, list: HTMLElement, show: (t: string, d: string, k: string) => void): boolean {
  if (hasPad(ui)) return false;
  list.appendChild(h('div.sy-section', null, h('div.sy-eyebrow', null, h('span', null, 'Touch controls'))));
  for (const r of TOUCH_CONTROLS) {
    const el = h('div.sy-row.sy-bind', { 'data-noclick': '', 'data-passive': '1', role: 'listitem' }, h('span.sy-row-label', null, h('span', null, r.label)), h('span.ph-how', null, r.how)) as unknown as HTMLElement & { act: string; redraw(): void };
    el.act = ''; el.redraw = () => {};
    el.addEventListener('click', () => el.dispatchEvent(new CustomEvent('sy-focus', { bubbles: true })));
    list.appendChild(navItem(el, { id: `t:${r.label}`, group: 'rows', onFocus: () => show(r.label, r.desc, 'Touch controls') }));
  }
  return true;
}

/** Whether a touch at `t` may scroll something. */
function scrollable(t: EventTarget | null): boolean {
  for (let e = t instanceof Element ? t : null; e && e !== document.body; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY + s.overflowX)) return true;
    }
  }
  return false;
}

export function install() {
  let meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!meta) { meta = h('meta', { name: 'viewport' }); document.head.appendChild(meta); }
  meta.content = VIEWPORT;
  document.head.appendChild(h('meta', { name: 'mobile-web-app-capable', content: 'yes' }));
  document.head.appendChild(h('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }));
  document.head.appendChild(h('style', { 'data-phone': 'hud' }, PAGE_CSS + HUD_CSS + MENU_CSS + EVENT_CSS + SYSTEM_CSS + RESULTS_CSS));

  const stop = (e: Event) => e.preventDefault();
  for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(n, stop, { passive: false });
  let free = false;
  document.addEventListener('touchstart', (e) => { free = e.touches.length === 1 && scrollable(e.target); }, { passive: true, capture: true });
  document.addEventListener('touchmove', (e) => { if ((!free || e.touches.length > 1) && e.cancelable) e.preventDefault(); }, { passive: false });

  phoneHud.screen = phoneScreen;
  phoneHud.mapWeight = 1.35;
  phoneHud.feature = phoneFeature;
  phoneHud.catalog = trimCatalog;
  phoneHud.unit = (w, hh) => hudScale(w, hh) * 0.62;
  phoneHud.tabs = <T,>(ui: Ui, tabs: T[]) => phoneTabs(tabs as unknown as TabDef[], { pad: hasPad(ui), buzz: typeof navigator.vibrate === 'function', declared: (k) => declared(ui, k) }) as unknown as T[];
  phoneHud.assist = <T,>(o: T) => phoneAssist(o as unknown as OptDef) as unknown as T;
  phoneHud.honours = (ui, key) => (key === 'renderScale' || key === 'dynamicResolution') && declared(ui, key);
  phoneHud.controls = controls;
  phoneHud.tips = (tips) => { for (const t of tips) t[1] = t[1].replace('Press the throttle', 'Hold Launch'); };
}
