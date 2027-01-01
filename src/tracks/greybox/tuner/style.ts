export const CSS = `
.gb-tuner{position:fixed;top:8px;right:8px;z-index:10000;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 16px);display:flex;flex-direction:column;
 background:rgba(17,21,27,.93);color:#dfe6ee;font:12px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;border:1px solid #33404e;border-radius:8px;
 box-shadow:0 8px 30px rgba(0,0,0,.45);color-scheme:dark;text-align:left;pointer-events:auto;user-select:none;-webkit-user-select:none;box-sizing:border-box}
.gb-tuner *{box-sizing:border-box;font-family:inherit;margin:0}
.gb-tuner.gbt-closed{width:auto;right:auto;left:50%;transform:translateX(-50%);opacity:.85}
.gb-tuner [hidden],.gb-tuner.gbt-closed .gbt-body,.gb-tuner.gbt-closed .gbt-only-open{display:none!important}
.gb-tuner button,.gb-tuner select{background:#26303c;color:inherit;border:1px solid #3a4858;border-radius:4px;padding:2px 6px;font-size:11.5px;cursor:pointer;white-space:nowrap}
.gb-tuner button:hover{background:#33404f}
.gb-tuner button.on{background:#2b6cb0;border-color:#4a90d9;color:#fff}
.gb-tuner input[type=number],.gb-tuner input[type=search],.gb-tuner input[type=text],.gb-tuner textarea{background:#0e1216;color:inherit;border:1px solid #33404e;border-radius:4px;padding:2px 5px;font-size:11.5px;user-select:text;-webkit-user-select:text}
.gb-tuner input[type=number]{width:74px;-moz-appearance:textfield;appearance:textfield;text-align:right;font-variant-numeric:tabular-nums}
.gb-tuner input[type=number]::-webkit-inner-spin-button{display:none}
.gb-tuner .gbt-head{display:flex;align-items:center;gap:6px;padding:6px 8px}
.gb-tuner .gbt-title{background:none;border:0;font-weight:650;font-size:13px;padding:2px}
.gb-tuner .gbt-sp{flex:1}
.gb-tuner .gbt-count{color:#ffb454;font-size:11px}
.gb-tuner .gbt-body{display:flex;flex-direction:column;min-height:0;overflow:hidden auto}
.gb-tuner .gbt-sec{flex:none;padding:6px 8px;border-top:1px solid #2a343f;display:flex;flex-direction:column;gap:5px}
.gb-tuner .gbt-bar{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
.gb-tuner .gbt-bar input[type=search]{flex:1;min-width:100px}
.gb-tuner .gbt-tel{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.gb-tuner .gbt-cell{background:#1c232c;border-radius:4px;padding:3px 6px}
.gb-tuner .gbt-cell small{display:block;color:#8d9bab;font-size:10px;text-transform:uppercase;letter-spacing:.04em}
.gb-tuner .gbt-cell b{font-size:15px;font-variant-numeric:tabular-nums}
.gb-tuner .gbt-cell i{font-style:normal;color:#8d9bab;margin-left:3px;font-size:10.5px}
.gb-tuner .gbt-meter{display:grid;grid-template-columns:46px 1fr 52px;gap:6px;align-items:center;font-variant-numeric:tabular-nums}
.gb-tuner .gbt-meter span:last-child{text-align:right}
.gb-tuner .gbt-track{position:relative;height:9px;background:#1f2832;border-radius:3px;overflow:hidden}
.gb-tuner .gbt-fill{position:absolute;inset:0 auto 0 0;width:0;background:#7d8a99}
.gb-tuner .gbt-fill.t1{background:#ffc233}.gb-tuner .gbt-fill.t2{background:#ff3d7f}.gb-tuner .gbt-fill.t3{background:#19e3c1}.gb-tuner .gbt-fill.boost{background:#3ecf8e}
.gb-tuner .gbt-mark{position:absolute;top:0;bottom:0;width:2px;margin-left:-2px;background:#e8eef5;opacity:.7}
.gb-tuner .gbt-status{color:#aab6c3;min-height:16px}
.gb-tuner .gbt-events{list-style:none;padding:0;height:48px;overflow:hidden;font:11px/16px ui-monospace,Menlo,monospace;color:#93c5a8}
.gb-tuner .gbt-events li:nth-child(n+2){opacity:.6}
.gb-tuner .gbt-runs{color:#ffd27a;white-space:pre-line}
.gb-tuner .gbt-runs:empty,.gb-tuner .gbt-msg:empty{display:none}
.gb-tuner canvas{width:100%;height:34px;display:block;background:#141a20;border-radius:4px}
.gb-tuner textarea{width:100%;height:130px;font:11px ui-monospace,Menlo,monospace;resize:vertical}
.gb-tuner .gbt-list{overflow-y:auto;min-height:120px;flex:1 1 auto;border-top:1px solid #2a343f;overscroll-behavior:contain;padding-bottom:6px}
.gb-tuner .gbt-grp>summary{cursor:pointer;padding:5px 8px;font-weight:600;background:#1c232c;position:sticky;top:0;z-index:1;display:flex;gap:6px;align-items:center;list-style:none;border-bottom:1px solid #11151b}
.gb-tuner summary::-webkit-details-marker{display:none}
.gb-tuner .gbt-grp>summary::before{content:'▸';color:#8d9bab}
.gb-tuner .gbt-grp[open]>summary::before{content:'▾'}
.gb-tuner .gbt-sub{padding:6px 8px 2px;color:#8fb8e0;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.gb-tuner .gbt-row{display:grid;grid-template-columns:1fr auto 74px 18px;gap:1px 5px;align-items:center;padding:3px 8px 3px 10px;border-bottom:1px solid #1b2129;box-shadow:inset 3px 0 transparent}
.gb-tuner .gbt-row.mod{box-shadow:inset 3px 0 #ffb454;background:rgba(255,180,84,.05)}
.gb-tuner .gbt-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gb-tuner .gbt-row.mod .gbt-name{color:#ffcf8a}
.gb-tuner .gbt-unit{color:#7f8c9a;font-size:10.5px}
.gb-tuner .gbt-row input[type=range]{grid-column:1/4;width:100%;height:14px;accent-color:#4a90d9}
.gb-tuner .gbt-row.mod input[type=range]{accent-color:#ffb454}
.gb-tuner .gbt-row input[type=text]{width:74px}
.gb-tuner .gbt-help{grid-column:1/-1;color:#8492a1;font-size:10.5px}
.gb-tuner .gbt-ab{color:#7fc4ff;font-size:10.5px;margin-left:6px}
.gb-tuner .gbt-reset{padding:0;width:18px;height:18px;line-height:16px;border-color:transparent;background:none;visibility:hidden}
.gb-tuner .gbt-row.mod .gbt-reset,.gb-tuner .gbt-grp.mod>summary .gbt-reset{visibility:visible}
.gb-tuner .gbt-msg.err{color:#ff8a80}.gb-tuner .gbt-msg{color:#93c5a8}
`;
