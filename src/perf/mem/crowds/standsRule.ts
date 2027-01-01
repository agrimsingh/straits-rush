import type * as THREE from 'three';

/** Grandstand colour maps that nothing reads on the CPU any more. */
export const settled = new WeakSet<THREE.Texture>();

/** Whether the texture packer may drop the pixels of a grandstand colour map. */
export const standsFinal = (key: string, mat: string, t: THREE.Texture) => key === 'map' && (mat === 'stands-mass' || mat === 'standrig-fans') && settled.has(t);
