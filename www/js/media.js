// Storage, media import, frame decoding, preview video playback, sound mixing and export.
import * as MB from '../vendor/mediabunny.min.mjs';
import { at, isAnim, sourceTime, compTime, duration, active, clamp, uid, TIMED, walk, everyLayer } from './core.js';
import { drawText, drawShape, drawSolid, drawBoxes } from './text.js';
import { readGif, gifFrame } from './gif.js';
import { readModel } from './mesh.js';

// ---------- IndexedDB ----------
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('lova', 2);
  r.onupgradeneeded = () => ['projects', 'media', 'mattes', 'kv'].forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; ok(r.result); }; // let a newer version upgrade
  r.onblocked = () => no(new Error('Lova Editor is open in another tab. Close it and try again.'));
  r.onerror = () => { dbp = null; no(r.error); };
});
const run = async (store, mode, fn) => {
  const tx = (await open()).transaction(store, mode), q = fn(tx.objectStore(store));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error || new Error('Storage failed')); });
};
export const db = {
  get: (s, id) => run(s, 'readonly', o => o.get(id)), all: s => run(s, 'readonly', o => o.getAll()), keys: s => run(s, 'readonly', o => o.getAllKeys()),
  put: (s, v) => run(s, 'readwrite', o => o.put(v)), del: (s, id) => run(s, 'readwrite', o => o.delete(id)),
};
// Everything stored on the device that a layer needs, including the untouched copy behind a pre-rendered layer.
export const idsOf = l => [l.media, l.cutout, l.tint, ...(l.baked ? [l.baked, ...(l.baked.comp ? everyLayer(l.baked.comp) : [])].flatMap(idsOf) : [])].filter(Boolean);
// Deletes media that no saved project uses any more.
export async function sweep(keep = []) {
  const used = new Set(keep), old = [];
  for (const s of ['media', 'mattes']) old.push([s, await db.keys(s)]); // listed before the projects, so a file added meanwhile is never deleted
  for (const p of await db.all('projects')) everyLayer(p).forEach(l => idsOf(l).forEach(id => used.add(id)));
  for (const [s, keys] of old) for (const k of keys) if (!used.has(k)) await db.del(s, k);
}

// ---------- Media ----------
export const media = new Map(); // id -> record plus runtime parts: canvas, audio, input
export const mattes = new Map(); // id -> {id, start, end, fps, size, frames, stamp}: AI masks over time
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
export { canvas as makeCanvas };
const timeout = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg)), ms))]);
const once = (el, ok, bad = 'error') => new Promise((y, n) => { el.addEventListener(ok, y, { once: true }); el.addEventListener(bad, () => n(new Error('This file could not be read.')), { once: true }); });
let audioCtx;
export const ctx = () => audioCtx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
export const RATE = 44100;

async function imageCanvas(blob, max = 2560) {
  const img = new Image(), url = URL.createObjectURL(blob);
  try {
    img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth || 1024, img.naturalHeight || 1024));
    const c = canvas((img.naturalWidth || 1024) * k, (img.naturalHeight || 1024) * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
export const toBlob = (c, type = 'image/png', q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Could not save the picture.')), type, q));
export function thumbOf(src, w, h) {
  const c = canvas(96, 96 * h / w); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .7);
}
const inputOf = m => m.input ||= new MB.Input({ source: new MB.BlobSource(m.blob), formats: MB.ALL_FORMATS });

async function decodeAudio(m) {
  let data;
  try { // copy just the sound out first, so a long video is never loaded whole
    const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
    const conv = await MB.Conversion.init({ input: inputOf(m), output, video: { discard: true }, showWarnings: false });
    if (!conv.isValid) throw 0;
    await conv.execute(); data = output.target.buffer;
  } catch { data = await m.blob.arrayBuffer(); }
  let buf;
  try { buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(data.slice(0)); }
  catch { buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await m.blob.arrayBuffer()); }
  const ch = [0, Math.min(1, buf.numberOfChannels - 1)].map(i => { // 16 bit halves the memory
    const f = buf.getChannelData(i), o = new Int16Array(f.length);
    for (let j = 0; j < f.length; j++) o[j] = clamp(f[j], -1, 1) * 32767;
    return o;
  });
  const n = Math.max(1, Math.ceil(buf.duration * 20)), step = ch[0].length / n, peaks = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let p = 0; for (let j = Math.floor(i * step); j < (i + 1) * step; j += 8) p = Math.max(p, Math.abs(ch[0][j] || 0)); peaks[i] = p >> 7; }
  return { L: ch[0], R: ch[1], rate: buf.sampleRate, dur: buf.duration, peaks };
}

