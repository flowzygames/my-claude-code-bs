// Hero heads, part 5: materials. All are three's physical material with the lighting hooks replaced, so every scene
// light (sun, hemisphere, interiors, street lamps, the cutscene rig) and the shadow maps keep working, and the stock
// tone-mapping / colour-space chunks stay at the end of each shader.
//  skin  - per-channel wrap diffuse on a blurred normal (a pre-integrated subsurface approximation: the terminator
//          goes red), dual-lobe specular, thin-ear translucency, cavity micro-occlusion, wet lid margins / inner lips
//  eye   - refracted iris and pupil under a clear-coat cornea, veined sclera, lid shadow band
//  hair  - Kajiya-Kay with shifted primary / secondary lobes on strand tangents, alpha-to-coverage cards
import * as THREE from 'three';
import { irisTexture, scleraTexture, lashTexture, hairTexture, fineHairTexture } from './herotex.js';

// Hair, fur shells and lashes are cut out with a per-pixel dither that changes every frame (interleaved gradient noise
// rotated by the golden ratio) instead of a fixed alpha test: the temporal AA averages the frames into a soft, clean
// edge where a hard cut-out stair-steps. Without temporal AA (Low) the threshold is fixed. Heroes.update drives these.
export const DITHER_U = { uDitherOn: { value: 0 }, uDitherT: { value: 0 } };
const DITHER_GLSL = /* glsl */ `
uniform float uDitherOn, uDitherT;
// coverage a (0..1) -> keep this fragment? soft = how wide the dithered band is
bool heroCut( float a, float hard ) {
  if ( uDitherOn < 0.5 ) return a < hard;
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + uDitherT * 0.618034 );
  return a < mix( 0.06, 0.94, n );
}`;
function ditherDepth(map, hard) { return new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: map || null, alphaTest: hard, side: THREE.DoubleSide }); }
export { ditherDepth };

const SKIN_PARS = /* glsl */ `
uniform float uSSS, uTrans;
uniform vec3 uScatter, uTransCol, uMarginCol, uInnerLipCol;
varying vec4 vHMask;
vec3 gSmoothN; float gCav; float gThin; float gSpecMask;
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  ReflectedLight t; t.directDiffuse = vec3(0.0); t.directSpecular = vec3(0.0); t.indirectDiffuse = vec3(0.0); t.indirectSpecular = vec3(0.0);
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, t );
  // a second, sharper specular lobe (skin has an oily film over a rougher surface)
  PhysicalMaterial m2 = material; m2.roughness = max(0.08, material.roughness * 0.52);
  float nl0 = saturate( dot( geometryNormal, directLight.direction ) );
  vec3 spec2 = nl0 * directLight.color * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, m2 );
  reflectedLight.directSpecular += ( t.directSpecular * 0.85 + spec2 * 0.12 ) * gSpecMask * (0.5 + 0.5 * gCav);
  // diffuse: the normal is blurred per channel toward the smooth surface (red scatters furthest), then wrapped
  vec3 L = directLight.direction;
  vec3 nl = vec3( dot( normalize( mix( geometryNormal, gSmoothN, 0.7 * uSSS ) ), L ), dot( normalize( mix( geometryNormal, gSmoothN, 0.4 * uSSS ) ), L ), dot( geometryNormal, L ) );
  vec3 w = uScatter * uSSS;
  vec3 d = pow( saturate( ( nl + w ) / ( 1.0 + w ) ), 1.0 + w );
  float cav = mix( 1.0, gCav, 0.6 );
  reflectedLight.directDiffuse += directLight.color * d * BRDF_Lambert( material.diffuseColor ) * cav;
  // light through thin parts (ears, nostril wings), seen against it
  vec3 th = normalize( -L + geometryNormal * 0.35 );
  float back = pow( saturate( dot( geometryViewDir, th ) ), 3.0 ) * gThin * uTrans;
  reflectedLight.directDiffuse += directLight.color * back * uTransCol * material.diffuseColor * 0.28;
}
`;

