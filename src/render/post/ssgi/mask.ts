import { AddEquation, AdditiveBlending, CustomBlending, OneFactor, ShaderChunk, SrcAlphaFactor, ZeroFactor } from 'three';
import type { WebGLRenderer } from 'three';
import { setSlot, slotIndex } from '../../lighting/shared';

/**
 * Receiver mask for screen-space GI, written into scene alpha in place of the stock AO mask.
 *
 * It keeps the stock convention alpha = 1 - share, so blending and host patches that scale the
 * share keep working. The share is laid out in two bands:
 *   0 .. K      how much of the fragment is a diffuse receiver (0 = emissive, mirror, unlit)
 *   K .. 1      a full receiver, from fully direct light (K) to fully indirect light (1)
 */

const S = `srEnv[${slotIndex('post', 1)}]`;
export const MASK_KNEE = 0.3;

const MASK = /* glsl */ `
// sr-ssgi mask
#if defined( SR_LIT ) && defined( OPAQUE ) && !defined( USE_TRANSMISSION ) && !defined( PREMULTIPLIED_ALPHA ) && !defined( SR_NO_POST_AO ) && ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) )
if ( ${S}.x > 0.5 && srSecondary < 0.5 ) {
  float sgShare = 0.0;
  if ( vViewPosition.z < ${S}.z ) {
    const vec3 sgW = vec3( 0.2126, 0.7152, 0.0722 );
    float sgInd = max( dot( reflectedLight.indirectDiffuse, sgW ), 0.0 );
    float sgDir = max( dot( reflectedLight.directDiffuse, sgW ), 0.0 );
    float sgOther = max( dot( totalEmissiveRadiance, sgW ), 0.0 );
    #ifdef STANDARD
      float sgSI = max( dot( reflectedLight.indirectSpecular, sgW ), 0.0 );
      float sgRough = smoothstep( 0.12, 0.6, material.roughness );
      sgInd += sgSI * mix( 0.12, 1.0, sgRough );
      sgOther += sgSI * ( 1.0 - mix( 0.12, 1.0, sgRough ) ) + max( dot( reflectedLight.directSpecular, sgW ), 0.0 );
      #ifdef USE_CLEARCOAT
        sgOther += dot( clearcoatSpecularDirect + clearcoatSpecularIndirect, sgW ) * material.clearcoat;
      #endif
    #elif defined( PHONG )
      sgOther += max( dot( reflectedLight.directSpecular + reflectedLight.indirectSpecular, sgW ), 0.0 );
    #endif
    float sgDiff = sgInd + sgDir;
    float sgAll = max( max( sgDiff + sgOther, dot( outgoingLight, sgW ) ), 1e-6 );
    float sgRecv = clamp( sgDiff / sgAll, 0.0, 1.0 );
    #ifdef W_LAYERS
      sgRecv *= 0.25;
    #endif
    #ifdef USE_FOG
      #ifdef SR_SSGI_FOG
        if ( ${S}.w > 0.5 && vViewPosition.z > 60.0 ) sgRecv *= clamp( srFogTransmittance( vSrFogPos ), 0.0, 1.0 );
      #else
        if ( ${S}.w < 0.5 ) {
          #ifdef FOG_EXP2
            sgRecv *= exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
          #else
            sgRecv *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
          #endif
        }
      #endif
    #endif
    float sgF = clamp( sgInd / max( sgDiff, 1e-6 ), 0.0, 1.0 );
    // Baked self-occlusion already darkened this fragment: shift it toward the direct band.
    float sgBaked = clamp( srAO, 0.0, 1.0 );
    #ifdef USE_AOMAP
      sgBaked *= clamp( ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0, 0.0, 1.0 );
    #endif
    sgF *= mix( 0.45, 1.0, sgBaked );
    // Most of a matte pixel's light is diffuse; treat 75% and up as a full receiver.
    sgShare = clamp( sgRecv / 0.75, 0.0, 1.0 ) * ( ${MASK_KNEE} + ${(1 - MASK_KNEE).toFixed(2)} * sgF );
  }
  gl_FragColor.a = 1.0 - sgShare;
}
#endif
`;

const chunks = ShaderChunk as unknown as Record<string, string>;
let users = 0;
let before = '';

function source(): string {
  const fogT = chunks.fog_pars_fragment!.includes('srFogTransmittance');
  return (fogT ? '#define SR_SSGI_FOG\n' : '') + MASK;
}

/** Appends the mask after the stock AO mask. Returns true when chunks changed. */
export function installSsgiMask(): boolean {
  if (users++ > 0) return false;
  before = chunks.premultiplied_alpha_fragment!;
  chunks.premultiplied_alpha_fragment = before + source();
  return true;
}

export function uninstallSsgiMask(): boolean {
  setSsgiMask(false);
  if (users === 0 || --users > 0) return false;
  chunks.premultiplied_alpha_fragment = before;
  return true;
}

export function setSsgiMask(on: boolean, cutoff = 0): void {
  setSlot(slotIndex('post', 1), on ? 1 : 0, 0, cutoff, on && chunks.fog_fragment!.includes('srApplyFog') ? 1 : 0);
}

/**
 * Additive glows add their alpha over the whole quad, which would erase the mask in rectangles.
 * While `draw` runs, additive draws leave destination alpha alone. Colour blending is unchanged.
 */
export function keepMaskUnderGlow(r: WebGLRenderer, draw: () => void): void {
  const orig = r.renderBufferDirect;
  if (typeof orig !== 'function') { draw(); return; }
  r.renderBufferDirect = (c, s, g, m, o, grp) => {
    const add = m.blending === AdditiveBlending;
    const custom = m.blending === CustomBlending && m.blendDst === OneFactor && m.blendEquation === AddEquation;
    if (!add && !custom) { orig.call(r, c, s, g, m, o, grp); return; }
    const { blending, blendEquation, blendSrc, blendDst, blendEquationAlpha, blendSrcAlpha, blendDstAlpha } = m;
    if (add) {
      m.blending = CustomBlending; m.blendEquation = AddEquation;
      m.blendSrc = m.premultipliedAlpha ? OneFactor : SrcAlphaFactor; m.blendDst = OneFactor;
    }
    m.blendEquationAlpha = AddEquation; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
    try { orig.call(r, c, s, g, m, o, grp); } finally {
      m.blending = blending; m.blendEquation = blendEquation; m.blendSrc = blendSrc; m.blendDst = blendDst;
      m.blendEquationAlpha = blendEquationAlpha; m.blendSrcAlpha = blendSrcAlpha; m.blendDstAlpha = blendDstAlpha;
    }
  };
  try { draw(); } finally { r.renderBufferDirect = orig; }
}