export async function load(id) {
  if (media.has(id)) return media.get(id);
  const m = await db.get('media', id);
  if (!m) return null;
  if (m.kind === 'image') { m.canvas = await imageCanvas(m.blob, 4096); m.gif = await moving(m.blob); }
  else if (m.kind === 'model') m.mesh = await readModel(m.blob, b => imageCanvas(b, 2048));
  else if (m.hasAudio) m.audio = await decodeAudio(m).catch(() => null);
  media.set(id, m);
  return m;
}
const moving = async blob => await blob.slice(0, 4).text() === 'GIF8' ? readGif(await blob.arrayBuffer(), canvas) : null;
// Pictures can go blank when the device takes graphics memory back, so read them again from storage.
export const reloadPictures = () => Promise.all([...media.values()].filter(m => m.kind === 'image').map(async m => { m.canvas = await imageCanvas(m.blob, 4096); if (m.gif) m.gif = await moving(m.blob); }));
export async function loadMatte(id) { if (!mattes.has(id)) { const x = await db.get('mattes', id); if (x) mattes.set(id, x); } return mattes.get(id); }
export async function importFile(file, name = file.name || 'Clip', max) {
  const head = file.type.split('/')[0], ext = (file.name || '').split('.').pop().toLowerCase();
  const kind = /^(glb|gltf|obj)$/.test(ext) ? 'model' : ['image', 'video', 'audio'].includes(head) ? head : /^(mp3|m4a|wav|aac|flac|ogg|caf)$/.test(ext) ? 'audio' : /^(mp4|mov|m4v|webm|mkv)$/.test(ext) ? 'video' : 'image';
  const m = { id: uid(), kind, name: name.replace(/\.\w+$/, ''), blob: file, w: 0, h: 0, dur: 0, thumb: '', hasAudio: false };
  if (kind === 'image') {
    m.canvas = await imageCanvas(file, max).catch(() => { throw new Error(`"${name}" is not a picture this device can open.`); });
    m.gif = await moving(file); m.w = m.canvas.width; m.h = m.canvas.height; m.thumb = thumbOf(m.canvas, m.w, m.h);
  } else if (kind === 'model') m.mesh = await readModel(file, b => imageCanvas(b, 2048));
  else if (kind === 'video') {
    const v = makeVideo(file);
    try {
      if (v.readyState < 2) await timeout(once(v, 'loadeddata'), 20000, `"${name}" took too long to open.`);
      if (v.duration === Infinity) { v.currentTime = 1e6; await timeout(once(v, 'seeked'), 20000, 'This video has no readable length.'); }
      Object.assign(m, { w: v.videoWidth, h: v.videoHeight, dur: v.duration });
      if (!m.w || !Number.isFinite(m.dur)) throw new Error(`"${name}" is not a video this device can play.`);
      v.currentTime = Math.min(.1, m.dur / 2); await timeout(once(v, 'seeked'), 10000, 'Seeking failed.').catch(() => {});
      m.thumb = thumbOf(v, m.w, m.h);
    } finally { dropVideo(v); }
    m.audio = await decodeAudio(m).catch(() => null); // a silent video has nothing to decode
  } else {
    m.audio = await decodeAudio(m).catch(() => { throw new Error(`"${name}" has no sound this device can read.`); });
    m.dur = m.audio.dur;
  }
  m.hasAudio = !!m.audio;
  await store(m); media.set(m.id, m);
  return m;
}
export async function store(m) {
  const { id, kind, name, blob, w, h, dur, thumb, hasAudio, packed } = m;
  try { await db.put('media', { id, kind, name, blob, w, h, dur, thumb, hasAudio, packed }); }
  catch (e) { throw new Error(e?.name === 'QuotaExceededError' ? 'There is not enough free space on this device for that file.' : 'The file could not be saved on this device.'); }
}
export const addImage = async (c, name) => importFile(new File([await toBlob(c)], name + '.png', { type: 'image/png' }), name, 4096);