// ---------------------------------------------------------------------------------------------------------------
export function skinMaterial(maps, o = {}) {
  const lowQ = !!o.cheap;
  const m = new THREE.MeshPhysicalMaterial({
    map: maps.alb, normalMap: maps.nrm, normalScale: new THREE.Vector2(o.nrmScale ?? 0.9, o.nrmScale ?? 0.9), roughnessMap: maps.pack, aoMap: maps.pack, aoMapIntensity: 0.85,
    roughness: 1, metalness: 0, ior: 1.4, specularIntensity: 1,
    sheen: lowQ ? 0 : 0.18, sheenRoughness: 0.55, sheenColor: new THREE.Color(o.sheen ?? 0xffe2cc),
  });
  m.name = 'heroSkin';
  const U = m.userData.u = {
    uSSS: { value: lowQ ? 0 : (o.sss ?? 1) }, uTrans: { value: lowQ ? 0 : 1 },
    uScatter: { value: new THREE.Vector3(...(o.scatter || [0.55, 0.22, 0.12])) },
    uTransCol: { value: new THREE.Color(o.transCol ?? 0xff6040) }, uMarginCol: { value: new THREE.Color(o.margin ?? 0xc87878) }, uInnerLipCol: { value: new THREE.Color(o.innerLip ?? 0x9a3a3a) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask;\nvarying vec4 vHMask;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvHMask = aMask;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_PARS + '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Skin\n')
      .replace('#include <map_fragment>', `#include <map_fragment>
  // lid margins and inner lips: wet mucosa
  if ( vHMask.w > 0.5 && vHMask.w < 1.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, uMarginCol, 0.55 * vHMask.x );
  if ( vHMask.w > 1.5 && vHMask.w < 2.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, uInnerLipCol, 0.45 + 0.3 * vHMask.x );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  gSpecMask = 1.0; gThin = vHMask.y; gCav = 1.0;
  #ifdef USE_ROUGHNESSMAP
    vec4 pk = texture2D( roughnessMap, vRoughnessMapUv ); gSpecMask = pk.b * 2.0; gCav = pk.r;
  #endif
  roughnessFactor = mix( roughnessFactor, 0.13, vHMask.x );
  gSpecMask = mix( gSpecMask, 1.4, vHMask.x );`)
      .replace('#include <normal_fragment_maps>', '\ngSmoothN = normal;\n#include <normal_fragment_maps>');
  };
  m.customProgramCacheKey = () => 'heroSkin' + (lowQ ? 'L' : 'H');
  return m;
}

