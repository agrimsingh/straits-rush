import * as THREE from 'three';
import { createStageAudio as createGameAudio } from '../../../audio/stage';
import { createChaseCamera, type CameraPose } from '../../../camera';
import { createInput, type InputSource } from '../../../input';
import {
  applyStats,
  createMoveBot,
  isSpeedClass,
  createSession,
  leftOf,
  makeGroundHit,
  neutralInput,
  placeKart,
  SIM_DT,
  SIM_HZ,
  stepSession,
  tuning,
  type Bot,
  type KartEvent,
  type KartInput,
  type KartSession,
  type KartState,
  type Pose,
} from '../../../sim/kart';
import { buildGreybox, type GreyboxTrack } from '../layout';
import { installReview, scenarioIds, type ReviewHandle, type ReviewPin } from '../review';
import { buildGreyboxVisual } from '../visual';
import { createStageAudio, type StageAudio } from './audio';
import { cameraWorldQueries } from './camera-world';
import { createUiControls, type UiAction } from './controls';
import { createHud, formatTime, type HudScreen } from './hud';
import { CLASS_NAMES, PALETTE } from './hud-style';
import { KartInterp } from './interp';
import { MoveHints } from './move-hints';
import { getKartVisuals, type KartView } from './karts';
import { FixedStepper, startFrameLoop } from './loop';
import { gridFor, makeRival, RaceTracker, replayInputAt, replayInputs } from './race';
import { createStageRenderer } from './renderer';
import { playRumble } from './rumble';
import type { GreyboxStage, GreyboxStageOptions } from './types';

export * from './types';
export { createStageAudio, type StageAudio } from './audio';
export { createHud, type HudFrame, type StageHud } from './hud';
export { KartInterp } from './interp';
export { setKartVisuals } from './karts';
export { FixedStepper, startFrameLoop } from './loop';
export { createPost } from './post';
export { RaceTracker } from './race';
export { createStageRenderer } from './renderer';

declare global {
  interface Window {
    __greybox?: GreyboxStage;
  }
}

export function optionsFromUrl(search: string): GreyboxStageOptions {
  const q = new URLSearchParams(search);
  const o: GreyboxStageOptions = {};
  const flag = (k: string): boolean | undefined => (q.has(k) ? !/^(0|false|off|no)$/i.test(q.get(k)!) : undefined);
  const put = <K extends keyof GreyboxStageOptions>(k: K, v: GreyboxStageOptions[K] | undefined) => {
    if (v !== undefined) o[k] = v;
  };
  put('autodrive', flag('autodrive'));
  put('skipIntro', flag('skipintro'));
  put('manual', flag('manual'));
  put('muted', flag('mute'));
  put('hud', flag('hud'));
  const rivals = q.get('rivals');
  if (rivals !== null && rivals !== '' && Number.isFinite(+rivals)) o.rivals = Math.max(0, Math.floor(+rivals));
  put('feature', q.get('feature') || undefined);
  put('assist', flag('assist'));
  put('finishScreen', flag('finish'));
  put('speedClass', q.get('class') || undefined);
  put('racer', q.get('racer') || undefined);
  put('kart', q.get('kart') || undefined);
  return o;
}

const PLAYER = 0;

/** What mountGreybox returns: the contract plus a few debugging handles. */
export interface MountedGreybox extends GreyboxStage {
  readonly playerIndex: number;
  readonly screen: HudScreen;
  readonly race: RaceTracker;
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly audio: StageAudio;
  readonly reviewScenarios: string[];
  installReview(id: string, pin?: ReviewPin | null, strict?: boolean): ReviewHandle;
  start(): void;
}

function finishLine(rank: number, n: number, time: number): string {
  if (n <= 1) return `Done in ${formatTime(time)}`;
  if (rank === 1) return 'Shiok! First across the line.';
  return rank <= Math.ceil(n / 2) + 1 ? "Solid drive. The podium's close." : 'Long day at the office. Go again?';
}

