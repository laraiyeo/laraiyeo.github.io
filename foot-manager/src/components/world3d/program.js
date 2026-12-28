/** Compile and link; uniforms by name. */
export class Program {
  constructor(gl, vs, fs, low) {
    this.gl = gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, low ? src.replace("#version 300 es\n", "#version 300 es\n#define LOW 1\n") : src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = (this.p = gl.createProgram());
    const a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a);
    gl.attachShader(p, b);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
    gl.deleteShader(a);
    gl.deleteShader(b);
    this.loc = new Map();
  }
  at(name) {
    let l = this.loc.get(name);
    if (l === undefined) this.loc.set(name, (l = this.gl.getUniformLocation(this.p, name)));
    return l;
  }
  use() {
    this.gl.useProgram(this.p);
    return this;
  }
  m4(n, v) { const l = this.at(n); if (l) this.gl.uniformMatrix4fv(l, false, v); return this; }
  f(n, v) { const l = this.at(n); if (l) this.gl.uniform1f(l, v); return this; }
  i(n, v) { const l = this.at(n); if (l) this.gl.uniform1i(l, v); return this; }
  v2(n, a, b) { const l = this.at(n); if (l) this.gl.uniform2f(l, a, b); return this; }
  v3(n, v) { const l = this.at(n); if (l) this.gl.uniform3f(l, v[0], v[1], v[2]); return this; }
  v4(n, a, b, c, d) { const l = this.at(n); if (l) this.gl.uniform4f(l, a, b, c, d); return this; }
}