// ---------------------------------------------------------------------------------------------------------------
// Eye: a sphere of radius R with a corneal bulge (see eyeGeometry). Local frame: +z is the line of sight.
export const EYE = { R: 0.0121, cornR: 0.0078, cornC: 0.0063, limbusZ: 0.0096, irisZ: 0.0091, irisR: 0.0059 };
export function eyeGeometry(seg = 40) {
  const g = new THREE.SphereGeometry(EYE.R, seg, Math.round(seg * 0.75));
  g.rotateX(-Math.PI / 2); // poles on +-z
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z > EYE.limbusZ - 0.0012) {
      // blend onto the cornea sphere
      const cx = x, cy = y, cz = z - EYE.cornC, l = Math.hypot(cx, cy, cz) || 1, k = Math.min(1, (z - (EYE.limbusZ - 0.0012)) / 0.0012);
      const tx = cx / l * EYE.cornR, ty = cy / l * EYE.cornR, tz = cz / l * EYE.cornR + EYE.cornC;
      p.setXYZ(i, x + (tx - x) * k, y + (ty - y) * k, z + (tz - z) * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
export function eyeMaterial(o = {}) {
  const lowQ = !!o.cheap;
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: lowQ ? 0.06 : 0.025, ior: 1.376, specularIntensity: 0.6 });
  m.name = 'heroEye';
  const U = m.userData.u = {
    tIris: { value: irisTexture() }, tSclera: { value: scleraTexture() },
    uIrisCol: { value: new THREE.Color(o.iris ?? 0x5a3a22) }, uIrisCol2: { value: new THREE.Color(o.iris2 ?? 0x8a6a3a) }, uPupil: { value: 0.36 },
    uLidUp: { value: 0.004 }, uLidLo: { value: -0.005 }, uGaze: { value: new THREE.Matrix3() }, uScleraTint: { value: new THREE.Color(o.sclera ?? 0xffffff) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEL; varying vec3 vEC;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEL = position; vEC = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vEL; varying vec3 vEC;
uniform sampler2D tIris, tSclera; uniform vec3 uIrisCol, uIrisCol2, uScleraTint; uniform float uPupil, uLidUp, uLidLo; uniform mat3 uGaze;`)
      .replace('#include <map_fragment>', `
  vec3 lp = vEL; vec3 V = normalize( lp - vEC );
  float rr = length( lp.xy );
  // sclera: equirectangular around the line of sight
  float az = atan( lp.y, lp.x ) / 6.2831853 + 0.5, pol = acos( clamp( lp.z / ${EYE.R.toFixed(5)}, -1.0, 1.0 ) ) / 3.14159;
  vec3 scl = texture2D( tSclera, vec2( az, clamp( ( pol - 0.12 ) / 0.88, 0.0, 1.0 ) ) ).rgb * uScleraTint * 0.72;
  vec3 col = scl;
  float limb = smoothstep( ${(EYE.irisR + 0.0006).toFixed(5)}, ${(EYE.irisR - 0.0004).toFixed(5)}, rr );
  if ( lp.z > ${(EYE.limbusZ - 0.0016).toFixed(5)} ) {
    // refract through the cornea onto the iris plane
    vec3 cn = normalize( lp - vec3( 0.0, 0.0, ${EYE.cornC.toFixed(5)} ) );
    vec3 tr = refract( V, cn, 1.0 / 1.376 );
    float s = ( ${EYE.irisZ.toFixed(5)} - lp.z ) / min( tr.z, -0.05 );
    vec2 h = ( lp + tr * s ).xy / ${EYE.irisR.toFixed(5)};
    float ir = length( h );
    vec4 it = texture2D( tIris, h * 0.5 + 0.5 );
    vec3 ic = mix( uIrisCol, uIrisCol2, it.g * smoothstep( 0.75, 0.3, ir ) ) * ( 0.35 + 1.1 * it.r );
    ic *= mix( 1.0, 0.45, smoothstep( 0.78, 1.0, ir ) );                      // limbal ring
    float pu = smoothstep( uPupil + 0.025, uPupil - 0.01, ir );
    ic = mix( ic, vec3( 0.004, 0.003, 0.003 ), pu );
    col = mix( scl * 0.92, ic, limb * smoothstep( 1.06, 0.98, ir ) );
  } else col = mix( col, col * 0.88, smoothstep( 0.0, ${EYE.R.toFixed(5)}, lp.z ) * 0.0 );
  // the lids' shadow and the dimmer corners of the globe
  vec3 hp = uGaze * lp;
  float lidSh = smoothstep( uLidUp - 0.0032, uLidUp + 0.0005, hp.y ) * 0.62 + smoothstep( uLidLo + 0.0015, uLidLo - 0.0005, hp.y ) * 0.25;
  // the globe is in the lids' shade: darker under the upper lid, toward the corners and the back
  float corner = smoothstep( 0.004, 0.0115, abs( hp.x ) );
  col *= ( 1.0 - lidSh ) * mix( 0.62, 1.0, smoothstep( -0.002, 0.009, hp.z ) ) * ( 1.0 - 0.32 * corner ) * mix( 0.8, 1.0, smoothstep( uLidUp - 0.006, uLidUp - 0.0015, -hp.y + uLidUp * 2.0 - 0.001 ) );
  diffuseColor.rgb = col;`);
  };
  m.customProgramCacheKey = () => 'heroEye';
  return m;
}

// ---------------------------------------------------------------------------------------------------------------
const HAIR_PARS = /* glsl */ `
uniform vec3 uSpec1; uniform float uShift1, uShift2, uExp1, uExp2, uSpecAmt;
varying vec3 vHT; varying vec2 vHR;
vec3 gHT; float gHNoise;
float strandSpec( vec3 T, vec3 H, float e ) { float th = dot( T, H ); float s = sqrt( max( 0.0, 1.0 - th * th ) ); return smoothstep( -1.0, 0.0, th ) * pow( s, e ); }
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 T = gHT, L = directLight.direction, V = geometryViewDir, N = geometryNormal;
  float TL = dot( T, L ), sinTL = sqrt( max( 0.0, 1.0 - TL * TL ) );
  float wrapNL = saturate( ( dot( N, L ) + 0.45 ) / 1.45 );
  float diff = mix( wrapNL, sinTL * wrapNL, 0.5 );
  reflectedLight.directDiffuse += directLight.color * diff * BRDF_Lambert( material.diffuseColor );
  vec3 H = normalize( L + V );
  vec3 T1 = normalize( T + N * ( uShift1 + gHNoise * 0.25 ) ), T2 = normalize( T + N * ( uShift2 + gHNoise * 0.35 ) );
  float s1 = strandSpec( T1, H, uExp1 ), s2 = strandSpec( T2, H, uExp2 );
  float vis = saturate( dot( N, L ) * 0.7 + 0.3 );
  reflectedLight.directSpecular += directLight.color * vis * uSpecAmt * ( s1 * uSpec1 * 0.07 + s2 * material.diffuseColor * 0.45 * ( 0.5 + 0.8 * gHNoise ) );
}`;
export function hairMaterial(o = {}) {
  const tex = o.map || hairTexture(o.kind || 'straight');
  const a2c = !!o.a2c;
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(o.color ?? 0x2a1e14), map: tex, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, alphaTest: a2c ? 0.08 : 0, alphaToCoverage: a2c, transparent: false, specularIntensity: 0.25 });
  m.name = 'heroHair';
  const U = m.userData.u = { uSpec1: { value: new THREE.Color(o.spec ?? 0xfff2e0) }, uShift1: { value: 0.1 }, uShift2: { value: -0.1 }, uExp1: { value: 160 }, uExp2: { value: 36 }, uSpecAmt: { value: o.specAmt ?? 0.9 } };
  m.userData.depth = ditherDepth(tex, 0.42);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, DITHER_U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aHT; attribute vec2 aHR; varying vec3 vHT; varying vec2 vHR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHT = normalize( normalMatrix * aHT ); vHR = aHR;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + DITHER_GLSL)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_PARS + '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Hair\n')
      .replace('#include <map_fragment>', `#include <map_fragment>
  ${a2c ? '' : 'if ( heroCut( diffuseColor.a, 0.42 ) ) discard; diffuseColor.a = 1.0;'}
  // strand shade from the texture's grey, darker toward the roots and in the inner layers
  float hs = diffuseColor.r / max( 0.001, diffuse.r );
  diffuseColor.rgb = diffuse * mix( 0.55, 1.15, hs ) * mix( 0.45, 1.0, smoothstep( 0.0, 0.45, vMapUv.y ) ) * mix( 0.62, 1.0, vHR.x );
  gHNoise = fract( sin( floor( vMapUv.x * 512.0 ) * 12.9898 + vHR.y * 78.233 ) * 43758.5453 );`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngHT = normalize( vHT );\n#ifdef DOUBLE_SIDED\n  if ( !gl_FrontFacing ) normal = -normal;\n#endif\n');
  };
  m.customProgramCacheKey = () => 'heroHair' + (a2c ? 'A' : 'T');
  return m;
}
// The hair's mass: a solid shell over the scalp, shaded as strands. The strand pattern is a value noise stretched
// along the flow direction (aHT) in the shell's rest space (aRoot, mm), so it neither swims nor stretches as the face
// moves. Coverage (aSh.x) fades at the hairline, where the strands break up through the dither into the skin.
export function hairVolumeMaterial(o = {}) {
  const a2c = !!o.a2c, curly = !!o.curly;
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(o.color ?? 0x2a1e14), roughness: 0.6, metalness: 0, side: THREE.FrontSide, alphaTest: a2c ? 0.1 : 0, alphaToCoverage: a2c, specularIntensity: 0.25 });
  m.name = 'heroHairVol';
  const U = m.userData.u = { uSpec1: { value: new THREE.Color(0xfff2e0) }, uShift1: { value: 0.1 }, uShift2: { value: -0.1 }, uExp1: { value: curly ? 60 : 140 }, uExp2: { value: curly ? 18 : 32 }, uSpecAmt: { value: o.specAmt ?? 0.8 } };
  m.userData.depth = ditherDepth(null, 0.5);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, DITHER_U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aHT; attribute vec2 aHR; attribute vec3 aRoot; attribute vec2 aSh; varying vec3 vHT; varying vec2 vHR; varying vec3 vRoot; varying vec2 vSh; varying vec3 vHO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHT = normalize( normalMatrix * aHT ); vHR = aHR; vRoot = aRoot; vSh = aSh; vHO = aHT;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRoot; varying vec2 vSh; varying vec3 vHO;
float vh13( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float vn3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( vh13( i ), vh13( i + vec3( 1, 0, 0 ) ), f.x ), mix( vh13( i + vec3( 0, 1, 0 ) ), vh13( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( vh13( i + vec3( 0, 0, 1 ) ), vh13( i + vec3( 1, 0, 1 ) ), f.x ), mix( vh13( i + vec3( 0, 1, 1 ) ), vh13( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
` + DITHER_GLSL)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_PARS + '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Hair\n')
      .replace('#include <map_fragment>', `#include <map_fragment>
  // strands: fine across the flow, long along it; clumps at a coarser scale
  vec3 T0 = normalize( vHO ), q = vRoot * 1000.0;
  float along = dot( q, T0 ); vec3 perp = q - T0 * along;
  ${curly ? 'perp += T0 * 0.0; along *= 3.0; perp += vec3( sin( along * 0.9 ), cos( along * 0.7 ), sin( along * 0.8 ) ) * 0.6;' : ''}
  float s1 = vn3( perp * 2.6 + T0 * along * 0.06 ), s2 = vn3( perp * 6.5 + T0 * along * 0.12 + 3.1 ), cl = vn3( perp * 0.55 + T0 * along * 0.03 + 7.7 );
  // strand detail fades out with distance (a high-contrast pattern turned into stripes at mid range)
  float fw = clamp( length( fwidth( q ) ) * 0.6, 0.0, 1.0 );
  float strand = clamp( mix( 0.5 * s1 + 0.32 * s2 + 0.2 * cl - 0.01, 0.5, fw ), 0.0, 1.0 );
  diffuseColor.rgb = diffuse * mix( 0.7, 1.08, strand ) * mix( 0.78, 1.0, smoothstep( 0.0015, 0.008, vSh.y ) );
  float cov = smoothstep( 0.04, 0.55, vSh.x ) * mix( 0.55, 1.25, strand ) + smoothstep( 0.6, 0.9, vSh.x );
  ${a2c ? 'diffuseColor.a = clamp( cov, 0.0, 1.0 );' : 'if ( heroCut( clamp( cov, 0.0, 1.0 ), 0.5 ) ) discard; diffuseColor.a = 1.0;'}
  gHNoise = strand;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngHT = normalize( vHT );\n');
  };
  m.customProgramCacheKey = () => 'heroHairVol' + (a2c ? 'A' : 'T') + (curly ? 'c' : '');
  return m;
}

// fine hairs for brows and beards share the strand shader with a different texture
export function fineHairMaterial(o = {}) { return hairMaterial({ ...o, map: fineHairTexture() }); }

// Fur shells for brows, beards and close crops: stacked offsets of the skin whose alpha is decided per fragment. Each
// follicle cell (a jittered 3D grid on the rest skin) holds one hair of random length; its cross-section shrinks as the
// shell rises and slides along the growth direction, so hairs lean the way they grow. One hash per fragment.
export function shellMaterial(o = {}) {
  const a2c = !!o.a2c;
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(o.color ?? 0x2a1e14), roughness: 0.6, metalness: 0, side: THREE.FrontSide, alphaTest: a2c ? 0.1 : 0, alphaToCoverage: a2c, specularIntensity: 0.25 });
  m.name = 'heroShell';
  const U = m.userData.u = { uSpec1: { value: new THREE.Color(0xfff2e0) }, uShift1: { value: 0.1 }, uShift2: { value: -0.1 }, uExp1: { value: 90 }, uExp2: { value: 24 }, uSpecAmt: { value: o.specAmt ?? 0.4 },
    uCell: { value: o.cell ?? 0.55 }, uRad: { value: o.rad ?? 0.2 }, uSlant: { value: o.slant ?? 1.2 }, uLen: { value: o.len ?? 0.006 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, DITHER_U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aHT; attribute vec2 aHR; attribute vec3 aRoot; attribute vec2 aSh; varying vec3 vHT; varying vec2 vHR; varying vec3 vRoot; varying vec2 vSh; varying vec3 vHO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHT = normalize( normalMatrix * aHT ); vHR = aHR; vRoot = aRoot; vSh = aSh; vHO = aHT;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCell, uRad, uSlant, uLen; varying vec3 vRoot; varying vec2 vSh; varying vec3 vHO;\nfloat sh13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }' + DITHER_GLSL)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_PARS + '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Hair\n')
      .replace('#include <map_fragment>', `#include <map_fragment>
  // vSh.x: height of this shell (0 skin .. 1 tip), vSh.y: density here (0..1)
  vec3 hd = normalize( vHO );
  vec3 q = ( vRoot * 1000.0 - hd * vSh.x * uLen * 1000.0 * uSlant ) / uCell;
  vec3 ci = floor( q ), cf = fract( q );
  float id = sh13( ci ), id2 = sh13( ci + 17.3 );
  vec3 c = vec3( 0.25 + 0.5 * id, 0.25 + 0.5 * id2, 0.25 + 0.5 * sh13( ci + 5.1 ) );
  float len = 0.45 + 0.55 * fract( id * 7.13 );
  float here = step( fract( id2 * 3.7 ), vSh.y ) * step( vSh.x, len );
  float r = uRad * ( 1.0 - 0.75 * vSh.x / len );
  float dd = length( cf - c );
  diffuseColor.a = here * smoothstep( r, r * 0.55, dd );
  ${a2c ? '' : 'if ( heroCut( diffuseColor.a, 0.45 ) ) discard; diffuseColor.a = 1.0;'}
  diffuseColor.rgb *= mix( 0.55, 1.05, vSh.x / len ) * ( 0.85 + 0.3 * fract( id * 3.1 ) );
  gHNoise = fract( id * 11.7 );`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngHT = normalize( vHT );\n');
  };
  m.customProgramCacheKey = () => 'heroShell' + (a2c ? 'A' : 'T');
  return m;
}

export function lashMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color ?? 0x1a120c), map: lashTexture(), roughness: 0.55, side: THREE.DoubleSide, alphaTest: o.a2c ? 0.1 : 0, alphaToCoverage: !!o.a2c });
  if (!o.a2c) m.onBeforeCompile = (s) => { Object.assign(s.uniforms, DITHER_U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + DITHER_GLSL).replace('#include <alphatest_fragment>', 'if ( heroCut( diffuseColor.a, 0.35 ) ) discard; diffuseColor.a = 1.0;'); };
  m.customProgramCacheKey = () => 'heroLash' + (o.a2c ? 'A' : 'D');
  m.name = 'heroLash'; return m;
}
export function mouthMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x5a1c1c, roughness: 0.45, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = aMask.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix( 1.0, 0.06, vDeep );');
  };
  m.customProgramCacheKey = () => 'heroMouth'; m.name = 'heroMouth';
  return m;
}
export function teethMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xe9e2d0, roughness: 0.22, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.15, sheen: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = aMask.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix( 1.0, 0.18, vDeep );');
  };
  m.customProgramCacheKey = () => 'heroTeeth'; m.name = 'heroTeeth';
  return m;
}
export function tongueMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xa84848, roughness: 0.38 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = aMask.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix( 1.0, 0.12, vDeep );');
  };
  m.customProgramCacheKey = () => 'heroTongue'; m.name = 'heroTongue';
  return m;
}
