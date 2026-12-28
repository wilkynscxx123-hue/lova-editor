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
