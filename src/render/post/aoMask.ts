import { ShaderChunk } from 'three';
import { installSharedShaders, setSlot, slotIndex } from '../lighting/shared';

/**
 * Material-aware AO without a shared sampler or a second render target.
 *
 * While the main scene pass renders, opaque lit materials write into the otherwise unused
 * alpha channel of the HDR target: alpha = 1 - share, where `share` is the fraction of the
 * fragment's radiance that ambient occlusion may remove. Emissive and transmitted light,
 * mirror-like specular and fog in-scatter contribute nothing to `share`.
 *
 * Unlit and unknown materials keep alpha = 1 and receive no AO. Alpha blending a transparent
 * layer on top scales the share by (1 - layerAlpha), which is the behaviour we want.
 *
 * The code is appended after fog (premultiplied_alpha_fragment) because the `output` hook
 * runs before `#ifdef OPAQUE` forces alpha to 1. That chunk is not owned by the kernel.
 */

const S = `srEnv[${slotIndex('post', 0)}]`;
const ACTIVE = `${S}.x > 0.5 && srSecondary < 0.5`;

const MASK = /* glsl */ `
// sr-post ao mask
#if defined( SR_LIT ) && defined( OPAQUE ) && !defined( USE_TRANSMISSION ) && !defined( PREMULTIPLIED_ALPHA ) && !defined( SR_NO_POST_AO ) && ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) )
if ( ${ACTIVE} && vViewPosition.z < ${S}.z ) {
  const vec3 srPostW = vec3( 0.2126, 0.7152, 0.0722 );
  float srPostInd = max( dot( reflectedLight.indirectDiffuse, srPostW ), 0.0 );
  float srPostDir = max( dot( reflectedLight.directDiffuse, srPostW ), 0.0 );
  float srPostAll = srPostInd + srPostDir + max( dot( totalEmissiveRadiance, srPostW ), 0.0 );
  float srPostRecv = srPostInd + srPostDir * ${S}.y;
  #ifdef STANDARD
    float srPostSI = max( dot( reflectedLight.indirectSpecular, srPostW ), 0.0 );
    srPostAll += srPostSI + max( dot( reflectedLight.directSpecular, srPostW ), 0.0 );
    srPostRecv += srPostSI * mix( 0.15, 1.0, smoothstep( 0.1, 0.7, material.roughness ) );
    #ifdef USE_CLEARCOAT
      srPostAll += dot( clearcoatSpecularDirect + clearcoatSpecularIndirect, srPostW ) * material.clearcoat;
    #endif
  #elif defined( PHONG )
    srPostAll += dot( reflectedLight.directSpecular + reflectedLight.indirectSpecular, srPostW );
  #endif
  // Anything other hooks add straight to outgoingLight is treated as unoccluded.
  float srPostShare = clamp( srPostRecv / max( max( srPostAll, dot( outgoingLight, srPostW ) ), 1e-5 ), 0.0, 1.0 );
  #ifdef USE_FOG
    if ( ${S}.w < 0.5 ) {
      #ifdef FOG_EXP2
        srPostShare *= exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
      #else
        srPostShare *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
      #endif
    }
  #endif
  #ifdef USE_AOMAP
    // Limit double darkening over strongly occluded baked maps.
    srPostShare *= mix( 0.5, 1.0, clamp( ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0, 0.0, 1.0 ) );
  #endif
  gl_FragColor.a = 1.0 - srPostShare;
}
#endif
`;

// The transmission prepass captures the masked alpha too. Undo its only influence so
// transmissive surfaces behave as they do over an opaque framebuffer.
const TRANS = /* glsl */ `
#if defined( USE_TRANSMISSION ) && defined( SR_LIT )
if ( ${ACTIVE} ) material.transmissionAlpha = 1.0;
#endif
`;

const chunks = ShaderChunk as unknown as Record<string, string>;
let users = 0;
const orig = { pre: '', trans: '' };

/** Appends the mask to three's shader chunks. Returns true when chunks changed. */
export function installAOMask(): boolean {
  installSharedShaders();
  if (users++ > 0) return false;
  orig.pre = chunks.premultiplied_alpha_fragment!;
  orig.trans = chunks.transmission_fragment!;
  chunks.premultiplied_alpha_fragment = orig.pre + MASK;
  chunks.transmission_fragment = orig.trans + TRANS;
  return true;
}

export function uninstallAOMask(): boolean {
  setAOMask(false);
  if (users === 0 || --users > 0) return false;
  chunks.premultiplied_alpha_fragment = orig.pre;
  chunks.transmission_fragment = orig.trans;
  return true;
}

export function hasKernelFog(): boolean {
  return chunks.fog_fragment!.includes('srApplyFog');
}

/** x active, y weight of direct light, z cutoff depth, w kernel fog in use. */
export function setAOMask(on: boolean, direct = 0, cutoff = 0): void {
  setSlot(slotIndex('post', 0), on ? 1 : 0, direct, cutoff, on && hasKernelFog() ? 1 : 0);
}
