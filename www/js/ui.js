// The editor shell: state, undo, autosave, preview stage, timeline, playback and the home screen.
import * as C from './core.js';
import { Renderer } from './gl.js';
import { Preview, Player, sources, media, mattes, load, loadMatte, reloadPictures, importFile, idsOf, modelSize, db, sweep, thumbOf, ctx } from './media.js';
import { DABS, MAX_DABS } from './warp.js';
import { newModel } from './mesh.js';
import { tr } from './lang.js';
import { prefs, loadPrefs, applyLook } from './prefs.js';
import { readBackup } from './backup.js';
import { drawText, newText, newShape } from './text.js';
import { stop as stopAI } from './ai.js';
import { buildPanel, tools } from './panels.js';
import { EFFECTS } from './effects.js';

// S.root is the whole project. S.p is what is open: the project, or a group inside it, found through S.path.
export const S = { p: null, root: null, path: [], rows: 0, auto: 1, t: 0, sel: null, panel: null, zoom: 70, mode: null, playing: false, busy: false, hist: [], hi: 0, snap: true };
export const $ = id => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') typeof v === 'string' ? e.style.cssText = v : Object.assign(e.style, v);
    else if (k in e && !k.startsWith('aria')) e[k] = k === 'title' || k === 'placeholder' ? tr(v) : v; else e.setAttribute(k, v === true ? '' : k === 'aria-label' ? tr(v) : v);
  }
  e.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false).map(x => typeof x === 'string' ? tr(x) : x));
  return e;
}
const ICONS = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4 4L19 7', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14',
  prev: 'M12 7l5 5-5 5-5-5zM4 5v14', next: 'M12 7l5 5-5 5-5-5zM20 5v14', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', dots: 'M6 12h.01M12 12h.01M18 12h.01', media: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01', sound: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z',
  text: 'M5 7V5h14v2M12 5v14M9 19h6', shape: 'M4 13h8v7H4zM16 4l4.5 8h-9z', solid: 'M5 5h14v14H5z', adjust: 'M12 4a8 8 0 100 16zM12 4a8 8 0 010 16', camera: 'M4 8h10v9H4zM14 11l6-3v9l-6-3', caption: 'M4 6h16v12H4zM7 14h5M14 14h3M7 11h2M11 11h6', spark: 'M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8zM18 16v4M16 18h4', chat: 'M5 5h14v10H11l-4 4v-4H5z', beat: 'M4 12h3l2-6 4 12 2.5-8 1.5 2h3', marker: 'M7 4h10v15l-5-4-5 4z',
  move: 'M12 4v16M4 12h16M12 4l-2.5 2.5M12 4l2.5 2.5M12 20l-2.5-2.5M12 20l2.5-2.5M4 12l2.5-2.5M4 12l2.5 2.5M20 12l-2.5-2.5M20 12l-2.5 2.5', speed: 'M5 17a8 8 0 1114 0M12 14l4-5', fx: 'M5 19L16 8M14 4v3M20 10h-3M18.5 5.5L17 7M9 5v2M8 6h2', preset: 'M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z', mask: 'M4 5h16v14H4zM12 15a3 3 0 100-6 3 3 0 000 6z', puppet: 'M12 12v8M12 12a4 4 0 100-8 4 4 0 000 8z', track: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 12h.01', volume: 'M5 10v4h3l4 4V6l-4 4zM16 9a4 4 0 010 6', blend: 'M9.5 15a5 5 0 100-10 5 5 0 000 10zM14.5 19a5 5 0 100-10 5 5 0 000 10z',
  split: 'M12 3v18M4 8h4v8H4M20 8h-4v8h4', copy: 'M8 8h11v11H8zM5 16V5h11', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 14a2 2 0 100-4 2 2 0 000 4z', edit: 'M4 20l1-4L16 5l3 3L8 19z', person: 'M12 11a4 4 0 100-8 4 4 0 000 8zM5 21c0-5 3-8 7-8s7 3 7 8', link: 'M9 15l6-6M8 11l-3 3a3.5 3.5 0 005 5l3-3M16 13l3-3a3.5 3.5 0 00-5-5l-3 3', paste: 'M8 5H5v15h14V5h-3M9 3h6v4H9z', stretch: 'M4 6v12M20 6v12M8 12h8M8 12l2.5-2.5M8 12l2.5 2.5M16 12l-2.5-2.5M16 12l-2.5 2.5', look: 'M12 5a7 7 0 100 14c2 0 1-2 2-3s5 0 5-4a7 7 0 00-7-7zM8 11h.01M12 8.5h.01M15.5 11h.01',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', rows: 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M7 16v4', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4', bend: 'M4 18c5 0 3-12 8-12s3 12 8 12', curve: 'M4 19C12 19 12 5 20 5', replace: 'M4 9h13l-3-3M20 15H7l3 3', export: 'M12 15V4M8 8l4-4 4 4M5 14v6h14v-6', gear: 'M5 8h9M18 8h1M5 16h1M10 16h9M16 10a2 2 0 100-4 2 2 0 000 4zM8 18a2 2 0 100-4 2 2 0 000 4z',
};
export const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
export const iconButton = (n, label, onclick, props = {}) => h('button.i', { 'aria-label': label, title: label, onclick, ...props }, icon(n));

let toastTimer;
export function toast(text) { text = tr(text); $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600 + text.length * 30); }
export const fail = e => { if (e?.message === 'cancelled') return; console.error(e); toast(e?.message || 'Something went wrong.'); };
// Wraps a button action so an error is shown instead of lost.
export const safe = fn => async (...a) => { try { return await fn(...a); } catch (e) { fail(e); } };