// ---------- Exact frames, for export, AI and tracking ----------
async function trackOf(m) {
  if (m.track === undefined) m.track = await (async () => {
    const t = await inputOf(m).getPrimaryVideoTrack();
    return t && await t.canDecode() ? t : null;
  })().catch(() => null);
  return m.track;
}
const seekTo = async (v, t) => {
  if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return;
  const done = timeout(once(v, 'seeked'), 8000, 'A video frame could not be read.');
  v.currentTime = t; await done;
};
// next(t) resolves to a canvas or video showing the frame at source time t.
export async function frameReader(m, width) {
  const track = await trackOf(m), last = Math.max(0, m.dur - .001);
  if (track) {
    const first = await track.getFirstTimestamp(), size = width && width < m.w ? { width: Math.round(width), height: Math.round(width * m.h / m.w) * (m.packed ? 2 : 1), fit: 'fill' } : {};
    const sink = new MB.CanvasSink(track, { poolSize: 3, ...size });
    let it, cur = null, ahead = null, back = [], lastT = -1;
    const open = async T => { await it?.return(); it = sink.canvases(T); cur = (await it.next()).value || cur; ahead = (await it.next()).value || null; };
    const close = async () => { await it?.return(); it = ahead = null; };
    return {
      async next(t) {
        const T = clamp(t, 0, last) + first, backwards = T < lastT - 1e-4; lastT = T;
        const held = back.findLast(f => f.timestamp <= T + 1e-4);
        if (held) return held.canvas;
        if (backwards) { // playing in reverse: decode a short run forwards, then hand it out from the end
          await close(); back = [];
          for await (const f of sink.canvases(Math.max(first, T - .3), T + .001)) { const c = canvas(f.canvas.width, f.canvas.height); c.getContext('2d').drawImage(f.canvas, 0, 0); back.push({ canvas: c, timestamp: f.timestamp }); }
          const f = back.findLast(f => f.timestamp <= T + 1e-4) || back[0];
          if (f) return f.canvas;
        }
        back = [];
        if (!it || !cur || T < cur.timestamp - 1e-4 || T > cur.timestamp + 3) await open(T);
        while (ahead && ahead.timestamp <= T + 1e-4) { cur = ahead; ahead = (await it.next()).value || null; }
        return cur?.canvas || null;
      },
      close,
    };
  }
  const v = makeVideo(m.blob);
  if (v.readyState < 2) await timeout(once(v, 'loadeddata'), 20000, 'A video could not be opened.');
  return { async next(t) { await seekTo(v, clamp(t, 0, last)); return v; }, async close() { dropVideo(v); } };
}

// ---------- Preview playback ----------
const shelf = () => document.getElementById('videos');
function makeVideo(blob) {
  const v = document.createElement('video');
  Object.assign(v, { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(blob) });
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  shelf().append(v); v.load();
  return v;
}
function dropVideo(v) { const u = v.src; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(u); }

