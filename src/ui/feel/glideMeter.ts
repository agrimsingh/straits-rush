/**
 * Glide reserve meter of the race-feel HUD. While a guided glide lasts it takes the top of the
 * strip under the speedometer, and the boost meter slims down beneath it.
 */
import type { SimApi } from '../../sim/sim';
import { attr, frag, h, show, text, toggle } from '../core/dom';
import { GlideMeter, glideDock, glideMeterEnabled, readGlide, type GlideState } from '../hud/glide';
import { clamp, outCubic, Spring } from './motion';
import type { FeelTheme, Swatch } from './theme';

const u = (css: string) => css.replace(/(-?\d*\.?\d+)\$/g, 'calc(var(--p) * $1)');

/** Design px: height of the block with its gap, how much the cluster grows, and the width beside it. */
const TALL = 72, GROW = 64, SIDE = 240;
/** Seconds the strip takes to open, the contents to appear after that, and the NO REFILL call to settle. */
const OPEN = 0.18, REVEAL = 0.16, ALERT = 0.9;

const UP = 'M8 22H16V13H22L12 2L2 13H8Z';
const ICONS: Record<GlideState, string> = {
  // Glider wing with the kart slung beneath.
  ready: 'M0 11C1 5 6 2 12 2S23 5 24 11L19 9.5L14.5 17H16V22H8V17H9.5L5 9.5ZM7.6 9L12 16L16.4 9C13.5 8.3 10.5 8.3 7.6 9Z',
  drain: 'M8 2H16V11H22L12 22L2 11H8Z',
  fill: UP,
  full: 'M2 12.5L5.5 9L9.5 13L18.5 4L22 7.5L9.5 20Z',
  empty: UP,
  spent: 'M5 2L12 9L19 2L22 5L15 12L22 19L19 22L12 15L5 22L2 19L9 12L2 5Z',
};
/** One chevron pointing right, repeated along the bar. */
const CHEVRON = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" preserveAspectRatio="none"><path d="M4 0H10L16 10L10 20H4L10 10Z"/></svg>')}")`;

const tone = (states: GlideState[], k: string) => `${states.map((s) => `.fh-glide[data-g=${s}]`).join(',')}{--g:var(--fh-${k});--gi:var(--fh-${k}-ink)}`;
const hatch = (a: number, rest: string) => `repeating-linear-gradient(135deg,color-mix(in srgb,var(--fh-loss) ${a}%,transparent) 0 6$,${rest} 6$ 13$)`;
const ticks = [25, 50, 75].map((x) => `transparent calc(${x}% - 1$),var(--tk) calc(${x}% - 1$),var(--tk) calc(${x}% + 1$),transparent calc(${x}% + 1$)`).join(',');

export const GLIDE_CSS = u(`
.fh-glide{--g:var(--fh-glide);--gi:var(--fh-glide-ink);position:relative;height:${TALL}$}
.fh-speed.gliding:not(.gside):not(.bare) .fh-glide.opened::after{content:'';position:absolute;left:0;right:0;bottom:8$;height:2$;background:color-mix(in srgb,var(--fh-text) 28%,transparent)}
.fh-gin{position:absolute;left:0;right:0;top:0;display:flex;flex-direction:column;gap:7$}
${tone(['fill', 'empty'], 'gain')}${tone(['full'], 'paper')}${tone(['spent'], 'loss')}
.fh-glide[data-g=drain]{--g:var(--fh-dive);--gi:var(--fh-dive-ink)}
.fh-gtop{display:flex;align-items:center;justify-content:space-between;gap:8$;height:28$}
.fh-gtag{flex:none;display:flex;align-items:center;gap:6$;height:100%;padding:0 12$ 0 8$;--f:var(--g);--i:var(--gi);box-shadow:none;transform-origin:0 50%}
.fh-gtag .fh-d{--z:23;letter-spacing:.02em;margin-top:1$}
.fh .fh-gicon{flex:none;width:18$;height:18$;fill:currentColor;fill-rule:evenodd;overflow:visible}
.fh-ghint{--z:16;letter-spacing:.07em;color:var(--fh-text);padding-right:1$;transform-origin:100% 50%}
.fh-ghint:empty{display:none}
.fh-glide[data-g=empty] .fh-gtop{justify-content:flex-start;gap:10$}
.fh-glide.locked .fh-ghint{--z:18;padding:4$ 7$ 3$;color:color-mix(in srgb,var(--fh-loss) 60%,var(--fh-text));box-shadow:inset 0 0 0 2$ color-mix(in srgb,var(--fh-loss) 70%,transparent)}
.fh-glide.locked.alert .fh-ghint{background:var(--fh-loss);color:var(--fh-loss-ink);-webkit-text-stroke:0;text-shadow:none}
.fh-glide[data-g=empty] .fh-gtag{--f:transparent;--i:var(--fh-text);box-shadow:inset 0 0 0 2.5$ var(--g)}
.fh-glide[data-g=empty] .fh-gicon{fill:var(--g)}
.fh-glide[data-g=empty] .fh-gtag::after{display:none}

