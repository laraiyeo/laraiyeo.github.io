/**
 * shaders.js — how the 3D world is painted (GLSL ES 3.00: expo-gl on a phone,
 * WebGL 2 in a browser).
 *
 * Every surface is made up from its material and its uv in metres, so nothing
 * is a picture that blurs close to: brick courses, ribs, panes, mown bands.
 * Fine patterns fade to their average as they get smaller than a pixel.
 *
 * Weather: rain darkens and polishes whatever the sky can see, and stands in
 * the hollows; snow settles on what faces up. "What the sky can see" is a
 * picture of the ground from straight above (uTop), so under a roof stays dry.
 * Feet leave their mark in uTrail (weather.js), which presses the snow down
 * and cuts the turf up.
 */
import { M } from "./materials";
import { REACH } from "./glyphs";

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
const defs = Object.entries(M).map(([k, v]) => `#define M_${k} ${v}`).join("\n") + "\n";

const VARY = (io) => `
${io} vec3 vPos;
${io} vec3 vNrm;
${io} vec2 vUV;
${io} vec4 vCol;
flat ${io} int vMat;
`;

export const WORLD_VS = `${HEAD}${defs}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in float aMat;
layout(location=3) in vec2 aUV;
layout(location=4) in vec4 aCol;
uniform mat4 uVP;
uniform mat4 uModel;
uniform float uTime;
uniform float uGrow;
uniform float uBlades; // how far off blades of grass are still seen
uniform vec3 uEye;
layout(location=5) in vec4 aSpot;  // a square of a lawn: where, and which way round (grass.js Meadow)
layout(location=6) in vec3 aGreen; // … and its colour
${VARY("out")}
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  w.y *= uGrow;
  vMat = int(aMat + 0.5);
  if (vMat == M_BLADE && aPos.y > 0.0) {
    // A breath of wind; far off they lie down into the turf
    w.xz += vec2(sin(uTime * 1.7 + w.x * 1.3 + w.z * 0.7), sin(uTime * 1.3 + w.z * 1.1)) * 0.0035;
    w.y = 0.021 + (w.y - 0.021) * smoothstep(uBlades, uBlades * 0.55, distance(w.xyz, uEye));
  }
  if (vMat == M_LAWN) {
    vec2 q = aPos.xz - 0.125;
    q = aSpot.w < 0.5 ? q : aSpot.w < 1.5 ? vec2(-q.y, q.x) : aSpot.w < 2.5 ? -q : vec2(q.y, -q.x);
    w.xz = aSpot.xz + q;
    if (aPos.y > 0.0) w.xz += vec2(sin(uTime * 1.7 + w.x * 1.3 + w.z * 0.7), sin(uTime * 1.3 + w.z * 1.1)) * 0.007;
    w.y = aSpot.y + aPos.y * smoothstep(uBlades, uBlades * 0.6, distance(w.xyz, uEye));
  }
  vPos = w.xyz;
  vNrm = mat3(uModel) * aNrm;
  vUV = aUV;
  vCol = vMat == M_LAWN ? vec4(aGreen, 1.0) : aCol;
  gl_Position = uVP * w;
}`;

// Many of one thing: seats, fans, trees. aUV holds where a fan's hands go when they fly up.
export const MANY_VS = `${HEAD}${defs}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in float aMat;
layout(location=3) in vec2 aUV;
layout(location=4) in vec4 aCol;
layout(location=5) in vec3 iPos;
layout(location=6) in vec4 iCol;
layout(location=7) in vec4 iFx;
uniform mat4 uVP;
uniform float uTime;
uniform vec2 uHop; // home fans, away fans
uniform vec2 uGone; // the share of each who have left
uniform float uGrow;
uniform int uKind; // 0 seats · 1 fans · 2 trees · 3 the seats left behind by those who went
uniform vec4 uClose; // fans this near (w) to that point are drawn by crowdClose.js
${VARY("out")}
vec3 skinOf(float h) {
  float i = floor(h * 5.99);
  return i < 1.0 ? vec3(0.93, 0.75, 0.62) : i < 2.0 ? vec3(0.85, 0.65, 0.50) : i < 3.0 ? vec3(0.96, 0.81, 0.71) : i < 4.0 ? vec3(0.55, 0.36, 0.25) : i < 5.0 ? vec3(0.72, 0.50, 0.35) : vec3(0.36, 0.23, 0.16);
}
vec3 hairOf(float h) {
  float i = floor(h * 6.99);
  return i < 2.0 ? vec3(0.13, 0.09, 0.07) : i < 3.0 ? vec3(0.28, 0.18, 0.11) : i < 4.0 ? vec3(0.50, 0.36, 0.22) : i < 5.0 ? vec3(0.76, 0.62, 0.38) : i < 6.0 ? vec3(0.58, 0.58, 0.58) : vec3(0.10, 0.10, 0.12);
}
void main() {
  float a = iFx.x * 6.2831853;
  float c = cos(a), s = sin(a);
  vec3 p = aPos;
  vec4 col = vec4(iCol.rgb, 1.0);
  int mat = int(aMat + 0.5);
  float walk = 0.0; // 0 in his place .. 1 gone
  if (uKind == 1 || uKind == 3) {
    // (crowd.js fan: an odd byte is one of the visitors')
    float byte = floor(iCol.a * 255.0 + 0.5), guest = mod(byte, 2.0);
    float rank = fract(floor(byte * 0.5) * 0.6180339);
    walk = clamp((mix(uGone.x, uGone.y, guest) - rank) * 9.0, 0.0, 1.0);
  }
  if (uKind == 1) {
    float ph = iCol.a * 40.0;
    float keen = fract(iCol.a * 7.31);
    float up = smoothstep(0.0, 0.35, mix(uHop.x, uHop.y, mod(floor(iCol.a * 255.0 + 0.5), 2.0)) - keen * 0.85) * (1.0 - step(0.001, walk));
    int part = mat;
    float lively = 0.5 + 0.5 * sin(uTime * (0.6 + keen) + ph);
    if (part == 4 || part == 5) { // arms and hands
      float r = max(up, step(0.965, fract(iCol.a * 23.7 + floor(uTime * 0.13 + iCol.a * 9.0) * 0.37)) * lively);
      p.y = mix(p.y, aUV.y, r);
      p.z = mix(p.z, aUV.x, r);
    }
    p.y += up * abs(sin(uTime * (5.0 + keen * 2.5) + ph)) * 0.30;
    p.x += sin(uTime * 0.9 + ph) * 0.02 * p.y;
    p *= 0.93 + iFx.w * 0.14;
    // Off along the row to the gangway, and away
    p.x += (keen > 0.5 ? 1.0 : -1.0) * walk * 3.2;
    p *= 1.0 - smoothstep(0.7, 1.0, walk);
    vec3 skin = skinOf(iFx.y);
    if (part == 1 || part == 5) col.rgb = skin * aCol.rgb;
    else if (part == 6) col.rgb = aCol.rgb;
    else if (part == 2) col.rgb = iFx.z > 0.86 ? iCol.rgb * 0.8 : hairOf(fract(iFx.z * 3.7));
    else if (part == 3) col.rgb = iFx.z < 0.5 ? vec3(0.13, 0.16, 0.22) : vec3(0.24, 0.24, 0.26);
    col.a = (0.45 + 0.55 * clamp(aPos.y / 1.2, 0.0, 1.0)) * aCol.a;
    if (uClose.w > 0.0 && distance(iPos, uClose.xyz) < uClose.w) p = vec3(0.0);
    mat = M_PAINT;
  } else if (uKind == 2) {
    p *= iFx.y * 24.0; // metres tall
    p.y *= 0.8 + iFx.z * 0.5;
    float sway = p.y * p.y * 0.0006;
    p.x += sin(uTime * 1.1 + iPos.x) * sway * 2.0;
    p.z += cos(uTime * 0.9 + iPos.z) * sway * 2.0;
    col = mat == M_LEAF ? vec4(iCol.rgb * (0.8 + 0.4 * aCol.r), aCol.a) : aCol;
  } else {
    col.a = aCol.a;
    if (uKind == 3) p *= step(0.25, walk);
    // (a part with no blue in it takes the second colour)
    col.rgb = aCol.r - aCol.b > 0.5 ? iFx.yzw : col.rgb * aCol.r;
  }
  vec3 w = iPos + vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  w.y *= uGrow;
  vPos = w;
  vNrm = vec3(c * aNrm.x + s * aNrm.z, aNrm.y, -s * aNrm.x + c * aNrm.z);
  vUV = aUV;
  vCol = col;
  vMat = mat;
  gl_Position = uVP * vec4(w, 1.0);
}`;