let settle = null; // answers the dialog that is open
export function dialog(build) {
  const d = $('dialog');
  if (d.open) d.close();
  settle?.();
  return new Promise(ok => {
    let value = null;
    const done = v => { value = v; d.close(); };
    d.replaceChildren(...build(done)); settle = () => { settle = null; ok(value); };
    d.onclose = () => { if (!d.open) settle?.(); }; // the signal arrives late, when the next dialog may already be open
    d.oncancel = null; d.showModal();
  });
}
export const ask = (title, text, yes = 'OK') => dialog(done => [h('h2', {}, title), h('p', {}, text), h('div.bar', {}, h('button', { onclick: () => done(false) }, 'Cancel'), h('button.hot', { onclick: () => done(true) }, yes))]);
export const promptText = (title, value) => dialog(done => {
  const i = h('input', { type: 'text', value, maxLength: 80, 'aria-label': title });
  return [h('h2', {}, title), h('form', { onsubmit: e => { e.preventDefault(); done(i.value.trim()); } }, i, h('div.bar', { style: 'margin-top:16px' }, h('button', { type: 'button', onclick: () => done(null) }, 'Cancel'), h('button.hot', {}, 'Save')))];
});
// Shows progress for a long job. fn(progress, isCancelled); resolves to null if the person cancels.
export async function task(title, note, fn) {
  let off = false, awake;
  const d = $('dialog'), bar = h('progress', { max: 1, 'aria-label': title }), pct = h('p', {}, note);
  pause(); if (d.open) d.close();
  settle?.();
  d.replaceChildren(h('h2', {}, title), pct, bar, h('div.bar', {}, h('button', { onclick: () => { off = true; stopAI(); d.close(); } }, 'Cancel')));
  d.oncancel = e => e.preventDefault(); d.showModal();
  const native = on => window.webkit?.messageHandlers?.lova?.postMessage({ op: 'awake', on }); // older iPhones have no wakeLock in apps
  native(true); try { awake = await navigator.wakeLock?.request('screen'); } catch {}
  try { const r = await fn(v => { bar.value = v; pct.textContent = `${note} ${Math.round(v * 100)}%`; }, () => off); return off ? null : r; }
  catch (e) { if (off || e?.message === 'cancelled') return null; throw e; }
  finally { d.oncancel = null; if (d.open) d.close(); awake?.release().catch(() => {}); native(false); }
}

// ---------- State ----------
export const sel = () => S.p?.layers.find(l => l.id === S.sel) || null;
export const local = l => C.clamp(S.t - l.start, 0, l.dur);
export const setProp = (l, n, v) => C.setAt(l.props, n, local(l), v);
export const getProp = (l, n) => C.at(l.props[n], local(l));
export function sizeOf(l) {
  const m = media.get(l.media);
  if (l.type === 'model') return [modelSize(S.p), modelSize(S.p)];
  if (m && l.type !== 'audio') return [m.w, m.h];
  if (l.type === 'shape') return [l.shape.w, l.shape.h];
  if (l.type === 'text') { const d = drawText(l, local(l), S.p.w * .9, 1); return [d.w, d.h]; }
  if (l.type === 'null') return [S.p.w * .16, S.p.w * .16];
  if (l.type === 'boxes') return [l.boxes.w, l.boxes.h];
  if (l.comp) return [l.comp.w, l.comp.h];
  return [S.p.w, S.p.h];
}
let saveTimer;
export function commit() {
  const s = JSON.stringify(S.root);
  if (s !== S.hist[S.hi]) { S.hist.splice(S.hi + 1); S.hist.push(s); if (S.hist.length > 80) S.hist.shift(); S.hi = S.hist.length - 1; clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); }
  refreshAll();
}
export async function save() {
  clearTimeout(saveTimer); saveTimer = 0;
  if (!S.p) return;
  const p = S.root; p.updated = Date.now();
  if (drawn === p.id && p.layers.length) try { p.thumb = thumbOf(renderer.canvas, p.w, p.h); } catch {}
  await db.put('projects', p).catch(() => toast('Could not save. This device may be out of space.'));
}
export function travel(by) {
  const i = S.hi + by;
  if (i < 0 || i >= S.hist.length) return;
  pause(); S.hi = i; S.root = JSON.parse(S.hist[i]); enter(); S.mode = null;
  if (!sel()) S.sel = null;
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); layoutStage(); refreshAll();
}
// Follows S.path from the project down to the open group. An undo can remove a group that is open.
function enter() {
  S.p = S.root;
  for (const [i, step] of S.path.entries()) { const l = S.p.layers.find(l => l.id === step.id); if (!l?.comp) { S.path.length = i; break; } S.p = l.comp; }
}
export function openGroup(l) {
  if (S.playing) pause();
  S.path.push({ id: l.id, t: S.t, whole: l.srcIn === 0 && l.props.speed === 1 && Math.abs(l.dur - C.duration(l.comp)) < .02 });
  S.t = C.clamp(C.compTime(l, S.t), 0, C.duration(l.comp)); Object.assign(S, { p: l.comp, sel: null, panel: null, mode: null }); layoutStage(); refreshAll();
}
export function closeGroup() {
  if (S.playing) pause();
  const step = S.path.pop(), inner = S.p; enter();
  const l = S.p.layers.find(l => l.comp === inner);
  if (l) { l.name = inner.name; if (step.whole) l.dur = Math.max(.1, C.duration(inner)); }
  Object.assign(S, { t: step.t, sel: l?.id || null, panel: null, mode: null }); layoutStage(); commit();
}
export function refreshAll() { renderTop(); renderTimeline(); renderTools(); renderPanel(); draw(); }
export function select(id, keep) { if (S.sel === id) return; S.sel = id; S.mode = null; if (!keep || !id) S.panel = null; refreshAll(); }
export function openPanel(name, arg) { S.panel = name && { name, arg }; S.mode = null; renderTools(); renderPanel(); renderTimeline(); layoutStage(); draw(); }

export function addLayer(l, open, above) {
  S.p.layers.splice(Math.max(0, S.p.layers.indexOf(above)), 0, l); S.sel = l.id; S.panel = open ? { name: open } : null; S.mode = null;
  if (S.t < l.start || S.t >= l.start + l.dur) S.t = l.start;
  commit(); layoutStage();
  return l;
}
export const newMediaLayer = (m, start) => {
  const l = C.newLayer(m.kind, m.name, start, m.gif ? Math.max(.1, m.gif.total) : m.kind === 'image' || m.kind === 'model' ? 4 : Math.max(.1, m.dur), { media: m.id, ...(m.kind === 'model' ? { model: newModel() } : {}) });
  if (m.kind === 'model') l.props.ry = { k: [{ t: 0, v: -35, e: C.EASES.Smooth }, { t: 4, v: 35, e: C.EASES.Smooth }] };
  else if (m.kind !== 'audio') l.props.scale = Math.round(Math.min(S.p.w / m.w, S.p.h / m.h) * 1000) / 10;
  return l;
};
export const pick = (accept, multiple) => new Promise(ok => {
  document.getElementById('pick')?.remove();
  const i = h('input', { id: 'pick', type: 'file', accept, multiple, hidden: true, onchange: () => { ok([...i.files]); i.remove(); }, oncancel: () => ok([]) });
  document.body.append(i); i.click();
});
export async function addFiles(files) {
  let at = S.t, bad = [];
  if (!files.length) return;
  await task('Adding media', 'Reading your files.', async (progress, off) => {
    for (const [i, f] of files.entries()) {
      if (off()) break;
      try { const m = await importFile(f), l = newMediaLayer(m, at); S.p.layers.unshift(l); S.sel = l.id; if (m.kind !== 'audio') at += l.dur; }
      catch (e) { bad.push(e.message); }
      progress((i + 1) / files.length);
    }
  });
  S.panel = null; commit();
  if (bad.length) toast(bad[0]);
}
export const addText = (text, open = 'text') => addLayer(C.newLayer('text', (text || 'Text').slice(0, 24), S.t, 3, { text: newText(text) }), open);
export const addShape = kind => addLayer(C.newLayer('shape', kind, S.t, 4, { shape: newShape(kind) }), 'shape');
export function splitAt(l, t) { if (l.locked) return null; const b = C.split(S.p, l, t); if (b) S.sel = b.id; return b; }
export function remove(l) { if (l.locked) return toast('This layer is locked. Unlock it first.'); S.p.layers = S.p.layers.filter(x => x !== l); S.p.layers.forEach(x => { if (x.parent === l.id) delete x.parent; }); S.sel = null; S.panel = null; S.mode = null; commit(); layoutStage(); }
export function duplicate(l) { const b = C.renew(C.clone(l)); delete b.group; delete b.locked; S.p.layers.splice(S.p.layers.indexOf(l), 0, b); S.sel = b.id; commit(); return b; }

