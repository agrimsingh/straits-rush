import { CAMERAS, type ReplayCamera } from '../core/cameras';

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8];
export const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export interface BarControls {
  duration: number; names: string[];
  toggle(): void; seek(t: number): void; time(): number; playing(): boolean; speed(): number; setSpeed(s: number): void;
  kart(): number; follow(i: number): void; camera(): ReplayCamera; setCamera(c: ReplayCamera): void;
}

function panel(host: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'replay-bar';
  el.style.cssText = 'position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:6px 12px;border-radius:8px;background:rgba(10,14,20,.78);color:#e8eef5;font:12px ui-monospace,Menlo,monospace;pointer-events:auto;z-index:50;white-space:nowrap;max-width:96vw';
  host.appendChild(el);
  return el;
}
function button(el: HTMLElement, text: string, title: string, fn: () => void) {
  const b = document.createElement('button');
  b.textContent = text; b.title = title;
  b.style.cssText = 'background:#26303c;color:inherit;border:0;border-radius:4px;padding:4px 9px;font:inherit;cursor:pointer';
  b.onclick = () => { b.blur(); fn(); };
  el.appendChild(b); return b;
}
function select(el: HTMLElement, label: string, opts: [string, string][], fn: (v: string) => void) {
  const s = document.createElement('select');
  s.title = label; s.setAttribute('aria-label', label);
  s.style.cssText = 'background:#26303c;color:inherit;border:0;border-radius:4px;padding:3px;font:inherit;max-width:140px';
  for (const [v, t] of opts) s.add(new Option(t, v));
  s.onchange = () => { fn(s.value); s.blur(); };
  el.appendChild(s); return s;
}
const setText = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };

export interface Bar { el: HTMLElement; info: HTMLElement; sync(visible: boolean): void; remove(): void }

export function playbackBar(host: HTMLElement, c: BarControls): Bar {
  const el = panel(host);
  const play = button(el, 'Pause', 'Play/pause (Space)', c.toggle);
  play.style.minWidth = '56px';
  const seek = document.createElement('input');
  Object.assign(seek, { type: 'range', min: '0', max: String(c.duration), step: '0.01' });
  seek.setAttribute('aria-label', 'Seek'); seek.style.width = 'min(360px, 28vw)';
  let drag = false;
  seek.onpointerdown = () => (drag = true);
  seek.onchange = seek.onpointerup = () => { drag = false; seek.blur(); };
  seek.oninput = () => c.seek(+seek.value);
  const clock = document.createElement('span'), info = document.createElement('span');
  el.append(seek, clock);
  const speed = select(el, 'Speed', SPEEDS.map((s) => [String(s), `${s}x`]), (v) => c.setSpeed(+v));
  const kart = select(el, 'Kart', c.names.map((n, i) => [String(i), `${i}: ${n}`]), (v) => c.follow(+v));
  const cam = select(el, 'Camera', CAMERAS.map((n) => [n, n]), (v) => c.setCamera(v as ReplayCamera));
  el.append(info);
  const stepSpeed = (d: number) => { const i = SPEEDS.findIndex((s) => s >= c.speed()); c.setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? SPEEDS.length - 1 : i) + d))]); };
  const keys: Record<string, () => void> = {
    Space: c.toggle, ArrowLeft: () => c.seek(c.time() - 5), ArrowRight: () => c.seek(c.time() + 5),
    ArrowUp: () => stepSpeed(1), ArrowDown: () => stepSpeed(-1),
    BracketRight: () => c.follow((c.kart() + 1) % c.names.length), BracketLeft: () => c.follow((c.kart() + c.names.length - 1) % c.names.length),
    KeyC: () => c.setCamera(CAMERAS[(CAMERAS.indexOf(c.camera()) + 1) % CAMERAS.length]),
  };
  const onKey = (e: KeyboardEvent) => {
    const fn = keys[e.code], tag = (e.target as HTMLElement)?.tagName;
    if (!fn || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); e.stopImmediatePropagation(); fn();
  };
  addEventListener('keydown', onKey, true);
  const pick = (s: HTMLSelectElement, v: string) => { if (s.value !== v) s.value = v; };
  const bar: Bar = {
    el, info,
    sync(visible) {
      el.style.display = visible ? 'flex' : 'none';
      if (!visible) return;
      setText(play, c.playing() ? 'Pause' : 'Play');
      if (!drag) seek.value = String(c.time());
      setText(clock, `${fmt(c.time())} / ${fmt(c.duration)}`);
      pick(speed, String(c.speed())); pick(kart, String(c.kart())); pick(cam, c.camera());
    },
    remove() { removeEventListener('keydown', onKey, true); el.remove(); },
  };
  bar.sync(true);
  return bar;
}

export function statusBar(host: HTMLElement, actions: [string, () => void][] = []): Bar {
  const el = panel(host), info = document.createElement('span');
  el.append(info);
  if (!actions.length) el.style.pointerEvents = 'none';
  for (const [t, fn] of actions) button(el, t, t, fn);
  return { el, info, sync(v) { el.style.display = v ? 'flex' : 'none'; }, remove() { el.remove(); } };
}
