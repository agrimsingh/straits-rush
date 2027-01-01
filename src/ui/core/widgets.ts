/** Small shared controls. Styling lives in brand/theme.css. */
import { h } from './dom';
import { navItem, type NavAction } from './nav';
import type { Ui } from './types';

export const isNavAction = (a: NavAction | 'move'): a is NavAction => a !== 'move';

export interface BtnOpts { kind?: 'primary' | 'ghost' | 'danger' | ''; icon?: string | Node; sub?: string; primary?: boolean; disabled?: boolean; id?: string; cls?: string; onFocus?: () => void; group?: string }
export function button(label: string | Node, onConfirm: () => void, o: BtnOpts = {}): HTMLButtonElement {
  const icon = typeof o.icon === 'string' ? h('span.sr-btn-icon', { html: o.icon }) : o.icon ? h('span.sr-btn-icon', null, o.icon) : null;
  return navItem(h('button.sr-btn', { type: 'button', class: [o.kind && `sr-btn--${o.kind}`, o.cls].filter(Boolean).join(' ') }, icon, h('span.sr-btn-text', null, h('span.sr-btn-label', null, label), o.sub && h('span.sr-btn-sub', null, o.sub))), { onConfirm, primary: o.primary, disabled: o.disabled, id: o.id, onFocus: o.onFocus, group: o.group });
}

/** Key cap for the active device. */
export function keycap(ui: Ui, action: NavAction | 'move', inPlay = false) {
  return h('kbd.sr-key', { 'data-action': action }, inPlay ? ui.input.playGlyph(action) : ui.input.glyph(action));
}

export const backHints = (confirm = 'Select') => [{ action: 'confirm' as const, label: confirm }, { action: 'back' as const, label: 'Back' }];
