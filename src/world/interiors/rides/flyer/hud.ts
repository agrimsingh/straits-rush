// Compact ride panel at the bottom edge and the shortcuts that work anywhere in the cabin.

const CSS = `
.fl-hud{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:5px 12px 5px 6px;border-radius:12px;background:rgba(14,18,22,.5);color:#fff;font:500 12px system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;pointer-events:none;z-index:5}
.fl-hud svg{width:30px;height:30px;flex:none}
.fl-hud .fl-t b{display:block;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
.fl-hud .fl-t span{opacity:.75}
.fl-hud .fl-k{display:flex;gap:12px;padding-left:12px;border-left:1px solid rgba(255,255,255,.18)}
.fl-hud .fl-k div{display:flex;align-items:center;gap:5px}
.fl-hud kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:4px;background:rgba(244,241,234,.88);color:#16191c;font:700 11px system-ui,sans-serif}
@media (max-width:1100px){.fl-hud{transform:translateX(-50%) scale(.85);transform-origin:50% 100%}}
`;
const NS = 'http://www.w3.org/2000/svg';

export type Shortcut = 'skip' | 'back' | 'pace' | 'leave';
/** Keys and gamepad buttons that are free on foot inside the cabin, where jumping is off. */
export const SHORTCUTS: { id: Shortcut; key: string; cap: string; pad: number; padCap: string; padName: string }[] = [
  { id: 'back', key: 'KeyZ', cap: 'Z', pad: 14, padCap: '←', padName: 'D-pad ←' },
  { id: 'skip', key: 'KeyX', cap: 'X', pad: 15, padCap: '→', padName: 'D-pad →' },
  { id: 'pace', key: 'KeyH', cap: 'H', pad: 6, padCap: 'LT', padName: 'LT' },
  { id: 'leave', key: 'KeyB', cap: 'B', pad: 2, padCap: 'X', padName: 'X' },
];
const BY_KEY = new Map(SHORTCUTS.map((s) => [s.key, s.id]));

export interface HudState { height: number; progress: number; line: string; next: string; pad: boolean; busy: boolean; fast: boolean; canPace: boolean }

export class RideHud {
  private root: HTMLDivElement; private style: HTMLStyleElement;
  private big: HTMLElement; private small: HTMLElement; private keys: HTMLElement;
  private arc: SVGCircleElement; private dot: SVGCircleElement;
  private sig = ''; private ksig = '';
  private queue: Shortcut[] = [];
  private prev = new Set<string>();
  private off: () => void;
  private hold = 9; private alpha = 0; private shown = -1;

  constructor(parent: HTMLElement) {
    this.style = document.createElement('style'); this.style.textContent = CSS; document.head.appendChild(this.style);
    const el = (tag: string, cls: string, p: HTMLElement) => { const e = document.createElement(tag); e.className = cls; p.appendChild(e); return e; };
    this.root = el('div', 'fl-hud', parent) as HTMLDivElement;
    this.root.style.display = 'none';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-22 -22 44 44'); this.root.appendChild(svg);
    const circ = (r: number, a: Record<string, string>) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', String(r)); for (const k in a) c.setAttribute(k, a[k]); svg.appendChild(c); return c; };
    circ(16, { fill: 'none', stroke: 'rgba(255,255,255,.25)', 'stroke-width': '3' });
    this.arc = circ(16, { fill: 'none', stroke: '#7cc8ff', 'stroke-width': '3', pathLength: '100', transform: 'rotate(90) scale(1,-1)' });
    this.dot = circ(5, { fill: '#ffd27a' });
    const t = el('div', 'fl-t', this.root);
    this.big = el('b', '', t); this.small = el('span', '', t);
    this.keys = el('div', 'fl-k', this.root);
    const down = (e: KeyboardEvent) => {
      const a = BY_KEY.get(e.code), tg = e.target as HTMLElement | null;
      if (!a || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)))) return;
      this.queue.push(a);
    };
    window.addEventListener('keydown', down);
    this.off = () => window.removeEventListener('keydown', down);
    // Buttons already held when the ride starts don't count.
    this.poll(null);
  }

  /** Shortcut pressed since the last call. */
  poll(raw: ReadonlySet<string> | null): Shortcut | null {
    let hit: Shortcut | null = this.queue.shift() ?? null;
    this.queue.length = 0;
    const edge = (id: string, on: boolean, a: Shortcut) => { if (on && !this.prev.has(id)) hit ??= a; if (on) this.prev.add(id); else this.prev.delete(id); };
    let pad: Gamepad | null = null;
    for (const g of navigator.getGamepads?.() ?? []) if (g?.connected) { pad = g; break; }
    for (const s of SHORTCUTS) {
      if (raw) edge(s.key, raw.has(s.key), s.id);
      edge(s.padName, !!pad?.buttons[s.pad]?.pressed, s.id);
    }
    return hit;
  }

  /** Bring the panel back for a while. */
  wake(seconds = 5) { this.hold = Math.max(this.hold, seconds); }

  show(on: boolean) { const d = on ? '' : 'none'; if (this.root.style.display !== d) this.root.style.display = d; }

  set(s: HudState, dt: number) {
    if (!s.busy) this.hold = Math.max(0, this.hold - dt);
    const want = s.busy || this.hold <= 0 ? 0 : 1;
    this.alpha = want > this.alpha ? Math.min(1, this.alpha + dt * 3) : Math.max(0, this.alpha - dt * (s.busy ? 5 : 1));
    const a = Math.round(this.alpha * 50) / 50;
    if (a !== this.shown) { this.shown = a; this.root.style.opacity = String(a); }
    if (a === 0) return;
    const sig = `${Math.round(s.height)}|${s.line}|${Math.round(s.progress * 400)}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.big.textContent = `${Math.round(s.height)} m`;
      this.small.textContent = s.line;
      this.arc.setAttribute('stroke-dasharray', `${(s.progress * 100).toFixed(1)} 100`);
      const r = s.progress * Math.PI * 2;
      this.dot.setAttribute('cx', (Math.sin(r) * 16).toFixed(1)); this.dot.setAttribute('cy', (Math.cos(r) * 16).toFixed(1));
    }
    const k = `${s.pad}|${s.next}|${s.fast}|${s.canPace}`;
    if (k !== this.ksig) {
      this.ksig = k; this.keys.replaceChildren();
      const label: Record<Shortcut, string> = { back: 'Back', skip: `Skip to ${s.next}`, pace: s.fast ? 'Real pace' : 'Scenic pace', leave: 'Leave' };
      for (const c of SHORTCUTS) {
        if (c.id === 'pace' && !s.canPace) continue;
        const r = document.createElement('div'), kb = document.createElement('kbd'), t = document.createElement('span');
        kb.textContent = s.pad ? c.padCap : c.cap; t.textContent = label[c.id]; r.append(kb, t); this.keys.appendChild(r);
      }
    }
  }
  dispose() { this.off(); this.root.remove(); this.style.remove(); }
}