/** Light, weather and helpers, shared by everything that's drawn. */
const LIGHT = `
uniform vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform vec3 uGnd;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform float uFogK;
uniform float uFogFrom;
uniform float uTime;
uniform float uNight;
uniform float uFlood;
uniform float uWet;
uniform float uSnow;
uniform mat4 uShadowM;
uniform mat4 uTopM;
uniform mat4 uNearM;
uniform float uNear;
uniform vec4 uBowl; // half sizes of the bowl (to the back of the stands) and its light
uniform sampler2DShadow uShadow;
uniform sampler2DShadow uTop;
uniform sampler2DShadow uNearMap;
uniform sampler2D uNoise;
uniform vec4 uTexel; // 1 / size of: shadow map, sky map, near map

float shadowAt(vec3 p, vec3 n) {
  vec4 q = uShadowM * vec4(p + n * (0.14 + 0.10 * (1.0 - abs(n.y))), 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.001 || s.x > 0.999 || s.y < 0.001 || s.y > 0.999 || s.z > 1.0) return 1.0;
  s.z -= 0.0005;
  float t = uTexel.x * 1.1;
  float r = texture(uShadow, s) * 2.0;
  r += texture(uShadow, s + vec3(t, t * 0.4, 0.0)) + texture(uShadow, s + vec3(-t, -t * 0.4, 0.0));
  r += texture(uShadow, s + vec3(-t * 0.4, t, 0.0)) + texture(uShadow, s + vec3(t * 0.4, -t, 0.0));
  r /= 6.0;
  if (uNear > 0.5) {
    q = uNearM * vec4(p + n * 0.02, 1.0);
    s = q.xyz * 0.5 + 0.5;
    if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) {
      s.z -= 0.0012;
      t = uTexel.z;
      r *= (texture(uNearMap, s) + texture(uNearMap, s + vec3(t, 0.0, 0.0)) + texture(uNearMap, s + vec3(0.0, t, 0.0)) + texture(uNearMap, s + vec3(t, t, 0.0))) * 0.25;
    }
  }
  return r;
}
/** How much of the sky is overhead: 1 out in the open, 0 under a roof (soft at the edge). */
float openAt(vec3 p) {
  vec4 q = uTopM * vec4(p + vec3(0.0, 0.35, 0.0), 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998) return 1.0;
  float t = uTexel.y * 2.6;
  return (texture(uTop, s) * 2.0 + texture(uTop, s + vec3(t, 0.0, 0.0)) + texture(uTop, s + vec3(-t, 0.0, 0.0)) + texture(uTop, s + vec3(0.0, t, 0.0)) + texture(uTop, s + vec3(0.0, -t, 0.0))) / 6.0;
}
vec3 skyAt(vec3 d) {
  return mix(uLow, uHigh, pow(clamp(d.y, 0.0, 1.0), 0.6));
}
vec3 lampPos(int i) {
  return vec3(i == 0 || i == 2 ? -uBowl.x : uBowl.x, 42.0, i < 2 ? -uBowl.y : uBowl.y);
}
/** Light falling on a surface. spec, gloss: how shiny; r = the shiny part (returned apart). */
vec3 lightOn(vec3 p, vec3 n, vec3 v, float ao, float open, float spec, float gloss, out vec3 shine) {
  float nl = max(dot(n, uSunDir), 0.0);
  float sh = nl > 0.0 ? shadowAt(p, n) : 0.0;
  float inside = mix(0.62, 1.0, open);
  vec3 L = mix(uGnd, uSky, n.y * 0.5 + 0.5) * ao * inside + uSunCol * nl * sh;
  shine = vec3(0.0);
  vec3 h = normalize(uSunDir + v);
  shine += uSunCol * pow(max(dot(n, h), 0.0), gloss) * spec * sh * (gloss * 0.02 + 0.3);
  if (uFlood > 0.0) {
    vec2 o = max(abs(p.xz) - uBowl.xy * 0.72, 0.0);
    float in2 = exp(-dot(o, o) * 0.0022);
    vec3 fl = vec3(0.0);
    if (in2 > 0.004) {
      for (int i = 0; i < 4; i++) {
        vec3 d = lampPos(i) - p;
        float q = dot(d, d);
        d *= inversesqrt(q);
        float w = (dot(uBowl.xy, uBowl.xy) + 900.0) * 0.23 / (q + 1400.0); // as bright in a big bowl as a small one
        fl += max(dot(n, d) * 0.8 + 0.2, 0.0) * w;
        shine += vec3(1.0, 0.98, 0.94) * pow(max(dot(n, normalize(d + v)), 0.0), gloss) * spec * w * uFlood * in2 * (gloss * 0.008 + 0.15);
      }
      L += fl * vec3(1.0, 0.985, 0.95) * uFlood * in2 * uBowl.z * mix(0.75, 1.0, ao) * mix(0.62, 1.0, open);
    }
  }
  return L;
}
vec3 finish(vec3 c, float dist) {
  float fog = 1.0 - exp(-pow(max(0.0, dist - uFogFrom) * uFogK, 1.6));
  c = mix(c, uLow, clamp(fog, 0.0, 1.0));
  c *= 0.50;
  c = (c * (2.35 * c + 0.12)) / (c * (2.2 * c + 0.62) + 0.13); // filmic: soft in the lights, deep in the darks
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}
float hash2(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 43.7);
}
/** Rings where drops land in standing water: a push on the surface normal. */
vec2 ripples(vec2 p, float t) {
  vec2 r = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (1.4 + float(k) * 0.7) + float(k) * 17.3;
    vec2 c = floor(q), f = fract(q) - 0.5;
    float h = hash2(c);
    float a = fract(t * (0.9 + h * 0.5) + h * 7.0);
    vec2 o = (vec2(hash2(c + 3.1), hash2(c + 7.7)) - 0.5) * 0.5;
    float d = length(f - o);
    float w = sin((d - a * 0.5) * 46.0) * smoothstep(0.09, 0.0, abs(d - a * 0.45)) * (1.0 - a);
    r += (f - o) / max(d, 0.02) * w;
  }
  return r;
}
`;

