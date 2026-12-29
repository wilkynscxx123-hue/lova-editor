// WebGL2 compositor: places each layer in the frame, runs its effects, then blends it onto the result.
import { at, active, compTime, layerMatrix, project, VISUAL, MAX_MASKS, MAX_PINS, MAX_PATH } from './core.js';
import { field, GRID } from './warp.js';
import { drawMesh } from './mesh.js';
import { EFFECTS, fragment, isColor } from './effects.js';

export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'add', 'subtract', 'darken', 'lighten', 'dodge', 'burn', 'hard light', 'soft light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
const PTS = MAX_MASKS * MAX_PATH / 2;

const QUAD = `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
const PLACE_V = `#version 300 es
in vec2 p;in vec4 d4;out vec2 uv;out float light;uniform mat4 M;uniform vec2 size;uniform int pins;uniform vec4 pin[${MAX_PINS}];
void main(){uv=p;light=d4.w;vec2 q=(p-.5)*size+d4.xy,d=vec2(0);float w=0.;
for(int i=0;i<pins;i++){vec2 e=(q-pin[i].xy)/size.y;float k=1./(dot(e,e)*dot(e,e)+1e-5);d+=pin[i].zw*k;w+=k;}
if(pins>0)q+=d/w;gl_Position=M*vec4(q,d4.z,1);}`;
const PLACE_F = `#version 300 es
precision highp float;in vec2 uv;in float light;out vec4 o;
uniform sampler2D tex,ma,mb,ta,tb;uniform vec2 size;uniform float alpha,mmix,shade,tmix;uniform int matte,masks,packed,tint;
uniform vec4 A[${MAX_MASKS}],B[${MAX_MASKS}];uniform ivec4 C[${MAX_MASKS}];uniform vec4 P[${PTS}];
vec2 pt(int i){vec4 v=P[i/2];return i%2==0?v.xy:v.zw;}
float poly(vec2 p,int s,int n){float d=1e9,g=1.;for(int i=0;i<n;i++){vec2 a=pt(s+i),b=pt(s+(i+n-1)%n),e=b-a,w=p-a;vec2 q=w-e*clamp(dot(w,e)/max(dot(e,e),1e-6),0.,1.);d=min(d,dot(q,q));bvec3 c=bvec3(p.y>=a.y,p.y<b.y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))g=-g;}return g*sqrt(d);}
vec4 pic(vec2 q){if(packed==0)return texture(tex,q);float y=clamp(q.y,.001,.999)*.5;return vec4(texture(tex,vec2(q.x,y)).rgb,texture(tex,vec2(q.x,y+.5)).g);}
float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){vec4 c=pic(uv);if(tint>0){vec3 t=mix(texture(ta,uv).rgb,texture(tb,uv).rgb,tmix);c.rgb=clamp(L(c.rgb)+t-L(t),0.,1.);}vec2 f=max(fwidth(uv),vec2(1e-6)),e=min(uv,1.-uv)/f+.5;
float a=alpha*clamp(min(e.x,e.y),0.,1.);
if(matte>0){vec2 g=.8/vec2(textureSize(ma,0));float s=0.,w=0.;
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 q=uv+vec2(x,y)*g;vec3 e=textureLod(tex,q,0.).rgb-c.rgb;float k=exp(-dot(e,e)*60.-float(x*x+y*y)*.25);s+=k*mix(textureLod(ma,q,0.).r,textureLod(mb,q,0.).r,mmix);w+=k;}
s=smoothstep(.15,.85,s/w);a*=matte==2?1.-s:s;}
if(masks>0){vec2 q=(uv-.5)*size;float px=max(length(fwidth(q))*.7,.01),m=C[0].y==0?0.:1.;
for(int i=0;i<masks;i++){vec2 d=q-A[i].xy;float s=sin(-B[i].x),k=cos(B[i].x);d=vec2(k*d.x-s*d.y,s*d.x+k*d.y);vec2 h=max(A[i].zw,vec2(.01));float r;
if(C[i].x==0){vec2 g=abs(d)-h;r=length(max(g,0.))+min(max(g.x,g.y),0.);}
else if(C[i].x==1){float l=length(d/h);r=l<1e-4?-min(h.x,h.y):l*(l-1.)/length(d/(h*h));}
else r=poly(d,i*${MAX_PATH},C[i].w);
float w=max(B[i].y,px),v=1.-smoothstep(-w,w,r-B[i].w);if(C[i].z==1)v=1.-v;v*=B[i].z;
m=C[i].y==0?max(m,v):C[i].y==1?m*(1.-v):m*v;}a*=m;}
o=vec4(min(c.rgb*shade*light,vec3(c.a)),c.a)*a;}`;
const BLEND_F = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D base,top;uniform int mode;
float L(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec3 clip(vec3 c){float l=L(c),n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b));if(n<0.)c=l+(c-l)*l/(l-n);if(x>1.)c=l+(c-l)*(1.-l)/(x-l);return c;}
vec3 setL(vec3 c,float l){return clip(c+l-L(c));}
float sat(vec3 c){return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));}
vec3 setS(vec3 c,float s){float n=min(c.r,min(c.g,c.b)),d=sat(c);return d>0.?(c-n)*s/d:vec3(0);}
vec3 f(vec3 b,vec3 s){
if(mode==1)return b*s;if(mode==2)return b+s-b*s;if(mode==3)return mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,b));
if(mode==4)return min(b+s,1.);if(mode==5)return max(b-s,0.);if(mode==6)return min(b,s);if(mode==7)return max(b,s);
if(mode==8)return min(b/max(1.-s,1e-4),1.);if(mode==9)return 1.-min((1.-b)/max(s,1e-4),1.);
if(mode==10)return mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,s));
if(mode==11)return mix(b-(1.-2.*s)*b*(1.-b),b+(2.*s-1.)*(sqrt(b)-b),step(.5,s));
if(mode==12)return abs(b-s);if(mode==13)return b+s-2.*b*s;
if(mode==14)return setL(setS(s,sat(b)),L(b));if(mode==15)return setL(setS(b,sat(s)),L(b));
if(mode==16)return setL(s,L(b));if(mode==17)return setL(b,L(s));return s;}
void main(){vec4 b=texture(base,uv),t=texture(top,uv);
if(mode==0){o=t+b*(1.-t.a);return;}
vec3 cb=b.a>0.?b.rgb/b.a:vec3(0),ct=t.a>0.?t.rgb/t.a:vec3(0);
o=vec4(t.rgb*(1.-b.a)+b.rgb*(1.-t.a)+t.a*b.a*f(cb,clamp(ct,0.,1.)),t.a+b.a*(1.-t.a));}`;
const MIX_F = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D base,top,mask;void main(){o=mix(texture(base,uv),texture(top,uv),texture(mask,uv).a);}`;
const MATTE_F = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D base,top;uniform int mode;
void main(){vec4 m=texture(top,uv);float a=mode<2?m.a:dot(m.rgb,vec3(.299,.587,.114));o=texture(base,uv)*(mode%2==1?1.-a:a);}`;
export const MATTES = ['alpha', 'alpha flipped', 'brightness', 'brightness flipped'];
const COPY_F = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex;void main(){o=texture(tex,uv);}`;

const FLIP_F = COPY_F.replace('texture(tex,uv)', 'texture(tex,vec2(uv.x,1.-uv.y))');
// Color on top, transparency below: lets a normal video file carry see-through layers.
const PACK_F = COPY_F.replace('o=texture(tex,uv);', 'o=uv.y>.5?vec4(texture(tex,vec2(uv.x,uv.y*2.-1.)).rgb,1):vec4(vec3(texture(tex,vec2(uv.x,uv.y*2.)).a),1);');

const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This device does not support WebGL 2, which Lova Editor needs.');
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.onrestore?.(); });
    this.init();
  }
  init() {
    const gl = this.gl;
    this.programs = new Map(); this.textures = new Map(); this.pool = []; this.all = [];
    const v = [], ix = [], n = GRID + 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) v.push(x / GRID, y / GRID);
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { const i = y * n + x; ix.push(i, i + 1, i + n, i + 1, i + n + 1, i + n); }
    const vao = (verts, index) => {
      const a = gl.createVertexArray(); gl.bindVertexArray(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW); }
      return a;
    };
    this.quad = vao([0, 0, 1, 0, 0, 1, 1, 1]); this.grid = vao(v, ix); this.count = ix.length;
    gl.bindVertexArray(this.grid); this.bend = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bend); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); this.ms = null; this.meshes = new Map();
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  program(key, vs, fs) {
    let p = this.programs.get(key);
    if (p) return p;
    const gl = this.gl, id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader ${key}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(id, s);
    }
    gl.bindAttribLocation(id, 0, 'p'); gl.bindAttribLocation(id, 1, 'd4'); gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader ${key}: ${gl.getProgramInfoLog(id)}`);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
      const name = gl.getActiveUniform(id, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
    }
    this.programs.set(key, p = { id, u });
    return p;
  }
  use(key, vs, fs) { const p = this.program(key, vs, fs); this.gl.useProgram(p.id); return p.u; }
  bind(unit, tex, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }

  resize(w, h, packed = false) {
    const H = packed ? h * 2 : h;
    if (this.canvas.width === w && this.canvas.height === H && this.h === h && this.all.length) return;
    this.canvas.width = w; this.canvas.height = H; this.w = w; this.h = h; this.packed = packed;
    for (const b of this.all) { this.gl.deleteTexture(b.tex); this.gl.deleteFramebuffer(b.fb); }
    this.pool = []; this.all = []; if (this.ms) { this.gl.deleteFramebuffer(this.ms.fb); this.ms.rb.forEach(r => this.gl.deleteRenderbuffer(r)); this.ms = null; }
  }
  take() {
    if (this.pool.length) return this.pool.pop();
    const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.params(gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const b = { tex, fb }; this.all.push(b); return b;
  }
  give(...b) { this.pool.push(...b); }
  params(min) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  target(b) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, b ? b.fb : null); gl.viewport(0, 0, this.w, b ? this.h : this.canvas.height); }
  clear(b, c = [0, 0, 0, 0]) { this.target(b); this.gl.clearColor(...c); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }
  full() { this.gl.bindVertexArray(this.quad); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

  pass(key, fs, tex, dst) { this.target(dst); const u = this.use(key, QUAD, fs); this.bind(0, tex, u.tex); this.full(); }

  // src: {el, version, mip}, {rgba, size, version} or {gray, size, version}. Uploads only when the version changes.
  texture(key, src) {
    const gl = this.gl;
    let t = this.textures.get(key);
    if (!t) this.textures.set(key, t = { tex: gl.createTexture() });
    if (t.version !== src.version) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex);
      if (src.gray) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, src.size, src.size, 0, gl.RED, gl.UNSIGNED_BYTE, src.gray); this.params(gl.LINEAR);
      } else if (src.rgba) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.size, src.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.rgba); this.params(gl.LINEAR);
      } else {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.el);
        this.params(src.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (src.mip) gl.generateMipmap(gl.TEXTURE_2D);
      }
      t.version = src.version;
    }
    t.used = this.frame;
    return t.tex;
  }

  place(p, l, t, tex, w, h, src, dst) {
    const gl = this.gl, k = t - l.start, u = this.use('place', PLACE_V, PLACE_F);
    this.clear(dst);
    gl.uniform2f(u.size, w, h); gl.uniform1i(u.packed, src.packed ? 1 : 0);
    gl.uniform1f(u.alpha, Math.min(1, Math.max(0, at(l.props.opacity, k) / 100)));
    this.bind(0, tex, u.tex);
    const mt = src?.matte;
    gl.uniform1i(u.matte, mt ? mt.flip ? 2 : 1 : 0);
    this.bind(1, mt ? this.texture(l.id + ':a', mt.a) : tex, u.ma); this.bind(2, mt ? this.texture(l.id + ':b', mt.b) : tex, u.mb);
    gl.uniform1f(u.mmix, mt?.mix || 0);
    const tn = src?.tint; gl.uniform1i(u.tint, tn ? 1 : 0); gl.uniform1f(u.tmix, tn?.mix || 0);
    this.bind(3, tn ? this.texture(l.id + ':ta', tn.a) : tex, u.ta); this.bind(4, tn ? this.texture(l.id + ':tb', tn.b) : tex, u.tb);
    const pins = l.pins.slice(0, MAX_PINS), pv = new Float32Array(MAX_PINS * 4);
    pins.forEach((n, i) => pv.set([(n.u - .5) * w, (n.v - .5) * h, at(n.dx, k), at(n.dy, k)], i * 4));
    gl.uniform1i(u.pins, pins.length); gl.uniform4fv(u.pin, pv);
    const ms = l.masks.slice(0, MAX_MASKS), A = new Float32Array(MAX_MASKS * 4), B = A.slice(), C = new Int32Array(MAX_MASKS * 4), P = new Float32Array(PTS * 4);
    ms.forEach((m, i) => {
      const q = n => at(m.p[n], k);
      A.set([q('x'), q('y'), q('w') / 2, q('h') / 2], i * 4); B.set([q('rot') * Math.PI / 180, q('feather'), q('opacity') / 100, q('expand')], i * 4);
      C.set([['rect', 'ellipse', 'path'].indexOf(m.shape), ['add', 'sub', 'intersect'].indexOf(m.mode), m.invert ? 1 : 0, m.pts?.length || 0], i * 4);
      m.pts?.slice(0, MAX_PATH).forEach((a, j) => P.set(a, (i * MAX_PATH + j) * 2));
    });
    gl.uniform1i(u.masks, ms.length); gl.uniform4fv(u.A, A); gl.uniform4fv(u.B, B); gl.uniform4iv(u.C, C); gl.uniform4fv(u.P, P);
    const bent = field(l, k, w, h);
    gl.bindVertexArray(this.grid);
    if (bent) { gl.bindBuffer(gl.ARRAY_BUFFER, this.bend); gl.bufferData(gl.ARRAY_BUFFER, bent, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); }
    else { gl.disableVertexAttribArray(1); gl.vertexAttrib4f(1, 0, 0, 0, 1); }
    const slab = (z, shade) => { gl.uniformMatrix4fv(u.M, false, layerMatrix(p, l, t, z)); gl.uniform1f(u.shade, shade); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0); };
    const depth = l.depth || 0, n = depth ? Math.min(48, Math.max(4, Math.round(depth / 2))) : 0;
    if (n) { // thickness: many thin copies, drawn from the far side to the near side
      const [a, b, c] = [[0, 0], [1, 0], [0, 1]].map(q => project(p, layerMatrix(p, l, t), ...q)), front = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i <= n; i++) { const k = front ? i / n : 1 - i / n; slab((k - 1) * depth, k === 1 ? 1 : k === 0 ? .8 : .35 + k * .25); }
      gl.disable(gl.BLEND);
    } else slab(0, 1);
  }
  // Runs the layer's effects and returns the buffer that holds the result. Gives buf back to the pool if replaced.
  effects(p, l, t, buf, sourceOf) {
    const gl = this.gl;
    for (const f of l.fx) {
      const e = EFFECTS[f.type];
      if (!f.on || !e) continue;
      const u = this.use('fx:' + f.type, QUAD, fragment(f.type)), input = buf, other = e.map && f.map && p.layers.find(x => x.id === f.map), map = other && other !== l && VISUAL(other) ? this.picture(p, other, t, sourceOf) : null;
      this.gl.useProgram(this.program('fx:' + f.type).id);
      gl.uniform2f(u.R, p.w, p.h); gl.uniform1f(u.T, t);
      for (const n in e.p) {
        const v = at(f.p[n], t - l.start);
        isColor(e.p[n]) ? gl.uniform3fv(u['p_' + n] ?? null, rgb(v)) : gl.uniform1f(u['p_' + n] ?? null, v);
      }
      let cur = input;
      for (let i = 0; i < e.passes; i++) {
        const next = this.take();
        this.target(next); gl.uniform1f(u.pass ?? null, i);
        this.bind(0, cur.tex, u.uTex ?? null); this.bind(1, input.tex, u.uOrig ?? null); if (e.map) this.bind(2, (map || input).tex, u.uMap ?? null); this.full();
        if (cur !== input) this.give(cur);
        cur = next;
      }
      this.give(input); if (map) this.give(map); buf = cur;
    }
    return buf;
  }

  // sourceOf(layer, t) gives {el, version, w, h, mip?, matte?} or null when nothing can be drawn yet.
  // Returns false when the device has taken the graphics chip away; onrestore runs once it is back.
  render(p, t, sourceOf) {
    if (this.gl.isContextLost()) return false;
    try { this.paint(p, t, sourceOf); } catch (e) { if (!this.gl.isContextLost()) throw e; }
    return !this.gl.isContextLost();
  }
  paint(p, t, sourceOf) {
    const gl = this.gl;
    this.frame = (this.frame || 0) + 1;
    gl.disable(gl.BLEND);
    const acc = this.compose(p, t, sourceOf, this.packed ? [0, 0, 0, 0] : [...rgb(p.bg), 1]);
    this.pass(this.packed ? 'pack' : 'copy', this.packed ? PACK_F : COPY_F, acc.tex, null);
    this.give(acc);
    for (const [k, v] of this.textures) if (this.frame - v.used > 300) { gl.deleteTexture(v.tex); this.textures.delete(k); }
  }
  // One layer placed in the frame, before its effects. Null when there is nothing to draw yet.
  picture(p, l, t, sourceOf) {
    const gl = this.gl, src = l.comp ? { w: l.comp.w, h: l.comp.h } : sourceOf(l, t, p);
    if (!src) return null;
    let made = null;
    if (l.comp) { const inner = this.compose(l.comp, compTime(l, t), sourceOf, [0, 0, 0, 0]); made = this.take(); this.pass('flip', FLIP_F, inner.tex, made); this.give(inner); } // shortcut: no mipmaps, so tiny groups can shimmer; add them if someone notices
    const tex = made ? made.tex : src.mesh ? null : this.texture(l.id, src), b = this.take();
    const put = (q, to) => src.mesh ? drawMesh(this, p, l, q, src, to) : this.place(p, l, q, tex, src.w, src.h, src, to);
    const open = (l.mblur || 0) * 2 / p.fps, from = open && layerMatrix(p, l, t - open / 2), to = open && layerMatrix(p, l, t + open / 2);
    if (open && from.some((v, i) => Math.abs(v - to[i]) > 1e-5)) { // motion blur: the average of many moments
      const one = this.take(), N = 24;
      for (let i = 0; i < N; i++) { put(t + ((i + .5) / N - .5) * open, one); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); this.pass('copy', COPY_F, one.tex, b); gl.disable(gl.BLEND); }
      this.give(one);
    } else put(t, b);
    if (made) this.give(made);
    return b;
  }
  compose(p, t, sourceOf, bg) {
    const gl = this.gl, picture = l => this.picture(p, l, t, sourceOf);
    let acc = this.take();
    this.clear(acc, bg);
    const isMatte = i => p.layers[i + 1]?.matteBy && VISUAL(p.layers[i + 1]) && VISUAL(p.layers[i]) && p.layers[i].type !== 'adjust';
    for (let i = p.layers.length - 1; i >= 0; i--) {
      const l = p.layers[i];
      if (!VISUAL(l) || !active(l, t) || isMatte(i)) continue;
      let buf = picture(l);
      if (!buf) continue;
      const out = this.take();
      if (l.type === 'adjust') {
        const copy = this.take();
        this.pass('copy', COPY_F, acc.tex, copy);
        const fx = this.effects(p, l, t, copy, sourceOf), u = this.use('mix', QUAD, MIX_F);
        this.target(out); this.bind(0, acc.tex, u.base); this.bind(1, fx.tex, u.top); this.bind(2, buf.tex, u.mask); this.full();
        this.give(fx);
      } else {
        buf = this.effects(p, l, t, buf, sourceOf);
        if (i && isMatte(i - 1)) { // the layer above decides where this one shows
          const above = p.layers[i - 1], cut = this.take();
          let m = active(above, t) ? picture(above) : null;
          if (m) m = this.effects(p, above, t, m, sourceOf); else { m = this.take(); this.clear(m); }
          const v = this.use('matte', QUAD, MATTE_F);
          this.target(cut); this.bind(0, buf.tex, v.base); this.bind(1, m.tex, v.top); gl.uniform1i(v.mode, Math.max(0, MATTES.indexOf(l.matteBy))); this.full();
          this.give(buf, m); buf = cut;
        }
        const u = this.use('blend', QUAD, BLEND_F);
        this.target(out); this.bind(0, acc.tex, u.base); this.bind(1, buf.tex, u.top); gl.uniform1i(u.mode, Math.max(0, BLENDS.indexOf(l.blend))); this.full();
      }
      this.give(acc, buf); acc = out;
    }
    return acc;
  }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
