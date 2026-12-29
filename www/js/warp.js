// Bends a layer: liquify brush strokes and simulated cloth. Gives the renderer one [x, y, z, light] shift per grid point.
import { at, clamp, lerp } from './core.js';
export const GRID = 64, MAX_DABS = 1500;
const N = GRID + 1, dabs = new Map(), cloths = new Map();
export const DABS = ['push', 'grow', 'shrink', 'twist', 'undo brush'];

// Each dab is [x, y, moveX, moveY, radius, kind] in layer pixels from the middle. Later dabs build on earlier ones.
function strokes(l, w, h) {
  const pts = l.warp.pts; let c = dabs.get(l.id);
  if (!c || c.pts !== pts || c.n > pts.length || c.w !== w || c.h !== h) {
    const pos = new Float32Array(N * N * 2);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { pos[(y * N + x) * 2] = (x / GRID - .5) * w; pos[(y * N + x) * 2 + 1] = (y / GRID - .5) * h; }
    if (dabs.size > 40) dabs.clear();
    dabs.set(l.id, c = { pts, n: 0, w, h, pos, rest: pos.slice() });
  }
  for (; c.n < pts.length; c.n++) {
    const [cx, cy, mx, my, r, kind] = pts[c.n], { pos, rest } = c;
    for (let i = 0; i < pos.length; i += 2) {
      const x = pos[i] - cx, y = pos[i + 1] - cy, d = (x * x + y * y) / (r * r);
      if (d >= 1) continue;
      const f = (1 - d) ** 2;
      if (kind === 0) { pos[i] += mx * f; pos[i + 1] += my * f; }
      else if (kind === 3) { const a = .09 * f, s = Math.sin(a), k = Math.cos(a); pos[i] = cx + x * k - y * s; pos[i + 1] = cy + x * s + y * k; }
      else if (kind === 4) { pos[i] += (rest[i] - pos[i]) * f * .3; pos[i + 1] += (rest[i + 1] - pos[i + 1]) * f * .3; }
      else { const g = kind === 1 ? .06 : -.06; pos[i] += x * g * f; pos[i + 1] += y * g * f; }
    }
  }
  return c;
}

// A sheet of points joined by springs, stepped from the start of the layer and remembered, so any moment can be shown.
const M = 21, FPS = 30, LOOP = 20; // shortcut: cloth repeats back and forth after 20 s to limit memory, raise LOOP if long cloth shots matter
function cloth(l, k, w, h) {
  const o = l.cloth, key = JSON.stringify([{ ...o, from: 0 }, w, h, o.hold === 'pins' && l.pins.map(p => [p.u, p.v])]); let c = cloths.get(l.id);
  if (c?.key !== key) {
    const p = new Float32Array(M * M * 3), held = new Uint8Array(M * M);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const i = y * M + x, u = x / (M - 1), v = y / (M - 1); p[i * 3] = (u - .5) * w; p[i * 3 + 1] = (v - .5) * h;
      held[i] = o.hold === 'top' ? y === 0 : o.hold === 'corners' ? y === 0 && (x === 0 || x === M - 1) : o.hold === 'left' ? x === 0 : l.pins.some(n => Math.abs(n.u - u) < .6 / (M - 1) && Math.abs(n.v - v) < .6 / (M - 1));
    }
    const links = [], add = (a, b) => links.push([a, b, Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1])]);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = y * M + x; if (x < M - 1) add(i, i + 1); if (y < M - 1) add(i, i + M); if (x < M - 1 && y < M - 1) { add(i, i + M + 1); add(i + 1, i + M); } }
    if (cloths.size > 12) cloths.clear();
    cloths.set(l.id, c = { key, p, old: p.slice(), rest: p.slice(), held, links, frames: [p.slice()], step: 0 });
  }
  const t = Math.abs(((k + (o.from || 0) + LOOP) % (LOOP * 2)) - LOOP), want = Math.ceil(t * FPS) + 1, dt = 1 / 60, g = h * 1.6 * o.gravity * dt * dt, gust = h * 1.7 * o.wind * dt * dt;
  while (c.frames.length <= want) {
    for (let sub = 0; sub < 2; sub++) {
      const T = c.step++ * dt, { p, old } = c;
      for (let i = 0; i < M * M; i++) {
        if (c.held[i]) continue;
        const j = i * 3, x = p[j], y = p[j + 1], z = p[j + 2], a = Math.sin(T * 1.7 + x / w * 3) + .6 * Math.sin(T * 3.1 + y / h * 4 + x / w * 5);
        p[j] += (x - old[j]) * .985 + gust * (.1 + .16 * a); p[j + 1] += (y - old[j + 1]) * .985 + g; p[j + 2] += (z - old[j + 2]) * .985 + gust * a;
        old[j] = x; old[j + 1] = y; old[j + 2] = z;
      }
      for (let n = 0; n < 8; n++) for (const [a, b, len] of c.links) {
        const i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], d = Math.hypot(x, y, z) || 1e-6, s = (d - len) / d / ((c.held[a] ? 0 : 1) + (c.held[b] ? 0 : 1) || 1);
        if (!c.held[a]) { p[i] += x * s; p[i + 1] += y * s; p[i + 2] += z * s; }
        if (!c.held[b]) { p[j] -= x * s; p[j + 1] -= y * s; p[j + 2] -= z * s; }
      }
    }
    c.frames.push(c.p.slice());
  }
  const f = t * FPS, i = Math.floor(f), A = c.frames[i], B = c.frames[i + 1], out = new Float32Array(M * M * 4);
  for (let n = 0; n < M * M; n++) for (let q = 0; q < 3; q++) out[n * 4 + q] = lerp(A[n * 3 + q], B[n * 3 + q], f - i) - c.rest[n * 3 + q];
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { // light from the slope of the sheet
    const z = (X, Y) => out[(clamp(Y, 0, M - 1) * M + clamp(X, 0, M - 1)) * 4 + 2], sx = (z(x + 1, y) - z(x - 1, y)) / (w / M * 2), sy = (z(x, y + 1) - z(x, y - 1)) / (h / M * 2);
    out[(y * M + x) * 4 + 3] = clamp(1 - sx * .55 - sy * .2 * o.shade - Math.abs(sx) * .1, 1 - .7 * o.shade, 1 + .5 * o.shade);
  }
  return out;
}
export const newCloth = () => ({ hold: 'top', wind: 1, gravity: 1, shade: 1 });

export function field(l, k, w, h) {
  if (!l.warp?.pts.length && !l.cloth) return null;
  const out = new Float32Array(N * N * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 1;
  if (l.warp?.pts.length) { const { pos, rest } = strokes(l, w, h), a = at(l.warp.p.amount, k) / 100; for (let i = 0; i < N * N; i++) { out[i * 4] = (pos[i * 2] - rest[i * 2]) * a; out[i * 4 + 1] = (pos[i * 2 + 1] - rest[i * 2 + 1]) * a; } }
  if (l.cloth) {
    const c = cloth(l, Math.max(0, k), w, h);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / GRID * (M - 1), v = y / GRID * (M - 1), X = Math.min(M - 2, Math.floor(u)), Y = Math.min(M - 2, Math.floor(v)), i = (Y * M + X) * 4, o = (y * N + x) * 4;
      for (let q = 0; q < 4; q++) { const s = lerp(lerp(c[i + q], c[i + 4 + q], u - X), lerp(c[i + M * 4 + q], c[i + M * 4 + 4 + q], u - X), v - Y); if (q < 3) out[o + q] += s; else out[o + 3] = s; }
    }
  }
  return out;
}
