/**
 * weather.js — what the sky does to the ground: how wet it is, how deep the
 * snow lies, the marks feet leave in it, and what's falling.
 *
 * The marks are a picture of the pitch from above (one number a point: how
 * far it's pressed down), stamped with a boot print at every step. While snow
 * falls it slowly fills them in again.
 */
import * as SH from "./shaders";
import { Program } from "./program";

const TRAIL_W = 124, TRAIL_H = 86; // metres of ground the picture covers, round the middle
export class WeatherFx {
  constructor(engine) {
    this.e = engine;
    this.snow = 0; // lying
    this.wet = 0;
    this.heavy = 0;
    this.falling = null; // "rain" | "snow"
    this.amount = 0;
    this.wind = [0.8, 0.3];
    this.box = [1 / TRAIL_W, 1 / TRAIL_H];
    this.prints = [];
    this.since = 0;
  }
  /** { snow, wet, heavy, falling, amount, wind } */
  set(w) {
    this.snow = w.snow || 0;
    this.wet = w.wet || 0;
    this.heavy = w.heavy || 0;
    this.falling = w.falling || null;
    this.amount = w.amount ?? 1;
    if (w.wind) this.wind = w.wind;
  }
  trails() {
    if (this.trailTex) return;
    const e = this.e, gl = e.gl;
    const w = (this.w = e.low ? 1024 : 2048), h = (this.h = Math.round((w * TRAIL_H) / TRAIL_W / 4) * 4);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.trailTex = t;
    this.pStamp = new Program(gl, SH.STAMP_VS, SH.STAMP_FS);
    this.pFill = new Program(gl, SH.FILL_VS, SH.FILL_FS);
    this.stampBuf = gl.createBuffer();
    this.stampVao = e.vao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
      e.attr(0, 4, gl.FLOAT, false, 32, 0);
      e.attr(1, 2, gl.FLOAT, false, 32, 16);
      e.attr(2, 2, gl.FLOAT, false, 32, 24);
    });
  }
  /** Press the ground at (x, z). kind 0: a boot pointing along yaw; 1: a round scuff of radius r. */
  print(x, z, yaw, deep = 0.8, kind = 0, r = 0.5) {
    if (this.snow <= 0 && this.wet <= 0) return;
    if (Math.abs(x) > TRAIL_W / 2 || Math.abs(z) > TRAIL_H / 2) return;
    this.prints.push([x, z, yaw, deep, kind, r]);
    if (!kind) this.prints.push([x, z, 0, deep * 0.16, 1, 0.42]); // the snow kicked about round it
  }
  clearTrails() {
    if (!this.trailTex) return;
    const gl = this.e.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  advance(dt) {
    if (!this.prints.length) return;
    this.trails();
    const gl = this.e.gl, v = [];
    this.prints.forEach(([x, z, yaw, deep, kind, r]) => {
      // boots are drawn a little larger than life so the track still reads from the stand
      const hw = kind ? r : 0.15, hl = kind ? r : 0.27, c = Math.cos(yaw), s = Math.sin(yaw);
      const u = x / TRAIL_W + 0.5, w = z / TRAIL_H + 0.5;
      [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => v.push(u, w, deep, kind, (a * hw * c + b * hl * s) / TRAIL_W, (-a * hw * s + b * hl * c) / TRAIL_H, a, b));
    });
    this.prints.length = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.since += dt;
    this.pStamp.use();
    gl.bindVertexArray(this.stampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, v.length / 8);
    if (this.falling === "snow" && this.since > 9) {
      // one step of 255 at a time: a print is gone in about half an hour
      this.since = 0;
      gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
      this.pFill.use().f("uBy", 1 / 255);
      gl.bindVertexArray(this.e.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.blendEquation(gl.FUNC_ADD);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  drawFalling() {
    if (!this.falling || this.amount <= 0) return;
    const e = this.e, gl = e.gl;
    const MAX = e.low ? 2200 : 6000;
    if (!this.pFall) {
      this.pFall = new Program(gl, SH.FALL_VS, SH.FALL_FS);
      const v = new Float32Array(MAX * 6 * 6);
      let i = 0, s = 12345;
      const r = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff), ((s >> 8) & 0xffff) / 65535);
      for (let k = 0; k < MAX; k++) {
        const a = [r(), r(), r(), r()];
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
          v.set([a[0], a[1], a[2], a[3], x, y], i);
          i += 6;
        });
      }
      const buf = (this.fallBuf = e.rawBuffer(v));
      this.fallVao = e.vao(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        e.attr(0, 4, gl.FLOAT, false, 24, 0);
        e.attr(1, 2, gl.FLOAT, false, 24, 16);
      });
    }
    const snowy = this.falling === "snow";
    const n = e.light.night, lit = e.light.lights;
    const k = 0.35 + 0.65 * (1 - n) + 0.3 * lit;
    const p = this.pFall.use();
    p.m4("uVP", e.vp).v3("uEye", e.eye).v3("uRight", e.right).v3("uUp", e.up).v3("uFwd", e.fwd).f("uTime", e.time % 3600).v2("uWind", this.wind[0], this.wind[1]);
    p.i("uSnowy", snowy ? 1 : 0).f("uSize", 1);
    const c = snowy ? [0.97 * k, 0.98 * k, k] : [0.78 * k, 0.83 * k, 0.9 * k];
    p.v4("uTone", Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]), snowy ? 0.9 : 0.5);
    gl.bindVertexArray(this.fallVao);
    gl.drawArrays(gl.TRIANGLES, 0, Math.round(MAX * Math.min(1, this.amount)) * 6);
  }
  destroy() {
    const gl = this.e.gl;
    if (this.trailTex) {
      gl.deleteTexture(this.trailTex);
      gl.deleteFramebuffer(this.fbo);
      gl.deleteBuffer(this.stampBuf);
    }
    if (this.fallBuf) gl.deleteBuffer(this.fallBuf);
    this.trailTex = null;
  }
}