export const WORLD_FS = `${HEAD}${defs}
${VARY("in")}
uniform sampler2D uGlyph;
uniform sampler2D uTrail;
uniform vec4 uTrailBox; // 1 / width, 1 / depth of the ground it covers, strength
uniform vec3 uGrassA;
uniform vec3 uGrassB;
uniform vec4 uTurf; // mowing pattern, wear, hybrid sheen, heavy rain
uniform float uAlpha;
uniform float uLive; // a match is on (LED boards, screens)
out vec4 outCol;
${LIGHT}

/** A line of width w every 1 along x, going to its average when too fine to see. */
float rule(float x, float w) {
  float f = max(fwidth(x), 1e-5);
  float d = abs(fract(x - 0.5) - 0.5);
  float l = 1.0 - smoothstep(w * 0.5 - f * 0.6, w * 0.5 + f * 0.6, d);
  return mix(l, w, clamp(f * 2.2 - 0.45, 0.0, 1.0));
}
/** How much of a line of width w covers this pixel, d from its middle, f = metres to a pixel. */
float seg(float d, float w, float f) {
  float ww = max(w, f * 0.85);
  return clamp((ww * 0.5 - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 0.45 + w / ww * 0.55);
}
/** The white lines, p from the middle of the pitch: x = coverage, y = metres to the nearest. */
vec2 pitchLines(vec2 p) {
  vec2 q = abs(p), f = max(fwidth(p), vec2(1e-4));
  float W = 0.13, c = 0.0, d = 1e3, e;
  if (q.x < 52.56) { e = abs(q.y - 34.0); d = min(d, e); c = max(c, seg(e, W, f.y)); }
  if (q.y < 34.06) {
    e = abs(q.x - 52.5); d = min(d, e); c = max(c, seg(e, W, f.x));
    e = q.x; d = min(d, e); c = max(c, seg(e, W, f.x));
  }
  if (q.x > 35.94 && q.x < 52.5) { e = abs(q.y - 20.16); d = min(d, e); c = max(c, seg(e, W, f.y)); }
  if (q.y < 20.22) { e = abs(q.x - 36.0); d = min(d, e); c = max(c, seg(e, W, f.x)); }
  if (q.x > 46.94 && q.x < 52.5) { e = abs(q.y - 9.16); d = min(d, e); c = max(c, seg(e, W, f.y)); }
  if (q.y < 9.22) { e = abs(q.x - 47.0); d = min(d, e); c = max(c, seg(e, W, f.x)); }
  float r = length(p), fr = max(fwidth(r), 1e-4);
  e = abs(r - 9.15); d = min(d, e); c = max(c, seg(e, W, fr));
  e = max(0.0, r - 0.08); d = min(d, e); c = max(c, seg(e, W, max(f.x, f.y)));
  float s = length(q - vec2(41.5, 0.0)), fs = max(fwidth(s), 1e-4);
  e = max(0.0, s - 0.08); d = min(d, e); c = max(c, seg(e, W, max(f.x, f.y)));
  if (q.x < 36.0) { e = abs(s - 9.15); d = min(d, e); c = max(c, seg(e, W, fs)); }
  if (q.x < 52.5 && q.y < 34.0) {
    s = length(q - vec2(52.5, 34.0)); fs = max(fwidth(s), 1e-4);
    e = abs(s - 1.0); d = min(d, e); c = max(c, seg(e, W, fs));
  }
  return vec2(c, d);
}
void main() {
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  if (dot(n, v) < 0.0 && vMat != M_BLADE && vMat != M_LAWN) n = -n;
  vec3 c = vCol.rgb * vCol.rgb;
  float ao = vCol.a, spec = 0.02, gloss = 12.0, alpha = 1.0;
  vec3 glow = vec3(0.0);
  float mirror = 0.0; // share of the sky seen in it
  vec2 uv = vUV;
  vec4 nz = texture(uNoise, vPos.xz * 0.021 + vPos.y * 0.017);
  vec4 nf = texture(uNoise, uv * 0.13);
  int m = vMat;
  bool takesSnow = true, blade = m == M_BLADE || m == M_LAWN;
  if (blade) m = m == M_BLADE ? M_PITCH : M_TURF;

  if (m == M_PITCH || m == M_TURF) {
    takesSnow = false;
    vec2 p = vPos.xz;
    vec4 big = texture(uNoise, p * 0.009), fine = texture(uNoise, p * 0.31), mid = texture(uNoise, p * 0.071);
    float close = exp(-dist * 0.012);
    if (m == M_PITCH) {
      bool on = abs(p.x) < 56.5 && abs(p.y) < 38.0;
      vec2 st = vec2(p.x + 52.5, p.y + 34.0) / vec2(5.833, 5.667);
      float sx = fract(st.x * 0.5) < 0.5 ? 1.0 : -1.0, sy = fract(st.y * 0.5) < 0.5 ? 1.0 : -1.0;
      // Mown grass leans: a band is lighter when you look along it
      float lean = clamp(dot(v.xz, vec2(1.0, 0.25)) * 1.2, -1.0, 1.0);
      float band = uTurf.x < 0.5 ? sx : uTurf.x < 1.5 ? sx * sy : uTurf.x < 2.5 ? sy : (fract((st.x + st.y) * 0.5) < 0.5 ? 1.0 : -1.0);
      if (!on) band = 0.0;
      c = mix(uGrassA, uGrassB, 0.5 + 0.5 * band * (0.72 + 0.28 * abs(lean)));
      c *= 0.86 + 0.26 * big.r * 1.0 + 0.10 * (mid.g - 0.5) + (fine.b - 0.5) * 0.34 * close;
      // Worn goalmouths and centre, and a poor pitch all over
      vec2 q = abs(p);
      float bare = exp(-dot((q - vec2(50.0, 0.0)) * vec2(0.22, 0.2), (q - vec2(50.0, 0.0)) * vec2(0.22, 0.2))) + 0.5 * exp(-dot(p, p) * 0.03) + 0.35 * exp(-abs(q.x - 0.0) * 0.02) * exp(-pow(q.y - 32.5, 2.0) * 0.5);
      float worn = smoothstep(0.35, 1.0, bare * uTurf.y * 1.5 + uTurf.y * 0.75 * mid.r + (mid.g - 0.5) * 0.5 * uTurf.y);
      vec4 tr = texture(uTrail, p * uTrailBox.xy + 0.5);
      worn = max(worn, tr.r * uWet * 0.55 * uTrailBox.z);
      c = mix(c, vec3(0.16, 0.115, 0.065) * (0.8 + 0.5 * fine.g), worn * 0.8);
      vec2 pl = pitchLines(p);
      float dl = pl.y, ln = on ? pl.x : 0.0;
      if (uSnow > 0.0) {
        float e = 0.09;
        float t0 = tr.r * uTrailBox.z;
        float tx = texture(uTrail, (p + vec2(e, 0.0)) * uTrailBox.xy + 0.5).r, tz = texture(uTrail, (p + vec2(0.0, e)) * uTrailBox.xy + 0.5).r;
        float swept = 1.0 - smoothstep(0.22, 0.62, dl + (mid.b - 0.5) * 0.35);
        float depth = uSnow * (0.80 + 0.45 * big.g + 0.25 * mid.r) - t0 * 0.95 - (on ? swept * 1.1 : 0.0);
        float s = smoothstep(0.16, 0.44, depth + (fine.b - 0.5) * 0.22 + (fine.r - 0.5) * 0.12);
        // Crushed snow in the prints: grey-green slush rather than clean grass
        vec3 slush = mix(c, vec3(0.42, 0.47, 0.48), 0.42 * uSnow);
        c = mix(mix(c, slush, smoothstep(0.08, 0.5, t0)), vec3(0.70, 0.745, 0.80) * (0.86 + 0.16 * fine.g + 0.14 * big.b + 0.10 * (mid.g - 0.5)) * (1.0 - 0.45 * smoothstep(0.04, 0.6, t0)), s);
        n = normalize(n + vec3((t0 - tx) * 1.9, 0.0, (t0 - tz) * 1.9) * uTrailBox.z + vec3(mid.g - 0.5, 0.0, mid.b - 0.5) * 0.34 * s);
        glow += vec3(0.9, 0.95, 1.0) * step(0.985, hash2(floor(p * 24.0))) * s * 0.10 * exp(-dist * 0.03) * (1.0 - uNight * 0.4);
        c = mix(c, vec3(0.80), ln * (1.0 - s * 0.85));
      } else c = mix(c, vec3(0.80, 0.83, 0.80), ln * (0.94 - worn * 0.45));
    } else {
      c *= 0.80 + 0.34 * big.r + 0.18 * (mid.g - 0.5) + (fine.b - 0.5) * 0.30 * close;
      c = mix(c, c * vec3(1.18, 1.05, 0.72), smoothstep(0.5, 0.85, texture(uNoise, p * 0.0031).g) * 0.5);
      takesSnow = true;
    }
    if (uWet > 0.0) {
      float hollow = smoothstep(0.73, 0.86, texture(uNoise, p * 0.017).b * 0.6 + big.g * 0.4 + (mid.g - 0.5) * 0.10 + uTurf.w * 0.07) * uWet;
      c *= mix(1.0, 0.80, uWet);
      c = mix(c, c * 0.55, hollow);
      spec = 0.22 * uWet + 0.6 * hollow;
      gloss = 34.0 + 90.0 * hollow;
      mirror = 0.09 * uWet + 0.62 * hollow;
      vec2 rp = dist < 90.0 ? ripples(p, uTime) * 0.10 * (0.25 + hollow) : vec2(0.0);
      n = normalize(n + vec3(rp.x, 0.0, rp.y) + (1.0 - hollow) * vec3(fine.g - 0.5, 0.0, fine.r - 0.5) * 0.16);
    } else spec = 0.03;
    n = normalize(n + vec3(fine.g - 0.5, 0.0, fine.b - 0.5) * 0.22 * close * (1.0 - uSnow * 0.6));
    if (blade) {
      // Dark at the root, a little sun through the tip, some of it dry
      c *= 0.92 + 0.36 * vUV.x;
      c = mix(c, c * vec3(1.5, 1.2, 0.8), pow(fract(vUV.x * 17.3), 5.0) * 0.6);
      c *= mix(0.70, 1.30, vUV.y);
      mirror *= 0.25;
      ao = 1.0;
    }
  } else if (m == M_CONCRETE || m == M_STEP) {
    c *= 0.84 + 0.20 * nz.r + 0.16 * (nf.g - 0.5);
    if (m == M_CONCRETE) {
      c *= 1.0 - 0.10 * rule(uv.y / 1.2, 0.03) - 0.06 * rule(uv.x / 3.6, 0.012);
      c *= 1.0 - 0.14 * smoothstep(0.55, 0.9, texture(uNoise, vec2(uv.x * 0.16, uv.y * 0.015)).r) * (1.0 - abs(n.y));
    }
  } else if (m == M_BRICK) {
    vec2 b = uv / vec2(0.46, 0.15);
    float row = floor(b.y);
    b.x += 0.5 * mod(row, 2.0);
    float mortar = max(rule(b.x, 0.07), rule(uv.y / 0.15, 0.16));
    float hv = hash2(floor(b) + 5.0);
    float far = clamp(fwidth(b.y) * 1.5, 0.0, 1.0);
    c *= mix(0.72 + 0.56 * hv, 1.0, far) * (0.86 + 0.24 * nz.r);
    c = mix(c, vec3(0.40, 0.36, 0.32), mix(mortar, 0.22, far) * 0.55);
  } else if (m == M_SHEET) {
    float x = uv.x / 0.42;
    float f = fwidth(x), w = clamp(1.0 - f * 1.4, 0.0, 1.0);
    float s = sin(x * 6.2831853);
    c *= 1.0 + 0.16 * s * w - 0.05 * (1.0 - w);
    vec3 t = normalize(cross(abs(n.y) > 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), n));
    vec3 du = dFdx(vPos) * dFdy(uv.y) - dFdy(vPos) * dFdx(uv.y);
    if (dot(du, du) > 1e-12) t = normalize(du);
    n = normalize(n + t * cos(x * 6.2831853) * 0.42 * w);
    c *= 1.0 - 0.18 * rule(uv.y / 7.0, 0.010);
    c *= 0.88 + 0.20 * nz.r;
    spec = 0.22; gloss = 26.0;
  } else if (m == M_GLAZE || m == M_WINDOW) {
    vec2 g = m == M_GLAZE ? uv / vec2(1.6, 3.6) : uv;
    vec2 cell = floor(g);
    float frame = m == M_GLAZE ? max(rule(g.x, 0.055), max(rule(g.y, 0.04), 0.0)) : 0.0;
    float slab = m == M_GLAZE ? 1.0 - smoothstep(0.10, 0.12, fract(g.y)) : 0.0;
    vec3 r = reflect(-v, n);
    r.y = abs(r.y);
    float fr = 0.12 + 0.88 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 room = c * 0.22 * (0.5 + 0.7 * hash2(cell));
    c = mix(room, c * 0.5, slab * 0.8);
    glow += skyAt(r + vec3(0.0, 0.03 * (hash2(cell + 9.0) - 0.5), 0.0)) * fr * (0.85 - 0.3 * slab) * mix(1.0, 0.7, uNight);
    float on = step(m == M_GLAZE ? 0.36 : 0.45, hash2(cell + floor(vPos.xz * 0.11) + 2.0));
    vec3 lamp = mix(vec3(1.0, 0.72, 0.40), vec3(1.0, 0.90, 0.72), hash2(cell + 4.0));
    glow += lamp * uNight * on * (1.0 - slab) * (m == M_GLAZE ? 0.20 + 0.30 * fract(g.y) : 0.42);
    c = mix(c, vec3(0.30, 0.32, 0.35), frame);
    glow *= 1.0 - frame * 0.85;
    spec = 0.9 * (1.0 - frame); gloss = 180.0;
    takesSnow = false;
  } else if (m == M_PAVE) {
    vec2 b = vPos.xz / 0.9;
    float gap = max(rule(b.x, 0.035), rule(b.y, 0.035));
    float far = clamp(fwidth(b.x) * 1.3, 0.0, 1.0);
    c *= mix(0.90 + 0.20 * hash2(floor(b)), 1.0, far) * (0.80 + 0.34 * nz.r + 0.10 * (nz.b - 0.5));
    // bigger bays, so it isn't flat from far off
    c *= 1.0 - 0.07 * step(0.5, fract((floor(vPos.x / 7.2) + floor(vPos.z / 7.2)) * 0.5));
    c *= 1.0 - gap * 0.30;
  } else if (m == M_TARMAC) {
    c *= 0.74 + 0.34 * nz.r + 0.24 * (texture(uNoise, vPos.xz * 0.43).b - 0.5);
  } else if (m == M_GRAVEL || m == M_SOIL) {
    c *= 0.62 + 0.42 * texture(uNoise, vPos.xz * 0.27).b + 0.3 * nz.r;
  } else if (m == M_TILE) {
    vec2 b = uv / vec2(0.34, 0.36);
    float row = floor(b.y);
    b.x += 0.5 * mod(row, 2.0);
    float far = clamp(fwidth(b.y) * 1.3, 0.0, 1.0);
    c *= mix((0.78 + 0.34 * hash2(floor(b))) * (0.70 + 0.42 * smoothstep(0.0, 0.5, fract(b.y))), 0.88, far) * (0.88 + 0.2 * nz.r);
    c *= 1.0 - 0.25 * rule(b.x, 0.07);
  } else if (m == M_STEEL) {
    spec = 0.35; gloss = 30.0;
    c *= 0.92 + 0.12 * nz.r;
  } else if (m == M_METAL) {
    spec = 1.0; gloss = 70.0; mirror = 1.0;
    takesSnow = false;
  } else if (m == M_CUSHION || m == M_PEARL) {
    float z = m == M_CUSHION ? 6.0 : 2.2;
    vec2 g = vec2(uv.x + uv.y, uv.x - uv.y) / z;
    vec2 f = fract(g) - 0.5;
    float seam = max(rule(g.x, 0.045), rule(g.y, 0.045));
    float far = clamp(fwidth(g.x) * 1.6, 0.0, 1.0);
    vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4)), b = cross(n, t);
    vec2 bulge = vec2(f.x + f.y, f.x - f.y) * (m == M_CUSHION ? 0.55 : 0.30) * (1.0 - far);
    n = normalize(n + t * bulge.x + b * bulge.y);
    c *= 0.95 + 0.07 * hash2(floor(g));
    c = mix(c, c * 0.42, seam * 0.8);
    spec = 0.5; gloss = 46.0; mirror = m == M_PEARL ? 0.22 : 0.12;
    // Lit from within after dark, softly brighter in the middle of each cushion
    glow += vCol.rgb * vCol.rgb * uNight * uBowl.w * (0.55 + 0.5 * (1.0 - 2.0 * max(abs(f.x), abs(f.y)))) * (1.0 - seam * 0.7);
  } else if (m == M_RIBS || m == M_FABRIC) {
    float w = m == M_RIBS ? 1.5 : 9.0;
    float x = uv.x / w;
    float far = clamp(fwidth(x) * 1.5, 0.0, 1.0);
    vec3 du = dFdx(vPos) * dFdy(uv.y) - dFdy(vPos) * dFdx(uv.y);
    if (dot(du, du) > 1e-12) n = normalize(n + normalize(du) * (fract(x) - 0.5) * (m == M_RIBS ? 0.5 : 0.35) * (1.0 - far));
    c *= 1.0 - (m == M_RIBS ? 0.45 : 0.18) * rule(x, m == M_RIBS ? 0.07 : 0.02);
    c *= 0.94 + 0.10 * nz.r;
    spec = m == M_RIBS ? 0.4 : 0.05; gloss = 34.0;
    glow += vCol.rgb * vCol.rgb * uNight * uBowl.w * (m == M_RIBS ? 0.16 : 0.42);
  } else if (m == M_LATTICE || m == M_NET) {
    if (m == M_LATTICE) {
      vec2 g = vec2(uv.x * 0.9 + uv.y * 0.62, uv.x * 0.9 - uv.y * 0.62) / 5.4 + vec2(sin(uv.y * 0.31 + uv.x * 1.0472), cos(uv.y * 0.27 + uv.x * 1.0472)) * 0.045;
      float bar = max(rule(g.x, 0.17), max(rule(g.y, 0.17), rule((g.x + g.y) * 0.5 + 0.27, 0.07)));
      if (bar < 0.5 && fwidth(g.x) < 0.4) discard;
      spec = 0.35; gloss = 30.0;
    } else {
      vec2 g = uv / 0.12;
      float bar = max(rule(g.x, 0.14), rule(g.y, 0.14));
      alpha = clamp(bar * 1.1, 0.10, 1.0) * vCol.a;
      ao = 1.0;
      takesSnow = false;
    }
  } else if (m == M_GLOW) {
    glow += c * (0.25 + 1.75 * max(uNight, uFlood > 0.0 ? 0.8 : 0.0)) * vCol.a;
    ao = 1.0;
    takesSnow = false;
  } else if (m == M_TEXT) {
    float d = texture(uGlyph, uv).r;
    float w = 1.0 - 1.02 / ${REACH.toFixed(2)};
    float f = max(fwidth(d), 0.004);
    float a = smoothstep(w - f * 0.75, w + f * 0.75, d);
    if (a < 0.02) discard;
    alpha = a;
    glow += c * uNight * 0.55 * vCol.a;
    ao = 1.0;
    takesSnow = false;
  } else if (m == M_WOOD) {
    float x = uv.y / 0.22;
    c *= (0.80 + 0.30 * hash2(vec2(floor(x), 3.0))) * (0.84 + 0.30 * texture(uNoise, vec2(uv.x * 0.05, uv.y * 0.9)).g);
    c *= 1.0 - 0.35 * rule(x, 0.07);
  } else if (m == M_STONE) {
    vec2 b = uv / vec2(1.5, 0.62);
    float row = floor(b.y);
    b.x += 0.5 * mod(row, 2.0);
    float far = clamp(fwidth(b.y) * 1.3, 0.0, 1.0);
    c *= mix(0.86 + 0.24 * hash2(floor(b)), 0.98, far) * (0.80 + 0.30 * nz.r + 0.12 * (nf.g - 0.5));
    c *= 1.0 - 0.32 * max(rule(b.x, 0.02), rule(b.y, 0.045));
  } else if (m == M_LEAF) {
    vec4 lf = texture(uNoise, vec2(vPos.x + vPos.z * 0.7, vPos.y + vPos.z * 0.3) * 0.19);
    c *= 0.50 + 1.0 * lf.g;
    vec3 flat3 = abs(n);
    float rim = abs(dot(n, v));
    n = normalize(n + (lf.rgb - 0.5) * 1.1);
    float lnear = clamp(1.6 - dist / 34.0, 0.0, 1.0);
    if (lnear > 0.0) {
      // Close to it's leaves: each its own green and its own way round, gaps between them, and a ragged edge
      vec2 lp = (flat3.y > 0.62 ? vPos.xz : flat3.x > flat3.z ? vPos.zy : vPos.xy) * vec2(6.5, 7.5);
      lp.x += 0.5 * mod(floor(lp.y), 2.0);
      vec2 cell = floor(lp);
      float best = 9.0, own = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 o = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
        float h = hash2(o + 3.7), a = h * 6.2832;
        vec2 e = lp - o - 0.5 - (vec2(hash2(o + 11.3), hash2(o + 29.1)) - 0.5) * 0.7;
        e = vec2(e.x * cos(a) + e.y * sin(a), (e.y * cos(a) - e.x * sin(a)) * 1.9);
        float q = dot(e, e);
        if (q < best) { best = q; own = h; }
      }
      if (max(flat3.x, max(flat3.y, flat3.z)) < 0.985 && rim < 0.42 * lnear && best > 0.10 + 1.1 * rim) discard;
      c *= mix(1.0, (0.62 + 0.80 * own) * (1.0 - 0.62 * smoothstep(0.22, 0.62, best)), lnear);
      c = mix(c, c * vec3(1.35, 1.12, 0.7), lnear * smoothstep(0.7, 1.0, own) * 0.6);
      n = normalize(n + vec3(cos(own * 40.0), sin(own * 23.0), sin(own * 40.0)) * 0.45 * lnear);
    }
  } else if (m == M_CLEAR) {
    vec3 r = reflect(-v, n);
    float fr = 0.08 + 0.92 * pow(1.0 - max(dot(n, v), 0.0), 3.0);
    c = mix(c, vec3(0.5, 0.56, 0.6), 0.2);
    alpha = clamp(vCol.a + fr * 0.55, 0.0, 0.95);
    glow += skyAt(vec3(r.x, abs(r.y), r.z)) * fr * 0.5;
    float rib = rule(uv.x / 1.2, 0.05);
    alpha = max(alpha, rib * 0.6);
    c *= 1.0 - rib * 0.4;
    ao = 1.0; spec = 0.8; gloss = 120.0;
  } else if (m == M_LED) {
    // Bands of the sponsor's colour sweep along the boards while there's a game on
    float t = fract(uv.x * 0.045 - uTime * 0.11);
    float dots = mix(0.72 + 0.28 * (1.0 - rule(uv.x / 0.09, 0.3)) * (1.0 - rule(uv.y / 0.09, 0.3)), 0.86, clamp(dist * 0.03, 0.0, 1.0));
    vec3 k = mix(c, c * 0.35 + 0.02, smoothstep(0.46, 0.5, t) * (1.0 - smoothstep(0.96, 1.0, t)) * uLive);
    glow += k * dots * mix(0.55, 1.15, uNight);
    c = vec3(0.01);
    takesSnow = false;
  } else if (m == M_SCREEN) {
    float dots = mix(0.7 + 0.3 * (1.0 - rule(uv.x / 0.12, 0.3)) * (1.0 - rule(uv.y / 0.12, 0.3)), 0.85, clamp(dist * 0.012, 0.0, 1.0));
    glow += c * dots * (0.75 + 0.35 * uNight) * vCol.a;
    c = vec3(0.01);
    takesSnow = false;
  } else if (m == M_SEAT) {
    spec = 0.16; gloss = 22.0;
    c *= 0.90 + 0.18 * nz.b;
  } else if (m == M_WATER) {
    mirror = 0.6; spec = 1.0; gloss = 140.0;
    n = normalize(n + vec3(nz.g - 0.5, 0.0, nz.b - 0.5) * 0.10 + vec3(sin(vPos.x * 2.0 + uTime * 1.6), 0.0, cos(vPos.z * 2.3 + uTime * 1.3)) * 0.02);
    takesSnow = false;
  } else c *= 0.94 + 0.10 * nz.r;

  float open = openAt(vPos);
  if (takesSnow && uSnow > 0.0 && n.y > 0.12) {
    vec4 d2 = texture(uNoise, vPos.xz * 0.043);
    float s = smoothstep(0.34, 0.62, open * uSnow * (0.62 + 0.62 * d2.r + 0.25 * (nz.b - 0.5)) * smoothstep(0.10, 0.62, n.y));
    // Trodden and salted where people walk
    if (m == M_PAVE || m == M_TARMAC) s *= mix(0.62, 1.0, smoothstep(0.36, 0.66, texture(uNoise, vPos.xz * 0.013).g + (d2.b - 0.5) * 0.3));
    c = mix(c, vec3(0.70, 0.745, 0.80) * (0.88 + 0.18 * d2.g), s);
    n = normalize(mix(n, normalize(n + vec3(d2.g - 0.5, 0.6, d2.b - 0.5) * 0.5), s));
    spec = mix(spec, 0.05, s);
    mirror *= 1.0 - s;
    ao = mix(ao, 1.0, s * 0.4);
  }
  if (uWet > 0.0 && m != M_PITCH && m != M_TURF && m != M_CLEAR && m != M_GLOW && m != M_LED && m != M_SCREEN && m != M_TEXT) {
    float wet = uWet * smoothstep(0.25, 0.9, open);
    float flatness = smoothstep(0.7, 0.98, n.y);
    float pool = m == M_PAVE || m == M_TARMAC || m == M_CONCRETE || m == M_STEP ? smoothstep(0.52, 0.70, texture(uNoise, vPos.xz * 0.023).g + 0.10 * uTurf.w) * flatness * wet : 0.0;
    c *= mix(1.0, 0.62, wet * (0.45 + 0.55 * flatness));
    spec = max(spec, 0.25 * wet + 0.6 * pool);
    gloss = max(gloss, 40.0 + 100.0 * pool);
    mirror = max(mirror, wet * (0.07 + 0.10 * flatness) + 0.5 * pool);
    if (pool > 0.05 && dist < 90.0) {
      vec2 rp = ripples(vPos.xz, uTime) * 0.12 * pool;
      n = normalize(n + vec3(rp.x, 0.0, rp.y));
    }
  }
  vec3 shine;
  vec3 L = lightOn(vPos, n, v, ao, open, spec, gloss, shine);
  vec3 col = c * L + shine + glow;
  if (mirror > 0.0) {
    vec3 r = reflect(-v, n);
    float fr = mirror * (0.25 + 0.75 * pow(1.0 - max(dot(n, v), 0.0), 3.0));
    vec3 seen = skyAt(vec3(r.x, abs(r.y), r.z)) * open;
    if (uFlood > 0.0) seen += vec3(1.0, 0.98, 0.92) * uFlood * 0.35 * smoothstep(0.25, 0.7, r.y);
    if (m == M_METAL) { // the bright sky above, the dark stands below, in its own colour
      seen = mix(seen * 0.32 + vec3(0.05), seen * 1.25 + 0.12, smoothstep(-0.15, 0.35, r.y)) * (vCol.rgb * 1.5);
      fr = 0.62;
    }
    col = mix(col, seen, fr);
  }
  outCol = vec4(finish(col, dist), alpha * uAlpha);
}`;

