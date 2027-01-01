/** Race HUD for landscape phones. Positions come from geometry.ts as --ph-* variables. */
import { expand } from './css';

const at = (n: string) => `left:var(--ph-${n}-x);top:var(--ph-${n}-y);right:auto;bottom:auto;`;
const PANEL = 'rgba(22,20,20,.78)';

const FEEL = `
&{--p:calc(var(--k) * .62)!important;--u:calc(var(--k) * .55);--safe:12px}
.fh{--fh-line:1.2$;--fh-drop:2$;--fh-tilt:0deg;--fh-grain-a:.35}
.fh-c{rotate:none}
.fh-c.fh-pos,.fh-c.fh-items,.fh-c.fh-lap,.fh-c.fh-speed{will-change:auto}
.fh-shade{display:none}
.fh-shade.a{display:block;left:0;top:0;width:380$;height:170$;background:radial-gradient(ellipse at 0 0,rgba(20,12,6,.6),transparent 70%)}
.fh-shade.b{display:block;right:0;top:0;width:320$;height:170$;background:radial-gradient(ellipse at 100% 0,rgba(20,12,6,.55),transparent 70%)}
.fh-l{font-size:max(10px,calc(var(--k) * var(--z,15) * .62));letter-spacing:.06em}
.fh .fh-free,.fh.open .fh-free{-webkit-text-stroke:3$ var(--fh-edge);text-shadow:0 2$ 0 var(--fh-edge)}

.ph-left{position:absolute;${at('left')}display:flex;align-items:flex-start;gap:10$}
.ph-left .fh-c{position:relative;inset:auto}

/* position */
.fh .fh-pos{align-items:flex-start;transform-origin:0 0;width:66$}
.fh-pos-n{transform-origin:20% 50%;padding:2$ 4$ 0 3$}
.fh-num{--z:66}
.fh-suf{--z:28;margin:3$ 0 0 3$}
.fh-ghost{left:3$;top:2$}
.fh-burst{width:90$!important;height:56$!important;margin:-28$ 0 0 -10$}
.fh-pos-row,.fh.open .fh-pos-row{margin-top:5$;gap:3$}
.fh-pos-row .fh-b,.fh.open .fh-tier{padding:2$ 6$ 2$;gap:3$}
.fh-pos:not([data-m]) .fh-move{display:none}
.fh-pos-row .fh-l,.fh.open .fh-pos-row .fh-l{font-size:max(10px,11$)}
.fh .fh-tier{display:none!important}
.fh.open .fh-of{--f:${PANEL};--i:var(--fh-text);padding:2$ 6$;text-shadow:none}
.fh.open .fh-of .fh-l{-webkit-text-stroke:0}
.fh-pos[data-m] .fh-of{display:none}
.fh-move .fh-l + .fh-l{display:none!important}
.fh-tri{border-width:4$;border-top:0;border-bottom-width:6$}

/* lap, timer, coins */
.fh .fh-lap{flex-direction:column-reverse;gap:5$;transform-origin:0 0;padding-top:2$}
.fh .fh-lap-row{flex-direction:row;gap:0}
.fh .fh-lap.final .fh-lap-n .fh-l{max-width:34$;white-space:normal;line-height:1}
.fh .fh-lap .fh-lap-n{padding:5$ 9$ 5$ 8$;gap:5$;align-items:center;height:32$}
.fh.open .fh-lap:not(.final) .fh-lap-n,.fh.open .fh-lap .fh-lap-side,.fh.open .fh-coins:not(.hit){--f:${PANEL};--i:var(--fh-text);text-shadow:none;filter:none}
.fh.open .fh-lap:not(.final) .fh-lap-n{box-shadow:inset 3$ 0 0 var(--fh-mode,var(--fh-lead))}
.fh.open :is(.fh-coins,.fh-lap-side,.fh-lap:not(.final) .fh-lap-n) .fh-d:not(.fh-cgain){-webkit-text-stroke:0;text-shadow:none}
.fh.open .fh-lap:not(.final) .fh-lap-n .fh-l{-webkit-text-stroke:0}
.fh .fh-lap .fh-lap-n .fh-l{font-size:max(10px,11$);margin:0}
.fh .fh-lap .fh-lap-n b{--z:34}
.fh .fh-lap .fh-lap-n i{--z:22;margin-left:-3$;align-self:flex-end;margin-bottom:1$;opacity:.8}
.fh .fh-lap .fh-lap-side{padding:4$ 9$;gap:4$;margin:0;border-left:1px solid rgba(255,255,255,.25);height:32$}
.fh .fh-time .fh-d{--z:22;min-width:3.7em}
.fh .fh-prog{height:3$;min-width:60$;box-shadow:none}
.fh .fh-coins{padding:2$ 8$ 2$ 5$;gap:4$;height:25$}
.fh-guli{width:18$;height:18$}
.fh .fh-coins b{--z:24}
.fh .fh-coins i{--z:17;margin:0 0 2$ -2$}
.fh .fh-max{display:none!important}
.fh-cgain{left:calc(100% + 6$);--z:24}

/* speed */
.fh .fh-speed{${at('speed')}width:var(--ph-speed-w);align-items:flex-end;transform-origin:100% 0}
.fh-read{gap:5$;padding:4$ 6$ 3$;align-items:flex-end;justify-content:flex-end;align-self:stretch;background:${PANEL}}
.fh .fh-kmh{-webkit-text-stroke:0;text-shadow:none}
.fh .fh-kmhl{-webkit-text-stroke:0;text-shadow:none}
.fh-kmh{font-size:26$;min-width:1.5em}
.fh-unit{gap:2$;min-width:36$}
.fh-speed[data-s] .fh-kmhl{display:none}
.fh-speed:not([data-s]) .fh-state{display:none}
.fh-unit .fh-l{font-size:max(10px,11$)}
.fh-state{padding:1$ 4$}
.fh-unit .fh-state .fh-l{font-size:max(9px,10$)}
.fh .fh-road,.fh.road .fh-road{margin-top:0;padding:3$ 4$;border-top-width:1.5$;transform-origin:50% 0}
.fh.road .fh-road::after,.fh-streaks{display:none}
.fh .fh-meter,.fh.road .fh-meter{height:7$;gap:3$}
.fh .fh-speed.gliding{width:max(var(--ph-speed-w),112px);left:auto;right:calc(100% - var(--ph-speed-x) - var(--ph-speed-w))}
.fh .fh-speed.gliding .fh-meter{height:5$}
.fh .fh-glide,.fh .fh-speed.gside .fh-glide{position:relative;inset:auto;width:auto;height:34$;padding:0;background:none;border:0;box-shadow:none}
.fh .fh-gin{position:absolute;gap:4$}
.fh-gtop{height:15$}
.fh-gbar{height:9$}
.fh-gtag{padding:0 5$ 0 4$;gap:3$}
.fh-gtag .fh-d{--z:17}
.fh .fh-gicon{width:10$;height:10$}
.fh-ghint,.fh-glide.locked .fh-ghint{font-size:10px;padding:0 2$;letter-spacing:0}
.fh-gtop{gap:3$}
.fh-speed.gliding:not(.gside):not(.bare) .fh-glide.opened::after{display:none}
.fh-speed.gliding.bare .fh-glide{margin-bottom:-4$}
&[data-glide] .hd .hd-br{translate:none}

/* items, only while no touch controls carry them */
.fh .fh-items{${at('item')}gap:5$}
.fh-slot{width:44$;height:44$}
.fh-spare{width:30$;height:30$}
.fh-slot-in{inset:2$}
.fh .fh-name{display:none!important}
.fh-count{min-width:18$;height:18$;right:-3$;bottom:-3$;padding:0 3$}
.fh-count .fh-d,.fh-spare .fh-count .fh-d{--z:20}

/* callouts */
.fh .fh-calls{${at('calls')}gap:4$;transform-origin:0 0}
.fh-call{flex-direction:row;align-items:stretch}
.fh .fh-call-t{padding:4$ 9$ 3$ 8$}
.fh-call-t .fh-d{--z:27}
.fh-call-s{padding:0 7$;border-left-width:3$}
.fh-call-s span{font-size:max(11px,12$)}
.fh-call:nth-child(n+2){display:none}
`;

