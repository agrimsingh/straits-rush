import { defaultTuning, tuning } from '../../../sim/kart/tuning';
import type { GreyboxStage } from '../stage/types';
import { matches, snap, TunerModel, type Control, type KeyValueStore, type Scalar, type Slot } from './model';
import { describeEvent, readTelemetry, RunController, type Run, type RunKind } from './runs';
import { CSS } from './style';

export interface TunerOptions {
  open?: boolean;
}

export interface Tuner {
  toggle(): void;
  setOpen(open: boolean): void;
  readonly isOpen: boolean;
  dispose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', parent?: Node): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function button(parent: Node, text: string, fn: () => void, title = ''): HTMLButtonElement {
  const b = el('button', '', text, parent);
  b.type = 'button';
  if (title) b.title = title;
  // Keep keyboard focus on the game when clicking with the mouse.
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.blur();
    fn();
  });
  return b;
}

const setText = (e: HTMLElement, s: string) => {
  if (e.textContent !== s) e.textContent = s;
};

function browserStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const isTextField = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'range' && t.type !== 'checkbox');

interface Row {
  c: Control;
  root: HTMLElement;
  field: HTMLInputElement;
  range?: HTMLInputElement;
  ab: HTMLElement;
}
interface Group {
  name: string;
  root: HTMLDetailsElement;
  count: HTMLElement;
  rows: Row[] | null;
  subs: { el: HTMLElement; rows: Row[] }[];
  wasOpen: boolean;
}

