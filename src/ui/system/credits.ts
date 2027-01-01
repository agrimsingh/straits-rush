/** Credits generated from attribution/*.md. */
import { GAME_TITLE } from '../../core/brand';
import { emblem, icon, logo } from '../brand';
import { h, toggle } from '../core/dom';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { backBtn, backHome, btn, clamp, eyebrow, scrollBox } from './kit';
import { creditGroups, plain, weight, type Block, type CreditGroup, type Inline } from './markdown';

const files = import.meta.glob<string>('/attribution/*.md', { query: '?raw', import: 'default' });
let cache: Promise<CreditGroup[]> | null = null;

export function loadCredits(): Promise<CreditGroup[]> {
  cache ??= Promise.all(Object.keys(files).sort().map(async (path) => {
    try { return { path, text: await files[path]() }; } catch (e) { console.warn('[ui] credits', path, e); return { path, text: '' }; }
  })).then(creditGroups);
  return cache;
}

let titles = new Map<string, string>();
function inl(c: Inline[]): Node[] {
  return c.map((n): Node => {
    switch (n.t) {
      case 'text': return document.createTextNode(n.s);
      case 'code': return h('code', null, n.s);
      case 'br': return h('br');
      case 'b': return h('strong', null, inl(n.c));
      case 'i': return h('em', null, inl(n.c));
      case 's': return h('s', null, inl(n.c));
      case 'ref': { const t = titles.get(n.id); return t ? h('a.sy-link', { href: `#${n.id}`, 'data-ref': n.id, tabindex: '-1', draggable: 'false' }, t) : h('span', null, inl(n.c)); }
      case 'a': return h(`a.sy-link${n.bare ? '.is-chip' : ''}`, { href: n.href, title: n.href, target: '_blank', rel: 'noopener noreferrer', tabindex: '-1', draggable: 'false' }, inl(n.c), icon('external'));
    }
  });
}

function block(b: Block): HTMLElement {
  switch (b.t) {
    case 'h': return h(`h${Math.min(6, b.level + 2)}`, null, inl(b.c));
    case 'p': return h('p', null, inl(b.c));
    case 'quote': return h('blockquote', null, inl(b.c));
    case 'hr': return h('hr');
    case 'pre': return h('pre', null, h('code', null, b.s));
    case 'list': return h(b.ordered ? 'ol' : 'ul', { start: b.ordered && b.start !== 1 ? b.start : null }, b.items.map((it) => h('li', null, inl(it.c), it.kids.map(block))));
    case 'table': {
      const names = b.head.map(plain);
      return h(`div.sy-tablewrap${b.head.length > 3 ? '.is-wide' : ''}`, null, h('table', null,
        h('colgroup', null, (b.widths ?? []).map((w) => h('col', { style: `width:${w}%` }))),
        h('thead', null, h('tr', null, b.head.map((c, i) => h('th', { 'data-a': b.align[i] || null, scope: 'col' }, /^(url|link)s?$/i.test(names[i]) ? 'Link' : inl(c))))),
        h('tbody', null, b.rows.map((r) => h('tr', null, r.map((c, i) => h('td', { 'data-a': b.align[i] || null, 'data-h': /^(url|link)s?$/i.test(names[i]) ? 'Link' : names[i] }, inl(c))))))));
    }
  }
}

interface Piece { el: HTMLElement; blocks: Block[]; done: boolean; lines: number }
function pieces(list: Block[]): Block[][] {
  const out: Block[][] = [];
  let cur: Block[] = [], w = 0;
  for (const b of list) {
    if (cur.length && ((b.t === 'h' && b.level <= 2 && w > 12) || w > 60) && cur[cur.length - 1].t !== 'h') { out.push(cur); cur = []; w = 0; }
    cur.push(b); w += weight(b);
  }
  if (cur.length) out.push(cur);
  return out;
}