const BASE = `
.hd{--hd-line:0 0 1px var(--hd-edge),1px 1px 0 var(--hd-edge),-1px 1px 0 var(--hd-edge),1px -1px 0 var(--hd-edge),-1px -1px 0 var(--hd-edge),0 2px 0 var(--hd-edge),0 3px 8px rgba(0,0,0,.5);--hd-drop:var(--hd-line),0 3$ 0 var(--hd-edge)}
.hd .hd-pause,.hd .hd-ctrl,.hd-bl > .hd-chip{display:none!important}
.hd-label{font-size:max(10px,10.5$);letter-spacing:.08em;line-height:1.2}
.hd-chip,.hd .hd-pacer{font-size:max(11px,12$);padding:4$ 8$;border-left-width:3$}

/* Every child of the old corners is placed on its own. */
.hd .hd-tl,.hd .hd-bl,.hd .hd-tr,.hd .hd-br{position:absolute;inset:0;display:block;margin:0}
.hd .hd-tl > *,.hd .hd-bl > *,.hd .hd-tr > *,.hd .hd-br > *{position:absolute;inset:auto;margin:0}

.hd .hd-map{${at('map')}width:var(--ph-map-w);height:var(--ph-map-w);background:radial-gradient(closest-side,rgba(20,18,18,.5),rgba(20,18,18,.3) 70%,transparent)}
.hd .hd-fxs{${at('fx')}translate:-100% 0;gap:4$}
&[data-glide] .hd .hd-fxs{margin-top:36$}
&:not(.fh-on) .hd .hd-fxs{left:calc(var(--ph-left-x) + var(--ph-col) + 100$);top:calc(var(--ph-left-y) + 36$);translate:none}
.hd .hd-fx{width:26$;height:26$}

.hd .hd-tr-row{left:calc(var(--ph-left-x) + var(--ph-col));top:calc(var(--ph-left-y) + 36$)}
.hd .hd-splits{left:calc(var(--ph-left-x) + 150$);top:calc(var(--ph-left-y) + 42$);gap:2$}
&:has(.hd-ko:not([style*='none'])) .fh .fh-calls{left:var(--ph-mid-x);width:var(--ph-mid-w);top:var(--ph-mid-y);align-items:center}
&:has(.hd-ko:not([style*='none'])):has(.hd-top > :is(.hd-banner,.hd-wrong,.hd-gantry):not([style*='none'])) .fh .fh-calls{visibility:hidden}
.hd-split{font-size:max(11px,12$);padding:2$ 8$;gap:8$}
.hd-split:nth-child(n+2){display:none}

.hd .hd-ko{left:var(--ph-left-x);top:var(--ph-calls-y);display:grid;grid-template-columns:auto auto;column-gap:8$;row-gap:1$;align-items:center;padding:4$ 9$;border-left-width:3$;font-size:max(11px,12$);white-space:nowrap;line-height:1.2}
.hd-ko-t{font-size:max(12px,14$)}
.hd-ko-seats{font-size:max(10px,11$)}
.hd-seats{gap:2$;margin:2$ 0}
.hd-seats i{width:8$;height:9$;border-radius:2px 2px 1px 1px;box-shadow:inset 0 0 0 1px var(--sr-mist)}
.hd-seats i[data-f='aim']{box-shadow:inset 0 0 0 1.5px currentColor}
.hd-seats i:is([data-f='on'],[data-f='me']){box-shadow:inset 0 0 0 1px var(--sr-sail)}
.hd .hd-delta,.hd .hd-delta.is-long{left:var(--ph-left-x);top:calc(var(--ph-left-y) + 40$);display:flex;align-items:center;gap:8$;padding:2$ 10$;font-size:17$;border-left-width:3$}
.hd .hd-pacer{left:var(--ph-left-x);top:calc(var(--ph-left-y) + 40$)}

/* classic HUD */
.hd .hd-items{${at('item')}gap:5$}
.hd-slot{width:44$;height:44$}
.hd-slot--spare{width:30$;height:30$;margin-top:0}
.hd-count,.hd-slot--spare .hd-count{min-width:18$;height:18$;font-size:11px}
.hd .hd-pos{${at('left')}align-items:flex-start;width:64$;padding:0}
.hd-pos-in{font-size:40$;transform-origin:0 50%}
.hd-pos-tier{margin-top:3$;padding:1$ 5$;font-size:max(10px,10$);letter-spacing:.06em}
.hd-pos-move,.hd-dock{display:none!important}
.hd .hd-lap{left:calc(var(--ph-left-x) + var(--ph-col));top:var(--ph-left-y);min-width:0;width:84$;height:32$;display:flex;align-items:center;justify-content:space-between;gap:4$;padding:0 7$;border-left-width:3$;overflow:hidden}
.hd-lap .hd-label{white-space:normal;font-size:10px;line-height:1}
.hd-lap > div{font-size:20$;white-space:nowrap}
.hd .hd-coins{left:calc(var(--ph-left-x) + var(--ph-col) + 88$);top:var(--ph-left-y);height:32$;padding:0 8$ 0 5$;gap:4$}
.hd-coins > div{font-size:18$}
.hd-guli{width:20$;height:20$}
.hd-full{display:none!important}
.hd-lap.is-final .hd-label{font-size:9px}
.hd-coin-d,.hd-coins.is-hit .hd-coin-d{font-size:14$}
.hd-timer{font-size:13$;min-width:0;height:24$;padding:0 8$}
.hd .hd-speed{${at('speed')}width:var(--ph-speed-w);min-width:0;padding:4$ 8$ 6$}
.hd-speed b{font-size:20$}
.hd-speed-bar{height:4$;margin-top:3$}
.hd .hd-glide{right:calc(100% - var(--ph-speed-x) - var(--ph-speed-w));top:calc(var(--ph-speed-y) + 50$);min-width:120$;padding:4$ 8$;gap:3$;border-left-width:3$}
.hd-glide-l{font-size:12$}
.hd-glide-bar{height:8$}
.hd-tag-in{font-size:11px}

/* centre messages */
.hd .hd-top{left:var(--ph-mid-x);right:auto;width:var(--ph-mid-w);top:var(--ph-mid-y);gap:5$}
.hd-gantry{gap:6$}
.hd-lamps{gap:8$;padding:5$ 10$;box-shadow:inset 0 0 0 2px var(--sr-deep-hi),0 0 0 1px var(--hd-edge);border-radius:5$}
.hd-lamps::before{display:none}
.hd-lamp{width:24$;height:32$;padding:4$ 0;border-radius:5$}
.hd-lamp b{width:16$;height:24$;border-radius:3$}
.hd-lamp.is-on b,.hd-gantry.is-go .hd-lamp b{box-shadow:0 0 10px currentColor}
.hd-lamp.is-on b{color:var(--sr-coral)}
.hd-gantry.is-go .hd-lamp b{width:18$;height:18$;margin-top:3$;color:var(--sr-gain)}
.hd-count-n{font-size:64$}
.hd-banner{margin-top:0;padding:5$ 24$;max-width:100%}
.hd-ban-t{font-size:min(30$,calc(var(--ph-mid-w) / 8))}
[data-k='final'] .hd-ban-t{font-size:min(34$,calc(var(--ph-mid-w) / 7.5))}
.hd-banner:is([data-k='gain'],[data-k='loss']) .hd-ban-t{font-size:24$}
.hd-ban-s{font-size:max(11px,12$);margin-top:2$;white-space:pre-wrap}
.hd-wrong,.hd-wrong.is-right{margin-top:0;gap:10$;padding:6$ 16$ 9$ 12$;box-shadow:inset 0 0 0 2px var(--sr-loss),inset 0 -4$ 0 var(--sr-loss),0 0 0 1px var(--hd-edge)}
.hd-wrong-t{font-size:24$}
.hd-wrong-d{font-size:max(11px,12$);margin-top:2$;line-height:1.2}
.hd-uturn{width:44$;height:44$}
.hd-calls{gap:3$;max-width:100%}
.hd-call{font-size:max(12px,13$);padding:3$ 10$ 3$ 7$;gap:0 6$;border-left-width:3$;max-width:100%;flex-wrap:wrap;justify-content:center;line-height:1.3}
.hd-call span{font-size:max(10px,11$)}
.hd-call:nth-child(n+2){display:none}

.hd-threat{--r:20$}
.hd-th-body{box-shadow:inset 0 0 0 2.5$ var(--c),0 0 0 1.5px var(--hd-edge)}
.hd-th-pulse{border-width:2$}
.hd-th-arrow::before{top:-14$;margin-left:-8$;border-width:8$;border-top:0;border-bottom-width:10$}
.hd-th-d{font-size:max(10px,10$);bottom:26$;padding:0 4$}
.hd-threat.is-ahead .hd-th-d{top:26$;bottom:auto}

.hd .hd-intro{left:0;top:var(--ph-calls-y);max-width:min(36%,280$);padding:6$ 40$ 7$ calc(var(--ph-left-x) - 4px);border-left-width:4px}
.hd-intro-k{font-size:max(10px,11$);letter-spacing:.08em}
.hd .hd-intro-t{font-size:24$;margin:2$ 0}
.hd-intro-a{font-size:max(11px,12$);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
&[data-sweep=hold] .hd .hd-intro{top:30%}

.hd-finish{align-items:center;padding:0;background:radial-gradient(ellipse 50% 60% at 50% 50%,var(--sr-scrim),transparent 80%)}
.hd-fin-t{font-size:48$}
.hd-fin-p{font-size:96$;margin-top:2$}
.hd-finish:is([data-p='solo'],[data-p='out']) .hd-fin-p{font-size:48$;margin:8$ 0 2$}
.hd-fin-time{font-size:16$;margin-top:4$}
.hd-fin-l{font-size:15$;margin-top:8$;padding:4$ 16$;border-bottom-width:3$}

.hd .hd-watch{left:50%;top:auto;bottom:calc(var(--phone-safe-b,0px) + 10px);gap:4px}
.hd-watch-who{min-width:120px;padding:3px 12px;border-bottom-width:3px}
.hd-watch-n{font-size:16px}
.hd-wbtn{min-width:48px;min-height:44px;justify-content:center;padding:0 14px;font-size:15px}
.hd-wbtn .sr-key{display:none}
.hd-wdone{margin-left:6px}

/* Same type as the menus and touch controls. */
.hd{font-family:var(--im-sans,'Arial Narrow',sans-serif);font-weight:800;--font-mono:var(--im-sans,'Arial Narrow',sans-serif);--hd-solid:rgba(24,24,26,.88);--hd-plate:rgba(24,24,26,.8);--hd-edge:#140e0a}
.hd .sr-mono{font-family:var(--im-sans,'Arial Narrow',sans-serif);font-weight:800}
.hd .sr-display{font-family:var(--im-head,Impact,sans-serif);font-style:normal;font-weight:900;text-transform:uppercase;transform:skewX(-7deg)}
.hd-pos-in > .sr-display,.hd-fin-p > .sr-display{transform:none}
.hd-fin-p{transform:skewX(-7deg)}
.hd-count-n{font-size:84$;line-height:.9}
.hd-lamps{border-radius:0;background:#1c1c1e;box-shadow:inset 0 -3$ 0 #e8432a;transform:skewX(-8deg)}
.hd-gantry.is-go .hd-lamps{box-shadow:inset 0 -3$ 0 var(--sr-gain)}
.hd-lamp,.hd-lamp b,.hd-gantry.is-go .hd-lamp b{border-radius:0}
.hd-ban-t{font-size:min(40$,calc(var(--ph-mid-w) / 6.5));line-height:1}
[data-k='final'] .hd-ban-t{font-size:min(44$,calc(var(--ph-mid-w) / 6))}
.hd-ban-s{font-size:max(12px,14$);text-transform:uppercase;letter-spacing:.04em}
.hd-wrong-t{font-size:30$;line-height:1}
.hd-wrong-d{text-transform:uppercase;letter-spacing:.04em}
.hd-call{font-size:max(13px,14$);text-transform:uppercase;letter-spacing:.03em}
.hd .hd-intro{border-left-color:var(--fh-mode,#e8432a)}
.hd-intro-k{color:#f2b705}
.hd .hd-intro-t{font-size:30$;line-height:1;transform-origin:left bottom;white-space:nowrap}
.hd-intro-a{font-weight:600}
.hd-fin-t{font-size:60$;line-height:1}
.hd-fin-p{font-size:120$;line-height:.9}
.hd-fin-time{font-size:20$}
.hd-fin-l{text-transform:uppercase;letter-spacing:.05em;border-bottom-color:#f2b705}
.hd-wbtn{text-transform:uppercase;letter-spacing:.05em}
.hd-ko-t{text-transform:uppercase}

/* edge warning and extra slots */
.ew .ew-pill,.ew.is-race .ew-pill{top:calc(var(--ph-mid-y) + 70$);gap:8px;padding:5px 12px 5px 8px;font-size:13px;max-width:var(--ph-mid-w)}
.sr-slot[data-at^='top']{top:var(--ph-left-y)}
.sr-slot[data-at='top']{top:var(--ph-mid-y)}
.sr-slot[data-at='top-left']{left:var(--ph-left-x);top:calc(var(--ph-calls-y) + 32$)}
.sr-slot[data-at='top-right']{right:calc(100% - var(--ph-map-x) - var(--ph-map-w));top:calc(var(--ph-map-y) + var(--ph-map-w))}
.sr-slot[data-at$='left']:not([data-at^='top']){left:var(--ph-left-x);top:calc(var(--ph-calls-y) + 32$);bottom:auto;transform:none}
.sr-slot[data-at='bottom']{bottom:calc(var(--phone-safe-b,0px) + 10px);left:calc((var(--phone-steer-w) + 100% - var(--phone-actions-w)) / 2)}
.sr-slot[data-at$='right']:not([data-at^='top']){right:calc(100% - var(--ph-map-x) - var(--ph-map-w));top:calc(var(--ph-map-y) + var(--ph-map-w));bottom:auto;transform:none}
`;

