// 3D models: reads GLB, glTF and OBJ files and draws them with depth, light and smooth edges.
import { at, layerMatrix, worldMatrix, mul } from './core.js';
const bad = m => { throw new Error(m); };
const quat = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

async function gltf(json, bin, toCanvas) {
  const need = (json.extensionsRequired || []).filter(x => /draco|meshopt|basisu/i.test(x));
  if (need.length) bad('This 3D model is compressed in a way Lova cannot open yet. Export it without compression.');
  const files = await Promise.all((json.buffers || []).map(async (b, i) => {
    if (!b.uri) return i === 0 && bin || bad('This 3D model is missing its data.');
    if (!b.uri.startsWith('data:')) bad('This 3D model keeps its data in separate files. Use a single .glb file.');
    return new Uint8Array(await (await fetch(b.uri)).arrayBuffer());
  }));
  const view = i => { const v = json.bufferViews[i], f = files[v.buffer]; return f.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, KIND = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
  const read = i => {
    const a = json.accessors[i], n = SIZE[a.type], [get, bytes, max] = KIND[a.componentType], out = new Float32Array(a.count * n);
    if (a.bufferView === undefined) return out;
    const v = view(a.bufferView), d = new DataView(v.buffer, v.byteOffset, v.byteLength), step = json.bufferViews[a.bufferView].byteStride || bytes * n;
    for (let j = 0; j < a.count; j++) for (let k = 0; k < n; k++) out[j * n + k] = d[get]((a.byteOffset || 0) + j * step + k * bytes, true) / (a.normalized ? max : 1);
    return out;
  };
  const list = i => { const f = read(i), o = new Uint32Array(f.length); if (json.accessors[i].componentType === 5125) { const a = json.accessors[i], v = view(a.bufferView), d = new DataView(v.buffer, v.byteOffset, v.byteLength); for (let j = 0; j < o.length; j++) o[j] = d.getUint32((a.byteOffset || 0) + j * 4, true); } else o.set(f); return o; };
  const pics = new Map(), pic = t => {
    if (t === undefined) return null;
    const i = json.textures[t.index]?.source; if (i === undefined) return null;
    if (!pics.has(i)) pics.set(i, (async () => { const m = json.images[i]; if (m.bufferView !== undefined) return toCanvas(new Blob([view(m.bufferView)], { type: m.mimeType })); return m.uri?.startsWith('data:') ? toCanvas(await (await fetch(m.uri)).blob()) : null; })().catch(() => null));
    return pics.get(i);
  };
  const parts = [], visit = async (i, up) => {
    const n = json.nodes[i], [x, y, z] = n.translation || [0, 0, 0], [a, b, c] = n.scale || [1, 1, 1];
    const here = mul(up, n.matrix || mul(mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], quat(n.rotation || [0, 0, 0, 1])), [a, 0, 0, 0, 0, b, 0, 0, 0, 0, c, 0, 0, 0, 0, 1]));
    if (n.mesh !== undefined) for (const q of json.meshes[n.mesh].primitives) {
      if ((q.mode ?? 4) !== 4 || q.attributes.POSITION === undefined) continue;
      const m = json.materials?.[q.material] || {}, r = m.pbrMetallicRoughness || {};
      parts.push({ pos: read(q.attributes.POSITION), nrm: q.attributes.NORMAL !== undefined && read(q.attributes.NORMAL), uv: q.attributes.TEXCOORD_0 !== undefined && read(q.attributes.TEXCOORD_0), ix: q.indices !== undefined && list(q.indices), m: n.skin === undefined ? here : I,
        color: r.baseColorFactor || [1, 1, 1, 1], metal: r.metallicFactor ?? 1, rough: r.roughnessFactor ?? 1, glow: m.emissiveFactor || [0, 0, 0], see: m.alphaMode === 'BLEND', pic: await pic(r.baseColorTexture) });
    }
    for (const k of n.children || []) await visit(k, here);
  };
  const roots = json.scenes?.[json.scene || 0]?.nodes || (json.nodes || []).map((_, i) => i);
  for (const r of roots) await visit(r, I);
  return parts;
}
function obj(text) {
  const v = [], vt = [], vn = [], pos = [], uv = [], nrm = [];
  for (const line of text.split('\n')) {
    const [k, ...a] = line.trim().split(/\s+/);
    if (k === 'v') v.push(a.slice(0, 3).map(Number)); else if (k === 'vt') vt.push(a.map(Number)); else if (k === 'vn') vn.push(a.map(Number));
    else if (k === 'f') {
      const c = a.map(s => s.split('/').map(n => n ? +n : 0)), get = (list, n) => list[n < 0 ? list.length + n : n - 1];
      for (let i = 1; i + 1 < c.length; i++) for (const q of [c[0], c[i], c[i + 1]]) { const p = get(v, q[0]); if (!p) bad('This OBJ file is damaged.'); pos.push(...p); const t = q[1] && get(vt, q[1]), n = q[2] && get(vn, q[2]); uv.push(t ? t[0] : 0, t ? 1 - t[1] : 0); if (n) nrm.push(...n); }
    }
  }
  return pos.length ? [{ pos: new Float32Array(pos), nrm: nrm.length === pos.length && new Float32Array(nrm), uv: new Float32Array(uv), ix: null, m: I, color: [.82, .82, .84, 1], metal: 0, rough: .55, glow: [0, 0, 0], see: false, pic: null }] : [];
}
// Gives {parts} with every point moved so the model is centred and its longest side is 1. y points down, like the frame.
export async function readModel(blob, toCanvas) {
  const buf = await blob.arrayBuffer(), d = new DataView(buf); let parts;
  if (buf.byteLength > 20 && d.getUint32(0, true) === 0x46546c67) {
    let json, bin; for (let o = 12; o + 8 <= buf.byteLength;) { const n = d.getUint32(o, true), k = d.getUint32(o + 4, true); if (k === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, n))); else if (k === 0x004e4942) bin = new Uint8Array(buf, o + 8, n); o += 8 + n; }
    parts = await gltf(json || bad('This 3D model is damaged.'), bin, toCanvas);
  } else { const text = new TextDecoder().decode(buf); parts = text.trimStart().startsWith('{') ? await gltf(JSON.parse(text), null, toCanvas) : obj(text); }
  if (!parts.length) bad('No 3D shape was found in that file.');
  if (parts.reduce((n, p) => n + (p.ix ? p.ix.length : p.pos.length / 3), 0) > 4.5e6) bad('That 3D model is too detailed for a phone. Use one with under 1.5 million triangles.');
  const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  for (const p of parts) {
    const n = p.pos.length / 3, m = p.m;
    if (!p.nrm) { // flat normals from the triangles
      if (p.ix) { const e = (a, k) => { const o = new Float32Array(p.ix.length * k); p.ix.forEach((q, i) => { for (let j = 0; j < k; j++) o[i * k + j] = a[q * k + j]; }); return o; }; p.pos = e(p.pos, 3); if (p.uv) p.uv = e(p.uv, 2); p.ix = null; }
      p.nrm = new Float32Array(p.pos.length); const a = p.pos;
      for (let i = 0; i + 8 < a.length; i += 9) { const u = [0, 1, 2].map(j => a[i + 3 + j] - a[i + j]), w = [0, 1, 2].map(j => a[i + 6 + j] - a[i + j]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (let q = 0; q < 9; q++) p.nrm[i + q] = c[q % 3]; }
    }
    const put = (a, i, w) => { const [x, y, z] = [a[i], a[i + 1], a[i + 2]]; a[i] = m[0] * x + m[4] * y + m[8] * z + m[12] * w; a[i + 1] = -(m[1] * x + m[5] * y + m[9] * z + m[13] * w); a[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w; };
    for (let i = 0; i < p.pos.length; i += 3) { put(p.pos, i, 1); put(p.nrm, i, 0); const len = Math.hypot(p.nrm[i], p.nrm[i + 1], p.nrm[i + 2]) || 1; for (let j = 0; j < 3; j++) { p.nrm[i + j] /= len; lo[j] = Math.min(lo[j], p.pos[i + j]); hi[j] = Math.max(hi[j], p.pos[i + j]); } }
    p.uv ||= new Float32Array(p.pos.length / 3 * 2); delete p.m;
  }
  const size = Math.max(...hi.map((v, j) => v - lo[j])) || 1;
  for (const p of parts) for (let i = 0; i < p.pos.length; i++) p.pos[i] = (p.pos[i] - (lo[i % 3] + hi[i % 3]) / 2) / size;
  return { parts, key: Math.random() };
}
export const newModel = () => ({ light: 35, bright: 1, shine: 0, metal: 0, paint: false, color: '#ff5a4e' });

const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec2 t;uniform mat4 M,W;uniform float size;out vec3 N,Q;out vec2 uv;
void main(){vec4 q=vec4(p*size,1);gl_Position=M*q;gl_Position.z=gl_Position.w-.04;Q=(W*q).xyz;N=mat3(W)*n;uv=t;}`;
const FS = `#version 300 es
precision highp float;in vec3 N,Q;in vec2 uv;out vec4 o;uniform sampler2D tex;uniform int has;uniform vec4 color;uniform vec3 glow;uniform float metal,rough,dist,light,bright;
vec3 sky(vec3 r,float s){float u=-r.y;vec3 c=mix(vec3(.16,.14,.13),vec3(.75,.82,.95),smoothstep(-.35-s,.35+s,u));return c+vec3(1.3)*smoothstep(.85-s*.5,1.,dot(r,normalize(vec3(-.5,-.7,.5))))*(1.-s*.7);}
void main(){vec4 c=color;if(has==1){vec4 q=texture(tex,uv);c*=vec4(q.a>0.?q.rgb/q.a:q.rgb,q.a);}if(c.a<.02)discard;vec3 b=pow(max(c.rgb,0.),vec3(2.2)),n=normalize(N),v=normalize(vec3(0,0,dist)-Q);if(dot(n,v)<0.)n=-n;
vec3 l=normalize(vec3(sin(light)*.9,-.75,cos(light)*.9)),h=normalize(l+v);float d=max(dot(n,l),0.),e=exp2(10.*(1.-rough)+1.),s=pow(max(dot(n,h),0.),e)*(e+8.)/26.*d,f=pow(1.-max(dot(n,v),0.),5.);
vec3 F=mix(vec3(.04),b,metal);F+=(max(vec3(1.-rough),F)-F)*f;vec3 k=b*(1.-metal)*(d*.95+mix(vec3(.12,.11,.1),vec3(.3,.33,.38),.5-.5*n.y))+F*(sky(reflect(-v,n),rough)*(1.-rough*.55)+s*1.4)+glow;
k=pow(clamp(k*bright,0.,1.),vec3(1./2.2));o=vec4(k,1)*c.a;}`;
export function drawMesh(r, p, l, t, src, dst) {
  const gl = r.gl, o = l.model, k = t - l.start; let g = r.meshes.get(src.mesh.key);
  if (!g) {
    r.meshes.set(src.mesh.key, g = src.mesh.parts.map(q => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      [[q.pos, 3], [q.nrm, 3], [q.uv, 2]].forEach(([a, n], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); });
      if (q.ix) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q.ix, gl.STATIC_DRAW); }
      let tex = null; if (q.pic) { tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, q.pic); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      return { q, vao, tex, n: q.ix ? q.ix.length : q.pos.length / 3 };
    }));
  }
  if (!r.ms) {
    const fb = gl.createFramebuffer(), n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const rb = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, a]) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, r.w, r.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, b); return b; });
    r.ms = { fb, rb };
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, r.ms.fb); gl.viewport(0, 0, r.w, r.h); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const u = r.use('mesh', VS, FS), paint = o.paint && [1, 3, 5].map(i => parseInt(o.color.slice(i, i + 2), 16) / 255);
  gl.uniformMatrix4fv(u.M, false, layerMatrix(p, l, t)); gl.uniformMatrix4fv(u.W, false, worldMatrix(p, l, t));
  gl.uniform1f(u.size, src.w); gl.uniform1f(u.dist, Math.max(p.w, p.h) * 1.2); gl.uniform1f(u.light, o.light / 57.3); gl.uniform1f(u.bright, o.bright);
  for (const see of [false, true]) {
    if (see) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    for (const { q, vao, tex, n } of g) {
      if (q.see !== see) continue;
      r.bind(0, tex, u.tex); gl.uniform1i(u.has, tex && !paint ? 1 : 0); gl.uniform4f(u.color, ...(paint || q.color.slice(0, 3)), q.color[3]); gl.uniform3f(u.glow, ...q.glow);
      gl.uniform1f(u.metal, Math.max(o.metal, tex ? q.metal * .5 : q.metal)); gl.uniform1f(u.rough, Math.max(.04, q.rough * (1 - o.shine)));
      gl.bindVertexArray(vao); q.ix ? gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0) : gl.drawArrays(gl.TRIANGLES, 0, n);
    }
  }
  gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb); gl.blitFramebuffer(0, 0, r.w, r.h, 0, 0, r.w, r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); r.target(dst);
  const a = Math.min(1, Math.max(0, at(l.props.opacity, k) / 100));
  if (a < 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, a); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.bindVertexArray(r.quad); r.full(); gl.disable(gl.BLEND); }
}