export class Preview {
  constructor(redraw) { this.redraw = redraw; this.videos = new Map(); this.tick = 0; }
  video(l, m) {
    let e = this.videos.get(l.id);
    if (e && e.media !== m.id) { dropVideo(e.v); this.videos.delete(l.id); e = null; }
    if (!e) {
      if (this.videos.size >= 6) { // phones only decode a few videos at once
        const [id, old] = [...this.videos].sort((a, b) => a[1].used - b[1].used)[0];
        if (this.tick - old.used > 1) { dropVideo(old.v); this.videos.delete(id); }
      }
      this.videos.set(l.id, e = { v: makeVideo(m.blob), media: m.id, version: 0 });
      const fresh = () => { e.version++; this.redraw(); };
      ['loadeddata', 'seeked'].forEach(n => e.v.addEventListener(n, fresh));
      const shown = () => { if (e.v.paused) fresh(); if (this.videos.get(l.id) === e) e.v.requestVideoFrameCallback(shown); }; // "seeked" can come before the new picture is ready
      e.v.requestVideoFrameCallback?.(shown);
    }
    e.used = this.tick;
    return e;
  }
  sync(p, t, playing) {
    this.tick++;
    walk(p, t, (l, t, on, rate) => {
      if (l.type !== 'video' || l.hidden) return;
      const m = media.get(l.media);
      const soon = !on && t < l.start && l.start - t < 1.2; // line up the next clip before its cut
      if (!m || !(on || soon)) { const e = this.videos.get(l.id); if (e && !e.v.paused) e.v.pause(); return; }
      const e = this.video(l, m), v = e.v, k = on ? t - l.start : 0, src = clamp(sourceTime(l, k), 0, Math.max(0, m.dur - .02));
      const speed = at(l.props.speed, k) * rate, smooth = on && playing && speed >= .1 && speed <= 4 && src < m.dur - .05;
      if (v.readyState < 1) return;
      if (smooth) {
        const drift = v.currentTime - src;
        if (Math.abs(drift) > .3 && !v.seeking) v.currentTime = src;
        v.playbackRate = clamp(speed * (1 - clamp(drift, -.2, .2)), .0625, 8);
        if (v.paused) v.play().catch(() => {});
        e.version++;
      } else {
        if (!v.paused) v.pause();
        if (!v.seeking && Math.abs(v.currentTime - src) > 1 / 90) v.currentTime = src;
      }
    });
  }
  source(l) {
    const e = this.videos.get(l.id);
    return e && e.v.readyState >= 2 && e.v.videoWidth ? { el: e.v, version: e.version } : null;
  }
  pause() { for (const e of this.videos.values()) if (!e.v.paused) e.v.pause(); }
  clear() { for (const e of this.videos.values()) dropVideo(e.v); this.videos.clear(); }
}

function matteAt(l, t) {
  const x = l.cutout && mattes.get(l.cutout);
  if (!x?.frames.length) return null;
  const f = clamp((t - x.start) * x.fps, 0, x.frames.length - 1), i = Math.floor(f), j = Math.min(i + 1, x.frames.length - 1);
  const g = n => ({ gray: x.frames[n], size: x.size, version: x.stamp + ':' + n });
  return { a: g(i), b: g(j), mix: f - i, flip: !!l.cutFlip };
}
// Colors the AI found for a black and white video, a few pictures a second.
function tintAt(l, t) {
  const x = l.tint && mattes.get(l.tint);
  if (!x?.frames.length) return null;
  const f = clamp((t - x.start) * x.fps, 0, x.frames.length - 1), i = Math.floor(f), g = n => ({ rgba: x.frames[n], size: x.size, version: x.stamp + ':' + n });
  return { a: g(i), b: g(Math.min(i + 1, x.frames.length - 1)), mix: f - i };
}
export const modelSize = p => Math.round(Math.min(p.w, p.h) * .7);
// Builds the renderer's source callback. videoSource(layer, sourceSeconds) supplies the video picture.
export function sources(p, scale, videoSource) {
  return (l, t, q = p) => {
    const k = t - l.start;
    if (l.type === 'text') return drawText(l, k, q.w * .9, Math.min(3, scale * Math.max(1, at(l.props.scale, k) / 100)));
    if (l.type === 'shape') return drawShape(l, Math.min(3, scale * Math.max(1, at(l.props.scale, k) / 100)));
    if (l.type === 'solid' || l.type === 'adjust') return drawSolid(l, q.w, q.h);
    if (l.type === 'boxes') return drawBoxes(l, k, scale);
    const m = media.get(l.media);
    if (!m) return null;
    if (l.type === 'model') return { mesh: m.mesh, w: modelSize(q), h: modelSize(q) };
    if (m.gif) { const i = gifFrame(m.gif, sourceTime(l, k)); return { el: m.gif.frames[i], version: m.id + ':' + i, w: m.w, h: m.h }; }
    if (l.type === 'image') return { el: m.canvas, version: m.id, w: m.w, h: m.h, mip: true, matte: matteAt(l, 0) };
    const src = sourceTime(l, k), v = videoSource(l, src);
    return v && { ...v, w: m.w, h: m.h, packed: m.packed, matte: matteAt(l, src), tint: tintAt(l, src) };
  };
}

