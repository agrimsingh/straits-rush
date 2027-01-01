/** Look of the touch controls: skewed slabs and condensed type, as in the menus. */
import { PHONE_LAYOUT } from '../core/layout';
import { METER, SPARE } from './geometry';

const L = PHONE_LAYOUT;
const SL = 'var(--phone-safe-l, 0px)', SR = 'var(--phone-safe-r, 0px)', ST = 'var(--phone-safe-t, 0px)', SB = 'var(--phone-safe-b, 0px)';

export const TOUCH_CSS = `
html.pt-live, html.pt-live body { touch-action: none; overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
html.pt-live #app { touch-action: none; }
html.pt-on .hd-pause, html.pt-on .hd-ctrl { display: none !important; }

.pt { --tar: #1C1C1E; --chalk: #F4F0E6; --red: #E8432A; --yel: #F2B705; --glass: rgba(22, 22, 24, .6); --edge: rgba(244, 240, 230, .55); --drop: rgba(12, 10, 8, .55);
  --head: var(--im-head, 'Big Shoulders'), 'Feel Shoulders', Impact, 'Arial Narrow', sans-serif; --sans: var(--im-sans, 'Barlow Semi Condensed'), 'Feel Semi', 'Arial Narrow', sans-serif;
  --t1: #F2B705; --t2: #F45C86; --t3: #2FD39A;
  position: absolute; inset: 0; z-index: ${L.z.controls}; pointer-events: none; overflow: hidden; color: var(--chalk);
  font: 800 13px/1 var(--sans); letter-spacing: .08em; text-transform: uppercase;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; touch-action: none; }
.pt *, .pt *::before, .pt *::after { box-sizing: border-box; }
.pt[hidden], .pt [hidden] { display: none !important; }
.pt.pt-contrast { --glass: rgba(10, 10, 12, .9); --edge: #fff; }
.pt.pt-safe { --t1: #F0E442; --t2: #E69F00; --t3: #56B4E9; }
.pt svg { display: block; pointer-events: none; }

.pt-zone { position: absolute; bottom: calc(${SB} + ${L.margin}px); pointer-events: auto; touch-action: none; }
.pt-steer { left: calc(${SL} + ${L.margin}px); width: ${L.steer.widthShare * 100}vw; height: ${L.steer.height}px; }
/* Thumbs that land in the gutter between a zone and the screen edge still count. */
.pt-zone::before { content: ''; position: absolute; top: 0; bottom: calc(-${L.margin}px - ${SB}); }
.pt-steer::before { right: 0; left: calc(-${L.margin}px - ${SL}); }
.pt-actions::before { left: 0; right: calc(-${L.margin}px - ${SR}); }
.pt-actions { right: calc(${SR} + ${L.margin}px); width: ${L.actions.width}px; height: ${L.actions.height}px; }
.pt-in .pt-steer { animation: pt-l .28s cubic-bezier(.1, .9, .2, 1) backwards; }
.pt-in .pt-actions { animation: pt-r .28s cubic-bezier(.1, .9, .2, 1) backwards; }
@keyframes pt-l { from { opacity: 0; transform: translateX(-40px); } }
@keyframes pt-r { from { opacity: 0; transform: translateX(40px); } }

/* ---- buttons */
.pt-b { --f: var(--glass); --i: var(--chalk); --a: var(--red); --e: var(--edge); position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; color: var(--i); pointer-events: auto; touch-action: none; }
.pt-b > * { pointer-events: none; }
.pt-b > * { position: relative; z-index: 1; }
.pt-b > .pt-s { position: absolute; z-index: 0; inset: 0 8px 3px; transform: skewX(-8deg); background: var(--f); box-shadow: inset 0 0 0 2px var(--e), 0 3px 0 var(--drop); overflow: hidden; }
.pt-s::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 6px; background: var(--a); }
.pt-b b { font: 900 25px/.9 var(--head); letter-spacing: .01em; transform: skewX(-8deg); white-space: nowrap; }
.pt-b small { font: 800 11px/1 var(--sans); letter-spacing: .1em; white-space: nowrap; opacity: .85; }
.pt-b .pt-g { width: 30px; height: 30px; }
.pt-b.is-down { --f: var(--a); --i: #fff; --e: var(--chalk); }
.pt-b.is-down > .pt-s { box-shadow: inset 0 0 0 2px var(--e); }
.pt-b.is-down > .pt-s::after { background: var(--chalk); }
.pt-b.is-down > * { translate: 0 3px; }

.pt-drift { gap: 5px; }
.pt-drift b { font-size: 36px; }
.pt-drift[data-mode='launch'] b, .pt-drift[data-mode='go'] b { font-size: 30px; }
.pt-drift .pt-g { width: 40px; height: 26px; }
.pt-drift[data-mode='launch'] { --a: var(--yel); }
.pt-drift[data-mode='launch'].is-down, .pt-drift[data-mode='trick'].is-down, .pt-drift[data-level].is-down { --i: var(--tar); }
.pt-drift[data-mode='go'] { --a: var(--yel); --f: var(--yel); --i: var(--tar); --e: var(--chalk); }
.pt-drift[data-mode='go'] > .pt-s::after { background: var(--tar); }
.pt-drift[data-mode='trick'] { --a: var(--yel); --e: var(--yel); }
.pt-drift[data-mode='trick']:not(.is-down) { --i: var(--yel); }
.pt-drift[data-level='1'] { --a: var(--t1); } .pt-drift[data-level='2'] { --a: var(--t2); } .pt-drift[data-level='3'] { --a: var(--t3); }
.pt-pips { display: flex; gap: 4px; transform: skewX(-14deg); }
.pt-pips i { width: 26px; height: 7px; background: rgba(244, 240, 230, .25); position: relative; overflow: hidden; }
.pt-drift.is-down .pt-pips i { background: rgba(0, 0, 0, .28); }
.pt-pips i::after { content: ''; position: absolute; inset: 0; background: currentColor; transform-origin: left; transform: scaleX(var(--v, 0)); }

.pt-brake { --a: var(--chalk); }
.pt-brake b { font-size: 21px; }
.pt-brake.is-back b { font-size: 17px; }
.pt-brake .pt-g { width: 24px; height: 18px; }
.pt-brake.is-down { --i: var(--tar); --e: var(--red); }
.pt-brake.is-down > .pt-s::after { background: var(--red); }
.pt-manual .pt-brake { flex-direction: row; gap: 8px; }
.pt-manual .pt-brake b { font-size: 20px; }
.pt-manual .pt-drift b { font-size: 28px; }
.pt-manual .pt-drift .pt-g { display: none; }
.pt-accel { --a: #2FD39A; }
.pt-accel.is-down { --i: var(--tar); }
.pt-accel b { font-size: 30px; }

.pt-item { --a: var(--yel); }
.pt-item.is-down { --i: var(--tar); }
.pt-item.is-empty { opacity: .55; --a: rgba(244, 240, 230, .5); }
.pt-item.is-empty.is-down { opacity: 1; --f: var(--chalk); }
.pt-item.is-full { --e: var(--chalk); --f: linear-gradient(160deg, rgba(255,255,255,.3), rgba(0,0,0,.62)), var(--ic); }
.pt-item.is-full.is-down { --f: var(--yel); --e: var(--chalk); }
.pt-contrast .pt-item.is-full:not(.is-down) { --f: #000; }
.pt-name { position: absolute; right: 130px; bottom: 116px; max-width: 120px; padding: 4px 7px 3px; background: var(--chalk); color: var(--tar); font-size: 12px; line-height: 1.05; text-align: right; box-shadow: 0 3px 0 var(--drop); pointer-events: none; animation: pt-r .25s cubic-bezier(.1, .9, .2, 1) backwards; }
.pt-face { width: 66px; height: 66px; display: grid; place-items: center; margin-bottom: 4px; }
.pt-manual .pt-face { width: 48px; height: 48px; }
.pt-face svg { width: 100%; height: 100%; }
.pt-face .pt-g { width: 28px; height: 28px; }
.pt-item.is-new .pt-face { animation: pt-pop .3s cubic-bezier(.2, 1.6, .4, 1); }
.pt-item.is-rolling .pt-face { animation: pt-roll .16s linear infinite; opacity: .8; }
@keyframes pt-pop { from { scale: .4; } }
@keyframes pt-roll { from { translate: 0 -5px; } to { translate: 0 5px; } }
.pt-count { position: absolute; right: 12px; bottom: 12px; padding: 2px 5px 1px; background: var(--tar); color: var(--yel); font: 900 17px/1 var(--head); transform: skewX(-8deg); }
.pt-item.is-down .pt-count { background: var(--tar); color: var(--yel); }
.pt-aim { position: absolute; left: 16px; top: 50%; translate: 0 -55%; display: flex; flex-direction: column; align-items: center; gap: 1px; font: 800 10px/1 var(--sans); letter-spacing: .06em; }
.pt-aim svg { width: 16px; height: 20px; }
.pt-aim[data-dir='1'] { flex-direction: column-reverse; }
.pt-aim[data-dir='1'] svg { rotate: 180deg; }
.pt-item.has-aim .pt-face { margin-left: 26px; }
.pt-manual .pt-aim { left: 13px; } .pt-manual .pt-aim span { display: none; } .pt-manual .pt-item.has-aim .pt-face { margin-left: 18px; }
.pt-item.is-full:not(.is-down) .pt-aim { color: #fff; filter: drop-shadow(0 1px 0 rgba(0,0,0,.8)); }

.pt-recover { --a: var(--yel); --f: var(--chalk); --i: var(--tar); --e: var(--chalk); animation: pt-r .25s cubic-bezier(.1, .9, .2, 1) backwards; }
.pt-recover b { font-size: 20px; }
.pt-manual .pt-recover { flex-direction: row; gap: 6px; }
.pt-recover .pt-g { width: 20px; height: 20px; }
.pt-recover.is-down { --i: var(--tar); --e: var(--tar); }

.pt-pause { --a: var(--red); right: calc(${SR} + var(--phone-pause-r, ${L.margin}px)); top: calc(${ST} + ${L.margin}px); width: ${L.pause.size}px; height: ${L.pause.size}px; pointer-events: auto; touch-action: none; }
.pt-pause > .pt-s { inset: 0 4px 3px; } .pt-pause > .pt-s::after { height: 4px; }
.pt-pause .pt-g { width: 20px; height: 20px; margin-bottom: 4px; }

/* ---- steering pad */
.pt-pad { position: absolute; left: 0; top: 0; width: 196px; height: 76px; margin: -38px 0 0 -98px; pointer-events: none; }
.pt-rail { position: absolute; inset: 14px 8px 17px; transform: skewX(-12deg); background: var(--glass); box-shadow: inset 0 0 0 2px var(--edge), 0 3px 0 var(--drop); overflow: hidden; }
.pt-rail::before { content: ''; position: absolute; left: 10px; right: 10px; top: 50%; height: 3px; margin-top: -1.5px; background: repeating-linear-gradient(90deg, rgba(244, 240, 230, .35) 0 10px, transparent 10px 18px); }
.pt-fill { position: absolute; top: 2px; bottom: 2px; left: 50%; width: 50%; background: var(--red); transform-origin: left; transform: scaleX(0); }
.pt-steer.is-down .pt-rail { box-shadow: inset 0 0 0 2px var(--chalk), 0 3px 0 var(--drop); background: rgba(22, 22, 24, .72); }
.pt-chev { position: absolute; top: 50%; width: 22px; height: 26px; margin-top: -14px; opacity: .8; }
.pt-chev.l { left: 20px; } .pt-chev.r { right: 20px; scale: -1 1; }
.pt-pad[data-dir='l'] .pt-chev.l, .pt-pad[data-dir='r'] .pt-chev.r { opacity: 1; color: var(--yel); }
.pt-knob { position: absolute; left: 50%; top: 50%; width: 40px; height: 62px; margin: -32px 0 0 -20px; }
.pt-knob::before { content: ''; position: absolute; inset: 0; transform: skewX(-12deg); background: var(--chalk); box-shadow: 0 3px 0 var(--drop); }
.pt-knob::after { content: ''; position: absolute; left: 13px; right: 13px; top: 16px; bottom: 16px; transform: skewX(-12deg); background: linear-gradient(90deg, var(--tar) 0 4px, transparent 4px 10px, var(--tar) 10px); }
.pt-steer.is-down .pt-knob::before { background: var(--yel); box-shadow: 0 3px 0 var(--drop), inset 0 0 0 2px var(--chalk); }

.pt-mast { display: none; position: absolute; left: 50%; top: 50%; width: 30px; height: 140px; margin: -70px 0 0 -15px; background: var(--glass); box-shadow: inset 0 0 0 2px var(--edge); }
.pt-mast span { position: absolute; left: 50px; padding: 4px 8px 3px; background: var(--tar); font-size: 12px; white-space: nowrap; box-shadow: inset 4px 0 0 var(--red); padding-left: 11px; }
.pt-mast span:first-child { top: 6px; } .pt-mast span:last-child { bottom: 6px; }
.pt-pad[data-pitch='u'] .pt-mast span:first-child, .pt-pad[data-pitch='d'] .pt-mast span:last-child { background: var(--yel); color: var(--tar); }
.pt-glide .pt-mast { display: block; }
.pt-glide .pt-knob { height: 44px; margin-top: -22px; }
.pt-glide .pt-knob::after { top: 11px; bottom: 11px; }

/* ---- hints */
.pt-hint { position: absolute; display: flex; align-items: stretch; white-space: nowrap; pointer-events: none; background: var(--chalk); color: var(--tar); font-size: 14px; letter-spacing: .06em; box-shadow: 0 3px 0 var(--drop); animation: pt-hint .3s cubic-bezier(.1, .9, .2, 1) backwards; }
.pt-hint b { display: flex; align-items: center; padding: 0 8px; background: var(--red); color: #fff; font-weight: 800; }
.pt-hint span { padding: 6px 10px 5px; }
.pt-hint.out { opacity: 0; transition: opacity .3s; }
.pt-steer .pt-hint { left: 8px; bottom: 100px; max-width: calc(100% - 8px); white-space: normal; line-height: 1.15; }
.pt-actions .pt-hint { left: 0; bottom: 116px; width: 122px; flex-direction: column; white-space: normal; font-size: 13px; line-height: 1.1; }
.pt-actions .pt-hint b { padding: 3px 8px 2px; font-size: 11px; }
.pt-actions .pt-hint span { padding: 5px 8px 5px; }
.pt-manual .pt-actions .pt-hint { bottom: calc(${L.actions.height + 4}px - var(--pt-top, 0px)); left: auto; right: 0; width: auto; flex-direction: row; white-space: nowrap; }
.pt-steer.is-taught:not(.is-down) .pt-knob { animation: pt-nudge 1.4s ease-in-out infinite; }
@keyframes pt-nudge { 25% { translate: -34px 0; } 75% { translate: 34px 0; } }
.pt-b.is-taught:not(.is-down) { --e: var(--yel); }
.pt-b.is-taught:not(.is-down) > .pt-s { animation: pt-call .9s ease-in-out infinite alternate; }
@keyframes pt-call { to { background-color: rgba(242, 183, 5, .45); } }
.pt-glide .pt-steer .pt-hint { top: 0; bottom: auto; font-size: 12px; letter-spacing: .04em; } .pt-glide .pt-steer .pt-hint span { padding: 4px 8px 3px; }
@keyframes pt-hint { from { opacity: 0; translate: 0 10px; } }
/* short viewports */
.pt-short .pt-drift b { font-size: 28px; } .pt-short .pt-drift .pt-g { width: 30px; height: 18px; } .pt-short .pt-drift { gap: 3px; }
.pt-short .pt-drift[data-mode='launch'] b, .pt-short .pt-drift[data-mode='go'] b { font-size: 25px; }
.pt-short .pt-face { width: 52px; height: 52px; } .pt-short .pt-brake b { font-size: 19px; } .pt-short .pt-brake.is-back b { font-size: 16px; } .pt-short .pt-brake .pt-g { height: 13px; }
.pt-short .pt-actions .pt-hint { bottom: 70px; left: auto; right: 122px; width: 126px; }
.pt-short .pt-actions .pt-hint span { padding: 3px 7px; }
/* spare item */
.pt-spare { position: absolute; width: ${SPARE}px; height: ${SPARE}px; display: grid; place-items: center; pointer-events: none; animation: pt-pop .25s cubic-bezier(.2, 1.6, .4, 1) backwards; }
.pt-spare::before { content: ''; position: absolute; inset: 2px 4px 4px; transform: skewX(-8deg); background: linear-gradient(160deg, rgba(255,255,255,.15), rgba(0,0,0,.7)), var(--ic, #555); box-shadow: inset 0 0 0 2px var(--edge), 0 3px 0 var(--drop); }
.pt-contrast .pt-spare::before { background: #000; }
.pt-spare-face { position: relative; width: 34px; height: 34px; margin-bottom: 2px; }
.pt-spare-face svg { width: 100%; height: 100%; }
.pt-spare.is-rolling .pt-spare-face { opacity: .7; }
.pt-spare .pt-count { right: 0; bottom: 2px; font-size: 13px; padding: 1px 3px 0; }
.pt-hinting .pt-spare { opacity: 0; }

/* drift charge under the kart */
.pt-meter { position: absolute; left: 0; top: 0; width: ${METER.w}px; height: ${METER.h}px; display: flex; gap: 5px; padding: 0 4px; pointer-events: none; animation: pt-hint .15s ease-out backwards; }
.pt-meter i { --c: var(--t1); flex: 1; position: relative; overflow: hidden; transform: skewX(-18deg); background: rgba(20, 16, 14, .78); box-shadow: 0 0 0 2px rgba(20, 14, 10, .9), inset 0 0 0 1.5px rgba(244, 240, 230, .6); }
.pt-meter i:nth-child(2) { --c: var(--t2); } .pt-meter i:nth-child(3) { --c: var(--t3); }
.pt-meter i::after { content: ''; position: absolute; inset: 0; background: var(--c); opacity: .75; transform-origin: left; transform: scaleX(var(--v, 0)); }
.pt-meter i.full { box-shadow: 0 0 0 2px rgba(20, 14, 10, .9), 0 0 10px 1px var(--c); animation: pt-seg .3s ease-out; }
.pt-meter i.full::after { opacity: 1; box-shadow: inset 0 0 0 2px var(--chalk); }
@keyframes pt-seg { from { scale: 1 1.7; filter: brightness(1.8); } }
.pt-calm *, .pt-calm { animation: none !important; transition: none !important; }
`;