// ---------- Playback and drawing ----------
let lastTick = 0, late = 0;
let renderer, preview, player = new Player(), raf = 0, shown = -1;
export const refreshers = [];
export const getRenderer = () => renderer;
export const dropPreview = () => preview.clear();
export const draw = () => { raf ||= requestAnimationFrame(frame); };
const lastFrame = () => Math.max(0, C.duration(S.p) - .5 / S.p.fps);
function frame() {
  raf = 0;
  if (!S.p || S.busy) return;
  if (S.playing) {
    const now = performance.now(), gap = now - lastTick; lastTick = now; // Auto quality: draw smaller while frames keep coming late
    if (!prefs.quality && gap < 500) { late = gap > 30 ? late + 1 : Math.max(0, late - .5); if (late > 12 && S.auto > .3) { S.auto *= .6; late = 0; layoutStage(); } }
    S.t = player.now();
    const end = C.duration(S.p);
    if (S.t >= end) { S.t = end; pause(); }
  }
  const t = Math.min(S.t, lastFrame());
  try {
    preview.sync(S.p, t, S.playing);
    renderer.render(S.p, t, sources(S.p, renderer.canvas.width / S.p.w, l => preview.source(l))) && (drawn = S.p.id);
  } catch (e) { pause(); fail(e); }
  drawOverlay();
  if (shown !== S.t) { shown = S.t; showTime(); refreshers.forEach(f => f()); }
  if (S.playing) draw();
}
export function play() {
  const end = C.duration(S.p);
  if (!end || S.busy) return;
  if (S.t >= end - .02) S.t = 0;
  S.playing = true; S.mode = null; player.start(S.p, S.t); renderTransport(); draw();
}
export function pause() { if (!S.playing) return; S.playing = false; player.stop(); preview?.pause(); S.t = Math.round(S.t * S.p.fps) / S.p.fps; renderTransport(); draw(); }
export function seek(t) { if (S.playing) { S.playing = false; player.stop(); preview.pause(); renderTransport(); } S.t = Math.max(0, t); draw(); }
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function showTime() {
  const b = $('now'); if (b) b.textContent = clock(S.t);
  const total = $('total'); if (total) total.textContent = ' / ' + clock(C.duration(S.p));
  const s = $('scroll'), x = S.t * S.zoom;
  if (Math.abs(s.scrollLeft - x) > .6 && !touching) { ignore = performance.now() + 120; s.scrollLeft = x; }
}

