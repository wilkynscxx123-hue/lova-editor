// AI features as the editor sees them.
import { mattes, loadMatte, frameReader, makeCanvas, addImage, db, RATE } from './media.js';
import { sourceTime, clamp } from './core.js';
import { Mover, toGray } from './track.js';

let worker, seq = 0;
const jobs = new Map();
function call(op, args, onProgress = () => {}) {
  if (!worker) {
    worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      const j = jobs.get(d.id);
      if (!j) return;
      if (d.progress !== undefined) return j.onProgress(d.progress);
      jobs.delete(d.id); d.error ? j.no(new Error(d.error)) : j.ok(d.result);
    };
    worker.onerror = e => { e.preventDefault(); stop(new Error('The AI could not run on this device. ' + (e.message || ''))); };
  }
  return new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no, onProgress }); worker.postMessage({ id, op, args }); });
}
// Ends any running AI job and frees the model's memory.
export function stop(why = new Error('cancelled')) {
  worker?.terminate(); worker = null;
  for (const j of jobs.values()) j.no(why);
  jobs.clear();
}
const pixels = (src, w, h) => {
  const c = makeCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height).data;
};
const fromPixels = (data, w, h) => { const c = makeCanvas(w, h); c.getContext('2d', { willReadFrequently: true } /* keeps the only copy in normal memory, where losing the graphics chip cannot blank it */).putImageData(new ImageData(data, w, h), 0, 0); return c; };