const TOASTS = `
& .sy-layer .sy-toasts{--u:.62px!important;width:min(300px,60vw)!important;gap:4px;right:auto}
&.in-race:not(.in-menu) .sy-layer .sy-toasts{left:var(--ph-mid-x)!important;width:var(--ph-mid-w)!important;top:calc(var(--ph-mid-y) + 58$)!important;bottom:auto!important;transform:none!important;align-items:center!important}
&.in-race:not(.in-menu).ph-midtop:not(:has(.hd-top :is(.hd-banner,.hd-wrong,.hd-gantry,.hd-call):not([style*='none']))) .sy-layer .sy-toasts{top:var(--ph-mid-y)!important}
&.in-menu .sy-layer .sy-toasts{left:50%!important;right:auto;top:calc(var(--phone-safe-t,0px) + 8px)!important;bottom:auto!important;transform:translateX(-50%)!important;align-items:center!important;flex-direction:column}
& .sy-toast,& .sy-layer .sy-toast{width:auto;min-width:180px;max-width:100%;font-size:13px;box-shadow:inset 0 2px 0 var(--t),0 4px 12px rgba(0,0,0,.4)}
& .sy-toast:nth-child(n+2):not(.is-out){display:none}
& .sy-toast-icon{width:34px;font-size:16px}
& .sy-layer .sy-toast-text{padding:6px 14px 7px 10px}
& .sy-layer .sy-toast-text b{font-size:18px}
& .sy-toast-text small{font-size:12px}
& .sy-toast-life{left:34px;height:2px}
`;