// ---------- Stage ----------
let box = { x: 0, y: 0, k: 1 };
let drawn = null; // the project whose picture is on the stage now
export function layoutStage() {
  drawn = null;
  if (!S.p || S.busy) return;
  const st = $('stage'), W = st.clientWidth, H = st.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
  if (!W || !H) return;
  const k = Math.min(W / S.p.w, (H - 8) / S.p.h), w = S.p.w * k, ht = S.p.h * k;
  box = { x: (W - w) / 2, y: (H - ht) / 2, k };
  const r = Math.min(dpr, 1280 / Math.max(w, ht)) * (prefs.quality || S.auto);
  renderer.resize(Math.max(2, Math.round(w * r)), Math.max(2, Math.round(ht * r)));
  Object.assign($('view').style, { width: w + 'px', height: ht + 'px' });
  const o = $('over'); o.width = W * dpr; o.height = H * dpr; o.dpr = dpr;
  draw();
}
const toStage = ([X, Y]) => [box.x + X * box.k, box.y + Y * box.k];
const toFrame = e => { const r = $('over').getBoundingClientRect(); return [(e.clientX - r.left - box.x) / box.k, (e.clientY - r.top - box.y) / box.k]; };
export const HINTS = { puppet: 'Tap to add a pin, drag a pin to bend the layer', path: 'Tap around the area, then press Done', mask: 'Drag to move the mask', warp: 'Rub with one finger to bend the picture', track: 'Tap the detail to follow (tap a second one for rotation and scale)' };
function drawOverlay() {
  const o = $('over'), g = o.getContext('2d'), l = sel();
  g.setTransform(o.dpr || 1, 0, 0, o.dpr || 1, 0, 0); g.clearRect(0, 0, o.width, o.height);
  $('hint').textContent = S.playing ? '' : HINTS[S.mode?.type] || '';
  if (!l || S.playing || l.type !== 'adjust' && !C.MOVABLE(l) || !C.active(l, Math.min(S.t, lastFrame()))) return;
  const m = C.layerMatrix(S.p, l, S.t), [w, ht] = sizeOf(l), at = (x, y) => toStage(C.project(S.p, m, x, y));
  const line = (pts, close) => { g.beginPath(); pts.forEach(p => g.lineTo(...at(...p))); if (close) g.closePath(); g.stroke(); };
  g.lineWidth = 1.5; g.strokeStyle = '#f5eee5'; g.shadowColor = '#000'; g.shadowBlur = 3;
  if (l.type !== 'adjust') line([[-w / 2, -ht / 2], [w / 2, -ht / 2], [w / 2, ht / 2], [-w / 2, ht / 2]], true);
  if (l.type === 'null') { line([[-w / 2, 0], [w / 2, 0]]); line([[0, -ht / 2], [0, ht / 2]]); }
  const dot = (p, color, r = 7) => { g.beginPath(); g.arc(...p, r, 0, 7); g.fillStyle = color; g.fill(); g.stroke(); };
  if (S.mode?.type === 'puppet') l.pins.forEach((n, i) => dot(at((n.u - .5) * w + C.at(n.dx, local(l)), (n.v - .5) * ht + C.at(n.dy, local(l))), S.mode.pin === i ? '#ff5a4e' : '#ffc24b'));
  if (S.mode?.type === 'track') (l.track?.pick || []).forEach(p => { const [x, y] = at((p[0] - .5) * w, (p[1] - .5) * ht); g.strokeStyle = '#ffc24b'; g.strokeRect(x - 11, y - 11, 22, 22); dot([x, y], '#ffc24b', 2); });
  if (S.mode?.type === 'warp' && S.mode.at) { g.strokeStyle = '#ffc24b'; g.beginPath(); g.arc(...toStage(S.mode.at), S.mode.size * getProp(l, 'scale') / 100 * box.k, 0, 7); g.stroke(); }
  const mk = S.mode?.mask !== undefined && l.masks[S.mode.mask];
  if (mk) {
    const q = n => C.at(mk.p[n], local(l)), a = q('rot') * Math.PI / 180, put = (x, y) => [q('x') + x * Math.cos(a) - y * Math.sin(a), q('y') + x * Math.sin(a) + y * Math.cos(a)];
    g.strokeStyle = '#ffc24b'; g.setLineDash([6, 4]);
    const W2 = q('w') / 2, H2 = q('h') / 2;
    line(mk.shape === 'path' ? mk.pts.map(p => put(...p)) : mk.shape === 'rect' ? [[-W2, -H2], [W2, -H2], [W2, H2], [-W2, H2]].map(p => put(...p)) : Array.from({ length: 48 }, (_, i) => put(Math.cos(i / 24 * Math.PI) * W2, Math.sin(i / 24 * Math.PI) * H2)), S.mode.type !== 'path');
    g.setLineDash([]); if (S.mode.type === 'path') mk.pts.forEach(p => dot(at(...put(...p)), '#ffc24b', 4));
  }
}
function hit(X, Y) {
  for (const l of S.p.layers) {
    if (!C.VISUAL(l) || l.type === 'adjust' || l.locked || !C.active(l, Math.min(S.t, lastFrame()))) continue;
    const q = C.unproject(S.p, C.layerMatrix(S.p, l, S.t), X, Y), [w, ht] = sizeOf(l);
    if (q && Math.abs(q[0]) <= w / 2 && Math.abs(q[1]) <= ht / 2) return l;
  }
  return null;
}
function stageInput() {
  const o = $('over'), pts = new Map(); let g = null;
  const space = (l, F) => C.unproject(S.p, C.dragMatrix(S.p, l, S.t), ...F) || [0, 0];
  const inLayer = (l, F) => C.unproject(S.p, C.layerMatrix(S.p, l, S.t), ...F);
  const begin = () => {
    const l = sel(), a = [...pts.values()];
    g = l && C.MOVABLE(l) && !l.locked && { l, a: a.map(p => [...p]), x: getProp(l, 'x'), y: getProp(l, 'y'), s: getProp(l, 'scale'), r: getProp(l, 'rot'), moved: g?.moved || false };
  };
  o.addEventListener('pointerdown', e => {
    if (!S.p || S.busy) return;
    o.setPointerCapture(e.pointerId); if (S.playing) { pause(); return; }
    const F = toFrame(e), l = sel(), type = S.mode?.type;
    pts.set(e.pointerId, F);
    if (type && l) {
      const q = inLayer(l, F), [w, ht] = sizeOf(l);
      if (!q) return;
      if (type === 'puppet') {
        const near = l.pins.map((n, i) => [Math.hypot((n.u - .5) * w + C.at(n.dx, local(l)) - q[0], (n.v - .5) * ht + C.at(n.dy, local(l)) - q[1]) * getProp(l, 'scale') / 100 * box.k, i]).sort((a, b) => a[0] - b[0])[0];
        if (near && near[0] < 24) S.mode.pin = near[1];
        else if (l.pins.length >= C.MAX_PINS) return toast(`A layer can have up to ${C.MAX_PINS} pins.`);
        else { l.pins.push({ u: q[0] / w + .5, v: q[1] / ht + .5, dx: 0, dy: 0 }); S.mode.pin = l.pins.length - 1; }
        const n = l.pins[S.mode.pin]; g = { pin: n, l, q, dx: C.at(n.dx, local(l)), dy: C.at(n.dy, local(l)) };
      } else if (type === 'path') {
        const k = l.masks[S.mode.mask]; if (k.pts.length < C.MAX_PATH) k.pts.push([Math.round(q[0]), Math.round(q[1])]); else toast(`A mask can have up to ${C.MAX_PATH} points.`);
      } else if (type === 'mask') { const k = l.masks[S.mode.mask]; g = { mask: k, l, q, x: C.at(k.p.x, local(l)), y: C.at(k.p.y, local(l)) }; }
      else if (type === 'track') { l.track ||= { pick: [] }; if (l.track.pick.length > 1 || l.track.pts) l.track = { pick: [] }; l.track.pick.push([q[0] / w + .5, q[1] / ht + .5]); renderPanel(); }
      else if (type === 'warp') { S.mode.at = F; g = { warp: true, l, q }; if (DABS[S.mode.kind] !== 'push') dab(l, q, [0, 0]); }
      return draw();
    }
    if (pts.size === 1) { const top = hit(...F); g = null; if (top && top.id !== S.sel && !(l && hitSelected(l, F))) { g = { tap: top.id, a: [F] }; return; } if (!top && l?.type !== 'adjust') { g = { tap: null, a: [F] }; if (!l) return; } }
    const tap = g?.tap; begin(); if (g && tap === null) g.tapOut = true;
  });
  const hitSelected = (l, F) => { if (!C.MOVABLE(l) || !C.active(l, S.t)) return false; const q = inLayer(l, F), [w, ht] = sizeOf(l); return q && Math.abs(q[0]) <= w / 2 && Math.abs(q[1]) <= ht / 2; };
  const dab = (l, q, d) => {
    l.warp ||= { pts: [], p: { amount: 100 } };
    if (l.warp.pts.length >= MAX_DABS) return toast('That is as much bending as one layer can hold. Undo some, or put the layer in a group and bend the group.');
    l.warp.pts.push([...q, ...d, S.mode.size, S.mode.kind].map(v => Math.round(v * 10) / 10));
  };
  o.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !g) return;
    const F = toFrame(e); pts.set(e.pointerId, F);
    if (g.warp) { const q = inLayer(g.l, F); S.mode.at = F; if (q && Math.hypot(q[0] - g.q[0], q[1] - g.q[1]) > S.mode.size * .12) { dab(g.l, g.q, [q[0] - g.q[0], q[1] - g.q[1]]); g.q = q; } return draw(); }
    if (g.pin || g.mask) {
      const q = inLayer(g.l, F); if (!q) return;
      if (g.pin) { C.setAt(g.pin, 'dx', local(g.l), g.dx + q[0] - g.q[0]); C.setAt(g.pin, 'dy', local(g.l), g.dy + q[1] - g.q[1]); }
      else { C.setAt(g.mask.p, 'x', local(g.l), g.x + q[0] - g.q[0]); C.setAt(g.mask.p, 'y', local(g.l), g.y + q[1] - g.q[1]); }
      return draw();
    }
    const a = [...pts.values()], raw = [a[0][0] - g.a[0][0], a[0][1] - g.a[0][1]];
    if (!g.moved && Math.hypot(...raw) * box.k < 5 && a.length < 2) return;
    if (g.tap !== undefined) { if (g.tap === null) return; select(g.tap); begin(); if (!g) return; }
    g.moved = true; g.tapOut = false;
    const mid = p => p.length > 1 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] : p[0], A = space(g.l, mid(g.a)), B = space(g.l, mid(a)), d = [B[0] - A[0], B[1] - A[1]];
    if (a.length > 1 && g.a.length > 1) {
      const v = p => [p[1][0] - p[0][0], p[1][1] - p[0][1]], [p, q] = [v(g.a), v(a)];
      let r = (Math.atan2(q[1], q[0]) - Math.atan2(p[1], p[0])) * 180 / Math.PI; r = ((r + 540) % 360) - 180;
      setProp(g.l, 'scale', C.clamp(g.s * Math.hypot(...q) / Math.max(1, Math.hypot(...p)), 1, 2000)); setProp(g.l, 'rot', Math.round(g.r + (Math.abs(r) < 4 ? 0 : r)));
    }
    let x = g.x + d[0], y = g.y + d[1];
    if (!g.l.parent && Math.abs(x) * box.k < 6) x = 0; if (!g.l.parent && Math.abs(y) * box.k < 6) y = 0; // snap to the middle
    setProp(g.l, 'x', Math.round(x)); setProp(g.l, 'y', Math.round(y)); refreshers.forEach(f => f()); draw();
  });
  const end = e => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size) return begin();
    const was = g; g = null;
    if (was?.tap !== undefined && !was.moved) return select(was.tap);
    if (was?.tapOut && !S.mode) return select(null);
    commit();
  };
  o.addEventListener('pointerup', end); o.addEventListener('pointercancel', end);
}

