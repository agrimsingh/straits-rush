export { GAME_TITLE } from '../../../core/brand';

export const PALETTE = {
  ink: '#0C1B21',
  deep: '#12343D',
  channel: '#0FA3A0',
  beacon: '#FFB21E',
  coral: '#FF6A4D',
  sail: '#F3EDE1',
  mist: '#9FB3B5',
  canopy: '#3F8F5A',
};

export const CLASS_NAMES: Record<string, string> = { relaxed: 'Breeze', casual: 'Brisk', standard: 'Rush', expert: 'Squall' };

export const TIER_NAMES = ['Spark', 'Flare', 'Surge'];

const DISPLAY = `"Anybody","Avenir Next","Helvetica Neue",Arial,sans-serif`;
const UI = `"Figtree","Avenir Next","Segoe UI",system-ui,sans-serif`;
const MONO = `"Martian Mono",ui-monospace,"SF Mono",Menlo,monospace`;

export const HUD_CSS = `
.gbs-root{position:absolute;inset:0;overflow:hidden;background:${PALETTE.ink};user-select:none;-webkit-user-select:none;contain:strict}
.gbs-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none}
.gbs-hud{position:absolute;inset:0;pointer-events:none;font-family:${UI};font-weight:500;color:${PALETTE.sail};font-size:clamp(10px,1.55vmin,16px);font-variant-numeric:tabular-nums;line-height:1.25}
.gbs-hud *{box-sizing:border-box}
.gbs-hud [hidden]{display:none!important}
.gbs-panel{background:rgba(12,27,33,.76);padding:.6em 1em;clip-path:polygon(0 0,calc(100% - .9em) 0,100% .9em,100% 100%,0 100%)}
.gbs-tl{position:absolute;left:1.4em;top:1.4em;display:flex;gap:.5em;align-items:stretch}
.gbs-pos{display:flex;align-items:center}
.gbs-pos div{display:flex;align-items:baseline;gap:.3em}
.gbs-pos b{font-family:${DISPLAY};font-size:3.2em;font-weight:800;font-style:italic;color:${PALETTE.beacon};line-height:1.1}
.gbs-pos span{color:${PALETTE.mist};font-size:1.3em}
.gbs-grid{display:grid;grid-template-columns:auto 5.6em;gap:.25em 1em;align-content:center}
.gbs-grid span{color:${PALETTE.mist}}
.gbs-grid b{text-align:right;font-weight:500;font-family:${MONO};font-size:.95em}
.gbs-hud canvas.gbs-map{position:absolute;position:absolute;right:1.4em;top:1.4em;width:11em;height:11em;background:rgba(12,27,33,.45);clip-path:polygon(0 0,calc(100% - .9em) 0,100% .9em,100% 100%,0 100%)}
.gbs-br{position:absolute;right:1.4em;bottom:1.4em;width:12.5em}
.gbs-row{display:flex;align-items:baseline;justify-content:space-between;gap:.6em}
.gbs-speed{font-family:${DISPLAY};font-size:2.4em;font-weight:800;font-style:italic;line-height:1.05}
.gbs-unit{color:${PALETTE.mist};margin-left:.35em;font-size:.85em}
.gbs-coins{display:flex;align-items:center;gap:.45em;font-weight:600;margin-top:.3em}
.gbs-coins i{width:.95em;height:.95em;border-radius:50%;background:${PALETTE.channel};box-shadow:inset 0 0 0 .13em #C9A04A,inset .3em .1em 0 .12em ${PALETTE.sail}}
.gbs-coins em{font-style:normal;color:${PALETTE.mist};font-weight:500}
.gbs-tier{margin-left:auto;font-weight:700;font-style:italic}
.gbs-charge{display:flex;gap:.3em;margin-top:.45em;transform:skewX(-12deg)}
.gbs-charge>div{flex:1;height:.5em;background:${PALETTE.deep};overflow:hidden}
.gbs-charge i{display:block;height:100%;width:100%;transform-origin:left;transform:scaleX(0)}
.gbs-hints{position:absolute;left:1.4em;bottom:1.4em;display:grid;grid-template-columns:auto auto;gap:.35em .7em;align-items:center;font-size:.95em}
.gbs-key{justify-self:start;padding:.08em .55em;background:${PALETTE.deep};border-bottom:2px solid ${PALETTE.channel};font-weight:700;white-space:nowrap;font-size:.92em}
.gbs-top{position:absolute;left:0;right:0;top:15%;display:flex;flex-direction:column;align-items:center;gap:.8em;text-align:center}
.gbs-count{font-family:${DISPLAY};font-size:6.5em;font-weight:800;font-style:italic;line-height:1;text-shadow:0 .05em .25em rgba(12,27,33,.6)}
.gbs-count.gbs-go{color:${PALETTE.beacon}}
.gbs-sub{font-size:1.15em;font-weight:600;padding:.45em 1.1em;background:rgba(12,27,33,.76);transform:skewX(-10deg)}
.gbs-sub.gbs-now{background:${PALETTE.beacon};color:${PALETTE.ink}}
.gbs-sub.gbs-bad{background:${PALETTE.coral};color:${PALETTE.ink}}
.gbs-callout{font-family:${DISPLAY};font-size:2em;font-weight:800;font-style:italic;text-shadow:0 .06em .35em rgba(12,27,33,.8),0 0 .1em rgba(12,27,33,.6)}
.gbs-wrong{position:absolute;left:50%;top:36%;transform:translateX(-50%) skewX(-10deg);background:${PALETTE.coral};color:${PALETTE.ink};padding:.4em 1.2em;font-size:1.5em;font-weight:800}
.gbs-debug{position:absolute;right:1.4em;top:13.2em;font:12px/1.4 ${MONO};white-space:pre;padding:.5em .8em}
.gbs-screen{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 9%;background:linear-gradient(90deg,rgba(12,27,33,.75),rgba(12,27,33,0) 62%)}
.gbs-title{margin:0 0 0 .15em;display:inline-flex;flex-direction:column;width:max-content;transform:skewX(-11deg) scaleX(1.15);transform-origin:left;font-family:${DISPLAY};font-weight:800;line-height:.92;text-transform:uppercase}
.gbs-title span:first-child{font-size:3.42em}
.gbs-title span:last-child{font-size:5.4em;color:${PALETTE.beacon}}
.gbs-tag{color:${PALETTE.sail};font-size:1.35em;margin:1.6em 0 2em}
.gbs-btn{font:inherit;font-weight:600;font-size:1.15em;color:${PALETTE.sail};background:${PALETTE.deep};border:none;border-radius:0;padding:.75em 1.1em;cursor:pointer;pointer-events:auto;display:flex;justify-content:space-between;gap:2em;outline:none}
.gbs-btn.gbs-sel{background:${PALETTE.beacon};color:${PALETTE.ink}}
.gbs-start{display:block;font-size:1.7em;font-weight:800;background:${PALETTE.beacon};color:${PALETTE.ink};padding:.7em 1.7em;transform:skewX(-10deg)}
.gbs-start span{display:block;transform:skewX(10deg)}
.gbs-start:hover{background:#FFC451}
.gbs-note{margin-top:1.4em;color:${PALETTE.sail};opacity:.85}
.gbs-veil{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(12,27,33,.5);pointer-events:auto}
.gbs-menu{display:flex;flex-direction:column;gap:.6em;width:22em;padding:1.5em;background:rgba(12,27,33,.94)}
.gbs-menu h2{margin:0 0 .5em;font-family:${DISPLAY};font-style:italic;font-weight:800;font-size:1.8em}
.gbs-classes{display:flex;flex-direction:column;gap:.5em;margin-bottom:1.6em}
.gbs-tag:has(+ .gbs-classes:not([hidden])){margin-bottom:1em}
.gbs-classes>span{color:${PALETTE.mist};font-weight:600}
.gbs-classes>div{display:flex;gap:.3em}
.gbs-classes .gbs-btn{background:rgba(18,52,61,.9);padding:.5em .9em;font-size:1.05em}
.gbs-classes .gbs-btn.gbs-sel{background:${PALETTE.sail};color:${PALETTE.ink};box-shadow:inset 0 -.25em 0 ${PALETTE.channel}}
.gbs-corner{position:absolute;right:1.4em;bottom:1.4em;display:flex;flex-direction:column;gap:.4em;align-items:flex-end}
body:has([data-audio-toggle]) .gbs-corner{bottom:58px}
.gbs-corner .gbs-br{position:static}
.gbs-status{display:flex;flex-direction:column;align-items:flex-end;gap:.35em;font-size:.95em}
.gbs-pill{background:rgba(12,27,33,.8);padding:.25em .7em;font-weight:700;border-left:.3em solid ${PALETTE.mist};color:${PALETTE.sail}}
.gbs-pill.gbs-on{border-left-color:${PALETTE.channel}}
.gbs-pill.gbs-live{background:${PALETTE.channel};border-left-color:${PALETTE.sail};color:${PALETTE.ink}}
.gbs-tip{position:absolute;left:50%;top:1.2em;width:30em;margin-left:-15em;pointer-events:none}
.gbs-tip b{display:block;color:${PALETTE.beacon};font-family:${DISPLAY};font-style:italic;font-weight:800;font-size:1.25em;margin-bottom:.15em}
.gbs-tip .gbs-key{display:inline-block;margin:0 .1em}
.gbs-draft{position:relative;height:.35em;margin-top:.35em;background:${PALETTE.deep}}
.gbs-draft i{display:block;height:100%;background:${PALETTE.sail};transform-origin:left}
.gbs-gauge{position:relative;width:18em;height:1em;background:rgba(12,27,33,.85);outline:1px solid rgba(243,237,225,.35)}
.gbs-gauge>div{position:absolute;top:0;bottom:0}
.gbs-gauge-ok{background:rgba(15,163,160,.45)}
.gbs-gauge-best{background:${PALETTE.beacon}}
.gbs-gauge-best{opacity:.6}
.gbs-gauge-bad{background:repeating-linear-gradient(135deg,${PALETTE.coral} 0 .3em,rgba(255,106,77,.3) .3em .6em)}
.gbs-gauge-fill{left:0;width:0;top:.3em!important;bottom:.3em!important;background:${PALETTE.sail}}
.gbs-gauge-mark{width:.25em;margin-left:-.12em;top:-.25em!important;bottom:-.25em!important;background:${PALETTE.sail};outline:2px solid ${PALETTE.ink}}
.gbs-hud[data-screen=finish] :is(.gbs-tip,.gbs-top,.gbs-hints,.gbs-wrong){visibility:hidden}
.gbs-finish{width:26em}
.gbs-finish p{margin:0 0 .6em;color:${PALETTE.mist};font-size:1.1em}
.gbs-times{display:grid;grid-template-columns:1fr auto;gap:.4em 1em;margin-bottom:1em;font-size:1.15em}
.gbs-times b{font-family:${MONO};font-weight:500}
.gbs-times .gbs-total{font-size:1.3em;font-weight:800;color:${PALETTE.beacon};border-top:1px solid ${PALETTE.deep};padding-top:.4em}
`;
