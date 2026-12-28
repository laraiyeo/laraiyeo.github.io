/** shaders.js — GLSL ES 1.00, so the same code runs on expo-gl and in a browser. */

const HEAD = `
precision highp float;
precision highp int;
`;

export const LIT_VS = `${HEAD}
attribute vec3 aPos;
attribute vec3 aNrm;
attribute float aFx;
attribute vec4 aCol;
uniform mat4 uVP;
uniform mat4 uModel;
uniform mat4 uShadowM;
uniform float uTime;
uniform float uHop;
varying vec3 vPos;
varying vec3 vNrm;
varying vec4 vCol;
varying float vGlow;
varying vec3 vSh;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vec3 n = normalize(mat3(uModel) * aNrm);
  if (aFx < 0.0) {
    float s = -aFx;
    if (uHop > 0.0) {
      w.y += abs(sin(uTime * (3.0 + s * 2.5) + s * 40.0)) * 0.10 * uHop * step(0.35, fract(s * 7.0));
    } else {
      float ph = uTime * 1.7 + w.x * 0.35 + w.z * 0.27;
      w.x += (sin(ph) * 0.10 + sin(ph * 2.3) * 0.04) * s;
      w.z += (cos(ph * 0.9) * 0.08 + sin(uTime * 5.0 - s * 7.0) * 0.16 * step(0.9, abs(aNrm.z))) * s;
    }
  }
  vPos = w.xyz;
  vNrm = n;
  vCol = aCol;
  vGlow = max(aFx, 0.0);
  vec4 sh = uShadowM * vec4(w.xyz + n * 0.10, 1.0);
  vSh = sh.xyz * 0.5 + 0.5;
  gl_Position = uVP * w;
}`;

export const LIT_FS = `${HEAD}
varying vec3 vPos;
varying vec3 vNrm;
varying vec4 vCol;
varying float vGlow;
varying vec3 vSh;
uniform vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGndCol;
uniform vec3 uFogCol;
uniform float uFogK;
uniform float uFogFrom;
uniform float uTime;
uniform float uNight;
uniform float uFlood;
uniform float uGround;
uniform vec4 uTint;
uniform sampler2D uShadow;
uniform float uTexel;

float unpack(vec4 c) { return dot(c, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)); }
float lit(vec2 uv, float z) { return step(z, unpack(texture2D(uShadow, uv))); }
float shadowAt() {
  if (vSh.x < 0.002 || vSh.x > 0.998 || vSh.y < 0.002 || vSh.y > 0.998 || vSh.z > 1.0) return 1.0;
  float z = vSh.z - 0.0016;
  float s = lit(vSh.xy, z) * 2.0;
  s += lit(vSh.xy + vec2(uTexel, 0.4 * uTexel), z) + lit(vSh.xy + vec2(-uTexel, -0.4 * uTexel), z);
  s += lit(vSh.xy + vec2(-0.4 * uTexel, uTexel), z) + lit(vSh.xy + vec2(0.4 * uTexel, -uTexel), z);
  return s / 6.0;
}
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  if (dot(n, toEye) < 0.0) n = -n;
  vec3 c = mix(vCol.rgb, uTint.rgb, uTint.a);
  c *= c;
  if (uGround > 0.5) {
    c *= 0.86 + 0.20 * noise(vPos.xz * 0.55) + 0.10 * noise(vPos.xz * 4.0);
  }
  // Clouds drift over the sun
  float cloud = 1.0 - 0.38 * smoothstep(0.55, 0.80, noise(vPos.xz * 0.022 + vec2(uTime * 0.018, uTime * 0.011)));
  float sun = max(dot(n, uSunDir), 0.0) * cloud;
  if (sun > 0.0) sun *= shadowAt();
  vec3 light = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) + uSunCol * sun;
  // Floodlights: a pool of light over the pitch and up the stands
  vec2 d = max(abs(vPos.xz - 45.0) - vec2(10.0, 7.0), 0.0);
  light += vec3(1.0, 0.98, 0.92) * uFlood * exp(-dot(d, d) * 0.014) * (0.45 + 0.55 * abs(n.y));
  vec3 col = c * light;
  if (vGlow > 0.0) {
    vec3 g = c;
    float on = 1.0;
    if (vGlow > 0.75 && vGlow < 0.83) { // windows: warm, and not every one lit
      g = vec3(1.0, 0.70, 0.30);
      on = step(0.42, hash2(floor(vPos.xz * 0.9) + floor(vPos.y * 0.9)));
    }
    col = mix(col, g * 1.25, on * vGlow * uNight);
  }
  col = col / (1.0 + 0.22 * max(col - 0.45, 0.0)); // hold back the whites
  float fog = 1.0 - exp(-pow(max(0.0, dist - uFogFrom) * uFogK, 2.0));
  col = mix(col, uFogCol, fog);
  gl_FragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), vCol.a);
}`;

export const SHADOW_VS = `${HEAD}
attribute vec3 aPos;
uniform mat4 uVP;
uniform mat4 uModel;
varying float vZ;
void main() {
  vec4 p = uVP * uModel * vec4(aPos, 1.0);
  vZ = p.z * 0.5 + 0.5;
  gl_Position = p;
}`;

export const SHADOW_FS = `${HEAD}
varying float vZ;
void main() {
  vec4 e = fract(vZ * vec4(1.0, 255.0, 65025.0, 16581375.0));
  e -= e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  gl_FragColor = e;
}`;

/** The sky: a gradient by the angle of the view, stars at night. */
export const SKY_VS = `${HEAD}
attribute vec2 aPos;
varying vec2 vP;
void main() { vP = aPos; gl_Position = vec4(aPos, 0.999, 1.0); }`;

export const SKY_FS = `${HEAD}
varying vec2 vP;
uniform float uPitch;
uniform float uHalf;
uniform float uYaw;
uniform float uAspect;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform float uNight;
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float a = uPitch + vP.y * uHalf;
  vec3 c = mix(uLow, uHigh, smoothstep(0.0, 0.55, a));
  vec2 g = floor(vec2(uYaw + vP.x * uHalf * uAspect, a) * 90.0);
  c += vec3(0.8) * step(0.9965, hash2(g)) * uNight * smoothstep(0.03, 0.2, a);
  gl_FragColor = vec4(sqrt(c), 1.0);
}`;

/** Flat shapes that always face the camera: labels, lamp glow, dust. */
export const BILL_VS = `${HEAD}
attribute vec3 aPos;
attribute vec2 aOff;
attribute vec4 aCol;
uniform mat4 uVP;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uScale;
varying vec4 vCol;
void main() {
  vCol = aCol;
  gl_Position = uVP * vec4(aPos + (uRight * aOff.x + uUp * aOff.y) * uScale, 1.0);
}`;

export const BILL_FS = `${HEAD}
varying vec4 vCol;
uniform float uAlpha;
void main() { gl_FragColor = vec4(vCol.rgb, vCol.a * uAlpha); }`;