// ---------- Timeline ----------
let ignore = 0, touching = false;
const KIND = { comp: 'solid', model: 'shape', boxes: 'camera', video: 'video', image: 'image', text: 'text', audio: 'audio', shape: 'shape', solid: 'solid', adjust: 'adjust', null: 'adjust', camera: 'camera' };
export function renderTimeline() {
  if (!S.p) return;
  const s = $('scroll'), lane = $('lane'), pad = s.clientWidth / 2, z = S.zoom, end = C.duration(S.p), top = s.scrollTop;
  const step = [.5, 1, 2, 5, 10, 30, 60].find(v => v * z >= 56) || 120, ruler = h('div.ruler');
  for (let t = 0; t <= end + 5; t += step) ruler.append(h('span', { style: { left: pad + t * z + 'px' } }, t % 60 || !t ? `${t >= 60 ? Math.floor(t / 60) + ':' : ''}${t % 60}${t < 60 ? 's' : ''}` : t / 60 + 'm'));
  for (const m of S.p.markers) ruler.append(h('button', { style: { left: pad + m * z + 'px' }, 'aria-label': `Go to marker at ${m.toFixed(1)} seconds`, onclick: () => seek(m) }));
  const rows = C.rowsOf(S.p).flatMap(r => [h('div.row', {}, r.map(l => clip(l, pad, z))), ...r.filter(l => S.rows === 2 || S.rows && l.id === S.sel).flatMap(l => C.tracks(l).map(q => keyRow(l, q, pad, z)))]);
  lane.style.width = pad * 2 + end * z + 'px'; lane.replaceChildren(ruler, ...rows);
  s.scrollTop = top;
  if (S.panel && matchMedia('(max-width:819px)').matches) lane.querySelector('.sel')?.parentElement && (s.scrollTop = lane.querySelector('.sel').parentElement.offsetTop - 26);
  ignore = performance.now() + 120; s.scrollLeft = S.t * z; shown = -1;
}
export const trackName = q => { const own = q.of?.type && EFFECTS[q.of.type]; return own ? `${own.name}: ${own.p[q.n]?.[0] || q.n}` : q.path[0] === 'props' ? C.PROPS[q.n][0] : q.path[0] === 'mask' ? `Mask ${q.path[1] + 1}: ${C.MASK_PROPS[q.n][0]}` : q.path[0] === 'pin' ? `Pin ${q.path[1] + 1} ${q.n === 'dx' ? 'X' : 'Y'}` : 'Bend amount'; };
// One thin row per animated setting, so its keyframes can be moved on their own.
function keyRow(l, q, pad, z) {
  const e = h('div.lane', {}, h('span', {}, trackName(q)));
  q.p.k.filter(k => k.t >= -1e-6 && k.t <= l.dur + 1e-6).forEach(k => { const b = h('button.k', { style: { left: pad + (l.start + k.t) * z + 'px' }, 'aria-label': `Keyframe at ${k.t.toFixed(2)} seconds` }); Object.assign(b, { time: k.t, layer: l, track: q }); e.append(b); });
  return e;
}
function clip(l, pad, z) {
  const on = l.id === S.sel, m = media.get(l.media), w = Math.max(4, l.dur * z);
  const e = h('div.clip' + (on ? '.sel' : '') + (l.hidden || l.muted && l.type === 'audio' ? '.off' : ''), { style: { left: pad + l.start * z + 'px', width: w + 'px' }, role: 'button', tabIndex: 0, 'aria-label': `${l.name}, ${l.type} layer`, 'aria-pressed': String(on) });
  e.style.setProperty('--c', `var(--${KIND[l.type]})`); e.layer = l;
  if (m?.thumb) e.append(h('div.pic', { style: { backgroundImage: `url(${m.thumb})` } }));
  if (m?.audio && l.type === 'audio') e.append(wave(l, m.audio, w));
  e.append(h('span', {}, (l.locked ? '🔒 ' : '') + (l.comp ? '▣ ' : '') + (l.type === 'camera' ? 'Camera: ' : '') + l.name));
  if (on && !l.locked) {
    e.append(h('div.h.l', { title: 'Trim start' }), h('div.h.r', { title: 'Trim end' }));
    const ks = C.keyTimes(l);
    if (ks.length <= 120) ks.forEach(t => e.append(h('button.k', { style: { left: t * z + 'px' }, 'aria-label': `Keyframe at ${t.toFixed(2)} seconds` })));
    e.querySelectorAll('.k').forEach((k, i) => k.time = ks[i]);
  }
  return e;
}
function wave(l, a, w) {
  const c = h('canvas', { width: Math.min(1600, Math.ceil(w)), height: 42 }), g = c.getContext('2d');
  g.fillStyle = '#fff';
  for (let x = 0; x < c.width; x += 2) { const v = (a.peaks[Math.floor(C.sourceTime(l, x / c.width * l.dur) * 20)] || 0) / 255 * 26; g.fillRect(x, 40 - v, 1.4, v); }
  return c;
}
function timelineInput() {
  const s = $('scroll'), lane = $('lane'); let g = null, hand = null; // hand: a mouse dragging the timeline (fingers scroll it by themselves)
  s.addEventListener('pointerdown', e => { touching = true; if (S.playing) pause(); hand = e.pointerType === 'mouse' && !e.button && !e.target.closest('.clip.sel') ? { x: e.clientX, y: e.clientY, l: s.scrollLeft, t: s.scrollTop } : null; });
  addEventListener('pointermove', e => { if (!hand || !e.buttons) return; const dx = e.clientX - hand.x, dy = e.clientY - hand.y; if (hand.moved ||= Math.hypot(dx, dy) > 4) { s.scrollLeft = hand.l - dx; s.scrollTop = hand.t - dy; } });
  ['pointerup', 'pointercancel'].forEach(n => addEventListener(n, () => { touching = false; }));
  s.addEventListener('wheel', e => { if (S.playing) pause(); ignore = 0; if (e.ctrlKey) { e.preventDefault(); zoomBy(Math.exp(-e.deltaY / 200)); } }, { passive: false });
  s.addEventListener('scroll', () => {
    if (S.playing || !S.p || performance.now() < ignore && !touching) return;
    const t = Math.round(C.clamp(s.scrollLeft / S.zoom, 0, C.duration(S.p)) * S.p.fps) / S.p.fps;
    if (Math.abs(t - S.t) > 1e-4) { S.t = t; draw(); }
  }, { passive: true });
  let pinch = 0;
  const gap = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  s.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch = gap(e); g = null; } }, { passive: true });
  s.addEventListener('touchmove', e => { if (e.touches.length === 2 && pinch) { e.preventDefault(); const d = gap(e); if (Math.abs(d - pinch) > 6) { zoomBy(d / pinch); pinch = d; } } }, { passive: false });
  s.addEventListener('touchend', () => { pinch = 0; });

  lane.addEventListener('click', e => { if (g?.moved || hand?.moved) return; const c = e.target.closest('.clip'); if (c) { if (c.layer.id !== S.sel) select(c.layer.id, true); } else if (!e.target.closest('button') && S.sel) select(null); });
  lane.addEventListener('keydown', e => { const c = e.target.closest('.clip'); if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); select(c.layer.id, true); } });
  lane.addEventListener('pointerdown', e => {
    const c = e.target.closest('.clip.sel') || e.target.closest('.lane .k');
    g = null; if (!c || e.button || c.layer.locked) return;
    const l = c.layer, key = e.target.closest('.k');
    g = { c, l, id: e.pointerId, x: e.clientX, y: e.clientY, was: C.clone(l), kind: key ? 'key' : e.target.closest('.h.l') ? 'l' : e.target.closest('.h.r') ? 'r' : 'move', key, track: key?.track, row: C.rowsOf(S.p).findIndex(r => r.includes(l)) };
  });
  const snap = (t, l) => {
    const pts = [0, S.t, ...S.p.markers, ...S.p.layers.filter(o => o !== l).flatMap(o => [o.start, o.start + o.dur])], near = pts.sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    return Math.abs(near - t) * S.zoom < 8 ? near : Math.round(t * S.p.fps) / S.p.fps;
  };
  addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, d = dx / S.zoom;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    g.moved = true;
    const { l, was, c } = g, pad = $('scroll').clientWidth / 2;
    if (g.kind === 'key') { g.to = C.clamp(Math.round((g.key.time + d) * S.p.fps) / S.p.fps, 0, l.dur); g.key.style.left = (g.track ? pad + (l.start + g.to) * S.zoom : g.to * S.zoom) + 'px'; return; }
    if (g.kind === 'move') {
      const a = snap(was.start + d, l), b = snap(was.start + was.dur + d, l) - was.dur;
      l.start = Math.max(0, Math.abs(a - was.start - d) <= Math.abs(b - was.start - d) ? a : b); c.style.transform = `translateY(${dy}px)`; c.style.zIndex = 9;
    } else {
      Object.assign(l, C.clone(was)); // trims always start from the untouched clip, so nothing drifts
      g.kind === 'l' ? C.trimStart(l, snap(was.start + d, l), prefs.stay) : C.trimEnd(l, snap(was.start + was.dur + d, l), media.get(l.media)?.dur);
    }
    c.style.left = pad + l.start * S.zoom + 'px'; c.style.width = l.dur * S.zoom + 'px'; draw();
  });
  const end = e => {
    if (!g || e.pointerId !== g.id) return;
    const { kind, key, l, moved, to, track } = g, dy = e.clientY - g.y;
    if (e.type === 'pointercancel' && moved) Object.assign(l, g.was);
    if (kind === 'key') {
      if (!moved) { if (track) { if (S.sel !== l.id) S.sel = l.id; openPanel('curve', { path: track.path, from: null }); } seek(l.start + key.time); }
      else (track ? [{ p: track.p }] : C.animated(l)).forEach(o => Object.values(o).forEach(p => { if (!p?.k) return; const i = C.keyAt(p, key.time); if (i >= 0) { const [k] = p.k.splice(i, 1); p.k = p.k.filter(q => Math.abs(q.t - to) > C.KEY_EPS); p.k.push({ ...k, t: to }); p.k.sort((a, b) => a.t - b.t); } }));
    } else if (kind === 'move' && moved && Math.abs(dy) > 24) { const y = $('lane').getBoundingClientRect().top, near = [...$('lane').querySelectorAll('.row')].map((r, i) => [Math.abs(y + r.offsetTop + 21 - e.clientY), i]).sort((a, b) => a[0] - b[0])[0]; C.moveRow(S.p, l, near[1] - g.row || Math.sign(dy)); }
    const was = g; setTimeout(() => { if (g === was) g = null; }); // the click that follows still needs to see it
    if (moved) commit();
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
export function zoomBy(k) { S.zoom = C.clamp(S.zoom * k, 6, 600); renderTimeline(); draw(); }

// ---------- Bars and panels ----------
function renderTop() {
  $('top').replaceChildren(S.path.length ? iconButton('back', 'Close group', closeGroup) : iconButton('back', 'All projects', safe(goHome)), h('button.name', { onclick: () => openPanel('project'), title: 'Project settings' }, (S.path.length ? '▣ ' : '') + S.p.name),
    iconButton('undo', 'Undo', () => travel(-1), { disabled: S.hi <= 0 }), iconButton('redo', 'Redo', () => travel(1), { disabled: S.hi >= S.hist.length - 1 }), h('button.hot', { onclick: () => openPanel('export') }, 'Export'));
}
function jumpKey(by) {
  const l = sel(), ts = l ? C.keyTimes(l).map(t => t + l.start) : [...new Set(S.p.layers.flatMap(x => [x.start, x.start + x.dur]))].sort((a, b) => a - b);
  const t = by > 0 ? ts.find(t => t > S.t + .02) : ts.findLast(t => t < S.t - .02);
  if (t !== undefined) seek(t);
}
function renderTransport() {
  $('transport').replaceChildren(h('div.time', {}, h('b', { id: 'now' }), h('span', { id: 'total' })),
    h('div', {}, iconButton('prev', 'Previous keyframe or cut', () => jumpKey(-1)), iconButton(S.playing ? 'pause' : 'play', S.playing ? 'Pause' : 'Play', () => S.playing ? pause() : play(), { id: 'play' }), iconButton('next', 'Next keyframe or cut', () => jumpKey(1))),
    h('div.side', {}, iconButton('minus', 'Zoom timeline out', () => zoomBy(1 / 1.4)), iconButton('plus', 'Zoom timeline in', () => zoomBy(1.4))));
  shown = -1;
}
export function renderTools() {
  const l = sel(), t = $('tools'), x = t.dataset.for === (S.sel || '') ? t.scrollLeft : 0;
  t.dataset.for = S.sel || ''; t.hidden = !!S.panel && matchMedia('(max-width:819px)').matches;
  t.replaceChildren(...(l ? [h('button.back', { 'aria-label': 'Close layer tools', onclick: () => select(null) }, icon('back'))] : []), ...tools(l).map(([n, label, fn]) => h('button', { onclick: safe(fn) }, icon(n), label)));
  t.scrollLeft = x;
}
let lastPanel = '';
export function renderPanel() {
  const p = $('panel'), open = !!S.panel, old = p.querySelector('.body'), id = open ? S.panel.name + S.sel + JSON.stringify(S.panel.arg ?? '') : '', y = id === lastPanel && old ? old.scrollTop : 0;
  refreshers.length = 0; lastPanel = id;
  if (open && p.contains(document.activeElement) && id === p.dataset.id && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && document.activeElement.type !== 'range' && document.activeElement.type !== 'color') document.activeElement.blur();
  const built = open && buildPanel(S.panel, sel());
  if (open && !built) S.panel = null;
  p.hidden = !built; p.dataset.id = id; $('editor').classList.toggle('open', !!built);
  if (!built) return p.replaceChildren();
  const body = h('div.body', {}, built.body);
  p.replaceChildren(h('header', {}, built.back && iconButton('back', 'Back', built.back), h('h2', {}, built.title), built.actions, iconButton('check', 'Done', () => openPanel(null))), body);
  body.scrollTop = y; refreshers.forEach(f => f());
}

// ---------- Home ----------
const RATIOS = [['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['16:9', 1920, 1080], ['21:9', 2520, 1080], ['3:4', 1080, 1440]];
export async function askSize(w = 1080, ht = 1920) {
  const box = (label, v) => h('input', { type: 'text', inputMode: 'numeric', value: v, 'aria-label': label, style: 'text-align:center' }), a = box('Width', w), b = box('Height', ht);
  const ok = await dialog(done => [h('h2', {}, 'Custom size'), h('div', { style: 'display:flex;gap:10px;align-items:center;margin-bottom:16px' }, a, '×', b), h('div.bar', {}, h('button', { onclick: () => done(false) }, 'Cancel'), h('button.hot', { onclick: () => done(true) }, 'Use size'))]);
  if (!ok) return null;
  const n = [a, b].map(i => Math.round(+i.value / 2) * 2);
  if (n.some(v => !(v >= 64 && v <= 3840))) throw new Error('Use a width and height from 64 to 3840 pixels.');
  return n;
}
const TRASH_DAYS = 30;
const start = (n, w, ht) => openProject({ ...C.newProject('Project ' + n, w, ht, prefs.fps), bg: prefs.bg });
async function goHome() {
  if (S.busy) return; // an export still needs the loaded media
  pause(); if (S.p) await save();
  stopAI(); preview?.clear(); media.clear(); mattes.clear(); S.p = S.root = null; S.path = []; S.sel = S.panel = S.mode = null;
  $('editor').hidden = true; $('home').hidden = false;
  const every = (await db.all('projects')).sort((a, b) => b.updated - a.updated), old = Date.now() - TRASH_DAYS * 864e5;
  for (const p of every) if (p.trashed < old) await db.del('projects', p.id);
  const list = every.filter(p => !p.trashed), bin = every.filter(p => p.trashed >= old);
  const plainText = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const find = q => { document.querySelectorAll('#home .card').forEach(c => { c.hidden = !plainText(c.dataset.name).includes(plainText(q)); }); };
  const menu = async p => dialogMenu(p).then(goHome);
  $('home').replaceChildren(...[
    h('header', {}, h('img', { src: 'icon.svg', alt: '' }), h('h1', {}, 'Lova Editor')),
    h('h2', { style: 'margin-top:0' }, 'New project'),
    h('div.sizes', {}, RATIOS.slice(0, 4).map(([n, w, ht]) => h('button', { 'aria-label': `New ${n} project`, onclick: safe(() => start(list.length + 1, w, ht)) }, h('i', { style: { width: 62 * w / Math.max(w, ht) + 'px', height: 62 * ht / Math.max(w, ht) + 'px' } }), h('span', {}, n)))),
    h('div.chips', { style: 'margin-top:12px' }, prefs.size && h('button.on', { onclick: safe(() => start(list.length + 1, ...prefs.size)) }, `My size ${prefs.size.join('×')}`), h('button', { onclick: safe(() => start(list.length + 1, 2520, 1080)) }, '21:9'), h('button', { onclick: safe(async () => { const s = await askSize(); if (s) await start(list.length + 1, ...s); }) }, 'Custom size'), h('button', { onclick: safe(async () => { const [f] = await pick('.lova,application/octet-stream'); if (!f) return; const p = await task('Opening backup', 'Reading the file.', () => readBackup(f)); if (p) await openProject(p); }) }, 'Open backup')),
    h('h2', {}, 'Your projects'), list.length > 3 && h('input', { type: 'text', placeholder: 'Search projects', 'aria-label': 'Search projects', style: 'margin-bottom:12px', oninput: e => find(e.target.value) }),
    list.length ? h('div.cards', {}, list.map(p => h('div.card', { 'data-name': p.name }, h('button', { onclick: safe(() => openProject(p)) }, h('div.pic', { style: p.thumb ? { backgroundImage: `url(${p.thumb})` } : {} }), h('b', {}, p.name), h('small', {}, `${p.w}×${p.h}, ${clock(C.duration(p))}`)), iconButton('dots', `Options for ${p.name}`, safe(() => menu(p)))))) : h('p.empty', {}, 'Pick a size above to start. Everything stays on this device.'),
    bin.length > 0 && h('details', { style: 'margin-top:28px' }, h('summary', { style: 'color:var(--dim);cursor:pointer;padding:8px 0' }, `Trash (${bin.length})`), h('p.empty', { style: 'font-size:13px;margin-bottom:10px' }, `Deleted projects stay here for ${TRASH_DAYS} days.`),
      h('div.stack', {}, bin.map(p => h('div', { style: 'display:flex;gap:8px;align-items:center' }, h('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, p.name), h('button', { onclick: safe(async () => { delete p.trashed; await db.put('projects', p); await goHome(); }) }, 'Restore'),
        h('button', { onclick: safe(async () => { if (await ask('Delete forever?', `"${p.name}" will be deleted from this device. This cannot be undone.`, 'Delete')) { await db.del('projects', p.id); await goHome(); } }) }, 'Delete')))))].filter(Boolean));
  await sweep(S.clip ? C.everyLayer({ layers: [S.clip] }).flatMap(idsOf) : []);
}
const dialogMenu = async p => {
  const v = await dialog(done => [h('h2', {}, p.name), h('div.stack', {}, ...[['rename', 'Rename'], ['copy', 'Duplicate'], ['delete', 'Delete'], [null, 'Cancel']].map(([k, n]) => h('button', { onclick: () => done(k) }, n)))]);
  if (v === 'rename') { const n = await promptText('Project name', p.name); if (n) await db.put('projects', { ...p, name: n }); }
  if (v === 'copy') await db.put('projects', { ...C.clone(p), id: C.uid(), name: p.name + ' copy', updated: Date.now() });
  if (v === 'delete') { await db.put('projects', { ...p, trashed: Date.now() }); toast(`Moved to the trash. You can restore it for ${TRASH_DAYS} days.`); }
};
export async function openProject(p) {
  const all = C.everyLayer(p), ids = [...new Set(all.map(l => l.media).filter(Boolean))], lost = [];
  if (ids.length) await task('Opening project', 'Loading media.', async prog => { for (const [i, id] of ids.entries()) { if (!await load(id).catch(() => null)) lost.push(id); prog((i + 1) / ids.length); }
    for (const id of new Set(all.flatMap(l => [l.cutout, l.tint]).filter(Boolean))) await loadMatte(id).catch(() => null);
  });
  if (ids.some(id => !media.has(id) && !lost.includes(id))) return goHome(); // cancelled
  Object.assign(S, { p, root: p, path: [], auto: 1, t: 0, sel: null, panel: null, mode: null, hist: [JSON.stringify(p)], hi: 0 });
  $('home').hidden = true; $('editor').hidden = false;
  if (!renderer) {
    renderer = new Renderer($('view')); renderer.onrestore = () => { draw(); reloadPictures().then(() => { renderer.textures.clear(); draw(); }).catch(fail); }; preview = new Preview(draw);
    new ResizeObserver(() => { layoutStage(); renderTimeline(); }).observe($('stage'));
  }
  renderTransport(); layoutStage(); refreshAll(); await save();
  if (lost.length) toast('Some media in this project is missing.');
}
export function setSize(w, ht) { S.p.w = w; S.p.h = ht; layoutStage(); commit(); }
export { RATIOS };

addEventListener('keydown', e => {
  if (!S.p || S.busy || $('dialog').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase(), l = sel(), mod = e.ctrlKey || e.metaKey;
  if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); S.playing ? pause() : play(); }
  else if (mod && k === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); }
  else if (mod && k === 'y') { e.preventDefault(); travel(1); }
  else if ((k === 'delete' || k === 'backspace') && l) remove(l);
  else if (k === 's' && !mod && l) { if (splitAt(l, S.t)) commit(); }
  else if (k === 'arrowleft' || k === 'arrowright') { if (e.target.closest('#tools,#panel')) return; e.preventDefault(); seek(Math.min(C.duration(S.p), S.t + (k === 'arrowleft' ? -1 : 1) / S.p.fps)); }
});
addEventListener('visibilitychange', () => { if (document.hidden && S.p && !S.busy) { pause(); save(); } });
addEventListener('pointerdown', () => { const c = ctx(); if (c.state !== 'running') c.resume?.().catch(() => {}); }, { capture: true }); // iOS only starts sound from a touch
addEventListener('unhandledrejection', e => { e.preventDefault(); fail(e.reason); });

addEventListener('lovalook', () => { applyLook(); requestAnimationFrame(() => { layoutStage(); if (S.p) renderTimeline(); }); });
export async function boot() {
  stageInput(); timelineInput(); renderTransport();
  navigator.storage?.persist?.().catch(() => {});
  try { await loadPrefs(); await goHome(); } catch (e) { $('home').hidden = false; $('home').replaceChildren(h('h1', {}, 'Lova Editor'), h('p', {}, /another tab/.test(e?.message) ? e.message : 'Storage is not available, so projects cannot be saved. Free some space and open the app again.')); fail(e); }
}
if (!new URLSearchParams(location.search).has('selftest')) boot(); else import('./selftest.js');
