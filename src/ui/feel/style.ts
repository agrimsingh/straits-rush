/** Layout for the race-feel HUD. Every colour, face and shape comes from theme.ts. `N$` means N design px. */
const u = (css: string) => css.replace(/(-?\d*\.?\d+)\$/g, 'calc(var(--p) * $1)');

const swatch = (sel: string, k: string) => `${sel}{--f:var(--fh-${k});--i:var(--fh-${k}-ink)}`;

/** Old HUD parts this replaces, hidden only while the flag is on. */
const O = '.fh-on .hd:not(.is-roam)';
export const HIDE_OLD = u(`
${O} :is(.hd-items,.hd-lap,.hd-coins,.hd-timer,.hd-speed,.hd-pos,.hd-tag,.hd-call--good,.hd-call--accent){display:none!important}
${O} .hd-bl{bottom:calc(var(--safe) + 160$)}
${O} .hd-tl{top:calc(var(--safe) + 4$);left:calc(var(--safe) + 236$)}
${O} .hd-fx{width:64$;height:64$}
${O} .hd-br{bottom:calc(var(--safe) + 160$)}
${O} .hd-map{--hd-map:252$;margin:0}
${O}[data-mode=knockout] .hd-map{--hd-map:200$}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-tr{top:calc(var(--safe) + 222$)}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-pause{min-width:40$;min-height:40$;font-size:18$}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-ctrl{top:auto;bottom:calc(var(--safe) + 160$);right:auto;left:var(--safe);flex-direction:row;flex-wrap:wrap;width:max-content;max-width:560$;column-gap:18$}
.fh-on[data-ranked] .hd:not(.is-roam):has(.hd-bl > .hd-chip:not([style*='none'])) .hd-ctrl{bottom:calc(var(--safe) + 200$)}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-ctrl .sr-key{min-width:2.2em}
${O} :is(.hd-pause,.hd-split,.hd-chip,.hd-ko,.hd-delta,.hd-call){background:var(--fh-base);clip-path:none;border-radius:var(--fh-radius);font-family:var(--fh-lf)}
${O} .hd-pause{color:var(--fh-base-ink);box-shadow:inset 0 -4$ 0 var(--fh-lead)}
${O} .hd-ctrl{background:var(--fh-base);color:var(--fh-base-ink);clip-path:none;border-radius:var(--fh-radius);border-top:4$ solid var(--fh-text);box-shadow:var(--fh-dropx) var(--fh-drop) 0 var(--fh-edge);font-family:var(--fh-lf);font-weight:var(--fh-lw);font-style:var(--fh-ls);text-transform:uppercase;letter-spacing:var(--fh-lt);font-size:17$;gap:9$;padding:14$ 18$}
${O} .sr-key{background:var(--fh-paper);color:var(--fh-paper-ink);border-radius:var(--fh-radius);box-shadow:none;font-family:var(--fh-lf);font-weight:var(--fh-lw)}
${O} .hd-pause:hover{background:var(--fh-lead);color:var(--fh-lead-ink)}
/* countdown sweep: the title card and countdown stay, the rest waits */
.fh-on[data-sweep=hold] .hd:not(.is-roam) :is(.hd-body,.hd-ctrl),.fh-on[data-sweep=hold] > .sr-slot{visibility:hidden}
.fh-on[data-sweep=hold] .fh-shade{opacity:0}
.fh-on[data-sweep=in] .hd:not(.is-roam) :is(.hd-body,.hd-ctrl),.fh-on[data-sweep=in] > .sr-slot,.fh-on[data-sweep=in] .fh-shade{opacity:var(--fh-in,1)}
.fh-on[data-sweep] .hd:not(.is-roam) .hd-intro{top:calc(var(--safe) + 150$);max-width:min(34%,560$);padding:12$ 56$ 14$ var(--safe)}
.fh-on[data-sweep] .hd:not(.is-roam) .hd-intro-t{font-size:calc(var(--u) * 52);margin:6$ 0}
@media (min-aspect-ratio:2/1){
${O}{--side:max(var(--safe),calc((100vw - 1900$) / 2))}
.fh-on[data-sweep] .hd:not(.is-roam) .hd-intro{left:calc(var(--side) - var(--safe))}
${O} .hd-bl{left:var(--side)}
${O} .hd-tl{left:calc(var(--side) + 236$)}
${O} :is(.hd-br,.hd-tr,.hd-ctrl){right:var(--side)}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-ctrl{left:var(--side)}
}
@media (max-aspect-ratio:4/5){
${O}{--safe:14px}
${O} .hd-bl{bottom:calc(var(--safe) + 215$)}
${O} .hd-tl{top:calc(var(--safe) + 180$);left:calc(var(--safe) + 76$)}
${O} .hd-fx{width:60$;height:60$}
${O} .hd-br{inset:0}
${O} .hd-br > *{bottom:auto;top:calc(var(--safe) + 380$);right:var(--safe)}
${O} .hd-br > .hd-delta{top:calc(var(--safe) + 200$);right:auto;left:var(--safe)}
${O} .hd-br > .hd-pacer{top:calc(var(--safe) + 180$);right:auto;left:var(--safe)}
${O} .hd-map,${O}[data-mode=knockout] .hd-map,${O}[data-mode=timetrial] .hd-map{width:170$;height:170$;top:calc(var(--safe) + 200$);bottom:auto;right:var(--safe)}
${O}[data-mode=timetrial] .hd-map{top:calc(var(--safe) + 260$)}
.fh-on:not([data-ranked]) .fh-calls{top:calc(var(--safe) + 340$)}
.fh-on[data-ranked] .hd:not(.is-roam) .hd-tr,${O} .hd-tr{top:calc(var(--safe) + 180$);right:auto;left:var(--safe)}
${O}[data-mode=timetrial] .hd-tr{top:var(--safe)}
${O} .hd-pause,.fh-on[data-ranked] .hd:not(.is-roam) .hd-pause{min-width:36px;min-height:36px;font-size:15px}
${O} .hd-top,${O}[data-mode=timetrial] .hd-top{top:calc(var(--safe) + 540$)}
${O}[data-mode=knockout] .hd-top{top:calc(var(--safe) + 560$)}
${O} .hd-watch{bottom:auto;top:calc(var(--safe) + 570$)}
.fh-on[data-sweep] .hd:not(.is-roam) .hd-intro{top:calc(var(--safe) + 180$);max-width:96%;padding-right:40$}
.fh-on[data-sweep=in] .hd:not(.is-roam) .hd-intro{opacity:calc(1 - var(--fh-in,1))!important}
.fh-on[data-sweep=swept] .hd:not(.is-roam) .hd-intro{visibility:hidden}
}
`);