const TIGHT = `
.ph-left{gap:6$}
.fh .fh-pos{width:auto}
.fh-num{--z:50}
.fh-suf{--z:22}
.fh-pos-row,.fh.open .fh-pos-row{margin-top:2$}
.fh-pos-row .fh-b,.fh.open .fh-of{padding:0 5$}
.fh .fh-lap{gap:3$;padding-top:0}
.fh .fh-lap .fh-lap-n,.fh .fh-lap .fh-lap-side{height:25$;padding-block:2$}
.fh .fh-lap .fh-lap-n b{--z:28}
.fh .fh-lap .fh-lap-side{gap:2$}
.fh .fh-time .fh-d{--z:19}
.fh .fh-coins{height:19$}
.fh-guli{width:15$;height:15$}
.fh .fh-coins b{--z:20}
.fh-read{padding:2$ 5$}
.fh-kmh{font-size:21$}
.fh-unit{min-width:32$}
.fh .fh-road,.fh.road .fh-road{padding:2$ 3$}
.fh .fh-meter,.fh.road .fh-meter{height:5$}
.fh .fh-call-t{padding:2$ 7$}
.fh-call-t .fh-d{--z:23}
.hd .hd-ko{display:flex;flex-direction:row;align-items:center;gap:8$;padding:2$ 7$}
.hd .hd-ko :is(.hd-seats,.hd-ko-seats){display:none!important}
.hd .hd-delta,.hd .hd-delta.is-long,.hd .hd-pacer{top:calc(var(--ph-left-y) + 29$);padding-block:0;font-size:14$}
.hd .hd-splits{top:calc(var(--ph-left-y) + 30$)}
.hd .hd-intro-a{display:none}
.hd .hd-intro-t{font-size:24$}
.hd-banner{padding:2$ 8$}
.hd-ban-t,[data-k='final'] .hd-ban-t{font-size:min(32$,calc(var(--ph-mid-w) / 6))}
.fh-unit{min-width:0}
.fh-speed[data-s] .fh-state{padding:0 3$}
.fh .fh-lap .fh-lap-n,.fh .fh-lap .fh-lap-side{padding-inline:6$}
.hd-wrong,.hd-wrong.is-right{padding:3$ 8$ 6$;gap:6$}
.hd-uturn{width:30$;height:30$}
.hd-wrong-t{font-size:22$}
`;

export const HUD_CSS = expand(FEEL + BASE, 'html.phone #ui .sr-root .sr-hud') + expand(TIGHT, 'html.phone #ui .sr-root.ph-tight .sr-hud') + expand(TOASTS, 'html.phone #ui .sr-root') + 'html.phone.pt-on #ui .sr-root .sr-hud :is(.fh-items,.hd-items){display:none!important}';
