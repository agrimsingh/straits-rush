/**
 * ?standalone=garage&show=items
 *   &item=<id> &charges=3 &itemlod=1 &open=1 &break=1 &spin=1 &real=1
 *   &mode=icons   every item at 48 px (set &px= to change)
 *   &mode=demo    scripted in-motion demo (use &view=chase)
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Exhibit, ExhibitInstance, Studio } from '../preview/api';
import { loadBakedPickups } from './baked';
import { buildDemo } from './demo';
import { createItemModel, ITEM_MODEL_IDS, itemIconView, type ItemModel, type ItemModelOpts, type ItemModelState } from './index';

const LIST = ['guli', 'tingkat', 'tingkat_double', ...ITEM_MODEL_IDS.slice(2)];
const isDemo = () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('mode') === 'demo';
const optsOf = (a: URLSearchParams): ItemModelOpts => ({ lod: a.get('itemlod') === '1' ? 1 : 0, charges: a.has('charges') ? Number(a.get('charges')) : undefined });

/** Models are shown at a common display size so they frame alike. */
function single(s: Studio, id: string, o: ItemModelOpts) {
  const m = createItemModel(id, s.env, o), v = itemIconView(id, o);
  const sc = s.args.get('real') ? 1 : 1.6 / Math.max(m.size.x, m.size.y, m.size.z, 0.01);
  m.object.scale.setScalar(sc);
  m.object.position.y = -new THREE.Box3().setFromObject(m.object).min.y + 0.05;
  const target = v.target.clone().multiplyScalar(sc).add(m.object.position);
  return { m, view: { ...v, distance: v.distance * sc }, target };
}

function icons(s: Studio): ExhibitInstance {
  const px = Number(s.args.get('px') ?? 48), size = s.renderer.getSize(new THREE.Vector2()), cols = 9;
  const ids = [...LIST, 'kopi_x3', 'takraw_x3', 'kite_x3', 'durian_x3'];
  const c = document.createElement('canvas'); c.width = size.x; c.height = size.y;
  c.style.cssText = 'position:fixed;inset:0;z-index:10';
  const g = c.getContext('2d')!; g.fillStyle = '#12343d'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
  const cv = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.setSize(px, px, false); r.setClearColor(0x12343d); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  const pm = new THREE.PMREMGenerator(r), sc = new THREE.Scene(); sc.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; sc.environmentIntensity = 0.9; pm.dispose();
  const sun = new THREE.DirectionalLight(0xfff1de, 3); sun.position.set(2, 3, -2); sc.add(sun);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50), big = Math.min(4, Math.floor(size.x / cols / (px + 8)));
  ids.forEach((id, i) => {
    const m = createItemModel(id, s.env, { ...optsOf(s.args), shadow: false }), v = itemIconView(id);
    sc.add(m.object); m.update(0, 0.5);
    const az = THREE.MathUtils.degToRad(v.azimuth), el = THREE.MathUtils.degToRad(v.elevation);
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(v.distance).add(v.target);
    cam.lookAt(v.target); r.render(sc, cam); m.dispose();
    const x = (i % cols) * (px + 8) + 10, y = Math.floor(i / cols) * (px + 8) + 10;
    g.drawImage(cv, x, y);
    if (big > 1) g.drawImage(cv, 10 + (i % cols) * (px * 3 + 10), 140 + Math.floor(i / cols) * (px * 3 + 10), px * 3, px * 3);
  });
  r.dispose();
  document.body.appendChild(c);
  return { object: new THREE.Group() };
}

function gallery(s: Studio): ExhibitInstance {
  const a = s.args, root = new THREE.Group(), o = optsOf(a);
  const st: ItemModelState = { open: Number(a.get('open') ?? 0), break: Number(a.get('break') ?? 0), motion: Number(a.get('motion') ?? 0.35) };
  const models: ItemModel[] = [];
  const select = (id: string, extra: ItemModelOpts = {}, state?: ItemModelState) => {
    for (const m of models) m.dispose();
    models.length = 0;
    const r = single(s, id, { ...o, ...extra });
    Object.assign(st, { open: Number(a.get('open') ?? 0), break: Number(a.get('break') ?? 0) }, state);
    root.add(r.m.object); models.push(r.m); r.m.update(0, 0.5, st);
    return r;
  };
  let radius: number, target: THREE.Vector3;
  const one = a.get('item');
  if (one) { const r = select(one); radius = r.view.distance / 4.2; target = r.target; }
  else {
    // The studio's shadow frustum is sized for one kart; widen it to cover the gallery.
    s.scene.traverse((l) => {
      const d = l as THREE.DirectionalLight;
      if (!d.isDirectionalLight || !d.castShadow) return;
      const cam = d.shadow.camera, upd = cam.updateProjectionMatrix.bind(cam);
      cam.updateProjectionMatrix = () => { cam.left = cam.bottom = -6; cam.right = cam.top = 6; upd(); };
    });
    const cols = 7;
    LIST.forEach((id, i) => {
      const m = createItemModel(id, s.env, o), v = itemIconView(id);
      const sc = ({ sky_toll: 1.05, tingkat_double: 0.85, tingkat: 0.72, guli: 0.52, homing_kite: 0.6 }[id] ?? 0.68) / Math.max(m.size.x, m.size.y, m.size.z);
      const row = Math.floor(i / cols), c = i % cols, n = Math.min(cols, LIST.length - row * cols);
      m.object.scale.setScalar(sc);
      // Seen from -Z, screen right is -X.
      m.object.position.set(((n - 1) / 2 - c) * 1.05, (m.size.y * sc) / 2 + (row ? 1.15 : 0.1) + (id === 'homing_kite' ? 0.3 : 0), row * 1.2);
      m.object.rotation.set(-THREE.MathUtils.degToRad(Math.max(0, v.elevation - 16)), -THREE.MathUtils.degToRad(v.azimuth), 0, 'YXZ');
      root.add(m.object); models.push(m);
    });
    radius = 1.8; target = new THREE.Vector3(0, 0.95, 0.6);
  }
  return Object.assign({
    object: root, radius, target,
    update(dt: number, t: number) { for (const m of models) { m.update(dt, t, st); if (a.get('spin') === '1') m.object.rotation.y += dt * 0.8; } },
  }, { select, ids: LIST });
}

const exhibit: Exhibit = {
  id: 'items',
  get vehicles() { return isDemo() ? 2 : 0; },
  get scenario() { return isDemo() ? 'drive' : 'idle'; },
  async build(s) { await loadBakedPickups(s.env.assets, s.env.quality.level >= 2); const mode = s.args.get('mode'); return mode === 'demo' ? buildDemo(s) : mode === 'icons' ? icons(s) : gallery(s); },
};
export default exhibit;