// ---------- Sound ----------
// Every layer that makes sound, at any depth. to(t) turns project time into the layer's own timeline, or null while its group is not playing.
function sounds(p, to = t => t, loud = () => 1) {
  return p.layers.flatMap(l => l.muted || l.hidden ? [] : l.comp ? sounds(l.comp, t => { const q = to(t); return q === null || q < l.start || q >= l.start + l.dur ? null : compTime(l, q); }, t => { const q = to(t); return q === null ? 0 : loud(t) * level(l, q - l.start); }) : TIMED(l) && media.get(l.media)?.audio ? [{ l, to, loud }] : []);
}
function level(l, k) {
  const i = Math.max(l.fadeIn, .004), o = Math.max(l.fadeOut, .004); // a tiny fade hides clicks at cuts
  return at(l.props.volume, k) / 100 * clamp(k / i, 0, 1) * clamp((l.dur - k) / o, 0, 1);
}
export const hasSound = p => sounds(p).length > 0;
const ROOM = Array.from({ length: 26 }, (_, i) => { const d = .013 + 1.3 * (i / 26) ** 1.6 + .009 * Math.sin(i * 12.9); return [d, Math.exp(-3.4 * d) * (i % 2 ? -.3 : .3)]; });
// Mixes [from, from + dur) of the project. Every sample depends only on its position, so pieces join without clicks.
export function mix(p, from, dur, rate = RATE) {
  const n = Math.round(dur * rate), first = Math.round(from * rate), out = [new Float32Array(n), new Float32Array(n)], B = 64;
  for (const { l, to, loud } of sounds(p)) {
    const a = media.get(l.media).audio, top = p.layers.includes(l);
    const s = top ? Math.max(0, Math.round(l.start * rate) - first) : 0, e = top ? Math.min(n, Math.round((l.start + l.dur) * rate) - first) : n;
    const fx = l.afx || {}, ch = [a.L, a.R], last = a.L.length - 1;
    const tap = (c, q) => { const x = Math.floor(q); return x < 0 || x >= last ? 0 : c[x] + (c[x + 1] - c[x]) * (q - x); };
    let pitch = 1; const GRAIN = a.rate * .08; // two overlapping short pieces, read faster or slower, change the pitch and keep the timing
    const g = (c, q) => { if (Math.abs(pitch - 1) < .004) return tap(c, q); const u = ((q / GRAIN) % 1 + 1) % 1, w = 1 - Math.abs(2 * u - 1); return tap(c, q + (pitch - 1) * (u - .5) * GRAIN) * w + tap(c, q + (pitch - 1) * ((u + .5) % 1 - .5) * GRAIN) * (1 - w); };
    const box = (c, x, r) => { let v = 0; for (let j = -r; j <= r; j += 2) v += g(c, x + j); return v / (r + 1); };
    // Audio effects read around the source position instead of keeping history, so pieces still join cleanly.
    const read = (c, x, side) => {
      if (fx.crush) { const z = 1 + fx.crush * 18; x = Math.floor(x / z) * z; }
      if (fx.wide && side) x -= fx.wide * .018 * a.rate;
      let v = g(c, x);
      if (fx.muffle) v += (box(c, x, 24) - v) * fx.muffle;
      if (fx.phone) v += ((box(c, x, 4) - box(c, x, 60)) * 2.2 - v) * fx.phone;
      if (fx.bass) v += box(c, x, 90) * fx.bass * 2.5;
      if (fx.echo) for (let n = 1, g = fx.echo * .6; n < 5; n++, g *= fx.echo * .6) v += tap(c, x - n * .22 * a.rate) * g;
      if (fx.reverb) { let w = 0; for (const [d, k] of ROOM) w += tap(c, x - (d + side * .004) * a.rate) * k; v += w * fx.reverb * 1.6; }
      if (fx.robot) v += (v * 1.7 * Math.sin(x / a.rate * 6.2832 * 62) - v) * fx.robot;
      if (fx.tremolo) v *= 1 - fx.tremolo * (.5 + .5 * Math.sin(x / a.rate * 6.2832 * 6));
      return v;
    };
    const plain = !Object.values(fx).some(Boolean);
    for (let i = s; i < e; i += B) {
      const T0 = (first + i) / rate, q0 = to(T0), q1 = to(T0 + B / rate); if (q0 === null || q1 === null) continue;
      const k0 = q0 - l.start, k1 = q1 - l.start, p0 = sourceTime(l, k0) * a.rate, p1 = sourceTime(l, k1) * a.rate, g0 = level(l, k0) * loud(T0), g1 = level(l, k1) * loud(T0 + B / rate);
      pitch = 2 ** ((fx.pitch || 0) / 12) / (fx.keep ? clamp(Math.abs(p1 - p0) / B * rate / a.rate, .2, 5) : 1);
      if (Math.abs(p1 - p0) < B * .02 || !(g0 || g1)) continue; // a frozen frame is silent
      const end = Math.min(e, i + B);
      for (let j = i; j < end; j++) {
        const f = (j - i) / B, q = p0 + (p1 - p0) * f, x = Math.floor(q), y = q - x;
        if (x < 0 || x >= last) continue;
        const g = (g0 + (g1 - g0) * f) / 32768;
        if (plain) { out[0][j] += (a.L[x] + (a.L[x + 1] - a.L[x]) * y) * g; out[1][j] += (a.R[x] + (a.R[x + 1] - a.R[x]) * y) * g; }
        else { out[0][j] += read(ch[0], q, 0) * g; out[1][j] += read(ch[1], q, 1) * g; }
      }
    }
  }
  for (const c of out) for (let i = 0; i < n; i++) { const v = Math.abs(c[i]); if (v > .8) c[i] = Math.sign(c[i]) * (.8 + .2 * Math.tanh((v - .8) / .2)); } // soft limit
  return out;
}
const toBuffer = (c, [L, R]) => { const b = c.createBuffer(2, Math.max(1, L.length), RATE); b.copyToChannel(L, 0); b.copyToChannel(R, 1); return b; };

