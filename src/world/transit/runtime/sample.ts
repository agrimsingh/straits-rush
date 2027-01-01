import * as THREE from 'three';
import { sampleGeometry } from '../../engine/stream/menuSamples';
import { makeGlass, makeMaterial, type Shared } from '../kit/material';

/** The two transit materials, for compiling their shaders ahead. */
export function transitSample() {
  const g = sampleGeometry(), root = new THREE.Group(), sh = {} as Shared;
  const solid = new THREE.Mesh(g, makeMaterial(sh));
  solid.castShadow = solid.receiveShadow = true;
  root.add(solid, new THREE.Mesh(g, makeGlass(sh)));
  return root;
}