const GROUP_ICON: Record<string, string> = { geo: 'globe', landmarks: 'landmark', buildings: 'building', roads: 'route', interiors: 'door', transit: 'train', traffic: 'car', crowds: 'users', vegetation: 'tree', tracks: 'flag', vehicles: 'kart', render: 'sun', audio: 'music', ui: 'layers', engine: 'settings', perf: 'speed', gameplay: 'item', refs: 'camera', tech: 'settings' };
const IDLE = 14;

export function sampleLong(): string {
  const o: string[] = ['# Generated sample'];
  for (let i = 0; i < 400; i++) o.push(`## Source group ${i + 1}`, ...Array.from({ length: 20 }, (_, k) => `- Sample entry ${i + 1}.${k + 1}: https://example.org/data/${i}/${k}/reference-material-for-the-city`));
  return o.join('\n');
}

export async function creditsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Promise<Screen> {
  let groups: CreditGroup[] = [];
  try { groups = ui.demo && p.empty ? [] : await loadCredits(); } catch (e) { console.warn('[ui] credits', e); }
  if (ui.demo && p.long) groups = [...creditGroups([{ path: 'sample.md', text: sampleLong() }]), ...groups];
  return renderCredits(ui, p, hd, groups);
}

export function renderCredits(ui: Ui, p: Record<string, any>, hd: ScreenHandle, groups: CreditGroup[]): Screen {
  const header = (aside?: Node) => h('header.sy-head', null, backBtn(ui), h('div.sy-titles', null, eyebrow('With thanks'), h('h1', null, 'Credits')), aside);
  if (!groups.length) {
    return {
      el: h('div.sy-credits', null, header(), h('div.sy-empty', null, icon('credits'), h('h2', null, 'Nothing listed yet'), h('p', null, 'Credits for the data and tools behind the game will appear here.'), btn('Back', 'back', () => ui.input.emit('back'), { primary: true }))),
      hints: () => [{ action: 'back', label: 'Back' }],
      onNav: (e) => backHome(ui, e),
    };
  }

  titles = new Map(groups.flatMap((g) => [g.id, ...(g.parts ?? [])].map((id): [string, string] => [id, g.title])));
  let auto = !ui.settings.value.reducedMotion && p.auto !== '0';
  let wait = ui.demo && p.hold ? Infinity : 6, resumeIn = 0, pos = 0, glide: number | null = null, vel = 0, at = -1;
  let link: HTMLAnchorElement | null = null, pinned = -1, pinnedAt = 0;

  const label = h('span'), autoIcon = h('span.sy-auto-icon');
  const autoBtn = h('button.sy-auto', { type: 'button', tabindex: '-1', onclick: () => setAuto(!auto) }, autoIcon, label);
  const drawAuto = () => { autoIcon.replaceChildren(icon(auto ? 'pause' : 'play')); label.textContent = auto ? 'Pause scrolling' : 'Auto-scroll'; toggle(autoBtn, 'is-on', auto); autoBtn.setAttribute('aria-label', auto ? 'Pause scrolling' : 'Resume scrolling'); hd.refresh(); };

  const all: Piece[] = [], byEl = new Map<Element, Piece>();
  const fill = (x: Piece) => { if (x.done) return; x.done = true; x.el.append(...x.blocks.map(block)); x.el.style.minHeight = ''; };
  let budget = 120;
  const sections = groups.map((g) => {
    const body = pieces(g.blocks).map((bs) => {
      const lines = bs.reduce((n, b) => n + weight(b), 0) + bs.length;
      const x: Piece = { el: h('div.sy-piece'), blocks: bs, done: false, lines };
      if (budget > 0) { budget -= lines; fill(x); } else x.el.style.minHeight = `calc(var(--u) * ${Math.round(lines * 34)})`;
      all.push(x); byEl.set(x.el, x);
      return x.el;
    });
    return h('section.sy-group', { 'data-group': g.id }, h('h2.sy-group-title', null, h('span', null, icon(GROUP_ICON[g.id] ?? 'credits')), g.title), body);
  });
  const doc = h('article.sy-doc', null,
    h('div.sy-roll-top', null, h('div.sy-roll-logo', null, logo()), h('p', null, `${GAME_TITLE} is built on open data, generous tools and a lot of time spent looking at Singapore.`)),
    sections,
    h('div.sy-roll-end', null, h('div', null, emblem()), h('p.sr-display', null, 'Thanks for driving'), h('p', null, 'See you on the grid.')));
  // Skipping off-screen layout only pays off for very long credits.
  if (all.reduce((n, x) => n + x.lines, 0) > 4000) doc.classList.add('is-long');
  const view = h('div.sy-roll.sr-scroll', null, doc);
  const rollBox = scrollBox(view, () => { glide = null; manual(); });
  rollBox.classList.add('sy-rollbox');
  const index = h('nav.sy-index.sr-scroll', { 'aria-label': 'Credit groups' });
  const top = (s: HTMLElement) => s.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop;
  const maxPos = () => Math.max(0, view.scrollHeight - view.clientHeight);

  // Direction input scrolls the text and steps between groups, so the index itself never holds focus.
  const items = groups.map((g, i) => h('button.sy-idx', { type: 'button', tabindex: '-1', 'data-group': g.id, onclick: () => { ui.sfx('select'); jump(i); } }, icon(GROUP_ICON[g.id] ?? 'credits'), h('span', null, g.title)));
  index.append(...items);
  const el = h(`div.sy-credits${ui.race ? '.in-play' : ''}`, null, header(autoBtn), h('div.sy-credits-body', null, index, rollBox));

  const io = typeof IntersectionObserver === 'function' && all.some((x) => !x.done) ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const x = byEl.get(e.target); if (x) { fill(x); io!.unobserve(x.el); } } }, { root: view, rootMargin: '1200px 0px' }) : null;
  if (io) for (const x of all) if (!x.done) io.observe(x.el);
  else all.forEach(fill);

  function fillSection(i: number) {
    // Fill everything above so the landing spot holds still.
    if (!doc.classList.contains('is-long')) for (const x of all) { if (sections[i].contains(x.el)) break; fill(x); }
    let n = 0; for (const c of sections[i].querySelectorAll('.sy-piece')) { const x = byEl.get(c); if (x && n < 4) { n++; fill(x); } } }
  function setPos(y: number) { pos = clamp(y, 0, maxPos()); view.scrollTop = pos; }
  function manual() { if (auto) { auto = false; resumeIn = IDLE; drawAuto(); } else if (resumeIn > 0) resumeIn = IDLE; }
  function setAuto(on: boolean) { auto = on; resumeIn = 0; wait = 0.3; glide = null; vel = 0; if (on && pos >= maxPos() - 2) setPos(0); ui.sfx('toggle'); drawAuto(); }
  function clearLink() { link?.classList.remove('is-focus'); link = null; hd.refresh(); }
  function jump(i: number, now = false) {
    if (link) clearLink();
    fillSection(i);
    const y = top(sections[i]) - 24;
    if (now || ui.settings.value.reducedMotion || Math.abs(y - pos) > view.clientHeight * 4) { setPos(y); setPos(top(sections[i]) - 24); glide = null; } else glide = clamp(y, 0, maxPos());
    pinned = i; pinnedAt = glide ?? pos;
    wait = 3; mark(i);
  }
  function mark(i: number) {
    if (i === at) return;
    at = i;
    items.forEach((b, k) => { toggle(b, 'is-on', k === i); if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    const b = items[i];
    if (b) index.scrollTo({ top: b.offsetTop - index.clientHeight / 2 + b.offsetHeight / 2, left: b.offsetLeft - index.clientWidth / 2 + b.offsetWidth / 2 });
  }
  function spy() {
    if (glide !== null || (pinned >= 0 && Math.abs(pos - pinnedAt) < 4)) return;
    pinned = -1;
    const line = view.getBoundingClientRect().top + view.clientHeight * 0.3;
    let lo = 0, hi = sections.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (sections[m].getBoundingClientRect().top <= line) lo = m; else hi = m - 1; }
    mark(maxPos() > 0 && pos >= maxPos() - 2 ? sections.length - 1 : lo);
  }
  function stepLink(d: number) {
    manual();
    const R = view.getBoundingClientRect();
    const links = [...doc.querySelectorAll<HTMLAnchorElement>('a.sy-link')];
    let n: HTMLAnchorElement | undefined;
    if (link) n = links[(links.indexOf(link) + d + links.length) % links.length];
    else n = links.find((a) => a.getBoundingClientRect().top > R.top + 20) ?? links[0];
    if (!n) { ui.sfx('error'); return; }
    link?.classList.remove('is-focus'); link = n; n.classList.add('is-focus');
    const r = n.getBoundingClientRect();
    if (r.top < R.top + 60 || r.bottom > R.bottom - 60) setPos(pos + r.top - R.top - R.height / 3);
    glide = null; ui.sfx('move'); hd.refresh();
  }

  doc.addEventListener('click', (e) => {
    const r = (e.target as Element).closest<HTMLElement>('[data-ref]');
    if (!r) return;
    e.preventDefault();
    const i = groups.findIndex((g) => g.id === r.dataset.ref || g.parts?.includes(r.dataset.ref!));
    if (i >= 0) jump(i);
  });

  // Mouse and touch take over as soon as they touch the text.
  let drag: { y: number; p: number; moved: boolean } | null = null;
  view.addEventListener('wheel', () => { glide = null; manual(); }, { passive: true });
  view.addEventListener('pointerdown', (e) => { glide = null; manual(); if (link) clearLink(); if (e.pointerType === 'mouse' && e.button === 0 && !(e.target as Element).closest('a')) drag = { y: e.clientY, p: view.scrollTop, moved: false }; });
  view.addEventListener('touchstart', () => { glide = null; manual(); }, { passive: true });
  const ac = new AbortController();
  addEventListener('pointermove', (e) => { if (!drag) return; if (!e.buttons) { drag = null; return; } if (Math.abs(e.clientY - drag.y) > 6) drag.moved = true; if (drag.moved) setPos(drag.p - (e.clientY - drag.y)); }, { signal: ac.signal });
  addEventListener('pointerup', () => { drag = null; }, { signal: ac.signal });
  addEventListener('keydown', (e) => {
    if ((e.code !== 'Home' && e.code !== 'End') || ui.top !== 'credits') return;
    e.preventDefault(); manual(); glide = null; vel = 0;
    if (e.code === 'End') fillSection(groups.length - 1);
    setPos(e.code === 'Home' ? 0 : maxPos());
  }, { signal: ac.signal });
  view.addEventListener('scroll', () => { if (Math.abs(view.scrollTop - pos) > 2) { pos = view.scrollTop; } spy(); }, { passive: true });

  let started = false, hold = 0;
  const scale = () => Math.max(0.6, view.clientHeight / 800);
  drawAuto();
  mark(0);

  return {
    el,
    hints: () => {
      if (link) return [{ action: 'confirm', label: 'Open link' }, { action: 'alt', label: 'Next link' }, { action: 'back', label: 'Leave link' }];
      const o: Hint[] = [];
      if (ui.input.device !== 'touch') o.push({ action: 'move', label: 'Scroll' });
      o.push({ action: 'confirm', label: auto ? 'Pause' : 'Resume' });
      if (groups.length > 1) o.push({ action: 'tabNext', label: 'Next group' });
      if (ui.input.device === 'keyboard' || ui.input.device === 'gamepad') o.push({ action: 'alt', label: 'Links' });
      o.push({ action: 'back', label: 'Back' });
      return o;
    },
    update(dt) {
      if (!started) {
        started = true;
        const g = groups.findIndex((x) => x.id === p.group || x.parts?.includes(p.group));
        if (g >= 0) {
          const land = () => { jump(g, true); if (p.offset) setPos(pos + Number(p.offset)); };
          land();
          const y0 = pos;
          void document.fonts?.ready.then(() => { if (Math.abs(pos - y0) < 4) land(); });
        } else { at = -1; mark(0); }
        wait = p.hold ? Infinity : 3;
      }
      // Content settling above or native scrolling: stay in step.
      if (Math.abs(view.scrollTop - pos) > 2) pos = view.scrollTop;
      const A = ui.input.axes, K = ui.input.held;
      let stick = Math.abs(A.ry) > 0.05 ? A.ry : Math.abs(A.y) > 0.05 ? A.y : 0;
      stick ||= (A.rt || 0) - (A.lt || 0);
      const key = (K.has('ArrowDown') || K.has('KeyS') ? 1 : 0) - (K.has('ArrowUp') || K.has('KeyW') ? 1 : 0);
      const input = key || Math.sign(stick) * Math.abs(stick) ** 1.5;
      hold = input ? hold + dt : 0;
      if (input) {
        if (link) clearLink();
        manual(); glide = null;
        const target = input * (520 + Math.min(1, hold / 2.5) * 900) * scale();
        vel += (target - vel) * Math.min(1, dt * 12);
      } else vel *= Math.max(0, 1 - dt * 10);
      if (Math.abs(vel) > 4) setPos(pos + vel * dt);
      else if (glide !== null) { const d = glide - pos; if (Math.abs(d) < 1) { setPos(glide); glide = null; } else setPos(pos + d * Math.min(1, dt * 9)); }
      else if (auto) {
        if (wait > 0) wait -= dt;
        else if (maxPos() > 0 && pos < maxPos()) setPos(pos + 34 * scale() * dt);
        else if (maxPos() > 0) { auto = false; drawAuto(); }
      } else if (resumeIn > 0 && !link && !drag && !input && (resumeIn -= dt) <= 0) { auto = true; wait = 0; drawAuto(); }
    },
    onNav(e) {
      const a = e.action;
      switch (a) {
        case 'up': case 'down':
          if (link) { stepLink(a === 'down' ? 1 : -1); return true; }
          manual();
          // Keys and sticks scroll smoothly in update(); the D-pad and synthetic events step.
          if (e.code && ui.input.held.has(e.code)) { if (!e.repeat) { glide = null; vel = (a === 'down' ? 1 : -1) * 400 * scale(); } }
          else if (e.button !== -1) glide = clamp((glide ?? pos) + (a === 'down' ? 1 : -1) * (e.repeat ? 110 : 80) * scale(), 0, maxPos());
          return true;
        case 'zoomIn': case 'zoomOut': manual(); return true;
        case 'left': case 'right': case 'tabNext': case 'tabPrev': {
          if (e.repeat && (a === 'left' || a === 'right')) return true;
          if (link && (a === 'left' || a === 'right')) { stepLink(a === 'right' ? 1 : -1); return true; }
          const d = a === 'right' || a === 'tabNext' ? 1 : -1;
          let n = at + d;
          if (d < 0 && glide === null && pos - top(sections[at]) > 120) n = at;
          if (n < 0 || n >= groups.length) n = (n + groups.length) % groups.length;
          jump(n); ui.sfx('tab'); return true;
        }
        case 'alt': stepLink(1); return true;
        case 'alt2': setAuto(!auto); return true;
        case 'confirm':
          if (link) { ui.sfx('select'); link.click(); return true; }
          setAuto(!auto); return true;
        case 'back': if (link) { ui.sfx('back'); clearLink(); return true; } return backHome(ui, e);
        default: return a !== 'pause';
      }
    },
    dispose() { io?.disconnect(); ac.abort(); },
  };
}