/** Plain colours laid over the picture (groundView.js). */
export const FLAT_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
uniform mat4 uVP;
out vec4 vCol;
void main() { vCol = aCol; gl_Position = uVP * vec4(aPos, 1.0); }`;
export const FLAT_FS = `${HEAD}
in vec4 vCol;
uniform float uAlpha;
out vec4 outCol;
void main() { outCol = vec4(vCol.rgb, vCol.a * uAlpha); }`;

/** Depth only, for the shadow maps. */
export const DEPTH_VS = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform mat4 uModel;
uniform float uGrow;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  w.y *= uGrow;
  gl_Position = uVP * w;
}`;
export const DEPTH_MANY_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=5) in vec3 iPos;
layout(location=7) in vec4 iFx;
uniform mat4 uVP;
void main() {
  float a = iFx.x * 6.2831853, c = cos(a), s = sin(a);
  vec3 p = aPos * iFx.y * 2.0;
  p.y *= 0.8 + iFx.z * 0.5;
  gl_Position = uVP * vec4(iPos + vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z), 1.0);
}`;
export const DEPTH_FS = `${HEAD}
out vec4 o;
void main() { o = vec4(1.0); }`;

/** The sky: the angle of each pixel's ray, clouds from the noise, sun, moon and stars. */
export const SKY_VS = `${HEAD}
layout(location=0) in vec2 aPos;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec2 uHalf;
out vec3 vDir;
void main() {
  vDir = uFwd + uRight * aPos.x * uHalf.x + uUp * aPos.y * uHalf.y;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}`;
export const SKY_FS = `${HEAD}
in vec3 vDir;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uNight;
uniform float uTime;
uniform float uCloud;
uniform sampler2D uNoise;
out vec4 outCol;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(uLow, uHigh, pow(clamp(d.y, 0.0, 1.0), 0.6));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunCol * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.10) * (1.0 - uCloud);
  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.12);
    float k = texture(uNoise, p * 0.05 + uTime * 0.0006).r * 0.62 + texture(uNoise, p * 0.17 + uTime * 0.0011).g * 0.38;
    float a = smoothstep(0.60 - uCloud * 0.42, 0.86 - uCloud * 0.30, k) * smoothstep(0.01, 0.16, d.y);
    vec3 lit = mix(uLow * 1.05 + uSunCol * 0.14, uHigh * 0.55 + uLow * 0.30, smoothstep(0.5, 0.95, k));
    c = mix(c, lit, a * 0.85);
    vec2 q = vec2(atan(d.z, d.x) * 90.0, d.y * 150.0), g = floor(q);
    float h = fract(sin(dot(g, vec2(127.1, 311.7))) * 43758.5453);
    float r = length((fract(q) - 0.5) / max(fwidth(q), vec2(1e-4)));
    c += vec3(0.9) * step(0.985, h) * fract(h * 777.0) * smoothstep(1.6, 0.3, r) * uNight * (1.0 - a) * (1.0 - uCloud);
  }
  c *= 0.50;
  c = (c * (2.35 * c + 0.12)) / (c * (2.2 * c + 0.62) + 0.13);
  outCol = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

