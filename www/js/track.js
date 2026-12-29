// Point tracking and beat detection. Plain math on arrays, so node can test it.
export function toGray(rgba, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114;
  return { g, w, h };
}
const H = 10, N = (2 * H + 1) ** 2;
function sample(f, cx, cy, out = new Float32Array(N)) {
  let k = 0, sum = 0;
  for (let y = -H; y <= H; y++) for (let x = -H; x <= H; x++) {
    const v = f.g[Math.min(f.h - 1, Math.max(0, cy + y)) * f.w + Math.min(f.w - 1, Math.max(0, cx + x))]; out[k++] = v; sum += v;
  }
  let e = 0; const m = sum / N;
  for (let i = 0; i < N; i++) { out[i] -= m; e += out[i] * out[i]; }
  e = Math.sqrt(e) || 1e-6;
  for (let i = 0; i < N; i++) out[i] /= e;
  return out;
}
export class PointTracker {
  constructor(frame, x, y) { this.x = x; this.y = y; this.vx = this.vy = 0; this.patch = sample(frame, Math.round(x), Math.round(y)); this.ox = x - Math.round(x); this.oy = y - Math.round(y); }
  // Finds the point in the next frame. Returns its match score, 1 = identical.
  step(frame, reach = 18) {
    const cx = Math.round(this.x - this.ox + this.vx), cy = Math.round(this.y - this.oy + this.vy), tmp = new Float32Array(N), W = 2 * reach + 1, sc = new Float32Array(W * W);
    let best = -2, bx = 0, by = 0;
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      sample(frame, cx + x, cy + y, tmp);
      let s = 0; for (let i = 0; i < N; i++) s += tmp[i] * this.patch[i];
      sc[(y + reach) * W + x + reach] = s;
      if (s > best) { best = s; bx = x; by = y; }
    }
    if (best < .5) return best;
    const at = (x, y) => Math.abs(x) > reach || Math.abs(y) > reach ? best - 1e-3 : sc[(y + reach) * W + x + reach];
    const peak = (l, r) => { const d = l + r - 2 * best; return d < -1e-9 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0; };
    const nx = cx + bx + peak(at(bx - 1, by), at(bx + 1, by)) + this.ox, ny = cy + by + peak(at(bx, by - 1), at(bx, by + 1)) + this.oy;
    this.vx = nx - this.x; this.vy = ny - this.y; this.x = nx; this.y = ny;
    if (best < .85) { this.patch = sample(frame, cx + bx, cy + by); this.ox = nx - cx - bx; this.oy = ny - cy - by; } // the target changed its look
    return best;
  }
}
// Boxes around whatever changed since the frame before. Each box keeps its number while it can be followed.
export class Mover {
  constructor(amount = .5) { this.limit = 26 - amount * 21; this.boxes = []; this.count = 0; }
  step(f) {
    const C = 5, X = Math.floor(f.w / C), Y = Math.floor(f.h / C), on = new Uint8Array(X * Y), old = this.last; this.last = f;
    if (!old) return [];
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) { let s = 0; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const q = (y * C + j) * f.w + x * C + i; s += Math.abs(f.g[q] - old.g[q]); } on[y * X + x] = s / (C * C) > this.limit ? 1 : 0; }
    const found = [];
    for (let s = 0; s < on.length; s++) {
      if (on[s] !== 1) continue;
      const todo = [s]; let a = X, b = Y, c = 0, d = 0, n = 0; on[s] = 2;
      while (todo.length) { const q = todo.pop(), x = q % X, y = Math.floor(q / X); n++; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < X && v < Y && on[v * X + u] === 1) { on[v * X + u] = 2; todo.push(v * X + u); } } }
      if (n > 1) found.push({ n, b: [a * C, b * C, (c - a) * C, (d - b) * C] });
    }
    const free = [...this.boxes], next = found.sort((p, q) => q.n - p.n).slice(0, 12).map(({ b }) => {
      const mid = o => [o[1] + o[3] / 2, o[2] + o[4] / 2], me = mid([0, ...b]), near = free.map((o, i) => [Math.hypot(mid(o)[0] - me[0], mid(o)[1] - me[1]), i]).sort((p, q) => p[0] - q[0])[0];
      if (near && near[0] < f.w * .16) { const [o] = free.splice(near[1], 1); return [o[0], ...b.map((v, i) => o[i + 1] * .4 + v * .6)]; }
      return [++this.count, ...b];
    });
    return this.boxes = next;
  }
}
// pcm: Int16 or float mono. Returns beat times in seconds.
export function beats(pcm, rate, gap = .24) {
  const hop = Math.round(rate / 100), n = Math.floor(pcm.length / hop), e = new Float32Array(n);
  let low = 0, max = 0;
  const k = 1 - Math.exp(-2 * Math.PI * 160 / rate);
  for (let i = 0; i < n; i++) {
    let a = 0, b = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) { const v = pcm[j]; low += (v - low) * k; a += low * low; b += v * v; }
    e[i] = Math.sqrt(a / hop) * 2 + Math.sqrt(b / hop); max = Math.max(max, e[i]);
  }
  if (!max) return [];
  const flux = e.map((v, i) => Math.max(0, v - Math.max(e[i - 1] ?? 0, e[i - 2] ?? 0)) / max), out = [];
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 50); j < Math.min(n, i + 50); j++) { s += flux[j]; c++; }
    if (flux[i] < .06 || flux[i] < s / c * 2.2) continue;
    let top = true;
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) if (flux[j] > flux[i]) top = false;
    if (top && (!out.length || i / 100 - out.at(-1) >= gap)) out.push(i / 100);
  }
  return out;
}
