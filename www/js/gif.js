// Reads animated GIF files into full frames. Gives null for a GIF with a single picture.
export function readGif(buf, makeCanvas, budget = 96e6) {
  const b = new Uint8Array(buf); let p = 6;
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'GIF8') return null;
  const u16 = () => { p += 2; return b[p - 2] | b[p - 1] << 8; }, W = u16(), H = u16(), flags = b[p++]; p += 2;
  const table = n => { const t = b.subarray(p, p + n * 3); p += n * 3; return t; }, global = flags & 128 ? table(2 << (flags & 7)) : null;
  const skip = () => { while (p < b.length && b[p]) p += b[p] + 1; p++; };
  // First pass counts the pictures, so big GIFs can be made smaller instead of filling the memory.
  const start = p; let count = 0;
  while (p < b.length && b[p] !== 0x3b) { if (b[p] === 0x21) { p += 2; skip(); } else if (b[p] === 0x2c) { const f = b[p + 9]; p += 10; if (f & 128) p += 3 * (2 << (f & 7)); p++; skip(); count++; } else break; }
  if (count < 2 || !W || !H) return null;
  p = start;
  const k = Math.min(1, Math.sqrt(budget / (W * H * 4 * count))), full = makeCanvas(W, H), g = full.getContext('2d', { willReadFrequently: true }), img = g.createImageData(W, H), px = new Uint32Array(img.data.buffer), frames = [], ends = [];
  let total = 0, delay = 10, clear = -1, dispose = 0;
  while (p < b.length && b[p] !== 0x3b) {
    if (b[p] === 0x21) { if (b[p + 1] === 0xf9) { const f = b[p + 3]; delay = b[p + 4] | b[p + 5] << 8; clear = f & 1 ? b[p + 6] : -1; dispose = f >> 2 & 7; } p += 2; skip(); continue; }
    if (b[p++] !== 0x2c) break;
    const x0 = u16(), y0 = u16(), w = u16(), h = u16(), f = b[p++], colors = f & 128 ? table(2 << (f & 7)) : global, before = dispose === 3 ? px.slice() : null;
    const dots = unpack(w * h), rows = [];
    if (f & 64) for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < h; y += d) rows.push(y);
    for (let i = 0; i < w * h; i++) {
      const c = dots[i], x = x0 + i % w, r = Math.floor(i / w), y = y0 + (f & 64 ? rows[r] : r);
      if (c !== clear && x < W && y < H && colors) px[y * W + x] = 0xff000000 | colors[c * 3 + 2] << 16 | colors[c * 3 + 1] << 8 | colors[c * 3];
    }
    g.putImageData(img, 0, 0);
    const o = makeCanvas(W * k, H * k); o.getContext('2d').drawImage(full, 0, 0, o.width, o.height); frames.push(o);
    total += (delay < 2 ? 10 : delay) / 100; ends.push(total);
    if (dispose === 2) for (let y = y0; y < Math.min(H, y0 + h); y++) px.fill(0, y * W + x0, y * W + Math.min(W, x0 + w));
    else if (before) px.set(before);
    delay = 10; clear = -1; dispose = 0;
  }
  return { w: W, h: H, frames, ends, total };

  function unpack(n) {
    const min = b[p++], out = new Uint8Array(n), prefix = new Uint16Array(4096), last = new Uint8Array(4096), stack = new Uint8Array(4097), CLEAR = 1 << min, END = CLEAR + 1;
    for (let i = 0; i < CLEAR; i++) last[i] = i;
    let size = min + 1, next = END + 1, old = -1, first = 0, bits = 0, have = 0, at = 0, left = 0;
    while (at < n) {
      while (have < size) { if (!left) { left = b[p++]; if (!left || p >= b.length) return out; } bits |= b[p++] << have; have += 8; left--; }
      let code = bits & (1 << size) - 1; bits >>= size; have -= size;
      if (code === END) break;
      if (code === CLEAR) { size = min + 1; next = END + 1; old = -1; continue; }
      if (old < 0) { out[at++] = first = last[code]; old = code; continue; }
      const now = code; let s = 0;
      if (code >= next) { stack[s++] = first; code = old; }
      while (code > END) { stack[s++] = last[code]; code = prefix[code]; }
      stack[s++] = first = last[code];
      while (s && at < n) out[at++] = stack[--s];
      if (next < 4096) { prefix[next] = old; last[next++] = first; if (next === 1 << size && size < 12) size++; }
      old = now;
    }
    p += left; skip();
    return out;
  }
}
export const gifFrame = (a, t) => { const q = ((t % a.total) + a.total) % a.total, i = a.ends.findIndex(e => q < e); return i < 0 ? 0 : i; };