export class Player {
  start(p, t) {
    this.stop();
    const c = ctx(); c.resume?.().catch(() => {});
    this.p = p; this.t0 = this.last = t; this.end = duration(p); this.on = true; this.next = t; this.nodes = new Set();
    this.audio = c.state === 'running' && hasSound(p);
    this.base = this.audio ? c.currentTime + .08 : performance.now() / 1000;
    this.seen = this.audio ? ctx().currentTime : 0; this.since = performance.now();
    this.pump();
  }
  now() {
    if (this.audio) { // iOS sometimes says the sound is running while its clock stands still; carry on without sound instead of freezing
      const c = ctx().currentTime, real = performance.now();
      if (c !== this.seen) { this.seen = c; this.since = real; }
      else if (real - this.since > 500) { this.t0 = this.last ?? this.t0; this.audio = false; this.base = real / 1000; this.nodes?.forEach(s => { try { s.stop(); } catch {} }); }
    }
    if (this.audio && ctx().state !== 'running') { const t = this.last; this.audio = false; this.t0 = t; this.base = performance.now() / 1000; } // a call interrupted the sound
    const c = this.audio ? ctx().currentTime : performance.now() / 1000;
    return this.last = Math.max(this.t0, this.t0 + c - this.base);
  }
  pump() { // mixes a little ahead instead of the whole project at once
    if (!this.on || !this.audio) return;
    const c = ctx();
    while (this.next < this.end && this.next - this.now() < 2.5) {
      const d = Math.min(1, this.end - this.next), s = c.createBufferSource(), when = this.base + this.next - this.t0;
      s.buffer = toBuffer(c, mix(this.p, this.next, d)); s.connect(c.destination);
      const late = c.currentTime - when;
      late > 0 ? s.start(0, late) : s.start(when);
      this.nodes.add(s); s.onended = () => this.nodes?.delete(s); this.next += d;
    }
    this.timer = setTimeout(() => this.pump(), 300);
  }
  stop() { this.on = false; clearTimeout(this.timer); this.nodes?.forEach(s => { try { s.stop(); } catch {} }); this.nodes = null; }
}

