import * as THREE from 'three';
import type { PhoneLook } from '../core/services';
import { PHONE_LIGHT_GLSL, basicMaterial, type PhoneMaterialOpts } from './index';
import { TONE_GLSL } from './tone';

type Uniforms = PhoneLook['uniforms'];

let installed = false;
/**
 * Installs the tone curve and moves fog ahead of tone mapping, so `scene.fog.color` and
 * `uFogColor` are the same linear colour and every material fogs alike.
 */
export function installChunks() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, TONE_GLSL);
  C.fog_pars_fragment = '#define PHONE_FOG_PARS\n' + C.fog_pars_fragment;
  C.tonemapping_fragment = `
#if defined( TONE_MAPPING ) && defined( USE_FOG ) && defined( PHONE_FOG_PARS ) && ! defined( FOG_EXP2 )
  #define PHONE_FOGGED
  gl_FragColor.rgb = mix( gl_FragColor.rgb, sRGBTransferEOTF( vec4( fogColor, 1.0 ) ).rgb, smoothstep( fogNear, fogFar, vFogDepth ) );
#endif
` + C.tonemapping_fragment;
  C.fog_fragment = '#ifndef PHONE_FOGGED\n' + C.fog_fragment + '\n#endif\n';
}

const LIT = /* glsl */ `
vec3 phoneN = transformDirectionByInverseViewMatrix( normal, viewMatrix );
vec3 phoneA = mix( uGroundColor, uSkyColor, phoneN.y * 0.5 + 0.5 );
#ifdef USE_AOMAP
phoneA *= ambientOcclusion;
#endif
vec3 phoneL = phoneA + uSunColor * ( max( dot( phoneN, uSunDir ), 0.0 ) * uPhoneMat.x );
vec3 outgoingLight = diffuseColor.rgb * phoneL + totalEmissiveRadiance * mix( 1.0, uNight, uPhoneMat.y );
#ifdef PHONE_GLOSS
{
  vec3 phoneV = transformDirectionByInverseViewMatrix( normalize( vViewPosition ), viewMatrix );
  vec3 phoneR = reflect( -phoneV, phoneN );
  float fr = 0.04 + 0.96 * pow( 1.0 - max( dot( phoneN, phoneV ), 0.0 ), 5.0 );
  vec3 env = mix( uGroundColor * 0.6, mix( uFogColor, uSkyColor * 1.2, smoothstep( 0.0, 0.6, phoneR.y ) ), smoothstep( -0.1, 0.05, phoneR.y ) );
  float sp = pow( max( dot( phoneR, uSunDir ), 0.0 ), 90.0 ) * 3.0 * uPhoneMat.x;
  outgoingLight = mix( outgoingLight, env, clamp( ( 0.15 + fr ) * uPhoneMat.z, 0.0, 1.0 ) ) + uSunColor * sp * uPhoneMat.z;
}
#endif
`;

const UNLIT_NIGHT = 'outgoingLight *= mix( 0.25, 1.0, uNight );';

/** A Lambert material lit straight from the shared uniforms, so it matches custom shaders exactly. */
export function makeMaterial(u: Uniforms, o: PhoneMaterialOpts): THREE.Material {
  const m = basicMaterial(o) as THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;
  if (o.alphaMap) m.alphaMap = o.alphaMap;
  if (o.fog === false) m.fog = false;
  if (o.depthWrite !== undefined) m.depthWrite = o.depthWrite;
  if (o.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = o.polygonOffset; m.polygonOffsetUnits = o.polygonOffset * 2; }
  if (o.transparent && o.side === THREE.DoubleSide) m.forceSinglePass = true;
  if (o.unlit) {
    if (o.nightEmissive) {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uNight = u.uNight;
        sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', UNLIT_NIGHT + '\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = () => 'phone-unlit-night';
    }
    return m;
  }
  const gloss = o.gloss ?? 0;
  const mat = { value: new THREE.Vector3(o.sunShare ?? 1, o.nightEmissive ? 1 : 0, gloss) };
  m.userData.phoneMat = mat.value;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.uniforms.uPhoneMat = mat;
    sh.fragmentShader = (gloss > 0 ? '#define PHONE_GLOSS\n' : '') + PHONE_LIGHT_GLSL + 'uniform vec3 uPhoneMat;\n' + sh.fragmentShader
      .replace('#include <lights_fragment_begin>', '')
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', '')
      .replace(/vec3 outgoingLight = [^;]+;/, LIT);
  };
  m.customProgramCacheKey = () => (gloss > 0 ? 'phone-lit-gloss' : 'phone-lit');
  return m;
}