/** Lamp halos and labels: flat shapes that face the camera. */
export const BILL_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aOff;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol;
uniform mat4 uVP;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uScale;
out vec2 vUV;
out vec4 vCol;
void main() {
  vUV = aUV;
  vCol = aCol;
  gl_Position = uVP * vec4(aPos + (uRight * aOff.x + uUp * aOff.y) * uScale, 1.0);
}`;
export const BILL_FS = `${HEAD}
in vec2 vUV;
in vec4 vCol;
uniform sampler2D uGlyph;
uniform float uAlpha;
uniform int uKind; // 0 plain · 1 soft halo · 2 lettering
out vec4 outCol;
void main() {
  float a = 1.0;
  if (uKind == 1) {
    float r = length(vUV);
    a = max(0.0, 1.0 - r);
    a = a * a * 0.55 + smoothstep(0.16, 0.05, r);
  } else if (vUV.x >= 0.0 && uKind == 2) {
    float d = texture(uGlyph, vUV).r, f = max(fwidth(d), 0.004), w = 1.0 - 1.05 / ${REACH.toFixed(2)};
    a = smoothstep(w - f * 0.75, w + f * 0.75, d);
  }
  outCol = vec4(vCol.rgb, vCol.a * a * uAlpha);
}`;

/** Rain streaks and snowflakes: points in a box that moves with the camera. */
export const FALL_VS = `${HEAD}
layout(location=0) in vec4 aSeed; // where in the box, and a number of its own
layout(location=1) in vec2 aCorner;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform float uTime;
uniform vec2 uWind;
uniform int uSnowy;
uniform mat4 uTopM;
uniform float uSize;
out vec2 vC;
out float vA;
void main() {
  vec3 box = uSnowy == 1 ? vec3(46.0, 30.0, 46.0) : vec3(54.0, 34.0, 54.0);
  float sp = uSnowy == 1 ? 1.5 + aSeed.w * 1.2 : 15.0 + aSeed.w * 6.0;
  vec3 vel = vec3(uWind.x, -sp, uWind.y);
  vec3 c = uEye + uFwd * box.x * 0.42;
  vec3 p = aSeed.xyz * box + vel * uTime;
  if (uSnowy == 1) p.xz += vec2(sin(uTime * (0.7 + aSeed.w) + aSeed.w * 40.0), cos(uTime * (0.6 + aSeed.x) + aSeed.z * 40.0)) * 0.6;
  p = mod(p - c + box * 0.5, box) + c - box * 0.5;
  float far = distance(p, uEye);
  vA = smoothstep(box.x * 0.75, box.x * 0.25, far) * smoothstep(0.6, 2.5, far);
  vC = aCorner;
  vec3 w;
  if (uSnowy == 1) w = p + (uRight * aCorner.x + uUp * aCorner.y) * (0.030 + 0.035 * aSeed.w) * uSize;
  else {
    vec3 dir = normalize(vel);
    vec3 side = normalize(cross(dir, uEye - p));
    w = p + side * aCorner.x * 0.011 * uSize + dir * aCorner.y * (0.42 + 0.3 * aSeed.w);
  }
  gl_Position = uVP * vec4(w, 1.0);
}`;
export const FALL_FS = `${HEAD}
in vec2 vC;
in float vA;
uniform vec4 uTone;
uniform int uSnowy;
out vec4 outCol;
void main() {
  float a = uSnowy == 1 ? smoothstep(1.0, 0.35, length(vC)) : (1.0 - abs(vC.x)) * (1.0 - vC.y * vC.y);
  outCol = vec4(uTone.rgb, uTone.a * a * vA);
}`;

/** Confetti (props.js): out of two cannons, up, then fluttering down to lie on the grass. */
export const PAPER_VS = `${HEAD}
layout(location=0) in vec4 aSeed;
layout(location=1) in vec2 aCorner;
uniform mat4 uVP;
uniform float uT;
uniform vec4 uFrom; // the middle of the platform, and how far off a cannon is
uniform vec2 uWind;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uLit;
out vec3 vC;
void main() {
  float t = uT - floor(aSeed.w * 3.0) * 1.7 - aSeed.y * 0.35;
  float side = aSeed.x < 0.5 ? -1.0 : 1.0, r = fract(aSeed.x * 2.0);
  float q = max(t, 0.0), out1 = 1.0 - exp(-2.1 * q);
  vec3 from = uFrom.xyz + vec3(side * uFrom.w, 0.7, 0.6);
  vec3 way = vec3(-side * (0.1 + 1.0 * r), 1.25 + 0.7 * aSeed.y, (aSeed.z - 0.42) * 1.3);
  vec3 p = from + way * out1 * (3.0 + 3.6 * aSeed.y);
  float fall = 0.75 + 0.6 * fract(aSeed.z * 7.3);
  float y = p.y - fall * (q - out1 / 2.1);
  float air = clamp(y * 3.0, 0.0, 1.0);
  float land = min(q, (p.y / fall) + 0.45);
  p.xz += uWind * 0.06 * land + vec2(sin(land * 1.7 + aSeed.x * 40.0), cos(land * 1.4 + aSeed.z * 40.0)) * 0.28 * min(1.0, land);
  p.y = max(y, 0.035 + aSeed.w * 0.02);
  float a = aSeed.x * 40.0 + land * (2.0 + 5.0 * aSeed.w), b = (aSeed.z * 40.0 + land * (3.0 + 6.0 * aSeed.y)) * air;
  vec3 u = vec3(cos(a), 0.0, sin(a)), v = vec3(-sin(a) * cos(b), sin(b), cos(a) * cos(b));
  float size = (0.028 + 0.022 * fract(aSeed.y * 9.1)) * step(0.0001, t);
  gl_Position = uVP * vec4(p + u * aCorner.x * size + v * aCorner.y * size * 1.6, 1.0);
  float k = fract(aSeed.z * 13.7);
  vC = (k < 0.4 ? uA : k < 0.7 ? uB : uC) * uLit * (0.62 + 0.38 * abs(cos(b)));
}`;
export const PAPER_FS = `${HEAD}
in vec3 vC;
out vec4 outCol;
void main() {
  outCol = vec4(vC, 1.0);
}`;

/** Boot prints and scuffs into the trail map (weather.js). */
export const STAMP_VS = `${HEAD}
layout(location=0) in vec4 aBox;  // x, z (0..1 of the map), how deep, kind
layout(location=1) in vec2 aOff;
out vec2 vO;
out float vD;
flat out float vK;
layout(location=2) in vec2 aLocal;
void main() {
  vO = aLocal;
  vD = aBox.z;
  vK = aBox.w;
  gl_Position = vec4((aBox.xy + aOff) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const STAMP_FS = `${HEAD}
in vec2 vO;
in float vD;
flat in float vK;
out vec4 outCol;
void main() {
  float a;
  if (vK < 0.5) { // a boot: sole and heel
    float sole = length((vO - vec2(0.0, 0.26)) / vec2(0.78, 0.62)), heel = length((vO + vec2(0.0, 0.62)) / vec2(0.62, 0.34));
    a = max(smoothstep(1.0, 0.72, sole), smoothstep(1.0, 0.70, heel));
  } else a = smoothstep(1.0, 0.25, length(vO));
  outCol = vec4(a * vD);
}`;
export const FILL_VS = `${HEAD}
layout(location=0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
export const FILL_FS = `${HEAD}
uniform float uBy;
out vec4 outCol;
void main() { outCol = vec4(uBy); }`;

/**
 * Smooth edges where the canvas can't do it (expo-gl on Android): find the
 * stair steps in the finished picture, walk along each to see how far it
 * runs, and lean over it by as much as the true line would.
 */
export const SOFTEN_VS = `${HEAD}
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
export const SOFTEN_FS = `${HEAD}
uniform sampler2D uPic;
uniform vec2 uPx; // one pixel
in vec2 vUV;
out vec4 outCol;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float at(vec2 q) { return lum(textureLod(uPic, q, 0.0).rgb); }
void main() {
  vec3 mid = textureLod(uPic, vUV, 0.0).rgb;
  float m = lum(mid);
  float n = at(vUV + vec2(0.0, uPx.y)), s = at(vUV - vec2(0.0, uPx.y)), e = at(vUV + vec2(uPx.x, 0.0)), w = at(vUV - vec2(uPx.x, 0.0));
  float hi = max(m, max(max(n, s), max(e, w))), lo = min(m, min(min(n, s), min(e, w))), span = hi - lo;
  if (span < max(0.035, hi * 0.11)) { outCol = vec4(mid, 1.0); return; }
  float ne = at(vUV + uPx), sw = at(vUV - uPx), nw = at(vUV + vec2(-uPx.x, uPx.y)), se = at(vUV + vec2(uPx.x, -uPx.y));
  // a lone bright or dark pixel is blended into its neighbours
  float blur = clamp(abs((2.0 * (n + s + e + w) + ne + sw + nw + se) / 12.0 - m) / span, 0.0, 1.0);
  blur = smoothstep(0.0, 1.0, blur);
  blur = blur * blur * 0.72;
  float across = abs(n + s - 2.0 * m) * 2.0 + abs(ne + se - 2.0 * e) + abs(nw + sw - 2.0 * w);
  float down = abs(e + w - 2.0 * m) * 2.0 + abs(ne + nw - 2.0 * n) + abs(se + sw - 2.0 * s);
  bool flat_ = across >= down;
  float a = flat_ ? n : e, b = flat_ ? s : w, ga = abs(a - m), gb = abs(b - m);
  float side = flat_ ? uPx.y : uPx.x, other = a;
  if (gb > ga) { side = -side; other = b; }
  float edge = 0.5 * (m + other), slope = max(ga, gb) * 0.25;
  vec2 go = flat_ ? vec2(uPx.x, 0.0) : vec2(0.0, uPx.y), off = flat_ ? vec2(0.0, side) : vec2(side, 0.0);
  vec2 q = vUV + off * 0.5, qa = q + go, qb = q - go;
  float da = at(qa) - edge, db = at(qb) - edge;
  bool ea = abs(da) >= slope, eb = abs(db) >= slope;
  for (int i = 0; i < 7 && !(ea && eb); i++) {
    float hop = i < 3 ? 1.0 : i < 5 ? 2.0 : 4.0;
    if (!ea) { qa += go * hop; da = at(qa) - edge; ea = abs(da) >= slope; }
    if (!eb) { qb -= go * hop; db = at(qb) - edge; eb = abs(db) >= slope; }
  }
  float la = flat_ ? qa.x - vUV.x : qa.y - vUV.y, lb = flat_ ? vUV.x - qb.x : vUV.y - qb.y;
  bool nearA = la < lb;
  float lean = ((nearA ? da : db) < 0.0) != (m - edge < 0.0) ? 0.5 - min(la, lb) / (la + lb) : 0.0;
  outCol = vec4(textureLod(uPic, vUV + off * max(lean, blur), 0.0).rgb, 1.0);
}`;

/**
 * Players: one smooth body bent by its joints (figure.js). aB = two joints
 * and how much of the second; aPart says shirt, skin, sock…
 */
export const BODY_JOINTS = 22;
const BODY_IN = `
layout(location=0) in vec3 aPos;  // 1/8000 m, as he was modelled
layout(location=1) in vec2 aAt;   // along the limb (or the strand), how open to the sky
layout(location=2) in vec4 aNrm;  // normal, part
layout(location=3) in vec4 aJ;
layout(location=4) in vec4 aW;
uniform vec4 uJ[${BODY_JOINTS * 3}];
uniform vec4 uB[${BODY_JOINTS * 3}];
uniform mat4 uVP;
vec3 atRest(int j, vec4 p) { return vec3(dot(uB[j * 3], p), dot(uB[j * 3 + 1], p), dot(uB[j * 3 + 2], p)); }
vec3 bend(int j, vec4 p) { return vec3(dot(uJ[j * 3], p), dot(uJ[j * 3 + 1], p), dot(uJ[j * 3 + 2], p)); }
/** A point (or a way, k = 0) of the body: where it is, and where it rests. */
vec3 skin(vec3 at, float k, out vec3 rest) {
  vec3 o = vec3(0.0);
  rest = vec3(0.0);
  float all = aW.x + aW.y + aW.z + aW.w; // (a share that got lost would pull him towards the middle of the world)
  for (int i = 0; i < 4; i++) {
    float w = aW[i] / all;
    if (w < 0.0001) continue;
    int j = int(aJ[i] + 0.5);
    vec3 r = atRest(j, vec4(at, k));
    rest += r * w;
    o += bend(j, vec4(r, k)) * w;
  }
  return o;
}
`;
/** The body's vertex shader. grow: GLSL that moves `p` (as modelled) before it's bent. */
export const bodyVS = (grow = "") => `${HEAD}${BODY_IN}
uniform vec4 uGrow4;
out vec3 vPos;
out vec3 vNrm;
out vec3 vRest; // the point on him standing at rest: what's painted where
out vec3 vRestN;
out vec2 vAt;
flat out int vPart;
void main() {
  vPart = int(aNrm.w + 0.5);
  vec3 p = aPos / 8000.0, n = normalize(aNrm.xyz);
  ${grow}
  vPos = skin(p, 1.0, vRest);
  vNrm = skin(n, 0.0, vRestN);
  vAt = aAt;
  gl_Position = uVP * vec4(vPos, 1.0);
}`;
// (a base layer of long sleeves, a sock with its top turned over, gloves: a little proud of the skin)
export const BODY_VS = bodyVS("if (vPart == 1) p += n * uGrow4.x * step(aAt.x, 0.965); if (vPart == 4) p += n * uGrow4.y * smoothstep(uGrow4.z - 0.01, uGrow4.z + 0.02, aAt.x); if (vPart == 2) p += n * uGrow4.w; if (vPart == 3) p -= n * 0.014 * smoothstep(0.865, 0.90, p.y);");
export const BODY_DEPTH_VS = `${HEAD}${BODY_IN}
void main() {
  vec3 r;
  gl_Position = uVP * vec4(skin(aPos / 8000.0, 1.0, r), 1.0);
}`;
/** What the fragment shaders of players and of people in their own clothes share: the face, cloth, skin, light. */
export const BODY_PAINT = `
in vec3 vPos;
in vec3 vNrm;
in vec3 vRest;
in vec3 vRestN;
in vec2 vAt;
flat in int vPart;
${LIGHT}
/** The surface pushed in and out by h (metres) at each point. */
vec3 bumped(vec3 n, vec3 p, float h) {
  vec3 a = dFdx(p), b = dFdy(p), r = cross(b, n), q = cross(n, a);
  float d = dot(a, r);
  vec3 g = sign(d) * (dFdx(h) * r + dFdy(h) * q);
  return normalize(abs(d) * n - g + n * 1e-9);
}
float soft(vec3 p) { return texture(uNoise, p.xy * 0.9 + p.z * 0.37).r; }
/** Folds of loose cloth: long soft ones hanging from what holds it, tighter where it's pulled in. */
float folds(vec3 p, float loose) {
  float a = soft(p * vec3(1.0, 0.45, 1.0)), b = soft(p.zyx * vec3(1.3, 0.8, 1.3) + 3.1);
  float f = sin(p.x * 46.0 + a * 9.0 + p.y * 17.0) * 0.5 + sin(p.y * 58.0 - abs(p.x) * 42.0 + b * 8.0) * 0.5 + sin(p.z * 52.0 + a * 7.0 - p.y * 21.0) * 0.4;
  return f * loose * (0.35 + 0.9 * b);
}
/** The face, painted on the head as it rests. at: across, up and out from between the eyes. bc: beard colour and how (0 none … 5). */
vec3 faceOf(vec3 skin, vec3 hair, vec3 bc, float beard, inout float spec, inout float gloss) {
  vec3 p = vRest - vec3(0.0, 1.6877, 0.0);
  float ax = abs(p.x), front = smoothstep(0.075, 0.11, p.z);
  vec3 c = skin;
  // colour lies unevenly on a face: warmer on cheeks, nose and ears, darker round the eyes
  float warm = smoothstep(0.034, 0.0, length(vec2(ax - 0.040, p.y + 0.045))) * 0.5 + smoothstep(0.018, 0.0, length(vec2(ax, p.y + 0.036))) * 0.6 * step(0.14, p.z) + smoothstep(0.070, 0.085, ax) * 0.5;
  c = mix(c, c * vec3(1.10, 0.86, 0.82), warm * 0.55 * front + warm * 0.2);
  c *= 1.0 - 0.20 * smoothstep(0.021, 0.008, length(vec2((ax - 0.0305) * 0.85, (p.y - 0.004) * 1.25))) * front;
  // lashes
  vec2 e = vec2(ax - 0.0304, p.y);
  float lid = length(vec2(e.x / 0.0165, e.y / 0.0082));
  c = mix(c, vec3(0.05, 0.03, 0.03), smoothstep(1.24, 1.04, lid) * smoothstep(-0.002, 0.004, e.y) * 0.62 * front);
  // brows
  float bx = (ax - 0.032) / 0.020, by = (p.y - 0.0185 - 0.0035 * (1.0 - bx * bx) + max(0.0, bx) * 0.002) / (0.0042 - 0.0016 * bx);
  float brow = smoothstep(1.15, 0.6, abs(by)) * smoothstep(1.1, 0.85, abs(bx)) * front;
  c = mix(c, hair * 0.8, brow * 0.78);
  // lips
  float ly = p.y + 0.0745, lw = 0.0245, k = clamp(1.0 - (p.x * p.x) / (lw * lw), 0.0, 1.0), up = 0.0062 * sqrt(k) * (1.0 - 0.28 * exp(-p.x * p.x * 40000.0)), dn = 0.0078 * sqrt(k);
  float lips = front * step(ax, lw) * smoothstep(0.0016, -0.0010, ly > 0.0 ? ly - up : -ly - dn);
  c = mix(c, mix(skin, vec3(0.62, 0.24, 0.22), 0.42) * (ly > 0.0 ? 0.80 : 0.94), lips * 0.85);
  c = mix(c, vec3(0.16, 0.05, 0.05), front * step(ax, lw * 1.02) * smoothstep(0.0017, 0.0003, abs(ly + 0.0006 - 60.0 * p.x * p.x * 0.02)) * 0.8);
  if (beard > 0.5) {
    float jaw = smoothstep(-0.030 - 0.045 * smoothstep(0.075, 0.030, ax), -0.040 - 0.045 * smoothstep(0.075, 0.030, ax), p.y) * smoothstep(-0.135, -0.120, p.y);
    float lip = front * smoothstep(0.034, 0.029, ax) * smoothstep(-0.052, -0.056, p.y) * smoothstep(-0.0690, -0.0665, p.y);
    float chin = front * smoothstep(0.030, 0.022, ax) * smoothstep(-0.086, -0.090, p.y) * smoothstep(-0.135, -0.125, p.y);
    float ring = front * smoothstep(0.036, 0.032, ax) * smoothstep(0.024, 0.027, ax) * smoothstep(-0.055, -0.062, p.y) * smoothstep(-0.13, -0.12, p.y);
    float side = jaw * smoothstep(0.036, 0.046, ax);
    float m = beard < 1.5 ? jaw * 0.42 + lip * 0.4 * (1.0 - jaw) : beard < 2.5 ? max(jaw, lip) : beard < 3.5 ? lip : beard < 4.5 ? max(max(lip, chin), ring) : side;
    m *= 1.0 - lips;
    m *= 0.80 + 0.35 * texture(uNoise, vRest.xy * 21.0 + vRest.z * 9.0).r;
    c = mix(c, bc, clamp(m, 0.0, 0.93));
  }
  spec = 0.055 + 0.05 * lips; gloss = 20.0;
  return c;
}
/** An eye: white, iris and pupil, wet. */
vec3 eyeOf(inout float spec, inout float gloss) {
  float d = length(vec2(abs(vRest.x) - 0.0300, vRest.y - 1.6872));
  spec = 0.7; gloss = 90.0;
  vec3 c = mix(vec3(0.86, 0.83, 0.81), vec3(0.24, 0.13, 0.07), smoothstep(0.0066, 0.0056, d));
  c = mix(c, vec3(0.02), smoothstep(0.0031, 0.0024, d));
  return c * (vRest.y > 1.6920 ? 0.72 : 1.0);
}
/** Lit skin: light creeps round it, and what comes back out is red. */
vec3 skinLight(vec3 L, vec3 n, vec3 v) {
  float t = dot(n, uSunDir);
  return L + uSunCol * vec3(0.16, 0.055, 0.035) * smoothstep(-0.35, 0.10, t) * smoothstep(0.55, 0.05, t) + vec3(0.03, 0.008, 0.004) * (uSunCol + uSky);
}
`;
export const BODY_FS = `${HEAD}
uniform vec3 uShirt;
uniform vec3 uShirt2;
uniform vec3 uSleeve;
uniform vec3 uCuff;
uniform vec3 uCollar;
uniform vec3 uShorts;
uniform vec3 uShorts2;
uniform vec3 uSock;
uniform vec3 uSock2;
uniform vec3 uSkin;
uniform vec3 uHair;
uniform vec3 uBoot;
uniform vec3 uNum;
uniform ivec4 uLook; // pattern, long sleeves, sock style, gloves
uniform vec4 uDigit; // cells of the shirt number (−1 none), beard, mud
uniform ivec4 uWear; // his own way of wearing it: socks (1 down, 2 over the knee), sleeves (1 white, 2 black underneath, 3 long, 4 short), wrist tape (1 left, 2 right), ink (1 left arm, 2 right, 4 leg)
uniform vec4 uGlove; // an outfield player's gloves: colour, 1 when he wears them
uniform vec3 uTape;
uniform vec3 uBeard;
uniform sampler2D uGlyph;
out vec4 outCol;
${BODY_PAINT}
float glyph(float cell, vec2 q) {
  if (cell < 0.0 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  vec2 o = vec2(mod(cell, 8.0), floor(cell / 8.0)) * vec2(32.0, 42.0);
  float d = texture(uGlyph, (o + q * vec2(32.0, 42.0)) / 256.0).r;
  float f = max(fwidth(d), 0.01);
  return smoothstep(0.52 - f, 0.52 + f, d);
}
/** Ink on skin: bands and leaves round the arm or the leg. a: round it, y: along it */
vec3 inked(vec3 c, float a, float y) {
  float k = sin(a * 12.5664 + sin(y * 34.0) * 2.2) * 0.6 + sin(y * 61.0 + sin(a * 18.85) * 1.4) * 0.6;
  return mix(c, vec3(0.07, 0.10, 0.13), smoothstep(0.05, 0.35, k) * 0.66);
}
bool pattern(int k, float x, float y, float a) {
  // x −1..1 across the chest (or back), y 0..1 up the shirt
  float w = asin(clamp(x, -1.0, 1.0)) * 0.637;
  if (k == 1) return mod(floor(w * 5.0 + 100.5), 2.0) > 0.5; // stripes
  if (k == 2) return fract(w * 5.5 + 0.12) < 0.24; // thin stripes
  if (k == 3) return mod(floor(y * 5.0), 2.0) > 0.5; // hoops
  if (k == 4) return a < 0.5 ? x > 0.0 : x < 0.0; // halves
  if (k == 5) return (x > 0.0) != (y > 0.55); // quarters
  if (k == 6) return abs(x * 0.62 + (y - 0.5) * 1.25) < 0.21; // sash
  if (k == 7) return abs(x) < 0.24; // centre stripe
  if (k == 8) return y > 0.52 && y < 0.72; // chest band
  if (k == 9) return y > 0.74; // yoke
  if (k == 10) return mod(floor(x * 4.0 + 100.0) + floor(y * 7.0), 2.0) > 0.5; // checks
  if (k == 11) return abs(abs(x) * 0.7 - (y - 0.45)) < 0.10; // chevron
  if (k == 12) return mod(floor(y * 11.0), 2.0) > 0.5; // thin hoops
  if (k == 13) return abs(x) < 0.17 || abs(y - 0.6) < 0.09; // cross
  if (k == 14) return abs(abs(x) * 0.62 - abs(y - 0.5) * 1.25) < 0.13; // saltire
  return false;
}
void main() {
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float near = smoothstep(34.0, 9.0, dist);
  vec3 c = uShirt, p = vRest;
  float spec = 0.03, gloss = 10.0, t = vAt.x, h = 0.0, fuzz = 0.0;
  bool flesh = false;
  float sg = p.x > 0.0 ? 1.0 : -1.0;
  if (vPart == 0) { // shirt
    float back = p.z < 0.026 ? 1.0 : 0.0, x = clamp(p.x / 0.178, -1.0, 1.0), y = clamp((p.y - 0.855) / 0.63, 0.0, 1.0);
    float sleeve = max(smoothstep(0.02, 0.16, t), smoothstep(0.150, 0.176, abs(p.x)) * smoothstep(1.34, 1.40, p.y));
    if (sleeve > 0.5) c = t > 0.735 ? uCuff : uSleeve;
    else {
      if (pattern(uLook.x, back > 0.5 ? -x : x, y, back)) c = uShirt2;
      if (back > 0.5) {
        // The number, on a plain panel when the shirt is patterned
        vec2 q = vec2(-p.x / 0.27 + 0.5, (p.y - 1.115) / 0.245);
        float two = uDigit.y >= 0.0 ? 1.0 : 0.0;
        if (uDigit.x >= 0.0 && uLook.x > 0 && uLook.x != 9 && uLook.x != 8 && q.x > mix(0.24, 0.02, two) && q.x < mix(0.76, 0.98, two) && q.y > -0.05 && q.y < 1.05) c = uShirt;
        float g = two > 0.5 ? max(glyph(uDigit.x, vec2(q.x * 1.75, q.y)), glyph(uDigit.y, vec2(q.x * 1.75 - 0.75, q.y))) : glyph(uDigit.x, vec2(q.x * 1.5 - 0.25, q.y));
        c = mix(c, uNum, g);
      }
      if (p.y < 0.868) c *= 0.86; // the hem's stitching
    }
    // The collar: a band round the neck
    float nk = length((p - vec3(0.0, 1.534, 0.004)) * vec3(1.0, 1.0, 0.92)) - (p.z > 0.0 ? 0.094 : 0.094 - 0.022 * smoothstep(0.0, -0.05, p.z));
    if (t < 0.2 && nk < 0.016) { c = uCollar; h = 0.0012 * smoothstep(0.016, 0.013, nk); }
    float loose = 0.0058 * mix(1.15 - 0.72 * smoothstep(0.95, 1.36, p.y), 0.5 + t * 0.55, smoothstep(0.0, 0.3, t));
    h += folds(p, loose);
    fuzz = 0.5;
  } else if (vPart == 1) { // arm (t 0 shoulder … 1 wrist)
    bool sleeved = uWear.y == 3 || (uLook.y == 1 && uWear.y == 0);
    int mine = p.x > 0.0 ? 1 : 2;
    float a = atan(p.x - sg * 0.196, p.z - 0.019) / 6.2831853;
    if (sleeved && t < 0.965) { c = t > 0.925 ? uCuff : uSleeve; h = folds(p, 0.0014); fuzz = 0.5; }
    else if ((uWear.y == 1 || uWear.y == 2) && t < 0.965) { c = vec3(uWear.y == 1 ? 0.93 : 0.08); fuzz = 0.3; }
    else {
      c = uSkin;
      flesh = true;
      if ((uWear.w & mine) != 0) c = inked(c, a, t);
      c *= 1.0 - 0.10 * smoothstep(0.035, 0.0, abs(t - 0.5)); // the crease of the elbow
    }
    if ((uWear.z & mine) != 0 && t > 0.88) { c = uTape; flesh = false; }
  } else if (vPart == 2) { // hand or glove
    if (uLook.w == 1) { c = uSock2 * 0.5 + 0.4; if (p.y < 0.79 && p.z < 0.03) c *= 0.8; h = 0.0011 * sin(p.y * 300.0) * step(0.8, p.y); fuzz = 0.3; }
    else if (uGlove.w > 0.5) { c = uGlove.xyz; fuzz = 0.4; }
    else {
      flesh = true;
      c = mix(uSkin, uSkin * vec3(1.06, 0.88, 0.84), smoothstep(0.76, 0.72, p.y) * 0.7);
    }
  } else if (vPart == 3) { // shorts: a stripe down the side, a hem
    float side = abs(p.x) - 0.10;
    c = p.y < 0.662 || (abs(p.z - 0.018) < 0.018 && side > 0.055 && t > 0.05) ? uShorts2 : uShorts;
    // his number, small, on the left leg
    if (uDigit.x >= 0.0 && p.z > 0.04 && p.x > 0.0) {
      vec2 q = vec2((p.x - 0.082) / 0.062, (p.y - 0.70) / 0.062);
      float two = uDigit.y >= 0.0 ? 1.0 : 0.0;
      c = mix(c, uShorts2, two > 0.5 ? max(glyph(uDigit.x, vec2(q.x * 1.75, q.y)), glyph(uDigit.y, vec2(q.x * 1.75 - 0.75, q.y))) : glyph(uDigit.x, vec2(q.x * 1.5 - 0.25, q.y)));
    }
    h = folds(p, 0.0060);
    fuzz = 0.5;
  } else if (vPart == 4) { // leg: skin to below the knee, then sock
    float top = uWear.x == 1 ? 0.80 : uWear.x == 2 ? 0.44 : 0.585;
    float a = atan(p.x - sg * 0.098, p.z) / 6.2831853;
    if (t < top) {
      c = uSkin;
      flesh = true;
      if ((uWear.w & 4) != 0 && p.x > 0.0) c = inked(c, a, t);
      c = mix(c, c * vec3(1.05, 0.88, 0.84), smoothstep(0.06, 0.0, length(vec2(p.x - sg * 0.098, p.y - 0.535))) * step(0.0, p.z) * 0.6); // knees
    } else {
      c = uSock;
      if (uLook.z == 1 && t < top + 0.07) c = uSock2;
      if (uLook.z == 2 && mod(floor((t - top) * 17.0), 2.0) < 0.5) c = uSock2;
      if (t < top + 0.022) c *= 0.88;
      h = 0.0006 * sin(a * 6.2831853 * 26.0) * near + (uWear.x == 1 ? 0.0022 * sin(p.y * 210.0 + a * 9.0) : 0.0) + folds(p, 0.0009) * smoothstep(0.9, 1.0, t);
      fuzz = 0.4;
    }
  } else if (vPart == 5) { // boot: upper, a flash along the side, laces, soleplate
    c = uBoot;
    spec = 0.24; gloss = 38.0;
    float lum = dot(uBoot, vec3(0.3, 0.59, 0.11));
    vec3 other = lum > 0.45 ? uBoot * 0.28 : mix(uBoot, vec3(0.92), 0.82);
    if (p.y < 0.017) { c = other; spec = 0.35; }
    else {
      float w = abs(p.x - sg * 0.112);
      if (w > 0.022 && abs(fract((p.z * 0.8 + p.y * 1.1) * 13.0) - 0.5) < 0.15 && p.z > 0.02 && p.z < 0.10) c = mix(c, other, 0.8);
      if (w < 0.014 && p.z > 0.055 && p.z < 0.135 && fract(p.z * 70.0) < 0.42) { c = lum > 0.45 ? vec3(0.95) : other; h = 0.001; }
    }
    if (p.y > 0.092) c *= 0.75;
  } else if (vPart == 6) {
    c = faceOf(uSkin, uHair, uBeard, uDigit.z, spec, gloss);
    flesh = true;
  } else if (vPart == 11) c = eyeOf(spec, gloss);
  else if (vPart == 7) { // hair: strands, lighter where they catch the light
    float s = texture(uNoise, vec2(atan(p.x, p.z - 0.05) * 2.3, p.y * 1.6 + p.z)).r, s2 = texture(uNoise, vec2(p.x * 9.0 + p.z * 5.0, p.y * 3.0)).r;
    c = uHair * (0.62 + 0.55 * s + 0.25 * s2);
    h = 0.0022 * (s + s2) * near;
    spec = 0.12; gloss = 26.0;
    // thins out to nothing at the edge
    if (vAt.x < 0.22 && vAt.x < 0.22 * fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453)) discard;
  } else if (vPart == 8) { c = uSkin; flesh = true; }
  else if (vPart == 9) { c = uBoot; spec = 0.1; } // what they carry, in its own colour
  if (h != 0.0 && near > 0.01) n = normalize(mix(n, bumped(n, vPos, h), near));
  c *= c;
  float mud = uDigit.w * smoothstep(0.95, 0.1, p.y);
  c = mix(c, vec3(0.14, 0.10, 0.06), mud * 0.7 * smoothstep(0.25, 0.75, texture(uNoise, p.xy * 1.7 + p.z * 1.3).r));
  if (uWet > 0.0) { c *= 1.0 - 0.18 * uWet; spec += 0.10 * uWet; gloss = max(gloss, 26.0); }
  vec3 shine;
  // (his own hollows, and the grass he stands over)
  float ao = (0.30 + 0.70 * vAt.y) * (0.70 + 0.30 * smoothstep(0.0, 0.9, vPos.y));
  vec3 L = lightOn(vPos, n, v, ao, 1.0, spec, gloss, shine);
  L *= 0.55 + 0.45 * vAt.y;
  if (flesh) L = skinLight(L, n, v);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  L += uSky * rim * (0.30 + 0.35 * fuzz) * vAt.y; // the sky at his edges, more on cloth: he stands off the grass
  outCol = vec4(finish(c * L + shine * vAt.y, dist), 1.0);
}`;

/** The ball: white with dark panels, turning as it rolls. */
export const BALL_VS = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform mat4 uModel;
out vec3 vPos;
out vec3 vNrm;
out vec3 vL;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vPos = w.xyz;
  vNrm = mat3(uModel) * aPos;
  vL = aPos;
  gl_Position = uVP * w;
}`;
export const BALL_FS = `${HEAD}
in vec3 vPos;
in vec3 vNrm;
in vec3 vL;
uniform vec3 uTone;
out vec4 outCol;
${LIGHT}
void main() {
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 d = abs(normalize(vL));
  // Twelve dark panels of five sides, twenty white ones of six, sewn together:
  // whichever face lies furthest out this way, and how near the next one is
  const float G = 1.618034, K = 0.525731 / 2.32744, H = 0.577350 / 2.26728, I = 0.618034;
  float five = -1.0, one = -1.0, two = -1.0;
  vec3 F[13] = vec3[13](vec3(0.0, 1.0, G) * K, vec3(1.0, G, 0.0) * K, vec3(G, 0.0, 1.0) * K, vec3(0.0, -1.0, G) * K, vec3(-1.0, G, 0.0) * K, vec3(G, 0.0, -1.0) * K,
    vec3(1.0) * H, vec3(0.0, I, G) * H, vec3(I, G, 0.0) * H, vec3(G, 0.0, I) * H, vec3(0.0, -I, G) * H, vec3(-I, G, 0.0) * H, vec3(G, 0.0, -I) * H);
  for (int i = 0; i < 13; i++) {
    float s = dot(d, F[i]);
    if (s > one) { two = one; one = s; five = i < 6 ? 1.0 : 0.0; } else two = max(two, s);
  }
  float gap = (one - two) * 6.0, px = max(fwidth(gap), 0.0005), seam = 1.0 - smoothstep(0.010, 0.014 + px, gap), puff = 1.0 - smoothstep(0.0, 0.16, gap);
  vec3 c = mix(uTone, vec3(0.03, 0.035, 0.05), five);
  c *= 1.0 - seam * 0.6 * clamp(0.03 / px, 0.0, 1.0) - puff * 0.10;
  vec3 shine;
  vec3 L = lightOn(vPos, n, toEye / dist, 0.75 + 0.25 * n.y, 1.0, 0.25, 40.0, shine);
  outCol = vec4(finish(c * L + shine, dist), 1.0);
}`;