// ---------- Export ----------
// packed adds a second half to the picture that holds the transparency. Only Lova reads such files.
export async function exportVideo(p, { height, fps, quality, dur, packed }, renderer, onProgress, cancelled) {
  const total = dur || duration(p);
  if (!total) throw new Error('Add something to the timeline first.');
  const k = height / Math.min(p.w, p.h), w = Math.round(p.w * k / 2) * 2, h = Math.round(p.h * k / 2) * 2;
  const H = packed ? h * 2 : h, bitrate = Math.round(w * H * fps * quality);
  let codec = null;
  for (const c of ['avc', 'hevc']) if (await MB.canEncodeVideo(c, { width: w, height: H, bitrate, frameRate: fps })) { codec = c; break; }
  if (!codec) throw new Error(`This device cannot encode ${w}×${h} video. Try a smaller size.`);
  const sound = hasSound(p), aac = sound && await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 192000 });
  const ext = sound && !aac ? 'mov' : 'mp4'; // older iOS cannot encode AAC; a MOV with plain PCM sound plays everywhere on it
  const output = new MB.Output({ format: ext === 'mov' ? new MB.MovOutputFormat({ fastStart: 'in-memory' }) : new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() });
  const vs = new MB.CanvasSource(renderer.canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(vs, { frameRate: fps });
  const as = sound && new MB.AudioBufferSource(aac ? { codec: 'aac', bitrate: 192000 } : { codec: 'pcm-s16' });
  if (as) output.addAudioTrack(as);
  const readers = new Map(), frames = Math.max(1, Math.round(total * fps)), offline = new OfflineAudioContext(2, 1, RATE);
  let heard = 0, done = false;
  try {
    renderer.resize(w, h, packed); await output.start();
    for (let i = 0; i < frames; i++) {
      if (cancelled()) return null;
      const t = i / fps, pics = new Map(), seen = [];
      walk(p, t, (l, at, on) => { if (l.type === 'video') seen.push([l, at, on]); });
      for (const [l, t, on] of seen) {
        if (!on) { if (readers.has(l.id) && t > l.start) { await readers.get(l.id).close(); readers.delete(l.id); } continue; }
        const m = media.get(l.media);
        if (!m) continue;
        if (!readers.has(l.id)) readers.set(l.id, await frameReader(m, Math.max(w, h) * 1.5 * m.w / Math.max(m.w, m.h)));
        const el = await readers.get(l.id).next(sourceTime(l, t - l.start));
        if (el) pics.set(l.id, { el, version: 'x' + i });
      }
      if (!renderer.render(p, t, sources(p, k, l => pics.get(l.id)))) throw new Error('The device needed its graphics memory for something else, so the export stopped. Close other apps and try again, or pick a smaller size.');
      if (as && heard <= t + 1 && heard < total) { const d = Math.min(1, total - heard); await as.add(toBuffer(offline, mix(p, heard, d))); heard += d; }
      await vs.add(t, 1 / fps);
      onProgress((i + 1) / frames);
      if (i % 4 === 3) await new Promise(r => setTimeout(r));
    }
    while (as && heard < total) { const d = Math.min(1, total - heard); await as.add(toBuffer(offline, mix(p, heard, d))); heard += d; }
    await output.finalize(); done = true;
    return new File([output.target.buffer], `${p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Lova video'}.${ext}`, { type: ext === 'mov' ? 'video/quicktime' : 'video/mp4' });
  } finally {
    if (!done) await output.cancel().catch(() => {});
    for (const r of readers.values()) await r.close().catch(() => {});
  }
}

// Saves through the iPhone share sheet inside the app, or as a normal download in a browser.
export async function saveFile(file) {
  const native = window.webkit?.messageHandlers?.lova;
  if (!native) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return;
  }
  const CHUNK = 3 << 20;
  await native.postMessage({ op: 'begin', name: file.name });
  for (let i = 0; i < file.size; i += CHUNK) {
    const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file.slice(i, i + CHUNK)); });
    await native.postMessage({ op: 'chunk', data: url.slice(url.indexOf(',') + 1) });
  }
  await native.postMessage({ op: 'share' });
}