export const CUT_FPS = 10, CUT_MAX = 60;
export const PARTS = {
  fast: { Hair: 1, Face: 3, 'Body skin': 2, Clothes: 4, Accessories: 5 },
  full: { Hair: 2, Face: 11, Hat: 1, Glasses: 3, Top: 4, Dress: 7, Skirt: 5, Pants: 6, Belt: 8, Scarf: 17, Bag: 16, 'Left arm': 14, 'Right arm': 15, 'Left leg': 12, 'Right leg': 13, 'Left shoe': 9, 'Right shoe': 10, 'Other skin': 18 },
};
const partsOf = (src, mode) => { const n = mode === 'full' ? 512 : 256; return call(mode === 'full' ? 'partsFull' : 'partsFast', { rgba: pixels(src, n, n) }); };
// The stretch of source video a clip uses.
export function span(l, m) {
  if (l.type === 'image') return [0, 0];
  let a = Infinity, b = -Infinity;
  for (let i = 0, n = Math.ceil(l.dur / .05); i <= n; i++) { const s = clamp(sourceTime(l, Math.min(l.dur, i * .05)), 0, m.dur); a = Math.min(a, s); b = Math.max(b, s); }
  return [a, b];
}
// Runs fn(picture) on a still, or on CUT_FPS frames a second of the clip.
async function eachFrame(l, m, fn, progress, cancelled, max = CUT_MAX, fps = CUT_FPS) {
  const [a, b] = span(l, m);
  if (l.type === 'image') { await fn(m.canvas); return [a, b]; }
  if (b - a > max) throw new Error(`This works on up to ${max} seconds of video at a time. Split the clip first.`);
  const n = Math.floor((b - a) * fps) + 2, r = await frameReader(m, 520);
  try { for (let i = 0; i < n; i++) { if (cancelled()) return null; await fn(await r.next(a + i / fps)); progress((i + 1) / n); } } finally { await r.close(); }
  return [a, b];
}
async function keep(id, range, size, frames, fps = CUT_FPS) { const x = { id, start: range[0], end: range[1], fps, size, frames, stamp: Date.now() }; mattes.set(id, x); await db.put('mattes', x); return id; }
// An earlier result is reused when it covers the whole clip.
const ready = async (id, l, m) => { const x = await loadMatte(id), [a, b] = span(l, m); return x && x.start <= a + .1 && x.end >= b - .1; };
export async function cutSubject(l, m, progress, cancelled) {
  const id = m.id + ':subject', frames = [];
  if (await ready(id, l, m)) return id;
  const range = await eachFrame(l, m, async pic => frames.push(await call('matte', { rgba: pixels(pic, 320, 320), stretch: l.type === 'image' })), progress, cancelled);
  return range && keep(id, range, 320, frames);
}
const seen = new WeakMap(); // the parts of a still picture are worked out once
async function stillParts(m, mode) { const c = seen.get(m) || {}; seen.set(m, c); return c[mode] ||= await partsOf(m.canvas, mode); }
// Names of the body parts visible in a picture, or in one frame of a video.
export async function findParts(l, m, mode, t) {
  let r;
  if (l.type === 'image') r = await stillParts(m, mode);
  else { const f = await frameReader(m, 520); try { r = await partsOf(await f.next(t), mode); } finally { await f.close(); } }
  return Object.entries(PARTS[mode]).filter(([, k]) => { let n = 0; for (const v of r.maps[k]) if (v > 127) n++; return n > r.maps[k].length * .0012; }).map(([n]) => n);
}
// groups: lists of part names. Makes one mask per group and returns their ids.
export async function cutParts(l, m, mode, groups, progress, cancelled) {
  const ids = groups.map(g => `${m.id}:${mode}:${[...g].sort().join('+')}`), todo = [];
  for (const [i, id] of ids.entries()) if (!await ready(id, l, m)) todo.push(i);
  if (!todo.length) return ids;
  const frames = todo.map(() => []); let size = 256;
  const range = await eachFrame(l, m, async pic => {
    const r = l.type === 'image' ? await stillParts(m, mode) : await partsOf(pic, mode); size = r.size;
    todo.forEach((g, j) => { const o = new Uint8Array(size * size); for (const n of groups[g]) { const k = r.maps[PARTS[mode][n]]; for (let i = 0; i < o.length; i++) o[i] = Math.min(255, o[i] + k[i]); } frames[j].push(o); });
  }, progress, cancelled, todo.length > 2 ? 30 : CUT_MAX);
  if (!range) return null;
  for (const [j, g] of todo.entries()) await keep(ids[g], range, size, frames[j]);
  return ids;
}
// Follows the largest face: [[seconds, u1, v1, u2, v2]], two points either side of it, so size is followed too.
export async function followFace(l, m, progress, cancelled) {
  const n = Math.max(2, Math.floor(l.dur * CUT_FPS)), r = await frameReader(m, 520), out = []; let last;
  try {
    for (let i = 0; i <= n; i++) {
      if (cancelled()) return null;
      const t = Math.min(i / CUT_FPS, l.dur), { maps, size } = await partsOf(await r.next(sourceTime(l, t)), 'fast'), f = maps[PARTS.fast.Face];
      let c = 0, x = 0, y = 0; for (let j = 0; j < f.length; j++) if (f[j] > 127) { c++; x += j % size; y += Math.floor(j / size); }
      if (c > 40) { const w = Math.sqrt(c / Math.PI) / size, p = [x / c / size, y / c / size, w]; last = last ? last.map((v, k) => v + (p[k] - v) * .6) : p; }
      if (last) out.push([Math.round(t * 1000) / 1000, last[0] - last[2], last[1], last[0] + last[2], last[1]].map(v => Math.round(v * 1e5) / 1e5));
      progress(i / n);
    }
  } finally { await r.close(); }
  return out;
}
// Times where a video jumps to a different shot.
export async function sceneCuts(l, m, progress, cancelled) {
  const W = 48, H = 27, r = await frameReader(m, 96), n = Math.floor(l.dur * 10), out = [], hist = []; let old;
  try {
    for (let i = 0; i <= n; i++) {
      if (cancelled()) return null;
      const t = i / 10, d = pixels(await r.next(sourceTime(l, Math.min(t, l.dur - .001))), W, H);
      if (old) { let s = 0; for (let j = 0; j < d.length; j++) s += Math.abs(d[j] - old[j]); s /= d.length; const usual = hist.slice(-8).reduce((a, v) => a + v, 0) / Math.max(1, Math.min(8, hist.length)); if (s > 14 && s > usual * 3.5 && t - (out.at(-1) ?? 0) > .3) out.push(t); hist.push(s); }
      old = d; if (i % 5 === 4) { progress(i / n); await new Promise(r => setTimeout(r)); }
    }
  } finally { await r.close(); }
  return out.map(t => l.start + t);
}
export const UPSCALE_MAX = 1024;
export async function upscale(m, progress) {
  if (Math.max(m.w, m.h) > UPSCALE_MAX) throw new Error(`This picture is already large (${m.w}×${m.h}). Upscaling is for pictures up to ${UPSCALE_MAX} pixels.`);
  const out = await call('upscale', { rgba: pixels(m.canvas, m.w, m.h), w: m.w, h: m.h }, progress);
  return addImage(fromPixels(out, m.w * 4, m.h * 4), m.name + ' upscaled');
}
export const COLOR_SIZE = 256;
export async function colorize(m) {
  const N = COLOR_SIZE, out = await call('colorize', { rgba: pixels(m.canvas, m.w, m.h), w: m.w, h: m.h, small: pixels(m.canvas, N, N), N });
  return addImage(fromPixels(out, m.w, m.h), m.name + ' color');
}
// Colors a black and white video. The AI looks at two pictures a second; the renderer blends the colors in between.
export async function colorizeVideo(l, m, progress, cancelled) {
  const id = m.id + ':color', frames = [], N = COLOR_SIZE, s = 128;
  if (await ready(id, l, m)) return id;
  const range = await eachFrame(l, m, async pic => frames.push(await call('colorize', { rgba: pixels(pic, s, s), w: s, h: s, small: pixels(pic, N, N), N })), progress, cancelled, CUT_MAX, 2);
  return range && keep(id, range, s, frames, 2);
}
// Finds what moves in a clip, as boxes in video pixels over the time of the layer.
export async function findMovement(l, m, amount, progress, cancelled) {
  const W = 160, H = Math.max(16, Math.round(W * m.h / m.w)), fps = 12, n = Math.floor(l.dur * fps), out = [], mover = new Mover(amount), r = await frameReader(m, 320);
  try {
    for (let i = 0; i <= n; i++) {
      if (cancelled()) return null;
      const t = Math.min(i / fps, l.dur - .001), list = mover.step(toGray(pixels(await r.next(sourceTime(l, t)), W, H), W, H));
      out.push([Math.round(t * 1000) / 1000, list.map(([id, ...b]) => [id, ...b.map((v, j) => Math.round(v * (j % 2 ? m.h / H : m.w / W)))])]);
      progress((i + 1) / (n + 1));
    }
  } finally { await r.close(); }
  if (out.length > 1) out[0][1] = out[1][1]; // the first picture has nothing to compare with
  return out;
}
export const LANGUAGES = { English: 'en', Spanish: 'es', Portuguese: 'pt', French: 'fr', German: 'de', Italian: 'it', Malay: 'ms', Indonesian: 'id', Tagalog: 'tl', Chinese: 'zh', Japanese: 'ja', Korean: 'ko', Hindi: 'hi', Arabic: 'ar', Russian: 'ru', Vietnamese: 'vi', Thai: 'th', Turkish: 'tr' };
// sound: [left, right] at RATE. Returns short caption lines with times in seconds.
export async function captions([L, R], language, progress) {
  const c = new OfflineAudioContext(1, Math.max(1, Math.ceil(L.length / RATE * 16000)), 16000), b = c.createBuffer(2, L.length, RATE), s = c.createBufferSource();
  b.copyToChannel(L, 0); b.copyToChannel(R, 1); s.buffer = b; s.connect(c.destination); s.start();
  const pcm = (await c.startRendering()).getChannelData(0);
  return shorten(await call('transcribe', { pcm, language }, progress));
}
// Breaks long sentences into lines that fit on a phone, sharing the time out by length.
export function shorten(chunks, max = 28) {
  const out = [];
  for (const { text, from, to } of chunks) {
    const lines = [];
    for (const w of text.includes(' ') ? text.split(/\s+/) : text.match(/.{1,12}/gu) || []) {
      const cur = lines.at(-1);
      if (cur && (cur + ' ' + w).length <= max && text.includes(' ')) lines[lines.length - 1] = cur + ' ' + w; else lines.push(w);
    }
    const total = lines.reduce((n, s) => n + s.length, 0);
    let t = from;
    for (const s of lines) { const d = (to - from) * s.length / total; out.push({ text: s, from: t, to: t + d }); t += d; }
  }
  return out;
}

