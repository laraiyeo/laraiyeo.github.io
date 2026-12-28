/**
 * lookView.js — one thing on a round stand, turning: him in his clothes, or a
 * car in a colour (the wardrobe and the garage of the Life screen). The same
 * engine as the town, with nothing else in the picture. No React in here.
 */
import { World3D } from "../world3d/engine";
import { Geo } from "../world3d/geo";
import { place } from "../world3d/mat";
import { M } from "../world3d/materials";
import { jointsOf, POSES } from "../world3d/figure";
import { carModel } from "./carModels";
import { Dressed, dressOf } from "./dressed";

class Stand {
  constructor(v) {
    this.v = v;
    this.fig = new Dressed(v.e);
    this.reach = 4;
  }
  focus() { return [0, 0, 0]; }
  things(prog) {
    const v = this.v, gl = v.e.gl;
    if (!v.car) return;
    prog.m4("uModel", place(0, 0.1, 0, v.yaw));
    gl.bindVertexArray(v.car.vao);
    gl.drawArrays(gl.TRIANGLES, 0, v.car.count);
  }
  depth(vp) {
    this.fig.depth(vp);
    this.things(this.v.e.pDepth.use().m4("uVP", vp).f("uGrow", 1));
  }
  draw() {
    const e = this.v.e;
    this.fig.draw();
    const W = e.common(e.pWorld.use());
    e.surface(W);
    W.f("uAlpha", 1).f("uGrow", 1);
    this.things(W);
  }
  destroy() {
    this.fig.destroy();
    this.v.e.free(this.v.car);
  }
}

export class LookView {
  constructor(gl, { low = false, soften = false } = {}) {
    const e = (this.e = new World3D(gl, { low, soften, finer: 1.2 }));
    e.bowl = [400, 400];
    e.sunBox = 5;
    e.setLight({ night: 0, dusk: 0, cloud: 0, fog: 0, lights: 0 });
    e.sunCol = [1.9, 1.72, 1.45]; e.sky = [0.72, 0.76, 0.84]; e.gnd = [0.34, 0.32, 0.3];
    e.low3 = [0.06, 0.075, 0.11]; e.high3 = [0.025, 0.03, 0.05];
    e.fogK = 1e-5;
    e.far = 60;
    this.yaw = 0.35; this.idle = 9; this.time = 0;
    e.actors = this.act = new Stand(this);
  }
  stand(r) {
    this.e.setParts([{ id: "stand", key: String(r), inTop: false, build: (o) => { const g = o.solid; g.use(M.PAINT, "#4B5567"); g.cyl(0, 0, 0, 0.1, r, r - 0.02, 64); g.use(M.METAL, "#D9A93A"); g.cyl(0, 0, 0.02, 0.05, r + 0.006, r + 0.006, 64, { top: false }); } }]);
  }
  /** { outfit, look } or { car, paint } */
  setWorld(o) {
    this.o = o;
    const key = o.car ? `${o.car}${o.paint}` : "";
    if (key !== this.carKey) {
      this.e.free(this.car);
      this.car = null;
      if (o.car) { const g = new Geo(8192); g.see = new Geo(64); carModel(g, o.car, o.paint); this.car = this.e.buffer(g); }
      this.carKey = key;
    }
    this.stand(o.car ? 2.9 : 0.85);
    this.dress = o.car ? null : dressOf(o.outfit, o.look);
    this.e.dirty = true;
  }
  lookBy(dx) { this.yaw += dx * 0.012; this.idle = 0; }
  keep() { return { yaw: this.yaw }; }
  render(w, h, dt) {
    const e = this.e, o = this.o || {};
    this.time += dt; this.idle += dt;
    if (this.idle > 1.2) this.yaw += dt * 0.45;
    e.pump(20);
    this.act.fig.list = this.dress ? [{ m: Float32Array.from(jointsOf(POSES.idle(this.time, 2), 0, 0.1, 0, this.yaw, o.look.size, o.look.wide)), dress: this.dress, far: false }] : [];
    // The whole of it in the picture, however wide or tall that is
    const car = !!o.car, wide = car ? 5.9 : 1.8, tall = car ? 2.2 : 2.25, fov = 0.5, a = w / Math.max(1, h), t = Math.tan(fov / 2), d = Math.max(tall / 2 / t, wide / 2 / t / a) * 1.02, up = car ? 0.7 : 1.02;
    // (the engine opens the lens on a tall picture: come that much closer)
    const near = a < 1 ? d * Math.max(0.62, a) : d;
    e.nearMost = 0.3;
    e.view = { eye: [0, up + near * (car ? 0.3 : 0.1), near], at: [0, up, 0], fov };
    e.eye = e.view.eye; e.height = h;
    e.dirty = true; // (it turns: its shadow too)
    e.render(w, h, dt);
  }
  destroy() { this.e.destroy(); }
}