.fh-gbar{position:relative;flex:none;height:20$;background:var(--fh-track);box-shadow:0 0 0 3$ var(--fh-edge);transform:skewX(var(--fh-segskew));clip-path:var(--fh-seg);border-radius:var(--fh-radius);overflow:hidden}
.fh-gbar > i{position:absolute;inset:0;display:block}
.fh-gtrail{background:color-mix(in srgb,var(--g) 50%,transparent)}
.fh-gfill{background:var(--g);overflow:hidden}
.fh-gflow{position:absolute;top:0;bottom:0;left:-20$;right:-20$;display:none;background:rgba(255,255,255,.55);-webkit-mask:${CHEVRON} 0 0/20$ 100% repeat-x;mask:${CHEVRON} 0 0/20$ 100% repeat-x}
.fh-glide:is([data-g=drain],[data-g=fill]) .fh-gflow{display:block}
.fh-glide[data-g=drain] .fh-gflow{background:color-mix(in srgb,var(--fh-dive-ink) 26%,transparent)}
.fh-gbar > .fh-ghead{display:none;border-right:4$ solid #fff}
.fh-glide:is([data-g=drain],[data-g=fill]) .fh-ghead{display:block}
.fh-gticks{--tk:color-mix(in srgb,var(--fh-edge) 45%,transparent);background:linear-gradient(90deg,${ticks})}
.fh-gflash{background:#fff;opacity:0}
.fh-glide.locked .fh-gbar{background:${hatch(45, 'var(--fh-track)')}}
.fh-glide[data-g=spent] .fh-gbar{background:${hatch(16, 'var(--fh-track)')};box-shadow:inset 0 0 0 2$ color-mix(in srgb,var(--fh-loss) 45%,transparent),0 0 0 3$ var(--fh-edge)}
.fh-glide[data-g=spent].fresh .fh-gbar{background:${hatch(55, 'var(--fh-track)')}}
.fh-glide.locked .fh-gticks,.fh-glide[data-g=spent] .fh-gtrail{display:none}
.fh-glide[data-g=empty] .fh-gbar{box-shadow:inset 0 0 0 2$ var(--g),0 0 0 3$ var(--fh-edge)}

.fh.road .fh-gbar{background:color-mix(in srgb,var(--fh-text) 18%,transparent);box-shadow:none}
.fh.road .fh-glide.locked .fh-gbar{background:${hatch(45, 'rgba(0,0,0,.3)')}}
.fh.road .fh-glide[data-g=spent] .fh-gbar{background:${hatch(16, 'rgba(0,0,0,.35)')};box-shadow:inset 0 0 0 2$ color-mix(in srgb,var(--fh-loss) 45%,transparent)}
.fh.road .fh-glide[data-g=spent].fresh .fh-gbar{background:${hatch(55, 'rgba(0,0,0,.35)')}}
.fh.road .fh-glide[data-g=empty] .fh-gbar{box-shadow:inset 0 0 0 2$ color-mix(in srgb,var(--g) 80%,transparent)}
.fh:not(.road) .fh-glide{height:${TALL + 6}$}
.fh:not(.road) .fh-gin{padding:0 4$}
.fh:not(.road) .fh-ghint{-webkit-text-stroke:3$ var(--fh-soft);paint-order:stroke fill;text-shadow:0 1$ 6$ var(--fh-edge)}
.fh:not(.road) .fh-glide[data-g=empty] .fh-gtag{--f:var(--fh-track)}

.fh-speed.gliding:not(.gside){width:260$}
.fh-speed.gliding:not(.gside) .fh-meter{height:10$;opacity:.8}
.fh.road .fh-speed.gliding:not(.gside) .fh-streaks{bottom:11$}

/* Beside the strip when the minimap leaves no headroom. */
.fh-speed.gside .fh-glide{position:absolute;right:calc(100% + 12$);bottom:0;width:${SIDE}$;height:auto}
.fh-speed.gside .fh-gin{position:relative}
.fh.road .fh-speed.gside .fh-glide{padding:8$ 9$ 10$;background:var(--fh-asphalt),var(--fh-base);border-top:3$ solid var(--fh-text);box-shadow:0 var(--fh-drop) 0 var(--fh-edge)}
.fh.road.hc .fh-speed.gside .fh-glide{background:#000}
.fh-speed.gside .fh-streaks{display:none}
.fh-speed.gliding.bare .fh-read,.fh-speed.gliding.bare .fh-meter{display:none}
.fh-speed.gliding.bare .fh-glide{margin-bottom:-17$}
.fh.hc .fh-gbar{outline:2px solid #fff}
.fh.hc .fh-gtag{outline-width:1px}
.fh.hc .fh-glide.locked:not(.alert) .fh-ghint{color:var(--fh-text)}
.fh.hc.fh .fh-speed.gliding .fh-meter{opacity:1}

.fh-on[data-glide] .hd:not(.is-roam) .hd-br{translate:0 var(--fh-lift,0px)}
@media (max-aspect-ratio:4/5){
.fh-gtop{height:32$}
.fh-gtag .fh-d{--z:26}
.fh-gbar{height:22$}
.fh-glide,.fh:not(.road) .fh-glide{height:78$}
.fh-ghint,.fh-glide.locked .fh-ghint{--z:19;letter-spacing:.03em}
}
`);

/** Colours of the held reserve and of a dive, kept apart from the draft and boost beside them in every palette. */
function swatches(t: FeelTheme, colorSafe: boolean): [held: Swatch, dive: Swatch] {
  if (colorSafe) return [['#D9C8F0', '#000000'], ['#FFFFFF', '#000000']];
  return [['#B4A2FF', t.color.base[0]], t.color.tiers[1]];
}

export interface GlideFrame { still: boolean; px: number; shake: number; theme: FeelTheme }

export function createGlideRow(q: URLSearchParams | undefined, host: HTMLElement, speed: HTMLElement, rig: HTMLElement) {
  if (!glideMeterEnabled(q)) return null;
  const m = new GlideMeter();
  const icon = frag('<svg class="fh-gicon" viewBox="0 0 24 24"><path/></svg>'), path = icon.firstElementChild!;
  const label = h('span.fh-d'), hint = h('span.fh-l.fh-ghint');
  const tag = h('div.fh-b.fh-gtag', null, icon, label);
  const trail = h('i.fh-gtrail'), flow = h('i.fh-gflow'), fill = h('i.fh-gfill', null, flow), head = h('i.fh-ghead'), flash = h('i.fh-gflash');
  const bar = h('div.fh-gbar', null, trail, fill, head, h('i.fh-gticks'), flash);
  const inner = h('div.fh-gin', null, h('div.fh-gtop', null, tag, hint), bar);
  const el = h('div.fh-glide', null, inner);
  rig.prepend(el);
  show(el, false);

  const pop = new Spring();
  let shown = false, open = 0, phase = 0, glow = 0, rattle = 0, prev: GlideState | '' = '', lift = '';
  const cache = new Map<HTMLElement | SVGElement, Record<string, string>>();
  const set = (e: HTMLElement | SVGElement, k: 'transform' | 'opacity' | 'clipPath' | 'marginTop', v: string) => {
    let c = cache.get(e); if (!c) cache.set(e, (c = {}));
    if (c[k] !== v) { c[k] = v; e.style[k] = v; }
  };
  const cut = (f: number) => `inset(0 ${((1 - f) * 100).toFixed(1)}% 0 0)`;

  let side = false, room = 0, stale = false;
  const onSize = () => { stale = true; };
  addEventListener('resize', onSize);

  /** Choose where the meter goes from the space the other clusters leave. */
  function place(px: number, bare: boolean) {
    stale = false;
    const box = (q: string) => { const b = host.querySelector(q)?.getBoundingClientRect(); return b && b.width > 0 && b.height > 0 ? b : null; };
    if (bare || innerWidth / innerHeight <= 0.8) { side = false; room = 0; }
    else {
      const br = box('.hd:not(.is-roam) .hd-br'), tr = box('.hd:not(.is-roam) .hd-tr'), lap = box('.fh-lap');
      const lifted = side ? 0 : room * outCubic(open);
      // A time trial's split delta joins that stack mid-race, so keep its place free.
      const due = host.querySelector('.hd[data-mode=timetrial]') && !box('.hd-delta') ? 130 * px : 0;
      const { right, bottom: floor } = speed.getBoundingClientRect();
      const d = glideDock({
        above: br || due ? (br ? br.top + lifted : floor - 160 * px) - due - (tr ? tr.bottom : 0) - 8 * px : Infinity, grow: GROW * px,
        beside: right - 210 * px - (lap ? lap.right : 0) - 24 * px, wide: (SIDE + 12) * px,
      });
      side = d.side; room = d.lift;
    }
    toggle(speed, 'gside', side);
  }

  function hide() {
    if (!shown) return;
    shown = false; open = 0; prev = ''; lift = ''; side = false; room = 0;
    show(el, false); toggle(speed, 'gliding', false); toggle(speed, 'bare', false); toggle(speed, 'gside', false);
    host.removeAttribute('data-glide'); host.style.removeProperty('--fh-lift');
  }

  return {
    meter: m,
    dispose() { removeEventListener('resize', onSize); hide(); },
    theme(t: FeelTheme, colorSafe: boolean) {
      const [held, dive] = swatches(t, colorSafe);
      el.style.setProperty('--fh-glide', held[0]); el.style.setProperty('--fh-glide-ink', held[1]);
      el.style.setProperty('--fh-dive', dive[0]); el.style.setProperty('--fh-dive-ink', dive[1]);
    },
    reset() { m.reset(); pop.snap(0); glow = rattle = phase = 0; hide(); },
    /** Returns whether the meter is up. `bare` shows it alone when the speedometer is off. */
    update(sim: SimApi, kart: number, dt: number, bare: boolean, o: GlideFrame): boolean {
      const changed = m.step(readGlide(sim, kart), dt);
      if (!m.on && !shown) return false;
      if (!shown) { shown = true; show(speed, true); place(o.px, bare); show(el, true); toggle(speed, 'gliding', true); host.setAttribute('data-glide', ''); }
      else if (m.on && (stale || bare !== speed.classList.contains('bare'))) place(o.px, bare);
      toggle(speed, 'bare', bare);
      const M = o.theme.motion;

      // The strip opens and closes around the meter, carrying the digits and the minimap with it.
      open = o.still ? (m.on ? 1 : 0) : clamp(open + (m.on ? dt / OPEN : -dt / 0.25));
      if (!m.on && open <= 0) { hide(); return false; }
      // Contents show only in a fully open strip, so they never cross its edge or the digits.
      const e = side ? 1 : outCubic(clamp(m.on ? open : open / 0.7));
      toggle(el, 'opened', e >= 1);
      set(el, 'marginTop', e >= 1 || side ? '0px' : `calc(var(--p) * ${(-(1 - e) * GROW).toFixed(1)})`);
      const l = `${(-room * e).toFixed(1)}px`;
      if (l !== lift) host.style.setProperty('--fh-lift', (lift = l));
      if (!m.on) { set(inner, 'opacity', (side ? open : clamp((open - 0.7) / 0.3)).toFixed(2)); return true; }

      const st = m.state;
      if (changed) {
        attr(el, 'data-g', st); text(label, m.label); path.setAttribute('d', ICONS[st]);
        if (prev && !o.still) {
          if (st === 'drain' || st === 'fill') pop.kick(5);
          if (st === 'full') { glow = 1; pop.kick(7); }
          if (st === 'spent' || st === 'empty') rattle = 1;
        }
        prev = st;
      }
      text(hint, m.hint);
      toggle(el, 'locked', m.locked);
      const alert = m.locked && st !== 'spent' && m.lockAge < ALERT;
      toggle(el, 'alert', alert);
      toggle(el, 'fresh', st === 'spent' && !o.still && m.stateAge < 0.4);
      set(fill, 'clipPath', cut(m.fill));
      set(trail, 'clipPath', cut(o.still ? m.fill : m.trail));
      set(head, 'transform', `translateX(${((m.fill - 1) * 100).toFixed(1)}%)`);
      const dir = st === 'drain' ? -1 : 1;

      if (o.still) {
        pop.snap(0); glow = rattle = 0;
        set(inner, 'transform', 'none'); set(inner, 'opacity', '1'); set(tag, 'transform', 'none'); set(hint, 'transform', 'none');
        set(icon, 'transform', 'none'); set(flow, 'transform', `scaleX(${dir})`); set(flash, 'opacity', '0');
        return true;
      }
      const a = side ? clamp(m.age / REVEAL) : open < 1 ? 0 : clamp((m.age - OPEN) / REVEAL);
      rattle = Math.max(0, rattle - dt * 3);
      const rx = rattle ? Math.sin(rattle * 22) * 5 * rattle * o.shake * o.px : 0;
      set(inner, 'opacity', a >= 1 ? '1' : outCubic(a).toFixed(2));
      set(inner, 'transform', rx ? `translateX(${rx.toFixed(1)}px)` : 'none');
      const hit = alert ? 1 - outCubic(clamp(m.lockAge / 0.35)) : 0;
      set(hint, 'transform', hit ? `scale(${(1 + 0.3 * hit).toFixed(3)})` : 'none');
      const p = pop.step(dt, 7, 0.4) * M.play;
      set(tag, 'transform', p ? `scale(${(1 + p).toFixed(3)})` : 'none');

      // Chevrons run toward empty while draining and toward full while filling.
      if (st === 'drain' || st === 'fill') {
        phase = (phase + dt * (st === 'drain' ? 3 + 4 * m.power : 1.5 + 2 * m.power)) % 1;
        set(flow, 'transform', `translateX(calc(var(--p) * ${(dir * phase * 20).toFixed(2)})) scaleX(${dir})`);
        set(icon, 'transform', `translateY(${(Math.sin(m.stateAge * (st === 'drain' ? 16 : 10)) * 2 * o.px).toFixed(1)}px)`);
      } else if (st === 'empty') {
        set(icon, 'transform', `translateY(${(-Math.sin(((m.stateAge * 1.4) % 1) * Math.PI) * 3 * o.px).toFixed(1)}px)`);
      } else set(icon, 'transform', 'none');
      glow = Math.max(0, glow - dt * 3);
      set(flash, 'opacity', glow ? (0.9 * (1 - outCubic(1 - glow))).toFixed(2) : '0');
      return true;
    },
  };
}
