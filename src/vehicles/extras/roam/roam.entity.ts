import * as THREE from 'three';
import type { EntityVisual } from '../../../core/world-types';
import { roamEnts } from './session';
import { ROAM_TYPES } from './world';

/** Free-roam markers are batched by roam.system; this only registers them. */
const vis: EntityVisual = {
  types: ROAM_TYPES,
  create(e) { roamEnts.add(e); const o = new THREE.Object3D(); o.visible = false; o.matrixAutoUpdate = false; o.userData.e = e; return o; },
  dispose(o) { roamEnts.delete(o.userData.e); },
};
export default vis;
