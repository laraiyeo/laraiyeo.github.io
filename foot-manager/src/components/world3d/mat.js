/**
 * mat.js — the little matrix maths the 3D ground needs (column-major 4×4, as
 * WebGL wants it). GL space: x east, y up, z south.
 */
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect;
  o[5] = f;
  o[10] = (far + near) / (near - far);
  o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}

export function ortho(l, r, b, t, n, f) {
  const o = new Float32Array(16);
  o[0] = 2 / (r - l);
  o[5] = 2 / (t - b);
  o[10] = -2 / (f - n);
  o[12] = -(r + l) / (r - l);
  o[13] = -(t + b) / (t - b);
  o[14] = -(f + n) / (f - n);
  o[15] = 1;
  return o;
}

export function lookAt(eye, at, up) {
  const z = norm3(sub3(eye, at));
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  const o = new Float32Array(16);
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -dot3(x, eye);
  o[13] = -dot3(y, eye);
  o[14] = -dot3(z, eye);
  o[15] = 1;
  return o;
}

/** Place a model: turn it about the up axis, scale it, move it. */
export function place(x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const o = new Float32Array(16);
  o[0] = c * sx; o[2] = -s * sx;
  o[5] = sy;
  o[8] = s * sz; o[10] = c * sz;
  o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
  return o;
}
export const IDENTITY = place(0, 0, 0);

// ── Affine 3×4 matrices for building geometry and for bones (row-major [r0 | t] …) ──
/** The six planes of a view-projection matrix, for leaving out what's off screen. */
export function frustum(m) {
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const w = row(3);
  const out = [];
  for (let i = 0; i < 3; i++) {
    const r = row(i);
    for (const s of [1, -1]) {
      const p = [w[0] + s * r[0], w[1] + s * r[1], w[2] + s * r[2], w[3] + s * r[3]];
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      out.push([p[0] / l, p[1] / l, p[2] / l, p[3] / l]);
    }
  }
  return out;
}
/** Is a ball (centre x, y, z, radius r) at least partly in view? */
export function inView(planes, x, y, z, r) {
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false;
  }
  return true;
}