// Quiet stretches of speech: [[from, to]] in seconds. mono: samples -1..1.
export function silences(mono, rate, minimum = .45) {
  const hop = Math.round(rate / 50), v = [];
  for (let i = 0; i + hop <= mono.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j += 2) s += mono[j] * mono[j]; v.push(Math.sqrt(s / hop * 2)); }
  const loud = [...v].sort((a, b) => a - b)[Math.floor(v.length * .9)] || 0, limit = Math.max(.004, loud * .09), out = [];
  for (let i = 0, a = -1; i <= v.length; i++) {
    if (i < v.length && v[i] < limit) { if (a < 0) a = i; } else if (a >= 0) { const from = a / 50 + (a ? .08 : 0), to = i / 50 - (i < v.length ? .08 : 0); if (to - from >= minimum) out.push([from, to]); a = -1; }
  }
  return out;
}
const stamp = t => { const ms = Math.round(t * 1000), p = (v, n = 2) => String(v).padStart(n, '0'); return `${p(Math.floor(ms / 3.6e6))}:${p(Math.floor(ms / 6e4) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
export const toSrt = list => list.map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(c.to)}\n${c.text}\n`).join('\n');
export function fromSrt(s) { // also reads WebVTT
  const sec = x => x.replace(',', '.').split(':').reduce((a, v) => a * 60 + +v, 0), out = [];
  for (const block of s.replace(/\r/g, '').split(/\n\s*\n/)) {
    const m = block.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)[^\n]*\n([\s\S]+)/);
    if (m) { const text = m[3].replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim(); if (text && sec(m[2]) > sec(m[1])) out.push({ from: sec(m[1]), to: sec(m[2]), text }); }
  }
  return out;
}