/** Mount the handling tuner. Saved edits are applied to the live tuning on mount. */
export function mountTuner(host: HTMLElement, stage?: GreyboxStage, opts: TunerOptions = {}): Tuner {
  const model = new TunerModel(tuning, defaultTuning(), browserStore());
  const restored = model.load();
  const cleanup: (() => void)[] = [];
  let open = false;
  let disposed = false;

  const style = el('style', '', CSS, document.head);
  const root = el('div', 'gb-tuner gbt-closed');
  root.setAttribute('data-tuner', '');
  // Scrolling the panel must not zoom or steer the game behind it.
  root.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

  const head = el('div', 'gbt-head', '', root);
  const title = button(head, '▸ Tuner', () => api.toggle(), 'Show or hide the handling tuner');
  title.className = 'gbt-title';
  const total = el('span', 'gbt-count', '', head);
  el('span', 'gbt-sp gbt-only-open', '', head);
  const abButtons: Record<Slot, HTMLButtonElement> = {
    A: button(head, 'A', () => model.select('A'), 'Switch to snapshot A'),
    B: button(head, 'B', () => model.select('B'), 'Switch to snapshot B'),
  };
  const copyAb = button(head, '', () => {
    model.copyToOther();
    say(`Copied ${model.active} to ${model.other}`);
  }, 'Overwrite the other snapshot with the current values');
  for (const b of [abButtons.A, abButtons.B, copyAb]) b.classList.add('gbt-only-open');

  const body = el('div', 'gbt-body', '', root);

  // ------------------------------------------------ telemetry and quick actions
  let runs: RunController | null = null;
  let tick: ((now: number) => void) | null = null;
  if (stage) {
    const sec = el('div', 'gbt-sec', '', body);
    const cells = el('div', 'gbt-tel', '', sec);
    const cell = (label: string, unit: string) => {
      const c = el('div', 'gbt-cell', '', cells);
      el('small', '', label, c);
      const v = el('b', '', '0', c);
      el('i', '', unit, c);
      return v;
    };
    const speed = cell('Speed', 'm/s');
    const yaw = cell('Yaw (+L)', '°/s');
    const radius = cell('Radius', 'm');
    const spark = el('canvas', '', '', sec);
    spark.width = 360;
    spark.height = 34;
    spark.style.height = '34px'; // page styles may stretch every canvas
    spark.title = 'Speed over the last seconds';
    const meter = (label: string) => {
      const m = el('div', 'gbt-meter', '', sec);
      el('span', '', label, m);
      const track = el('div', 'gbt-track', '', m);
      const fill = el('div', 'gbt-fill', '', track);
      return { track, fill, text: el('span', '', '', m) };
    };
    const charge = meter('Charge');
    const boost = meter('Boost');
    boost.fill.classList.add('boost');
    const marks: HTMLElement[] = [];
    const status = el('div', 'gbt-status', '', sec);
    const events = el('ul', 'gbt-events', '', sec);
    cleanup.push(stage.onEvent((e) => {
      if (e.kart !== stage.view.id || e.type === 'surface') return;
      events.prepend(el('li', '', describeEvent(e)));
      while (events.childElementCount > 3) events.lastElementChild?.remove();
    }));

    const actions = el('div', 'gbt-bar', '', sec);
    const report = el('div', 'gbt-runs', '', sec);
    const last: string[] = [];
    let runSlot: Slot = 'A';
    let curKind: RunKind | null = null;
    const runButtons = new Map<RunKind, HTMLButtonElement>();
    const showRuns = () => {
      const cur = ctl.current;
      setText(report, [...(cur ? [`${runSlot} ${cur.label}: ${cur.result}`] : []), ...last].join('\n'));
      for (const b of runButtons.values()) b.classList.remove('on');
      if (cur && curKind) runButtons.get(curKind)?.classList.add('on');
    };
    const ctl: RunController = new RunController(stage, (r: Run) => {
      last.unshift(`${runSlot} ${r.label}: ${r.result}`);
      last.length = Math.min(last.length, 2);
      showRuns();
    });
    runs = ctl;
    for (const [kind, label, tip] of [
      ['accel', 'Accel', 'Full throttle from rest on the straightest stretch'],
      ['drift', 'Drift', 'Hold a steady drift through the bend that fits it best'],
      ['autopilot', 'Autopilot', 'Let a bot drive while you tune'],
    ] as const) {
      runButtons.set(kind, button(actions, label, () => {
        if (ctl.current && curKind === kind) ctl.stop();
        else {
          runSlot = model.active;
          curKind = kind;
          ctl.start(kind);
        }
        showRuns();
      }, tip));
    }
    button(actions, 'Respawn', () => {
      ctl.stop();
      const { pos } = stage.view;
      stage.teleport(stage.session.world.respawn(pos.x, pos.y, pos.z), 0);
      showRuns();
    }, 'Put the kart back on the road here');
    button(actions, 'Restart', () => {
      ctl.stop();
      events.replaceChildren();
      stage.restart();
      showRuns();
    });
    const features = stage.track?.layout?.features ?? [];
    if (features.length) {
      const pick = el('select', '', '', actions);
      pick.title = 'Teleport to a track feature';
      pick.style.width = '70px';
      pick.style.flex = '1';
      el('option', '', 'Go to…', pick).value = '';
      features.forEach((f, i) => (el('option', '', f.label || f.id, pick).value = String(i)));
      pick.addEventListener('change', () => {
        const f = features[Number(pick.value)];
        if (pick.value !== '' && f) {
          ctl.stop();
          stage.teleport(f.approach, 0);
          showRuns();
        }
        pick.value = '';
        pick.blur();
      });
    }

    const hist: number[] = [];
    let lastText = 0;
    let lastHist = 0;
    tick = (now) => {
      const k = stage.view;
      const t = stage.session.t ?? tuning;
      const d = readTelemetry(k, t);
      charge.fill.style.width = `${d.chargeFrac * 100}%`;
      charge.fill.className = `gbt-fill t${d.tier}`;
      boost.fill.style.width = `${d.boostFrac * 100}%`;
      while (marks.length < d.marks.length) marks.push(el('div', 'gbt-mark', '', charge.track));
      if (marks.length > d.marks.length) marks.splice(d.marks.length).forEach((m) => m.remove());
      d.marks.forEach((m, i) => (marks[i].style.left = `${m * 100}%`));
      if (now - lastHist > 50) {
        lastHist = now;
        hist.push(d.speed);
        if (hist.length > 120) hist.shift();
        const g = spark.getContext('2d');
        if (g) {
          const top = t.speed.topSpeed * (k.speedScale || 1);
          const y = (v: number) => 32 - (Math.max(0, v) / (top * 1.4)) * 30;
          g.clearRect(0, 0, 360, 34);
          g.fillStyle = '#33404e';
          g.fillRect(0, y(top), 360, 1);
          g.strokeStyle = '#4aa8ff';
          g.lineWidth = 1.5;
          g.beginPath();
          hist.forEach((v, i) => g.lineTo(360 - (hist.length - 1 - i) * 3, y(v)));
          g.stroke();
        }
      }
      if (now - lastText < 80) return;
      lastText = now;
      setText(speed, d.speed.toFixed(1));
      setText(yaw, String(Math.round(d.yawDeg)));
      setText(radius, d.radius < 1000 ? d.radius.toFixed(0) : '—');
      setText(charge.text, d.charge > 0 ? `${d.tier ? `T${d.tier} ` : ''}${d.charge.toFixed(2)}` : '—');
      setText(boost.text, d.boost > 0 ? `${d.boost.toFixed(2)}s` : '—');
      setText(status, `${d.mode} · ${d.kmh.toFixed(0)} km/h${d.boost > 0 ? ` · ${k.boostSource} ×${k.boostMult.toFixed(2)}` : ''}`);
      if (ctl.current) showRuns();
    };
  }

  // ------------------------------------------------ toolbar
  const tools = el('div', 'gbt-sec', '', body);
  const bar1 = el('div', 'gbt-bar', '', tools);
  const search = el('input', '', '', bar1);
  search.type = 'search';
  search.placeholder = 'Search keys…';
  let onlyChanged = false;
  const changedBtn = button(bar1, 'Changed', () => {
    onlyChanged = !onlyChanged;
    changedBtn.classList.toggle('on', onlyChanged);
    applyFilter(true);
  }, 'Show only keys that differ from the defaults or from the other snapshot');

  const bar2 = el('div', 'gbt-bar', '', tools);
  const io = el('div');
  io.hidden = true;
  const area = el('textarea', '', '', io);
  area.spellcheck = false;
  area.placeholder = 'Paste tuning JSON here (a partial object works too)';
  const ioBar = el('div', 'gbt-bar', '', io);
  ioBar.style.marginTop = '4px';
  const msg = el('div', 'gbt-msg');
  let msgTimer = 0;
  const say = (s: string, err = false) => {
    msg.textContent = s;
    msg.classList.toggle('err', err);
    clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (msg.textContent = ''), err ? 8000 : 4000);
  };
  cleanup.push(() => clearTimeout(msgTimer));

  const showIo = (show: boolean) => {
    io.hidden = !show;
    ioBtn.classList.toggle('on', show);
  };
  const copy = async () => {
    const text = model.exportJson();
    try {
      await navigator.clipboard.writeText(text);
      say('Copied tuning JSON');
    } catch {
      area.value = text;
      showIo(true);
      area.select();
      say('Clipboard blocked: copy the selected JSON', true);
    }
  };
  button(bar2, 'Copy', () => void copy(), 'Copy the full tuning JSON');
  button(bar2, 'Export', () => {
    const url = URL.createObjectURL(new Blob([model.exportJson()], { type: 'application/json' }));
    const a = el('a', '', '', root);
    a.href = url;
    a.download = 'tuning.json';
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Exported tuning.json');
  }, 'Download tuning.json');
  const ioBtn = button(bar2, 'Import', () => {
    showIo(Boolean(io.hidden));
    if (!io.hidden) {
      area.value = '';
      area.focus();
    }
  }, 'Paste or load tuning JSON');
  el('span', 'gbt-sp', '', bar2);
  let armed = 0;
  const resetBtn = button(bar2, 'Reset all', () => {
    if (!model.modifiedCount()) return say('Nothing to reset');
    if (!armed) {
      resetBtn.textContent = 'Confirm reset';
      armed = window.setTimeout(disarm, 3000);
      return;
    }
    disarm();
    model.resetAll();
    say(`Snapshot ${model.active} reset to defaults`);
  }, 'Reset every key in this snapshot');
  const disarm = () => {
    clearTimeout(armed);
    armed = 0;
    resetBtn.textContent = 'Reset all';
  };
  cleanup.push(disarm);

  const doImport = (text: string, replace: boolean) => {
    const r = model.importJson(text, replace);
    if (r.error) return say(`Import failed: ${r.error}`, true);
    const skipped = r.unknown.length + r.invalid.length;
    say(`Imported ${r.applied} change${r.applied === 1 ? '' : 's'}${skipped ? `, skipped ${skipped}: ${[...r.invalid, ...r.unknown].slice(0, 3).join(', ')}` : ''}`, r.invalid.length > 0);
    area.blur();
    showIo(false);
  };
  button(ioBar, 'Apply', () => doImport(area.value, false), 'Merge the pasted keys into the current values');
  button(ioBar, 'Replace', () => doImport(area.value, true), 'Apply and reset every key that is not in the text');
  button(ioBar, 'Show current', () => {
    area.value = model.exportJson();
    area.select();
  });
  const file = el('input', '', '', ioBar);
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) doImport(await f.text(), false);
    file.value = '';
  });
  button(ioBar, 'File…', () => file.click());
  tools.append(io, msg);

  // ------------------------------------------------ controls
  const list = el('div', 'gbt-list', '', body);
  const rows = new Map<string, Row>();
  const groups = new Map<string, Group>();
  for (const c of model.controls) {
    if (groups.has(c.section)) continue;
    const d = el('details', 'gbt-grp', '', list);
    const sum = el('summary', '', '', d);
    sum.addEventListener('mousedown', (e) => e.preventDefault());
    el('span', '', c.section, sum);
    const count = el('span', 'gbt-count', '', sum);
    el('span', 'gbt-sp', '', sum);
    const rb = button(sum, '↺', () => model.resetAll(c.section), `Reset ${c.section}`);
    rb.className = 'gbt-reset';
    rb.addEventListener('click', (e) => e.preventDefault());
    const g: Group = { name: c.section, root: d, count, rows: null, subs: [], wasOpen: false };
    d.addEventListener('toggle', () => d.open && fill(g));
    groups.set(c.section, g);
  }

  const makeRow = (c: Control, parent: Node): Row => {
    const r = el('div', 'gbt-row', '', parent);
    r.dataset.key = c.id;
    r.title = `${c.id} (default ${c.def})`;
    const name = el('span', 'gbt-name', c.label, r);
    const ab = el('span', 'gbt-ab', '', name);
    el('span', 'gbt-unit', c.unit, r);
    const field = el('input', '', '', r);
    field.setAttribute('aria-label', c.id);
    button(r, '↺', () => model.reset(c.id), `Reset to ${c.def}`).className = 'gbt-reset';
    const row: Row = { c, root: r, field, ab };
    if (c.kind === 'boolean' || c.kind === 'flag') {
      field.type = 'checkbox';
      field.style.justifySelf = 'end';
      field.addEventListener('change', () => {
        model.set(c.id, c.kind === 'flag' ? Number(field.checked) : field.checked);
        field.blur();
      });
    } else if (c.kind === 'string') {
      field.type = 'text';
      field.addEventListener('change', () => model.set(c.id, field.value));
    } else {
      field.type = 'number';
      field.step = 'any';
      const range = el('input', '', '', r);
      range.type = 'range';
      range.min = String(c.min);
      range.max = String(c.max);
      range.step = 'any';
      range.tabIndex = -1;
      range.setAttribute('aria-label', `${c.id} slider`);
      range.addEventListener('input', () => {
        const v = snap(Math.round(Number(range.value) / c.step) * c.step, c);
        model.set(c.id, Math.min(Number(range.max), Math.max(Number(range.min), v)));
      });
      row.range = range;
      field.addEventListener('change', () => {
        const v = field.value.trim() === '' ? NaN : Number(field.value);
        if (!model.set(c.id, v)) refreshRow(row);
      });
      field.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const v = snap(Number(model.get(c.id)) + (e.key === 'ArrowUp' ? 1 : -1) * c.step * (e.shiftKey ? 10 : 1), c);
        model.set(c.id, v);
        field.value = String(v);
      });
    }
    if (c.help && (typeof c.path[c.path.length - 1] !== 'number' || c.path[c.path.length - 1] === 0)) el('div', 'gbt-help', c.help, r);
    rows.set(c.id, row);
    refreshRow(row);
    return row;
  };

  const fill = (g: Group) => {
    if (g.rows) return;
    g.rows = [];
    const frag = document.createDocumentFragment();
    for (const c of model.controls) {
      if (c.section !== g.name) continue;
      let sub = g.subs[g.subs.length - 1];
      if (!sub || sub.el.textContent !== c.group) {
        sub = { el: el('div', 'gbt-sub', c.group, frag), rows: [] };
        sub.el.hidden = !c.group;
        g.subs.push(sub);
      }
      const row = makeRow(c, frag);
      sub.rows.push(row);
      g.rows.push(row);
    }
    g.root.appendChild(frag);
  };

  function refreshRow(row: Row): void {
    const { c, field, range } = row;
    const v = model.get(c.id);
    row.root.classList.toggle('mod', v !== c.def);
    const o = model.otherValue(c.id);
    setText(row.ab, o !== v ? `${model.other}: ${o}` : '');
    if (field.type === 'checkbox') field.checked = !!v;
    else field.value = String(v);
    if (range && typeof v === 'number') {
      if (v > Number(range.max)) range.max = String(v);
      if (v < Number(range.min)) range.min = String(v);
      range.value = String(v);
    }
  }

  const refreshHeader = () => {
    const counts = new Map<string, number>();
    let n = 0;
    for (const c of model.controls) {
      if (model.get(c.id) === c.def) continue;
      n++;
      counts.set(c.section, (counts.get(c.section) ?? 0) + 1);
    }
    for (const g of groups.values()) {
      const k = counts.get(g.name) ?? 0;
      setText(g.count, k ? String(k) : '');
      g.root.classList.toggle('mod', k > 0);
    }
    setText(total, n ? `${n} edited` : '');
    abButtons.A.classList.toggle('on', model.active === 'A');
    abButtons.B.classList.toggle('on', model.active === 'B');
    setText(copyAb, `${model.active}→${model.other}`);
    const diff = model.diffCount();
    abButtons[model.other].title = `Switch to snapshot ${model.other} (${diff} different)`;
    abButtons[model.active].title = `Editing snapshot ${model.active}`;
  };

  let filtering = false;
  const visible = (c: Control) => {
    if (!matches(c, search.value)) return false;
    if (!onlyChanged) return true;
    const v: Scalar = model.get(c.id);
    return v !== c.def || v !== model.otherValue(c.id);
  };
  const applyFilter = (force = false) => {
    const on = onlyChanged || search.value.trim() !== '';
    if (!on && !filtering && !force) return;
    for (const g of groups.values()) {
      if (on && !filtering) g.wasOpen = g.root.open;
      if (on) {
        fill(g);
        let any = false;
        for (const s of g.subs) {
          let some = false;
          for (const r of s.rows) {
            r.root.hidden = !visible(r.c);
            some ||= !r.root.hidden;
          }
          s.el.hidden = !some || !s.el.textContent;
          any ||= some;
        }
        g.root.hidden = !any;
        g.root.open = any;
      } else {
        for (const s of g.subs) {
          s.el.hidden = !s.el.textContent;
          for (const r of s.rows) r.root.hidden = false;
        }
        g.root.hidden = false;
        if (filtering) g.root.open = g.wasOpen;
      }
    }
    filtering = on;
  };
  search.addEventListener('input', () => applyFilter());

  let shownSlot = model.active;
  cleanup.push(model.onChange((ids) => {
    const all = ids.length === 0 || shownSlot !== model.active;
    shownSlot = model.active;
    for (const r of all ? rows.values() : ids.map((id) => rows.get(id))) if (r) refreshRow(r);
    refreshHeader();
  }));

  // ------------------------------------------------ focus hygiene
  root.addEventListener('keydown', (e) => {
    const t = e.target;
    if (isTextField(t)) {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        const id = t.closest<HTMLElement>('.gbt-row')?.dataset.key;
        if (id) t.value = String(model.get(id));
        if (t === search && search.value) {
          search.value = '';
          applyFilter();
        }
        t.blur();
      } else if (e.key === 'Enter' && (t !== area || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (t === area) doImport(area.value, false);
        else {
          t.dispatchEvent(new Event('change'));
          t.blur();
        }
      }
    } else if (e.key !== 'Tab' && t instanceof HTMLElement && !(t instanceof HTMLSelectElement)) {
      // Driving keys always go to the game.
      t.blur();
    }
  });
  const releaseSlider = () => {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement && a.type === 'range' && root.contains(a)) a.blur();
  };
  for (const t of ['pointerup', 'pointercancel']) {
    window.addEventListener(t, releaseSlider, true);
    cleanup.push(() => window.removeEventListener(t, releaseSlider, true));
  }

  // ------------------------------------------------ lifecycle
  let raf = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // Another owner may dispose the stage first.
    try {
      tick?.(now);
    } catch (e) {
      console.warn('Tuner telemetry stopped', e);
      cancelAnimationFrame(raf);
    }
  };
  const api: Tuner = {
    toggle: () => api.setOpen(!open),
    setOpen(b: boolean) {
      if (disposed || b === open) return;
      open = b;
      root.classList.toggle('gbt-closed', !b);
      title.textContent = `${b ? '▾' : '▸'} Tuner`;
      cancelAnimationFrame(raf);
      if (b) {
        for (const r of rows.values()) refreshRow(r);
        refreshHeader();
        if (tick) raf = requestAnimationFrame(frame);
      } else if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur();
    },
    get isOpen() {
      return open;
    },
    dispose() {
      if (disposed) return;
      api.setOpen(false);
      disposed = true;
      runs?.stop();
      for (const f of cleanup.splice(0)) f();
      root.remove();
      style.remove();
    },
  };

  refreshHeader();
  if (restored) say(`Restored ${restored} saved edit${restored === 1 ? '' : 's'}`);
  host.appendChild(root);
  if (opts.open) api.setOpen(true);
  return api;
}