export const CSS = u(`
.fh{position:absolute;inset:0;overflow:hidden;pointer-events:none;color:var(--fh-text);font-family:var(--fh-lf);font-weight:var(--fh-lw);font-style:var(--fh-ls);line-height:1;white-space:nowrap;font-variant-numeric:tabular-nums}
.fh *,.fh *::before,.fh *::after{box-sizing:border-box}
.fh svg{display:block;width:100%;height:100%}
.fh-c{position:absolute;rotate:var(--fh-tilt)}
.fh-c.fh-pos,.fh-c.fh-items,.fh-c.fh-lap,.fh-c.fh-speed{will-change:transform}
.fh-d{font-family:var(--fh-df);font-weight:var(--fh-dw);font-style:var(--fh-ds);letter-spacing:var(--fh-dt);text-transform:uppercase;font-size:calc(var(--p) * var(--z) * var(--fh-dz));line-height:.86;transform:skewX(var(--fh-dk));display:inline-block}
.fh-l{font-size:calc(var(--p) * var(--z,15) * var(--fh-lz));letter-spacing:var(--fh-lt);text-transform:uppercase;line-height:1.1}
.fh-free{color:var(--fh-text);-webkit-text-stroke:calc(var(--fh-line) * 2) var(--fh-edge);paint-order:stroke fill;text-shadow:var(--fh-dropx) var(--fh-drop) 0 var(--fh-soft)}
.fh-b{position:relative;--f:var(--fh-base);--i:var(--fh-base-ink);background:var(--f);color:var(--i);border-radius:var(--fh-radius);clip-path:var(--fh-block);box-shadow:var(--fh-dropx) var(--fh-drop) 0 var(--fh-edge)}
.fh-b::after{content:'';position:absolute;inset:0;background:var(--fh-grain) 0 0/128$ 128$;opacity:var(--fh-grain-a);pointer-events:none;border-radius:inherit}
.fh-shade{position:absolute;width:520$;height:380$;pointer-events:none}
.fh-shade.a{left:0;top:0;background:radial-gradient(ellipse at 0 0,var(--fh-shade),transparent 68%)}
.fh-shade.b{right:0;top:0;background:radial-gradient(ellipse at 100% 0,var(--fh-shade),transparent 68%)}
.fh-shade.c{left:0;bottom:0;background:radial-gradient(ellipse at 0 100%,var(--fh-shade),transparent 68%)}
.fh-shade.d{right:0;bottom:0;width:640$;background:radial-gradient(ellipse at 100% 100%,var(--fh-shade),transparent 68%)}

/* items */
.fh-items{width:max-content;left:var(--safe);top:var(--safe);display:flex;align-items:flex-start;gap:12$;transform-origin:0 0}
.fh-main{display:flex;flex-direction:column;align-items:flex-start}
.fh-slot{position:relative;width:124$;height:124$;filter:drop-shadow(var(--fh-dropx) var(--fh-drop) 0 var(--fh-edge))}
.fh-slot-bg,.fh-slot-in{position:absolute;clip-path:var(--fh-slot);border-radius:var(--fh-radius)}
.fh-slot-bg{inset:0;background:var(--fh-edge)}
.fh-slot-in{inset:4$;background:var(--fh-track);display:grid;place-items:center;overflow:hidden}
.fh-slot-in::before{content:'';position:absolute;inset:0;border:3$ solid var(--fh-text);opacity:.55}
.fh-slot.has .fh-slot-in{background:radial-gradient(circle at 50% 45%,color-mix(in srgb,var(--ic,var(--fh-info)) 55%,var(--fh-base)),var(--fh-base) 78%)}
.fh-slot.has .fh-slot-in::before{border:5$ solid var(--fh-text);opacity:1}
.fh-slot.roll .fh-slot-in::before{border-color:var(--fh-lead)}
.fh-slot.empty .fh-slot-bg{opacity:.6}
.fh-slot.empty .fh-slot-in::after{content:'';width:26$;height:5$;background:var(--fh-text);opacity:.5}
.fh-face{position:relative;width:84%;height:84%}
.fh-count{display:none;position:absolute;right:-6$;bottom:-6$;min-width:36$;height:36$;padding:0 7$;place-items:center;--f:var(--fh-lead);--i:var(--fh-lead-ink)}
.fh-count .fh-d{--z:28}
.fh-slot.multi .fh-count{display:grid}
.fh-spare{width:76$;height:76$}
.fh-spare .fh-slot-in::before{border-width:3$}
.fh-spare .fh-count{min-width:26$;height:26$}
.fh-spare .fh-count .fh-d{--z:20}
.fh-name{margin-top:10$;padding:5$ 10$ 4$;--f:var(--fh-paper);--i:var(--fh-paper-ink)}
.fh-name span{--z:16}

/* callouts: left edge, clear of the road ahead */
.fh-calls{left:var(--safe);top:max(32%, calc(var(--safe) + 200$));display:flex;flex-direction:column;align-items:flex-start;gap:12$;transform-origin:0 50%}
.fh-call{display:flex;align-items:stretch;transform-origin:0 50%;will-change:transform,opacity}
.fh-call-t{padding:9$ 16$ 7$;display:flex;align-items:center}
.fh-call-t .fh-d{--z:40}
.fh-call-s{padding:0 12$;display:flex;align-items:center;gap:8$;--f:var(--fh-base);--i:var(--fh-base-ink);border-left:6$ solid var(--who,transparent)}
.fh-call-s span{--z:21}
.fh-call-s{transform-origin:0 50%}
${swatch('.fh-call[data-t=gain] .fh-call-t', 'gain')}${swatch('.fh-call[data-t=loss] .fh-call-t', 'loss')}${swatch('.fh-call[data-t=info] .fh-call-t', 'info')}${swatch('.fh-call[data-t=boost] .fh-call-t', 'boost')}${swatch('.fh-call[data-t=lead] .fh-call-t', 'lead')}${swatch('.fh-call[data-t=paper] .fh-call-t', 'paper')}${[1, 2, 3].map((i) => swatch(`.fh-call[data-t=t${i}] .fh-call-t`, `t${i}`)).join('')}

/* position */
.fh-pos{right:var(--safe);top:calc(var(--safe) - 6$);display:flex;flex-direction:column;align-items:flex-end;transform-origin:100% 0}
.fh-pos-n{position:relative;display:flex;align-items:flex-start;transform-origin:70% 60%;padding-right:6$}
.fh-num{--z:168;position:relative}
.fh-suf{--z:58;margin:12$ 0 0 6$;position:relative}
.fh-ghost{position:absolute;left:0;top:0;opacity:0}
.fh-burst{position:absolute;left:50%;top:50%;width:240$!important;height:150$!important;margin:-75$ 0 0 -250$;fill:var(--fh-gain);opacity:0;overflow:visible}
.fh-pos[data-p='1'] .fh-free{color:var(--fh-lead)}
.fh-pos[data-p='2'] .fh-free{color:var(--fh-silver)}
.fh-pos[data-p='3'] .fh-free{color:var(--fh-bronze)}
.fh-pos[data-ko=safe] .fh-free{color:var(--fh-gain)}
.fh-pos[data-ko=edge] .fh-free{color:var(--fh-risk)}
.fh-pos[data-ko=risk] .fh-free{color:var(--fh-loss)}
.fh-pos.flash[data-m=up] .fh-free{color:var(--fh-gain)}
.fh-pos.flash[data-m=down] .fh-free{color:var(--fh-loss)}
.fh-pos-row{display:flex;margin-top:12$}
.fh-pos-row .fh-b{padding:6$ 11$ 5$;display:flex;align-items:center;gap:6$}
.fh-pos-row .fh-l{--z:18}
.fh-of{--f:var(--fh-paper);--i:var(--fh-paper-ink)}
.fh-pos[data-p='1'] .fh-of{--f:var(--fh-lead);--i:var(--fh-lead-ink)}
.fh-tier{--f:var(--fh-podium);--i:var(--fh-podium-ink)}
.fh-pos[data-p='1'] .fh-tier{--f:var(--fh-lead);--i:var(--fh-lead-ink)}
.fh-pos[data-p='1'] .fh-of{--f:var(--fh-paper);--i:var(--fh-paper-ink)}
.fh-move .fh-l + .fh-l{margin-left:4$}
.fh-move{display:none}
.fh-pos[data-m=up] .fh-move{display:flex;--f:var(--fh-gain);--i:var(--fh-gain-ink)}
.fh-pos[data-m=down] .fh-move{display:flex;--f:var(--fh-loss);--i:var(--fh-loss-ink)}
.fh-pos[data-m=down] .fh-tri{rotate:180deg}
.fh-tri{width:0;height:0;border:8$ solid transparent;border-top:0;border-bottom:12$ solid currentColor}

/* lap */
.fh-lap{left:var(--safe);bottom:var(--safe);display:flex;flex-direction:column;align-items:flex-start;gap:10$;transform-origin:0 100%}
.fh-lap-row{display:flex;align-items:stretch}
.fh-lap-n{padding:10$ 16$ 9$ 14$;display:flex;align-items:flex-end;gap:10$;--f:var(--fh-paper);--i:var(--fh-paper-ink)}
.fh-lap-n .fh-l{--z:18;margin-bottom:3$}
.fh-lap-n b{--z:62}
.fh-lap-n i{--z:34;margin-left:-6$;opacity:.7}
.fh-lap.final .fh-lap-n{--f:var(--fh-final);--i:var(--fh-final-ink)}
.fh-lap-side{display:flex;flex-direction:column;justify-content:center;gap:7$;padding:8$ 14$}
.fh-time{--z:27;font-variant-numeric:tabular-nums}
.fh-time .fh-d{--z:27;min-width:3.8em}
.fh-prog{position:relative;height:6$;background:color-mix(in srgb,var(--fh-base-ink) 22%,transparent);min-width:110$}
.fh-prog i{position:absolute;inset:0;background:var(--fh-lead);transform-origin:0 50%;transform:scaleX(0)}
.fh-coins{position:relative;display:flex;align-items:center;gap:8$;padding:5$ 14$ 5$ 8$}
.fh-guli{width:36$;height:36$}
.fh-coins b{--z:38}
.fh-coins i{--z:22;opacity:.7;align-self:flex-end;margin:0 0 3$ -4$}
.fh-coins.full{--f:var(--fh-lead);--i:var(--fh-lead-ink)}
.fh-max{display:none;padding:3$ 7$ 2$;--f:var(--fh-lead);--i:var(--fh-lead-ink);--z:15}
.fh-coins.full .fh-max{display:block}
.fh-coins.hit{--f:var(--fh-loss);--i:var(--fh-loss-ink)}
.fh-cgain{position:absolute;left:calc(100% + 14$);--z:34;color:var(--fh-gain)}
.fh-coins.hit .fh-cgain{color:var(--fh-loss)}

/* open labels */
.fh.open .fh-free{text-shadow:var(--fh-dropx) var(--fh-drop) 2$ var(--fh-soft),0 0 16$ rgba(20,10,0,.55)}
.fh.open :is(.fh-name,.fh-of,.fh-coins,.fh-lap-side,.fh-lap:not(.final) .fh-lap-n){--f:transparent;--i:var(--fh-text);box-shadow:none;text-shadow:0 0 3$ var(--fh-edge),0 2$ 2$ var(--fh-edge),0 0 14$ var(--fh-edge)}
.fh.open :is(.fh-name,.fh-of,.fh-coins,.fh-lap-side,.fh-lap:not(.final) .fh-lap-n)::after{display:none}
.fh.open .fh-name{padding:0 2$}.fh.open .fh-name span{--z:19}
.fh.open .fh-of{padding-right:2$}.fh.open .fh-pos-row .fh-l{--z:21}
.fh.open .fh-name{display:flex;align-items:center;gap:8$}
.fh.open .fh-name::before{content:'';flex:none;width:24$;height:6$;background:var(--fh-mode,var(--fh-lead));box-shadow:0 0 0 2$ var(--fh-edge)}
.fh.open .fh-pos-row{align-items:center;gap:8$}
.fh.open .fh-tier{padding:5$ 10$ 4$}
.fh.open .fh-coins{padding:0}.fh.open .fh-coins.full{--i:var(--fh-lead)}.fh.open .fh-coins.hit{--i:var(--fh-loss)}
.fh.open .fh-coins b{--z:44}.fh.open .fh-coins i{--z:26;opacity:.9}
.fh.open .fh-lap:not(.final) .fh-lap-n{padding:0 14$ 0 4$}
.fh.open .fh-lap:not(.final) .fh-lap-n b{--z:78}.fh.open .fh-lap:not(.final) .fh-lap-n i{--z:40;opacity:.9}
.fh.open .fh-lap:not(.final) .fh-lap-n .fh-l{color:color-mix(in srgb,var(--fh-mode,var(--fh-lead)) 65%,#fff);--z:21}
.fh.open .fh-max{text-shadow:none}
.fh.open .fh-lap-side{border-left:3$ solid var(--fh-text);padding:6$ 0 6$ 16$;margin-left:4$;filter:drop-shadow(0 2$ 1$ var(--fh-edge))}
.fh.open .fh-lap.final .fh-lap-side{margin-left:16$}
.fh.open .fh-time .fh-d{--z:32}
.fh.open .fh-prog{box-shadow:0 0 0 2$ var(--fh-edge);background:var(--fh-track)}
.fh.open .fh-shade.c{width:640$;height:420$}
.fh.open :is(.fh-coins,.fh-lap-side,.fh-lap:not(.final) .fh-lap-n) .fh-d:not(.fh-cgain){-webkit-text-stroke:calc(var(--fh-line) * 2) var(--fh-edge);paint-order:stroke fill;text-shadow:0 2$ 2$ var(--fh-soft),0 0 12$ rgba(20,10,0,.6);opacity:1}
.fh.open :is(.fh-name,.fh-of,.fh-lap:not(.final) .fh-lap-n) .fh-l{-webkit-text-stroke:3$ var(--fh-soft);paint-order:stroke fill}

/* speed */
.fh-speed{right:var(--safe);bottom:var(--safe);width:210$;display:flex;flex-direction:column;align-items:flex-end;transform-origin:100% 100%}
.fh-road{position:relative;width:100%;margin-top:10$;transform-origin:80% 100%;will-change:transform}
.fh-read{display:flex;align-items:flex-end;gap:10$;padding-right:4$}
.fh-kmh{font-family:var(--fh-nf);font-weight:var(--fh-nw);font-style:var(--fh-ns);letter-spacing:var(--fh-nt);font-size:calc(var(--p) * var(--n,72) * var(--fh-nz));transform:skewX(var(--fh-nk));line-height:.8;font-variant-numeric:tabular-nums;min-width:1.6em;text-align:right}
.fh-kmhl{--z:16;color:var(--fh-text);-webkit-text-stroke:3$ var(--fh-soft);paint-order:stroke fill;text-shadow:0 1$ 6$ var(--fh-edge)}
.fh-unit{display:flex;flex-direction:column;align-items:flex-start;gap:6$;min-width:62$}
.fh-unit .fh-l{--z:20}
.fh-state{padding:5$ 9$ 4$;visibility:hidden}
.fh-state span{--z:14}
.fh-speed[data-s] .fh-state{visibility:visible}
${['boost', 'info', 't1', 't2', 't3', 'paper'].map((k) => swatch(`.fh-speed[data-s=${k}] .fh-state`, k)).join('')}
.fh-speed.hot .fh-kmh{color:var(--f2,var(--fh-boost))}
.fh-meter{position:relative;display:flex;gap:6$;width:100%;height:20$;padding:0 4$}
.fh-seg{position:relative;flex:1;background:var(--fh-track);box-shadow:0 0 0 3$ var(--fh-edge);transform:skewX(var(--fh-segskew));clip-path:var(--fh-seg);border-radius:var(--fh-radius);overflow:hidden}
.fh-seg b{position:absolute;inset:0;background:var(--sc);transform-origin:0 50%;transform:scaleX(0)}
.fh-seg u{position:absolute;inset:0;background:#fff;opacity:0}
.fh-seg:nth-child(1){--sc:var(--fh-t1)}.fh-seg:nth-child(2){--sc:var(--fh-t2)}.fh-seg:nth-child(3){--sc:var(--fh-t3)}
.fh-meter[data-m=boost] .fh-seg{--sc:var(--f2,var(--fh-boost))}
.fh-meter[data-m=draft] .fh-seg{--sc:var(--fh-info)}
.fh-meter[data-m=charge] .fh-seg:not(.done) b{opacity:.6}
.fh-streaks{position:absolute;right:100%;bottom:0;width:70$;height:20$;scale:1 .65;transform-origin:0 100%}
.fh-streaks i{position:absolute;right:8$;height:5$;background:var(--f2,var(--fh-boost));opacity:0;transform-origin:100% 50%}

/* asphalt strip */
.fh.road .fh-road{align-self:stretch;padding:8$ 9$ 15$;margin-top:12$;position:relative;background:var(--fh-asphalt),var(--fh-base);border-top:3$ solid var(--fh-text);box-shadow:0 var(--fh-drop) 0 var(--fh-edge)}
.fh.road .fh-road::after{content:'';position:absolute;left:0;right:0;bottom:5$;height:2$;background:repeating-linear-gradient(90deg,color-mix(in srgb,var(--fh-text) 40%,transparent) 0 34$,transparent 34$ 60$)}
.fh.road .fh-meter{padding:0;height:16$;gap:5$}
.fh.road .fh-seg{box-shadow:none;background:color-mix(in srgb,var(--fh-text) 18%,transparent)}
.fh.road .fh-streaks{bottom:14$;right:calc(100% + 4$)}
.fh.road .fh-slot.has .fh-slot-in{background:linear-gradient(160deg,color-mix(in srgb,var(--ic,var(--fh-info)) 70%,#fff),color-mix(in srgb,var(--ic,var(--fh-info)) 35%,#000))}
.fh.road .fh-slot.has .fh-slot-in::before{border-width:0 0 8$;border-color:var(--fh-text)}
.fh.road .fh-slot.roll .fh-slot-in::before{border-width:5$}
.fh.road .fh-slot.empty .fh-slot-in{background:var(--fh-asphalt),var(--fh-base)}
.fh.road .fh-call-t{padding:8$ 18$ 6$ 16$}

/* high contrast */
.fh.hc .fh-b{outline:2px solid #fff;outline-offset:0}
.fh.hc :is(.fh-lap-n i,.fh-coins i){opacity:1}
.fh.hc .fh-slot.empty .fh-slot-bg{opacity:1}
.fh.hc .fh-slot .fh-slot-in::before{opacity:1;border-width:4$}
.fh.hc .fh-slot.has .fh-slot-in{background:#000}
.fh.hc .fh-road{background:#000}
.fh.hc .fh-meter[data-m=charge] .fh-seg:not(.done) b{opacity:.8}

/* ultrawide: keep clusters nearer the action */
@media (min-aspect-ratio:2/1){
.fh{--side:max(var(--safe),calc((100vw - 1900$) / 2))}
.fh-items,.fh-calls,.fh-lap{left:var(--side)}
.fh-pos,.fh-speed{right:var(--side)}
.fh-shade.a,.fh-shade.c{left:calc(var(--side) - 260$);background:radial-gradient(closest-side,var(--fh-shade),transparent)}
.fh-shade.b,.fh-shade.d{right:calc(var(--side) - 260$);background:radial-gradient(closest-side,var(--fh-shade),transparent)}
.fh-shade.a,.fh-shade.b{top:-150$}.fh-shade.c,.fh-shade.d{bottom:-150$}
.fh-shade{width:820$;height:520$}
}
/* portrait */
@media (max-aspect-ratio:4/5){
.fh{--safe:14px}
.fh-num{--z:140}.fh-suf{--z:50}
.fh-speed{width:230$}
.fh-kmh{--n:70}
.fh-calls{top:calc(var(--safe) + 256$)}
.fh-pos[data-m] .fh-tier{display:none!important}
.fh-call{flex-direction:column;align-items:flex-start}
.fh-call-s{padding:5$ 10$}
.fh-call-t .fh-d{--z:42}
.fh-l{font-size:calc(var(--p) * max(var(--z,15),19) * var(--fh-lz))}
.fh-lap-row{flex-direction:column;gap:10$}
.fh-lap.final .fh-lap-n{align-self:flex-start}
.fh.open .fh-lap-side,.fh.open .fh-lap.final .fh-lap-side{margin-left:0}
.fh-streaks{display:none}
.fh-main{width:124$}
.fh-name{max-width:220$}
.fh-on:not([data-ranked]) .fh-name{max-width:150$;white-space:normal}
.fh-pos{top:var(--safe)}
}
`);