/** Full game audio, falling back to the procedural sounds here. */
function openAudio(muted: boolean): StageAudio {
  try {
    return createGameAudio(muted, createStageAudio);
  } catch (e) {
    console.warn('Game audio unavailable, using the built-in fallback.', e);
    return createStageAudio(muted);
  }
}

export function mountGreybox(host: HTMLElement, options: GreyboxStageOptions = {}): MountedGreybox {
  let opts: GreyboxStageOptions = { ...(options.readUrl === false ? {} : optionsFromUrl(location.search)), ...options };
  const manual = !!opts.manual;

  const prevHostPos = host.style.position;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const root = document.createElement('div');
  root.className = 'gbs-root';
  host.appendChild(root);

  const fixedSize = () => !!(opts.width && opts.height);
  const size = () => (fixedSize() ? [opts.width!, opts.height!] : [Math.max(1, host.clientWidth || innerWidth), Math.max(1, host.clientHeight || innerHeight)]);
  const [w0, h0] = size();
  const gfx = createStageRenderer(w0, h0, fixedSize());
  gfx.canvas.className = 'gbs-canvas';
  root.appendChild(gfx.canvas);

  const track: GreyboxTrack = buildGreybox();
  const { world, layout } = track;
  const visual = buildGreyboxVisual(layout);
  gfx.scene.add(visual.root);
  visual.installLighting?.(gfx.scene, gfx.renderer);

  const kit = getKartVisuals();
  const fx = kit.createKartFx();
  const coinField = kit.createCoinField();
  gfx.scene.add(fx.root, coinField.root);
  let views: KartView[] = [];

  const queries = cameraWorldQueries(world);
  const camera = createChaseCamera(queries);
  const input: InputSource | null = manual ? null : createInput(0);
  const audio = openAudio(manual || !!opts.muted);
  const stepper = new FixedStepper();
  const listeners = new Set<(e: KartEvent) => void>();

  let session: KartSession;
  let race: RaceTracker;
  let interps: KartInterp[] = [];
  const viewStates: KartState[] = [];
  let bots: (Bot | null)[] = [];
  let autoBot: Bot = createMoveBot({ rails: true, walls: true });
  let replay: KartInput[][] | null = null;
  let driver: ((k: KartState, s: KartSession) => KartInput) | null = null;
  const inputs: KartInput[] = [];
  let throttle = 0;
  /** Swallow throttle carried over from the button that closed a menu. */
  let holdGate = false;

  let screen: HudScreen = 'play';
  let assist = !!opts.assist;
  let raceClass = 'standard';
  let nextClass = isSpeedClass(opts.speedClass) ? (opts.speedClass as string) : 'standard';
  const moveHints = new MoveHints(layout, world);
  /** Counts down to the results screen once the player has finished. */
  let finishIn = -1;
  let menuGuard = 0;
  let freeDrive = false;
  let debug = false;
  let clock = 0;
  let blendLeft = 0;
  let lastCount = 0;
  const focus = new THREE.Vector3();
  const shown: CameraPose = { pos: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fovDeg: 55, speedFx: 0 };

  let speedFx = 0;
  let hudDebt = 0;
  const unlock = () => {
    if (!opts.muted) audio.unlock();
  };

  const hud = createHud(
    root,
    {
      start: () => start(),
      resume: () => (screen === 'finish' ? keepDriving() : setPaused(false)),
      setClass: (id) => {
        nextClass = id;
        if (screen === 'title') refreshHud(0);
      },
      restart: () => restart(),
      toggleAutoAccel: () => toggleAuto(),
      toggleAssist: () => toggleAssist(),
    },
    layout.ribbons.map((r) => ({ points: r.samples.map((s) => s.pos), closed: r.closed })),
    `${layout.name} · ${tuning.stage.laps} laps`,
    kit.tierColours,
  );
  const controls = input
    ? createUiControls(input, () => {
        if (screen !== 'title') unlock();
      })
    : null;

  function note(label: string, on: boolean) {
    if (screen === 'play') hud.callout(`${label} ${on ? 'on' : 'off'}`, PALETTE.sail, 1);
  }
  function toggleAuto() {
    if (input) input.autoAccel = !input.autoAccel;
  }
  function toggleAssist() {
    assist = !assist;
    session.karts[PLAYER].assist = assist;
    note('Steering assist', assist);
  }

  function setScreen(s: HudScreen) {
    screen = s;
    hud.setScreen(s);
    input?.setEnabled(s === 'play');
    holdGate = s === 'play';
    audio.setPaused(s !== 'play' && s !== 'finish');
  }

  function start() {
    if (screen !== 'title') return;
    if (nextClass !== raceClass) build();
    setScreen('play');
    unlock();
    hud.reset();
    blendLeft = tuning.stage.titleBlendTime;
  }

  function setPaused(p: boolean) {
    if (screen === 'title' || screen === 'finish' || (screen === 'pause') === p) return;
    setScreen(p ? 'pause' : 'play');
    if (p && !manual) refreshHud(0);
  }

  function handle(a: UiAction) {
    if (a === 'toggleDebug') debug = !debug;
    else if (a === 'toggleTuner') opts.onTuner?.();
    // The input layer has already flipped autoAccel before reporting it.
    else if (a === 'toggleAutoAccel') note('Auto-accelerate', !!input?.autoAccel);
    else if (screen === 'title') {
      if (a === 'confirm') start();
      else if (a === 'left' || a === 'right') hud.menuAdjust?.(a === 'left' ? -1 : 1);
    } else if (screen === 'finish') {
      if (a === 'up' || a === 'down') {
        hud.menuMove(a === 'up' ? -1 : 1);
        menuGuard = 0;
      } else if (menuGuard > 0) return; // A is also the accelerator
      else if (a === 'confirm') hud.menuActivate();
      else if (a === 'restart') restart();
    } else if (screen === 'pause') {
      if (a === 'pause' || a === 'back') setPaused(false);
      else if (a === 'left' || a === 'right') hud.menuAdjust?.(a === 'left' ? -1 : 1);
      else if (a === 'confirm') hud.menuActivate();
      else if (a === 'up') hud.menuMove(-1);
      else if (a === 'down') hud.menuMove(1);
      else if (a === 'restart') restart();
      else if (a === 'toggleAssist') toggleAssist();
    } else if (a === 'pause') setPaused(true);
    else if (a === 'restart') restart();
    else if (a === 'toggleAssist') toggleAssist();
  }

  function playerInput(k: KartState): KartInput {
    if (finishIn >= 0 || screen === 'finish') return autoBot.drive(k, world);
    if (driver) return driver(k, session);
    if (opts.autodrive) return autoBot.drive(k, world);
    if (!input) return neutralInput();
    input.syncKart?.(k);
    const i = input.sample(SIM_DT);
    if (holdGate) {
      // Gamepad A both starts the race and accelerates; don't let that flood the launch.
      if (i.throttle > 0.5 && k.mode === 'countdown') return { ...i, throttle: 0 };
      holdGate = false;
    }
    return i;
  }

  /** Opening grid, optionally moved to a feature's approach with the same shape. */
  function gridPoses(): { spawns: Pose[]; slots: number[]; moved: boolean } {
    const g = gridFor(layout.spawns, opts.rivals ?? tuning.stage.rivals);
    const id = opts.feature;
    if (!id) return { ...g, moved: false };
    const f = layout.features.find((x) => x.id === id) ?? layout.features.find((x) => x.kind === id);
    if (!f) {
      console.warn(`Unknown feature "${id}". Known: ${layout.features.map((x) => x.id).join(', ')}`);
      return { ...g, moved: false };
    }
    const a = { ...f.approach };
    const p = world.probe?.(a.x, a.y, a.z);
    const l = leftOf(a.heading);
    const hit = makeGroundHit();
    const spawns = g.slots.map((_, i): Pose => {
      if (i === PLAYER) return a;
      // Rivals follow behind so they never land inside the feature being tested.
      const back = 5 + Math.floor((i - 1) / 2) * 5;
      const side = i % 2 ? 3 : -3;
      const q: Pose =
        p && world.poseAt && Math.abs(p.offset) < p.halfWidth + 2
          ? world.poseAt((((p.s - back) % p.length) + p.length) % p.length, side)
          : { x: a.x + Math.sin(a.heading) * back + l.x * side, y: a.y, z: a.z + Math.cos(a.heading) * back + l.z * side, heading: a.heading };
      q.y = world.ground(q.x, q.y, q.z, 2, hit)?.y ?? q.y;
      return q;
    });
    return { spawns, slots: g.slots, moved: true };
  }

  function build() {
    const r = opts.replay;
    let slots: number[] = [0];
    let moved = false;
    if (r) {
      replay = replayInputs(r);
      session = createSession(world, r.spawns, { countdown: r.countdown ?? 0, freeBoost: r.freeBoost ?? false });
      session.karts.forEach((k, i) => {
        const v = r.startSpeed?.[i] ?? 0;
        if (v && session.countdownTicks === 0) placeKart(k, r.spawns[i], v);
      });
      bots = session.karts.map(() => null);
    } else {
      replay = null;
      const g = gridPoses();
      slots = g.slots;
      moved = g.moved;
      raceClass = nextClass;
      const speedClass = isSpeedClass(nextClass) && (opts.speedClass || nextClass !== 'standard') ? nextClass : undefined;
      session = createSession(world, g.spawns, { countdown: opts.skipIntro ? 0 : tuning.launch.countdown, freeBoost: true, speedClass });
      if (opts.racer || opts.kart) applyStats(session.karts[PLAYER], opts.racer ?? 'mika', opts.kart ?? 'quayside');
      if (moved && opts.skipIntro) session.karts.forEach((k, i) => placeKart(k, g.spawns[i], tuning.stage.featureStartSpeed * k.speedScale));
      bots = session.karts.map((_, i) => (i === PLAYER ? null : makeRival(slots[i], i - 1)));
      session.karts[PLAYER].assist = assist;
    }
    autoBot = createMoveBot({ rails: true, walls: true });
    finishIn = -1;
    freeDrive = false;
    stepper.reset();
    inputs.length = 0;
    throttle = 0;
    lastCount = 0;
    blendLeft = 0;

    // Fresh views drop any animation state; built first so shared resources survive.
    const old = views;
    views = session.karts.map((_, i) => kit.createKartView(i));
    for (const v of old) {
      v.dispose();
      v.root.removeFromParent();
    }
    for (const v of views) gfx.scene.add(v.root);
    interps = session.karts.map((k, i) => {
      const it = interps[i] ?? new KartInterp(k);
      it.snap(k);
      return it;
    });
    viewStates.length = 0;
    for (const it of interps) viewStates.push(it.view);
    fx.clear();
    audio.rivals?.(viewStates);

    race = new RaceTracker(session, slots);
    if (moved) race.rebase();
    race.onLap = (i, done, time) => {
      if (i !== PLAYER) return;
      const laps = tuning.stage.laps;
      const n = session.karts.length;
      const me = race.racers[PLAYER];
      // Rivals who already crossed are ahead, whatever the distance says.
      const place = 1 + race.racers.filter((r, j) => j !== PLAYER && r.lapsDone >= laps && r.finish <= race.time).length;
      if (audio.lap) {
        if (done <= laps) audio.lap(done, laps, done === laps ? place : me.rank);
      }
      else if (done === laps && audio.finish) audio.finish(place === 1);
      else audio.chime();
      if (done === laps) {
        const line = finishLine(place, n, race.time);
        hud.callout(line, PALETTE.beacon, 3.5);
        const wanted = opts.finishScreen ?? (tuning.stage.finishScreen && !!input && !driver && !opts.autodrive && !replay && opts.hud !== false);
        if (wanted && !freeDrive && hud.finish) {
          hud.finish({ rank: place, field: n, total: race.time, laps: me.lapTimes, line: n > 1 ? `${classLabel()} · ${line}` : classLabel() });
          finishIn = tuning.stage.finishDelay;
        }
      }
      else if (done === laps - 1) hud.callout('Final lap!', PALETTE.beacon, 2);
      else hud.callout(`Lap ${formatTime(time)}`, PALETTE.sail, 2);
    };

    camera.reset(viewStates[PLAYER]);
    hud.reset();
    hud.setVisible(opts.hud !== false);
  }

  function tick() {
    for (const it of interps) it.capture();
    const ks = session.karts;
    for (let i = 0; i < ks.length; i++) {
      if (replay && !(i === PLAYER && driver)) inputs[i] = replayInputAt(replay, i, session.tick);
      else if (i === PLAYER) inputs[i] = playerInput(ks[i]);
      else inputs[i] = bots[i]?.drive(ks[i], world) ?? neutralInput();
    }
    throttle = inputs[PLAYER]?.throttle ?? 0;
    if (session.countdownTicks > 0) {
      const n = Math.ceil(session.countdownTicks / SIM_HZ);
      if (n !== lastCount) {
        lastCount = n;
        audio.countdown(n);
      }
    }
    stepSession(session, inputs);
    for (const e of session.events) dispatch(e);
    race.step();
  }

  const classLabel = () => `${CLASS_NAMES[raceClass]} class`;
  const showTips = () => !!input && !driver && !opts.autodrive && !replay && opts.hud !== false && finishIn < 0;

  function keepDriving() {
    freeDrive = true;
    finishIn = -1;
    setScreen('play');
  }

  function dispatch(e: KartEvent) {
    fx.onEvent(e);
    camera.onEvent(e);
    if (e.kart !== session.karts[PLAYER].id && audio.rivals) audio.onEvent(e);
    if (e.kart === session.karts[PLAYER].id) {
      if (e.type === 'go') {
        hud.go();
        audio.countdown(0);
      }
      if (screen === 'play' && showTips() && !hud.hintBusy) {
        const h = moveHints.onEvent(e);
        if (h) hud.hint?.(h);
      }
      audio.onEvent(e);
      hud.onEvent(e);
      playRumble(input, e);
    }
    for (const fn of listeners) fn(e);
  }

  /** A slow sway around the grid behind the title card. */
  function titlePose(k: KartState): CameraPose {
    const ang = k.heading + 2.0 + 0.3 * Math.sin(clock * tuning.stage.titleOrbitSpeed);
    const x = k.pos.x - Math.sin(ang) * 10;
    const z = k.pos.z - Math.cos(ang) * 10;
    const gy = queries.groundAt?.(x, k.pos.y + 4, z) ?? k.pos.y;
    shown.pos = { x, y: Math.max(k.pos.y, gy) + 3.2, z };
    // Shift the framing so the kart sits right of the title.
    const l = leftOf(ang);
    shown.target = { x: k.pos.x - l.x * 2.4, y: k.pos.y + 0.6, z: k.pos.z - l.z * 2.4 };
    shown.up = { x: 0, y: 1, z: 0 };
    shown.fovDeg = 45;
    shown.speedFx = 0;
    return shown;
  }

  function cameraPose(k: KartState, dt: number): CameraPose {
    const p = camera.update(k, dt, input?.lookBack ?? false);
    if (screen === 'title') return titlePose(k);
    if (blendLeft <= 0) return p;
    blendLeft = Math.max(0, blendLeft - dt);
    const u = 1 - blendLeft / Math.max(0.01, tuning.stage.titleBlendTime);
    const e = u * u * (3 - 2 * u);
    const t = titlePose(k);
    const mix = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({
      x: a.x + (b.x - a.x) * e,
      y: a.y + (b.y - a.y) * e,
      z: a.z + (b.z - a.z) * e,
    });
    // Orbit around the kart rather than cutting through it.
    const m = mix(t.pos, p.pos);
    const ra = Math.atan2(t.pos.x - k.pos.x, t.pos.z - k.pos.z);
    let d = Math.atan2(p.pos.x - k.pos.x, p.pos.z - k.pos.z) - ra;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const r0 = Math.hypot(t.pos.x - k.pos.x, t.pos.z - k.pos.z);
    const r1 = Math.hypot(p.pos.x - k.pos.x, p.pos.z - k.pos.z);
    const rr = r0 + (r1 - r0) * e;
    m.x = k.pos.x + Math.sin(ra + d * e) * rr;
    m.z = k.pos.z + Math.cos(ra + d * e) * rr;
    return { pos: m, target: mix(t.target, p.target), up: p.up, fovDeg: t.fovDeg + (p.fovDeg - t.fovDeg) * e, speedFx: p.speedFx };
  }

  function present(dt: number) {
    clock += dt;
    const a = stepper.alpha;
    for (let i = 0; i < interps.length; i++) views[i].update(interps[i].blend(a), dt);
    const k = viewStates[PLAYER];
    const pose = cameraPose(k, dt);
    gfx.applyPose(pose);
    focus.set(k.pos.x, k.pos.y, k.pos.z);
    visual.update(dt, gfx.camera, focus);
    coinField.update(session.coins, dt);
    fx.update(viewStates, dt, gfx.camera);
    speedFx = pose.speedFx;
  }

  function refreshHud(dt: number) {
    if (opts.hud === false) return;
    const r = race.racers[PLAYER];
    if (screen === 'play' && dt > 0 && showTips()) {
      const h = moveHints.update(session.karts[PLAYER], r.s, dt, !!hud.hintBusy);
      if (h) hud.hint?.(h);
    }
    const k = viewStates[PLAYER];
    hud.update(
      {
        kart: k,
        karts: viewStates,
        timeToGo: session.countdownTicks / SIM_HZ,
        rank: r.rank,
        lap: r.lapsDone + 1,
        lapTime: race.time - r.lapStart,
        bestLap: r.bestLap,
        wrongWay: race.wrongWay,
        device: input?.device ?? 'keyboard',
        hints: input?.hints ?? [],
        autoAccel: !!input?.autoAccel,
        assist,
        human: !!input && !driver && !opts.autodrive && !replay,
        speedClass: raceClass,
        nextClass,
        debug: debug
          ? `${k.mode}  v=${k.speed.toFixed(1)}\ns=${r.s.toFixed(0)}/${race.length.toFixed(0)}\npos=${k.pos.x.toFixed(1)},${k.pos.y.toFixed(1)},${k.pos.z.toFixed(1)}\n${k.surface} charge=${k.charge.toFixed(2)}`
          : undefined,
      },
      dt,
    );
  }

  function frame(seconds: number, render: boolean, capped: boolean) {
    menuGuard = Math.max(0, menuGuard - seconds);
    if (finishIn >= 0 && screen === 'play') {
      finishIn -= seconds;
      if (finishIn < 0) {
        finishIn = -1;
        menuGuard = 1;
        setScreen('finish');
      }
    }
    if (screen === 'play' || screen === 'finish') {
      // Long jumps are sliced so the camera and effects stay settled.
      const slices = capped ? 1 : Math.max(1, Math.ceil(seconds / (1 / 30) - 1e-6));
      const h = seconds / slices;
      for (let i = 0; i < slices; i++) {
        stepper.step(h, tick, capped);
        present(h);
        hudDebt += h;
      }
      audio.update(viewStates[PLAYER], throttle, seconds);
    } else present(screen === 'title' ? seconds : 0);
    if (render) {
      refreshHud(hudDebt);
      gfx.render(hudDebt, speedFx);
      hudDebt = 0;
    }
  }

  function restart(o: Partial<GreyboxStageOptions> = {}) {
    opts = { ...opts, ...o, manual };
    if (isSpeedClass(o.speedClass)) nextClass = o.speedClass;
    audio.setMuted(manual || !!opts.muted);
    build();
    setScreen('play');
    present(0);
    if (!manual) frame(0, true, true);
  }

  function teleport(pose: Pose, speed = 0) {
    if (screen === 'title') setScreen('play');
    if (screen === 'finish' || finishIn >= 0) keepDriving();
    if (session.countdownTicks > 0) {
      session.countdownTicks = 0;
      for (const k of session.karts) {
        k.mode = 'ground';
        k.timeToGo = 0;
        k.launchCharge = -1;
      }
    }
    const k = session.karts[PLAYER];
    placeKart(k, pose, speed);
    k.stallTime = 0;
    interps[PLAYER].snap(k);
    race.resync(PLAYER);
    blendLeft = 0;
    camera.reset(viewStates[PLAYER]);
    present(0);
    if (!manual && screen === 'pause') frame(0, true, true);
  }

  let curW = w0;
  let curH = h0;
  const observer = new ResizeObserver(() => {
    const [w, h] = size();
    if (w === curW && h === curH) return;
    curW = w;
    curH = h;
    gfx.setSize(w, h, false);
    // Redraw at once so the cleared canvas never shows.
    gfx.render(0, speedFx);
  });
  if (!fixedSize()) observer.observe(host);

  build();
  const wantTitle = opts.showTitle ?? !(opts.skipIntro || opts.replay || opts.autodrive || manual || opts.hud === false);
  setScreen(wantTitle ? 'title' : 'play');
  holdGate = false;
  present(0);
  refreshHud(0);
  gfx.render(0, 0);

  let disposed = false;
  const stopLoop = manual
    ? () => {}
    : startFrameLoop((dt) => {
        for (const a of controls!.poll()) handle(a);
        if (screen === 'pause') refreshHud(0);
        else frame(dt, true, true);
      });

  const stage: MountedGreybox = {
    get session() {
      return session;
    },
    track,
    camera,
    input,
    canvas: gfx.canvas,
    get view() {
      return interps[PLAYER].view;
    },
    playerIndex: PLAYER,
    start,
    setDriver(fn) {
      driver = fn;
    },
    advance(seconds, render = true) {
      if (!disposed) frame(seconds, render, false);
    },
    teleport,
    restart,
    onEvent(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    setPaused,
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      observer.disconnect();
      controls?.dispose();
      input?.dispose();
      audio.dispose();
      hud.dispose();
      for (const v of views) v.dispose();
      views = [];
      interps = [];
      fx.dispose();
      coinField.dispose();
      visual.dispose();
      gfx.scene.remove(visual.root);
      gfx.dispose();
      listeners.clear();
      root.remove();
      host.style.position = prevHostPos;
      if (window.__greybox === stage) delete window.__greybox;
    },
    // Extras for debugging and re-hosting.
    get screen() {
      return screen;
    },
    get race() {
      return race;
    },
    scene: gfx.scene,
    renderer: gfx.renderer,
    audio,
    installReview: (id, pin, strict) => installReview(id, stage, pin, strict),
    reviewScenarios: scenarioIds(),
  };
  window.__greybox = stage;
  const query = options.readUrl !== false ? new URLSearchParams(location.search) : null;
  const review = query?.get('review');
  if (review) stage.installReview(review, JSON.parse(query!.get('pin') || 'null') as ReviewPin | null);
  return stage;
}
