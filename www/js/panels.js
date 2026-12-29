// Every tool panel, plus the actions the assistant can call.
import * as C from './core.js';
import { S, h, icon, iconButton, sel, local, commit, openPanel, renderPanel, draw, refreshers, toast, safe, task, pick, addFiles, addLayer, addText, addShape, splitAt, remove, duplicate, setSize, seek, sizeOf, select, travel, getRenderer, dropPreview, layoutStage, refreshAll, RATIOS, setProp, askSize, promptText, dialog, openGroup } from './ui.js';
import { DABS, newCloth } from './warp.js';
import { BOX_STYLES, BOX_LABELS } from './text.js';
import { LANGS } from './lang.js';
import { prefs, savePrefs, importFont, THEMES, LAYOUTS, themeOf } from './prefs.js';
import { makeBackup } from './backup.js';
import { EFFECTS, CATEGORIES, PRESETS, PROP_FACTOR, newFx, isColor } from './effects.js';
import { BLENDS, MATTES, Renderer } from './gl.js';
import { FONTS, TEXT_ANIMS, TEXT_LOOPS, SHAPES, newText } from './text.js';
import { media, load, loadMatte, frameReader, importFile, makeCanvas, mix, exportVideo, saveFile, store, idsOf, RATE, hasSound } from './media.js';
import * as AI from './ai.js';
import { PointTracker, toGray, beats } from './track.js';
import { steps, parse, EXAMPLES } from './assistant.js';

const cap = s => s[0].toUpperCase() + s.slice(1);
const digits = s => s < 1 ? 2 : 0;
const btn = (label, fn, cls = '') => h('button' + cls, { onclick: safe(fn) }, label);
const note = t => h('p.note', {}, t);
const stack = (...k) => h('div.stack', {}, ...k);
const bar = (...k) => h('div.bar', {}, ...k);
const chips = (list, value, fn, scroll) => h('div.chips' + (scroll ? '.scroll' : ''), {}, list.map(v => { const [k, n] = Array.isArray(v) ? v : [v, cap(String(v))]; return h('button' + (k === value ? '.on' : ''), { 'aria-pressed': String(k === value), onclick: safe(() => fn(k)) }, n); }));

// One control. Animated controls get a diamond that adds or removes a keyframe at the playhead.
function control(l, o, name, [label, min, max, step, def], { path, set } = {}) {
  const range = h('input', { type: 'range', min, max, step, 'aria-label': label }), box = h('input', { type: 'number', step, inputMode: 'decimal', 'aria-label': label + ' value' });
  const get = () => (path ? C.at(o[name], local(l)) : o[name]) ?? def;
  const show = () => { const v = get(); if (document.activeElement !== box) box.value = +(+v).toFixed(digits(step)); range.value = v; if (dia) { const anim = C.isAnim(o[name]), on = C.keyAt(o[name], local(l)) >= 0; dia.className = `dia${anim ? ' anim' : ''}${on ? ' here' : ''}`; dia.setAttribute('aria-pressed', String(on)); } if (curve) curve.hidden = !C.isAnim(o[name]); };
  const put = v => { if (!Number.isFinite(v)) return; if (set && !C.isAnim(o[name])) set(v); else if (path) C.setAt(o, name, local(l), v); else o[name] = v; show(); draw(); };
  const dia = path && h('button.dia', { 'aria-label': `Keyframe for ${label}`, onclick: () => { C.toggleKey(o, name, local(l)); commit(); } });
  const curve = path && h('button.i', { 'aria-label': `Speed curve for ${label}`, title: 'Edit curve', style: 'width:26px;height:26px;min-height:0;color:var(--key)', onclick: () => openPanel('curve', { path, from: S.panel }) }, icon('curve'));
  range.oninput = () => put(+range.value); range.onchange = () => commit();
  range.ondblclick = () => { put(def); commit(); };
  box.onchange = () => { put(box.value === '' ? def : C.clamp(+box.value, min < 0 ? -1e5 : 0, 1e5)); box.blur(); commit(); };
  refreshers.push(show);
  return h('div.prop' + (path ? '' : '.plain'), {}, dia, h('label', {}, label, curve), range, box);
}
const props = (l, names) => names.map(n => control(l, l.props, n, C.PROPS[n], { path: ['props', n] }));
function colorRow(label, get, set) {
  const i = h('input', { type: 'color', value: get(), 'aria-label': label, oninput: () => { set(i.value); draw(); }, onchange: () => commit() });
  refreshers.push(() => { if (document.activeElement !== i) i.value = get(); });
  const put = c => { set(c); i.value = c; commit(); };
  return h('div.prop.plain', { style: 'grid-template-columns:124px 1fr' }, h('label', {}, label), h('div.wrap', {}, i, prefs.palette.slice(-7).map(c => h('button.sw', { style: { background: c }, 'aria-label': `Use color ${c}`, onclick: () => put(c) })),
    h('button.sw', { 'aria-label': prefs.palette.includes(get()) ? 'Remove this color from your palette' : 'Save this color to your palette', title: 'Save or remove color', style: 'background:none', onclick: safe(async () => { const c = i.value, k = prefs.palette.indexOf(c); if (k >= 0) prefs.palette.splice(k, 1); else prefs.palette.push(c); await savePrefs(); renderPanel(); }) }, '±')));
}
const plain = (l, o, name, spec) => control(l, o, name, spec);
// Finds [object, property] again from a path, because undo replaces every layer object.
const resolve = (l, [kind, a, b]) => kind === 'props' ? [l.props, a] : kind === 'fx' ? [l.fx.find(f => f.id === a)?.p, b] : kind === 'pin' ? [l.pins[a], b] : kind === 'warp' ? [l.warp?.p, b] : [l.masks[a]?.p, b];

// ---------- Tools ----------
const addMedia = () => pick('image/*,video/*', true).then(addFiles);
const addSound = () => pick('audio/*,video/*', true).then(async files => {
  await addFiles(files);
  for (const l of S.p.layers) if (l.type === 'video' && files.some(f => f.name.replace(/\.\w+$/, '') === l.name) && l.id === S.sel) { l.type = 'audio'; commit(); } // a video picked as sound
});
const spanning = (type, name, extra) => C.newLayer(type, name, 0, Math.max(3, C.duration(S.p)), extra);
function toggleMarker() {
  const i = S.p.markers.findIndex(m => Math.abs(m - S.t) < .05);
  if (i < 0) S.p.markers.push(S.t);
  else { const [m] = S.p.markers.splice(i, 1), next = S.p.markers.filter(x => x > m).sort((a, b) => a - b)[0]; if (next !== undefined) seek(next); } // on to the next one, so many can be removed in a row
  commit();
}
const rowsTool = () => ['rows', S.rows ? 'Hide rows' : 'Key rows', () => { S.rows = S.rows ? 0 : sel() ? 1 : 2; refreshAll(); }];
const lockTool = l => ['lock', l.locked ? 'Unlock' : 'Lock', () => { l.locked = !l.locked; if (!l.locked) delete l.locked; S.panel = null; commit(); }];
const eyeTool = l => ['eye', l.hidden ? 'Show' : 'Hide', () => { l.hidden = !l.hidden; commit(); }];
export function tools(l) {
  if (l?.locked) return [lockTool(l), eyeTool(l)];
  if (!l) return [
    ['media', 'Media', addMedia], ['sound', 'Sound', addSound], ['text', 'Text', () => addText('Your text')], ['shape', 'Shape', () => openPanel('shapes')], ['chat', 'Assistant', () => openPanel('assistant')],
    ['caption', 'Captions', () => openPanel('captions')], ['beat', 'Beats', () => openPanel('beats')], ['adjust', 'Adjust', () => addLayer(spanning('adjust', 'Adjustment'), 'fx')], ['solid', 'Solid', () => addLayer(C.newLayer('solid', 'Solid', S.t, 4, { color: '#2c7a74' }), 'solid')],
    ['camera', 'Camera', () => addLayer(spanning('camera', '3D camera'), 'camera')], ['link', 'Null', () => addLayer(spanning('null', 'Null ' + (S.p.layers.filter(l => l.type === 'null').length + 1)), 'transform')], ['box', 'Group', () => { S.pickSet = null; openPanel('group'); }], ['box', '3D model', () => pick('.glb,.gltf,.obj').then(addFiles)], S.clip && ['paste', 'Paste', pasteLayer], S.p.layers.some(l => C.tracks(l).length) && rowsTool(), ['marker', 'Marker', toggleMarker], ['look', 'Look', () => openPanel('look')], ['gear', 'Project', () => openPanel('project')],
  ].filter(Boolean);
  const v = C.VISUAL(l), pic = (l.type === 'video' || l.type === 'image') && !l.baked && !media.get(l.media)?.gif, flows = C.TIMED(l) || l.comp || media.get(l.media)?.gif, edit = l.comp ? ['box', 'Open', () => openGroup(l)] : { model: ['edit', 'Look', () => openPanel('model')], boxes: ['edit', 'Edit', () => openPanel('boxes')], text: ['edit', 'Edit', () => openPanel('text')], shape: ['edit', 'Edit', () => openPanel('shape')], solid: ['edit', 'Color', () => openPanel('solid')], camera: ['camera', 'Camera', () => openPanel('camera')] }[l.type];
  return [
    edit, l.comp && ['split', 'Ungroup', () => { const lost = l.fx.length || l.masks.length; C.ungroup(S.p, l); S.sel = null; commit(); if (lost) toast('The effects and masks of the group itself are gone. Undo brings them back.'); }], l.baked && ['undo', 'Go back', () => unbake(l)], l.type === 'text' && ['spark', 'Animate', () => openPanel('textanim')],
    ['split', 'Split', () => { if (splitAt(l, S.t)) commit(); else toast('Move the playhead inside the clip to split it.'); }],
    pic && ['person', 'Body parts', () => openPanel('parts')], C.MOVABLE(l) && ['move', 'Transform', () => openPanel('transform')], v && ['fx', 'Effects', () => openPanel('fx')], v && ['preset', 'Presets', () => openPanel('presets')],
    flows && ['speed', 'Speed', () => openPanel('speed')], (l.comp || C.TIMED(l) && media.get(l.media)?.hasAudio) && ['volume', 'Volume', () => openPanel('volume')],
    pic && ['spark', 'AI', () => openPanel('ai')], v && l.type !== 'model' && ['mask', 'Mask', () => openPanel('masks')], v && ['blend', 'Blend', () => openPanel('blend')], C.MOVABLE(l) && ['link', 'Link', () => openPanel('link')], C.keyTimes(l).length > 1 && ['stretch', 'Keys', () => openPanel('keys')],
    ...(v && l.type !== 'adjust' && l.type !== 'model' ? [['puppet', 'Puppet', () => { openPanel('puppet'); S.mode = { type: 'puppet' }; draw(); }], ['bend', 'Liquify', () => openPanel('liquify')], ['bend', 'Cloth', () => openPanel('cloth')]] : []), l.type === 'video' && !l.baked && ['track', 'Track', () => { openPanel('track'); S.mode = { type: 'track' }; draw(); }],
    C.tracks(l).length > 0 && rowsTool(), ['box', 'Group', () => { S.pickSet = null; openPanel('group'); }], v && l.type !== 'adjust' && !l.baked && ['film', 'Pre-render', () => bake(l)], v && ['adjust', 'Adjust above', () => addLayer(C.newLayer('adjust', 'Adjustment', l.start, l.dur), 'fx', l)], C.MOVABLE(l) && ['link', 'New null', () => { const n = C.newLayer('null', 'Null ' + (S.p.layers.filter(l => l.type === 'null').length + 1), l.start, l.dur); if (l.parent) n.parent = l.parent; l.parent = n.id; addLayer(n, 'transform', l); }],
    ['copy', 'Duplicate', () => duplicate(l)], ['paste', 'Copy', () => { S.clip = C.clone(l); toast('Copied. Paste it here or in another project.'); }], ['up', 'Forward', () => { C.moveRow(S.p, l, -1); commit(); }], ['down', 'Backward', () => { C.moveRow(S.p, l, 1); commit(); }],
    eyeTool(l), lockTool(l), ((l.type === 'video' || l.type === 'image') && !l.baked || l.type === 'audio') && ['replace', 'Replace', () => replace(l)], ['trash', 'Delete', () => remove(l)],
  ].filter(Boolean);
}
async function pasteLayer() {
  const l = C.renew(C.clone(S.clip)); l.start = S.t; delete l.parent; delete l.group; delete l.locked; l.fx.forEach(f => delete f.map);
  await loadAll(l);
  addLayer(l);
}
async function replace(l) {
  const [f] = await pick(l.type === 'audio' ? 'audio/*,video/*' : 'image/*,video/*');
  if (!f) return;
  const m = await task('Replacing media', 'Reading your file.', () => importFile(f));
  if (!m) return;
  if (l.type === 'audio' ? !m.audio : m.kind === 'audio') throw new Error('That file does not fit this layer.');
  if (l.type !== 'audio') { const old = media.get(l.media), k = old ? Math.min(old.w / m.w, old.h / m.h) : 1; scaleBy(l, k); l.type = m.kind; }
  Object.assign(l, { media: m.id, name: m.name, srcIn: 0, cutout: false, cutFlip: false }); delete l.track; l.dur = Math.min(l.dur, Math.max(.1, C.maxDur(l, m.dur))); commit();
}
async function loadAll(l) {
  for (const x of C.everyLayer({ layers: [l] })) { if (x.media && !await load(x.media)) throw new Error('The media of that layer is no longer on this device.'); for (const id of [x.cutout, x.tint]) if (id) await loadMatte(id); }
}
// Turns a heavy layer into one finished video with transparency. The original stays inside, so it can always go back.
async function bake(l) {
  if (S.p.layers.some(x => x.parent === l.id)) throw new Error('Other layers move together with this one. Put them in a group first, then pre-render the group.');
  if (l.matteBy || l.fx.some(f => f.map)) throw new Error('Put this layer and its stencil in a group first, then pre-render the group.');
  const p = C.clone(S.p), k = Math.min(1, 1920 / p.h, 3840 / p.w);
  p.layers.forEach(x => { x.start -= l.start; if (x.id === l.id) Object.assign(x, { blend: 'normal', hidden: false }); else if (C.VISUAL(x) || x.type === 'audio') x.hidden = true; });
  const file = await renderFile('Pre-rendering', p, { height: Math.min(p.w, p.h) * k, fps: p.fps, quality: .2, dur: l.dur, packed: true });
  if (!file) return;
  const m = await importFile(file, l.name); Object.assign(m, { packed: true, h: m.h / 2, thumb: '' }); await store(m);
  const b = C.newLayer('video', l.name, l.start, Math.min(l.dur, m.dur), { media: m.id, baked: C.clone(l), blend: l.blend, flat: true, ...(l.group ? { group: l.group } : {}) });
  b.id = l.id; b.props.scale = S.p.w / m.w * 100; S.p.layers[S.p.layers.indexOf(l)] = b; S.panel = null; commit(); toast('Pre-rendered. It plays smoothly now, and Go back brings the original layer back.');
}
async function unbake(l) {
  const o = C.clone(l.baked); await loadAll(o);
  o.id = l.id; o.start = Math.max(0, l.start - l.srcIn); S.p.layers[S.p.layers.indexOf(l)] = o; S.panel = null; commit();
}
const scaleBy = (l, k) => { const s = l.props.scale; if (C.isAnim(s)) s.k.forEach(x => x.v *= k); else l.props.scale = s * k; };
const fit = (l, fill) => { const [w, ht] = sizeOf(l); setProp(l, 'scale', Math.round((fill ? Math.max : Math.min)(S.p.w / w, S.p.h / ht) * 1000) / 10); setProp(l, 'x', 0); setProp(l, 'y', 0); };

// ---------- Effects and presets ----------
export function applyPreset(l, name) {
  const [, , fx, anim = {}] = PRESETS.find(p => p[0] === name), k = S.p.w / 1080;
  for (const [type, over] of fx) l.fx.push(newFx(type, Object.fromEntries(Object.entries(over).map(([n, v]) => [n, C.presetValue(v, l.dur)]))));
  for (const [n, v] of Object.entries(anim)) { const base = C.at(l.props[n], 0); l.props[n] = C.presetValue(v, l.dur, x => PROP_FACTOR.has(n) ? base * x : base + x * (n === 'rot' ? 1 : k)); }
}
let tiny; // one small renderer draws every thumbnail
function thumbs(list, make) {
  const W = 220, H = 150, l0 = sel(), src = makeCanvas(W, H), g = src.getContext('2d'), v = getRenderer().canvas, k = Math.max(W / v.width, H / v.height);
  g.fillStyle = '#3c4a58'; g.fillRect(0, 0, W, H);
  if (l0 && C.active(l0, S.t)) g.drawImage(v, (W - v.width * k) / 2, (H - v.height * k) / 2, v.width * k, v.height * k);
  const px = g.getImageData(0, 0, W, H).data; let sum = 0; for (let i = 0; i < px.length; i += 400) sum += px[i] + px[i + 1] + px[i + 2];
  if (sum < px.length / 400 * 60) { const s = g.createLinearGradient(0, 0, W, H); s.addColorStop(0, '#2c5a74'); s.addColorStop(1, '#e8925c'); g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = '#fbe9cf'; g.beginPath(); g.arc(W * .66, H * .42, 26, 0, 7); g.fill(); g.fillStyle = '#1f2a33'; g.beginPath(); g.moveTo(0, H); g.lineTo(W * .3, H * .5); g.lineTo(W * .62, H); g.fill(); }
  try { tiny ||= new Renderer(document.createElement('canvas')); tiny.resize(W, H); } catch { return list.map(() => null); }
  const version = Math.random();
  return list.map(x => {
    const p = C.newProject('', 660, 450), l = C.newLayer('image', '', 0, 2); p.bg = '#141210'; p.layers.push(l); const t = make(l, x);
    const c = makeCanvas(W, H);
    try { tiny.render(p, t, () => ({ el: src, version, w: 660, h: 450 })); c.getContext('2d').drawImage(tiny.canvas, 0, 0); } catch (e) { console.error(e); }
    return c;
  });
}
const picGrid = (list, make, label, fn, extra) => { const t = thumbs(list, make); return h('div.grid', {}, list.map((x, i) => h('button.pic', { onclick: safe(() => fn(x)) }, t[i], h('span', {}, label(x)), extra?.(x)))); };

function fxCard(l, f) {
  const e = EFFECTS[f.type], i = l.fx.indexOf(f);
  if (!e) return null;
  return h('div.fx', {}, h('header', {}, h('b', {}, e.name),
    i > 0 && iconButton('up', 'Move up', () => { l.fx.splice(i - 1, 0, ...l.fx.splice(i, 1)); commit(); }), iconButton('eye', f.on ? 'Turn off' : 'Turn on', () => { f.on = !f.on; commit(); }, { style: f.on ? '' : 'opacity:.35', 'aria-pressed': String(f.on) }), iconButton('trash', `Remove ${e.name}`, () => { l.fx.splice(i, 1); commit(); })),
    e.map && h('p.note', { style: 'margin:4px 0 6px' }, 'Which layer steers it'), e.map && chips([['', 'This layer'], ...S.p.layers.filter(x => x !== l && C.VISUAL(x) && x.type !== 'adjust').map(x => [x.id, x.name])], f.map || '', v => { if (v) f.map = v; else delete f.map; commit(); }, true),
    ...Object.entries(e.p).map(([n, d]) => isColor(d) ? colorRow(d[0], () => C.at(f.p[n], local(l)), v => C.setAt(f.p, n, local(l), v)) : control(l, f.p, n, [d[0], d[1], d[2], d[2] - d[1] > 20 ? 1 : .01, d[3]], { path: ['fx', f.id, n] })));
}

// Presets from a file are rebuilt from known effects and plain numbers, so a damaged file cannot break a project.
const okValue = (v, like) => typeof like === 'string' ? /^#[0-9a-f]{6}$/i.test(v) : Number.isFinite(v);
function cleanValue(v, like) {
  if (okValue(v, like)) return v;
  if (!Array.isArray(v?.k) || !v.k.length || v.k.length > 5000) return like;
  const k = v.k.filter(q => Number.isFinite(q?.t) && okValue(q.v, like)).map(q => ({ t: q.t, v: q.v, e: q.e === 'hold' || Array.isArray(q.e) && q.e.length === 4 && q.e.every(Number.isFinite) ? q.e : C.EASES.Smooth })).sort((a, b) => a.t - b.t);
  return k.length ? { k } : like;
}
export function readPresets(text) {
  let d; try { d = JSON.parse(text); } catch {}
  const list = d?.lova === 'presets' && Array.isArray(d.list) ? d.list.slice(0, 200).flatMap(({ name, look } = {}) => {
    if (!look || !Number.isFinite(look.dur) || look.dur <= 0) return [];
    const fx = (Array.isArray(look.fx) ? look.fx : []).filter(f => Object.hasOwn(EFFECTS, f?.type)).map(f => { const n = newFx(f.type); for (const k in n.p) n.p[k] = cleanValue(f.p?.[k], n.p[k]); n.on = f.on !== false; return n; });
    const props = Object.fromEntries(Object.keys(C.PROPS).filter(n => n !== 'speed' && look.props?.[n]?.k).map(n => [n, cleanValue(look.props[n], C.PROPS[n][4])]).filter(([, v]) => C.isAnim(v)));
    return [{ id: C.uid(), name: String(name || 'Preset').slice(0, 80), look: { fx, props, blend: BLENDS.includes(look.blend) ? look.blend : 'normal', dur: look.dur } }];
  }) : [];
  if (!list.length) throw new Error('No Lova presets were found in that file.');
  return list;
}
const sharePresets = (list, name) => saveFile(new File([JSON.stringify({ lova: 'presets', v: 1, list: list.map(({ name, look }) => ({ name, look })) })], (name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Presets') + '.lovapresets', { type: 'application/json' }));

// ---------- Curve editor ----------
function curvePanel(l, { path, from }) {
  const [o, name] = resolve(l, path), p = o?.[name];
  if (!C.isAnim(p)) return { title: 'Speed curve', back: () => openPanel(from?.name, from?.arg), body: note('Add at least two keyframes with the diamond button to shape the motion between them.') };
  const t = local(l), i = Math.max(0, Math.min(p.k.length - 2, p.k.findLastIndex(k => k.t <= t + 1e-4))), k = p.k[i], two = p.k.length > 1;
  const NS = 'http://www.w3.org/2000/svg', el = (n, a) => { const e = document.createElementNS(NS, n); for (const q in a) e.setAttribute(q, a[q]); return e; };
  const svg = el('svg', { viewBox: '-14 -44 128 188', role: 'img', 'aria-label': 'Curve between two keyframes' }); svg.style.aspectRatio = '128/188'; svg.style.maxHeight = '250px';
  const path2 = el('path', { fill: 'none', stroke: '#ff5a4e', 'stroke-width': 3 }), lines = el('path', { fill: 'none', stroke: '#a89d91', 'stroke-width': 1 }), dots = [0, 1].map(() => el('circle', { r: 8, fill: '#ffc24b' }));
  svg.append(el('rect', { x: 0, y: 0, width: 100, height: 100, fill: 'none', stroke: '#3a332d' }), lines, path2, ...dots);
  const show = () => {
    const e = k.e || C.EASES.Smooth, [a, b, c, d] = e === 'hold' ? [0, 0, 1, 0] : e;
    path2.setAttribute('d', e === 'hold' ? 'M0 100H100V0' : `M0 100C${a * 100} ${100 - b * 100} ${c * 100} ${100 - d * 100} 100 0`);
    lines.setAttribute('d', e === 'hold' ? '' : `M0 100L${a * 100} ${100 - b * 100}M100 0L${c * 100} ${100 - d * 100}`);
    dots.forEach((n, j) => { n.setAttribute('cx', [a, c][j] * 100); n.setAttribute('cy', 100 - [b, d][j] * 100); n.style.display = e === 'hold' ? 'none' : ''; });
  };
  let drag = -1;
  const pos = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [q.x / 100, 1 - q.y / 100]; };
  svg.onpointerdown = e => { if (k.e === 'hold') return; const [x, y] = pos(e), c = k.e || C.EASES.Smooth; drag = Math.hypot(x - c[0], y - c[1]) <= Math.hypot(x - c[2], y - c[3]) ? 0 : 1; k.e = [...c]; svg.setPointerCapture(e.pointerId); };
  svg.onpointermove = e => { if (drag < 0) return; const [x, y] = pos(e); k.e[drag * 2] = Math.round(C.clamp(x, 0, 1) * 100) / 100; k.e[drag * 2 + 1] = Math.round(C.clamp(y, -.4, 1.4) * 100) / 100; show(); draw(); };
  svg.onpointerup = svg.onpointercancel = () => { if (drag >= 0) { drag = -1; commit(); } };
  show();
  return {
    title: 'Speed curve', back: () => openPanel(from?.name, from?.arg),
    body: two ? h('div.curve', {}, svg, stack(note(`Between keyframes ${i + 1} and ${i + 2} of ${p.k.length}. Move the playhead to shape another part.`),
      h('div.chips', {}, Object.entries(C.EASES).map(([n, e]) => h('button' + (JSON.stringify(e) === JSON.stringify(k.e) ? '.on' : ''), { onclick: () => { k.e = e; commit(); } }, n))),
      btn('Use for all keyframes', () => { p.k.forEach(x => x.e = C.clone(k.e || C.EASES.Smooth)); commit(); }))) : note('Add a second keyframe, then shape the motion between them here.'),
  };
}

// ---------- Tracking ----------
const TW = 360;
async function runTrack(l) {
  const m = media.get(l.media), pts = l.track?.pick;
  if (!pts?.length) throw new Error('Tap the detail you want to follow first.');
  const from = local(l), fps = Math.min(30, S.p.fps), n = Math.floor((l.dur - from) * fps), out = [];
  if (n < 2) throw new Error('Move the playhead to where the tracking should start.');
  const w = TW, ht = Math.round(TW * m.h / m.w), c = makeCanvas(w, ht), g = c.getContext('2d', { willReadFrequently: true });
  const done = await task('Tracking', 'Following the point.', async (progress, off) => {
    const r = await frameReader(m, TW); let tr;
    try {
      for (let i = 0; i <= n; i++) {
        if (off()) return false;
        const k = from + i / fps; g.drawImage(await r.next(C.sourceTime(l, Math.min(k, l.dur - .001))), 0, 0, w, ht);
        const f = toGray(g.getImageData(0, 0, w, ht).data, w, ht);
        if (!tr) tr = pts.map(p => new PointTracker(f, p[0] * w, p[1] * ht));
        else if (tr.some(q => q.step(f) < .5 || q.x < 0 || q.y < 0 || q.x > w || q.y > ht)) break;
        out.push([Math.round(k * 1000) / 1000, ...tr.flatMap(q => [q.x / w, q.y / ht].map(v => Math.round(v * 1e5) / 1e5))]);
        progress(i / n); if (i % 3 === 2) await new Promise(r => setTimeout(r));
      }
    } finally { await r.close(); }
    return true;
  });
  if (!done) return;
  if (out.length < 3) throw new Error('That point was lost right away. Pick a detail with clear edges.');
  l.track.pts = out; S.mode = null; commit();
  toast(out.length > n ? 'Tracked to the end of the clip.' : `Tracked ${(out.at(-1)[0] - from).toFixed(1)} s, then the point was lost.`);
}
// Frame position, size and angle of the tracked points at one sample.
function trackPose(l, s) {
  const [w, ht] = sizeOf(l), m = C.layerMatrix(S.p, l, l.start + s[0]), p = [];
  for (let i = 1; i < s.length; i += 2) p.push(C.project(S.p, m, (s[i] - .5) * w, (s[i + 1] - .5) * ht));
  const d = p[1] ? [p[1][0] - p[0][0], p[1][1] - p[0][1]] : [1, 0];
  return { x: p.reduce((a, q) => a + q[0], 0) / p.length, y: p.reduce((a, q) => a + q[1], 0) / p.length, size: Math.hypot(...d) || 1, rot: Math.atan2(d[1], d[0]) * 180 / Math.PI };
}
const keysOf = list => ({ k: list.map(([t, v]) => ({ t, v: Math.round(v * 100) / 100, e: C.EASES.Linear })) });
const unwrap = (a, b) => ((a - b + 540) % 360) - 180;
function attach(l, target) {
  const pose = l.track.pts.map(s => [l.start + s[0], trackPose(l, s)]).filter(([t]) => t >= target.start - .05 && t <= target.start + target.dur + .05);
  if (pose.length < 2) throw new Error('That layer is not on screen while the tracked part plays.');
  const p0 = pose[0][1], two = l.track.pts[0].length > 3, s0 = C.at(target.props.scale, 0), r0 = C.at(target.props.rot, 0), key = f => keysOf(pose.map(([t, q]) => [t - target.start, f(q)]));
  target.props.x = key(q => q.x - S.p.w / 2); target.props.y = key(q => q.y - S.p.h / 2);
  if (two) { target.props.scale = key(q => s0 * q.size / p0.size); target.props.rot = key(q => r0 + unwrap(q.rot, p0.rot)); }
  S.sel = target.id; S.panel = null; commit(); toast(`${target.name} now follows the point.`);
}
function stabilize(l) {
  const ref = C.clone(l), pts = l.track.pts, p0 = trackPose(ref, pts[0]), two = pts[0].length > 3, base = n => s => C.at(ref.props[n], s[0]);
  if (two) { l.props.scale = keysOf(pts.map(s => [s[0], base('scale')(s) * p0.size / trackPose(ref, s).size])); l.props.rot = keysOf(pts.map(s => [s[0], base('rot')(s) - unwrap(trackPose(ref, s).rot, p0.rot)])); }
  const half = C.clone(l), off = pts.map(s => { const q = trackPose(half, s); return [s[0], base('x')(s) + p0.x - q.x, base('y')(s) + p0.y - q.y]; });
  l.props.x = keysOf(off.map(o => [o[0], o[1]])); l.props.y = keysOf(off.map(o => [o[0], o[2]])); scaleBy(l, 1.1);
  commit(); toast('Stabilized, with a small zoom to hide the moving edges.');
}

// ---------- AI, captions, beats ----------
async function aiCut(l) {
  if (l.type !== 'image' && l.type !== 'video') throw new Error('Choose a video or picture first.');
  const id = await task('Removing background', 'Keep the app open.', (p, off) => AI.cutSubject(l, media.get(l.media), p, off));
  if (!id) return false;
  l.cutout = id; l.cutFlip = false; commit(); return true;
}
// how: 'keep' shows only the parts, 'hide' removes them, 'copy' puts them on a new layer, 'each' makes one layer per part.
async function useParts(l, mode, parts, how) {
  if (!parts.length) throw new Error('Choose at least one body part.');
  const groups = how === 'each' ? parts.map(p => [p]) : [parts], ids = await task('Separating body parts', 'Keep the app open.', (p, off) => AI.cutParts(l, media.get(l.media), mode, groups, p, off));
  if (!ids) return false;
  if (how === 'keep' || how === 'hide') { l.cutout = ids[0]; l.cutFlip = how === 'hide'; }
  else {
    const made = groups.map((g, i) => { const b = C.clone(l); Object.assign(b, { id: C.uid(), name: g.join(', ').slice(0, 24), cutout: ids[i], cutFlip: false, muted: true, fx: [] }); delete b.group; return b; });
    S.p.layers.splice(S.p.layers.indexOf(l), 0, ...made); S.sel = made[0].id; S.panel = null;
  }
  commit(); return true;
}
async function partsByName(l, names, how) {
  if (l.type !== 'image' && l.type !== 'video') throw new Error('Choose a video or picture with a person in it first.');
  const mode = l.type === 'image' && names.some(n => !(n in AI.PARTS.fast)) ? 'full' : 'fast', wide = { Arms: ['Left arm', 'Right arm'], Legs: ['Left leg', 'Right leg'], Shoes: ['Left shoe', 'Right shoe'] };
  const found = await task('Finding body parts', 'The AI is looking.', () => AI.findParts(l, media.get(l.media), how === 'each' && l.type === 'image' ? 'full' : mode, C.sourceTime(l, local(l))));
  if (!found) return 'Stopped.';
  const want = how === 'each' ? found : names.flatMap(n => wide[n] || n).filter(n => found.includes(n));
  if (!want.length) throw new Error(l.type === 'video' && mode === 'fast' && names.some(n => !(n in AI.PARTS.fast)) ? 'Arms, legs and single clothes can only be separated on pictures.' : 'I could not see that body part here.');
  return await useParts(l, how === 'each' && l.type === 'image' ? 'full' : mode, want, how) ? how === 'each' ? `Made ${want.length} layers: ${want.join(', ').toLowerCase()}.` : `Done with: ${want.join(', ').toLowerCase()}.` : 'Stopped.';
}
async function aiPicture(l, title, fn) {
  if (l?.type !== 'image') throw new Error(`${title} works on pictures. Choose a picture layer first.`);
  const old = media.get(l.media), m = await task(title, 'Keep the app open.', p => fn(old, p));
  if (!m) return false;
  l.cutout = false; scaleBy(l, old.w / m.w); l.media = m.id; commit(); return true;
}
async function movingAreas(l, amount = .5) {
  const m = media.get(l.media), data = await task('Finding movement', 'Watching the clip.', (p, off) => AI.findMovement(l, m, amount, p, off));
  if (!data) return;
  if (!data.some(d => d[1].length)) throw new Error('Nothing seems to move in this clip.');
  const b = C.newLayer('boxes', 'Moving areas', l.start, l.dur, { parent: l.id, boxes: { data, w: m.w, h: m.h, color: '#ffc24b', style: 'corners', label: 'number', links: false, line: Math.max(2, Math.round(Math.max(m.w, m.h) / 400)) } });
  addLayer(b, 'boxes', l);
}
async function colorVideo(l) {
  const id = await task('Colorizing video', 'Keep the app open. This is slow, about five seconds of work for each second of video.', (p, off) => AI.colorizeVideo(l, media.get(l.media), p, off));
  if (id) { l.tint = id; commit(); }
}
async function makeCaptions(language) {
  if (!hasSound(S.p)) throw new Error('Add a video or sound with speech first.');
  const list = await task('Writing captions', 'The AI is listening.', p => AI.captions(mix(S.p, 0, C.duration(S.p)), language, p));
  if (!list) return 0;
  if (!list.length) throw new Error('No speech was found.');
  return addCaptions(list);
}
function addCaptions(list) {
  const group = C.uid(), size = Math.round(S.p.w * .062), look = prefs.captionStyle || { size, stroke: Math.round(size * .09), by: 'word', in: 'pop', inDur: .5 };
  const made = list.map(c => { const d = Math.max(.2, c.to - c.from), x = { ...newText(''), ...look, text: c.text }; x.inDur = Math.min(x.inDur, d * .5); x.outDur = Math.min(x.outDur, d * .4); return C.newLayer('text', c.text.slice(0, 24), c.from, d, { group, text: x }); });
  made.forEach(l => l.props.y = prefs.captionStyle?.y ?? Math.round(S.p.h * .28));
  S.p.layers.unshift(...made); S.sel = made[0].id; S.panel = null; commit(); return made.length;
}
async function importSubs() {
  const [f] = await pick('.srt,.vtt,text/plain,text/vtt,application/x-subrip'); if (!f) return;
  const list = AI.fromSrt(await f.text());
  if (!list.length) throw new Error('No captions were found in that file. Use an SRT or VTT file.');
  toast(`Added ${addCaptions(list)} captions.`);
}
async function exportSubs() {
  const groups = new Set(S.p.layers.filter(l => l.type === 'text' && l.group).map(l => l.group)), list = S.p.layers.filter(l => l.type === 'text' && groups.has(l.group)).sort((a, b) => a.start - b.start).map(l => ({ from: l.start, to: l.start + l.dur, text: l.text.text }));
  if (!list.length) throw new Error('There are no captions to export yet.');
  await saveFile(new File([AI.toSrt(list)], S.p.name + '.srt', { type: 'text/plain' }));
}
function cutSilences() {
  if (!hasSound(S.p)) throw new Error('Add a video or recording with speech first.');
  const end = C.duration(S.p), [L] = mix(S.p, 0, end), g = AI.silences(L, RATE);
  if (!g.length) throw new Error('No pauses were found.');
  C.cutOut(S.p, g); S.sel = null; S.t = Math.min(S.t, C.duration(S.p)); commit();
  return `Cut ${g.length} pause${g.length > 1 ? 's' : ''}, ${g.reduce((a, [x, y]) => a + y - x, 0).toFixed(1)} seconds in total.`;
}
async function splitScenes(l) {
  if (l?.type !== 'video') throw new Error('Choose a video clip first.');
  const at = await task('Finding cuts', 'Looking for new shots.', (p, off) => AI.sceneCuts(l, media.get(l.media), p, off));
  if (!at) return 'Stopped.';
  let c = l, n = 0; for (const t of at) { const b = C.split(S.p, c, t); if (b) { c = b; n++; } }
  commit(); return n ? `Split into ${n + 1} shots.` : 'This clip is one single shot.';
}
async function followFace(l) {
  const pts = await task('Following the face', 'Keep the app open.', (p, off) => AI.followFace(l, media.get(l.media), p, off));
  if (!pts) return;
  if (pts.length < 3) throw new Error('No face was found in this clip.');
  l.track = { pick: [], pts, face: true }; S.mode = null; commit(); toast('Face followed. Now attach a layer to it.');
}
function findBeats() {
  const songs = S.p.layers.filter(l => l.type === 'audio' && !l.muted && !l.hidden), end = C.duration(S.p);
  if (!hasSound(S.p)) throw new Error('Add music first.');
  const [L, R] = mix(songs.length ? { ...S.p, layers: songs } : S.p, 0, end);
  for (let i = 0; i < L.length; i++) L[i] = (L[i] + R[i]) / 2;
  const b = beats(L, RATE);
  if (b.length < 2) throw new Error('No clear beat was found in this sound.');
  return b;
}
function beatCut() {
  const b = findBeats(), clips = S.p.layers.filter(l => l.type === 'video' || l.type === 'image'), thin = b.filter((t, i) => { let last = -1; for (let j = 0; j <= i; j++) if (b[j] - last >= .45) last = b[j]; return last === t; });
  if (!clips.length) throw new Error('Add a video or picture to cut.');
  if (clips.length > 1 && S.p.layers.some(l => l.type === 'audio')) {
    const order = [...clips].sort((a, c) => a.start - c.start), marks = [0, ...thin.filter(t => t > .3)], every = Math.max(1, Math.floor((marks.length - 1) / order.length)) > 1 ? 2 : 1;
    order.forEach((l, i) => { const a = marks[i * every], e = marks[(i + 1) * every]; if (a === undefined || e === undefined) return; l.start = a; l.dur = Math.max(.1, Math.min(e - a, C.maxDur(l, media.get(l.media)?.dur))); });
    commit(); return `Lined up ${order.length} clips with the beat.`;
  }
  let l = sel() && clips.includes(sel()) ? sel() : clips[0], n = 0;
  for (const t of thin) { const next = C.split(S.p, l, t); if (next) { l = next; if (++n % 2) scaleBy(l, 1.15); else scaleBy(l, 1 / 1.15); } }
  S.sel = l.id; commit(); return `Made ${n} cuts on the beat.`;
}
function beatFx(type) {
  const b = findBeats(), l = spanning('adjust', 'Beat ' + type), [n, rest, peak] = { flash: ['amount', 0, .7], shake: ['amount', 0, 90], punch: ['zoom', 1, 1.14] }[type], k = [{ t: 0, v: rest, e: 'hold' }];
  b.forEach((t, i) => { const gap = (b[i + 1] ?? t + .5) - t; if (t < .02) k.length = 0; k.push({ t, v: peak, e: C.EASES['Ease out'] }, { t: t + Math.min(.28, gap * .7), v: rest, e: 'hold' }); });
  const f = newFx(type, { [n]: { k } }); if (type === 'shake') Object.assign(f.p, { twist: 0, zoom: 1.06, speed: 22 });
  l.fx.push(f); addLayer(l); return `Added a ${type} on ${b.length} beats.`;
}

// ---------- Assistant ----------
const log = [], part = {}; // part: what the AI found, per layer
const targets = c => {
  const v = S.p.layers.filter(l => C.VISUAL(l) && l.type !== 'adjust'), l = sel();
  const list = c.all ? v : l && C.VISUAL(l) ? [l] : [v.find(l => C.active(l, S.t) && l.type !== 'text') || v.find(l => C.active(l, S.t)) || v.at(-1)].filter(Boolean);
  if (!list.length) throw new Error('Add a clip first, then ask me again.');
  return list;
};
const timed = c => { const t = c.all ? S.p.layers.filter(C.TIMED) : sel() && C.TIMED(sel()) ? [sel()] : S.p.layers.filter(l => C.TIMED(l) && C.active(l, S.t)).slice(0, 1); if (!t.length) throw new Error('Choose a video or sound clip first.'); return t; };
const run = {
  undo: () => (travel(-1), 'Undone.'), redo: () => (travel(1), 'Redone.'),
  captions: async () => { const n = await makeCaptions('en'); return n ? `Added ${n} captions.` : 'Stopped.'; },
  cutout: async c => await aiCut(targets(c)[0]) ? 'Background removed.' : 'Stopped.',
  parts: async c => partsByName(targets(c)[0], c.parts, c.how), silences: () => cutSilences(), scenes: c => splitScenes(targets(c)[0]),
  upscale: async c => await aiPicture(targets(c)[0], 'Upscaling', AI.upscale) ? 'Upscaled 4 times.' : 'Stopped.',
  colorize: async c => await aiPicture(targets(c)[0], 'Colorizing', AI.colorize) ? 'Colorized.' : 'Stopped.',
  track: c => { const l = targets(c)[0]; if (l.type !== 'video') throw new Error('Choose a video clip to stabilize.'); select(l.id); openPanel('track'); S.mode = { type: 'track' }; return 'Tap a still detail in the video, then press Track and Stabilize.'; },
  beatcut: () => beatCut(), beatfx: c => beatFx(c.fx), beats: () => { const b = findBeats(); S.p.markers = b; commit(); return `Marked ${b.length} beats on the timeline.`; },
  ratio: c => { const k = 1080 / Math.min(c.w, c.h); setSize(Math.round(c.w * k / 2) * 2, Math.round(c.h * k / 2) * 2); return `The frame is now ${c.w}:${c.h}.`; },
  export: () => { openPanel('export'); return 'Pick a size, then press Export.'; },
  text: c => { addText(c.text, null); return `Added the text "${c.text}".`; },
  reverse: c => { timed(c).forEach(C.reverse); commit(); return 'Reversed.'; },
  speed: c => { timed(c).forEach(l => { l.props.speed = C.at(l.props.speed, 0) || 1; C.setSpeed(l, c.v, media.get(l.media)?.dur); }); commit(); return c.v ? `Speed is now ${Math.round(c.v * 100)}%.` : 'Frozen on this frame.'; },
  ramp: c => { timed(c).forEach(ramp); commit(); return 'Added a speed ramp: fast, slow, fast.'; },
  volume: c => { timed(c).forEach(l => l.props.volume = C.clamp(c.v, 0, 200)); commit(); return `Volume is now ${c.v}%.`; },
  nofx: c => { let n = 0; targets(c).forEach(l => { const k = l.fx.length; l.fx = c.type ? l.fx.filter(f => f.type !== c.type) : []; n += k - l.fx.length; }); commit(); return n ? `Removed ${n} effect${n > 1 ? 's' : ''}.` : 'There was no such effect to remove.'; },
  delete: () => { const l = sel(); if (!l) throw new Error('Select the clip you want to delete first.'); remove(l); return `Deleted ${l.name}. You can undo this.`; },
  split: c => { const n = targets(c).filter(l => splitAt(l, S.t)).length; commit(); if (!n) throw new Error('Move the playhead inside the clip first.'); return 'Split at the playhead.'; },
  duplicate: c => (duplicate(targets(c)[0]), 'Duplicated.'),
  fit: c => { targets(c).forEach(l => fit(l, c.fill)); commit(); return c.fill ? 'It now fills the frame.' : 'It now fits inside the frame.'; },
  prop: c => { targets(c).forEach(l => setProp(l, c.name, c.v)); commit(); return `${C.PROPS[c.name][0].replace(' %', '')} is now ${c.v}.`; },
  scale: c => { targets(c).forEach(l => scaleBy(l, c.v)); commit(); return 'Resized.'; },
  preset: c => { targets(c).forEach(l => applyPreset(l, c.name)); commit(); return `Added "${c.name}".`; },
  fx: c => { targets(c).forEach(l => l.fx.push(newFx(c.type, c.over))); commit(); return `Added ${EFFECTS[c.type].name.toLowerCase()}.`; },
};
export async function assist(text) {
  const out = [];
  for (const s of steps(text)) {
    const c = parse(s);
    if (!c) { out.push(`I did not understand "${s}". Try something like "add glow" or "slow motion 50%".`); continue; }
    try { out.push(await run[c.do](c)); } catch (e) { if (e.message !== 'cancelled') out.push(e.message); }
  }
  return out;
}
function ramp(l) { const d = l.dur; l.props.speed = { k: [[0, 2], [.35, 2], [.45, .3], [.7, .3], [.8, 2]].map(([t, v]) => ({ t: t * d, v, e: C.EASES.Smooth })) }; }

// ---------- Panels ----------
let cat = { fx: 'Blur', presets: 'Looks' }, out = { height: 1080, fps: 0, quality: .1 }, lang = 'en';
const P = {
  transform: l => ({ title: 'Transform', body: [bar(btn('Fit', () => { fit(l); commit(); }), btn('Fill', () => { fit(l, true); commit(); }), btn('Reset', () => { for (const n of ['x', 'y', 'z', 'rot', 'rx', 'ry', 'ax', 'ay']) l.props[n] = 0; l.props.opacity = 100; fit(l); commit(); })),
    ...props(l, ['x', 'y', 'scale', 'rot', ...(l.type === 'null' ? [] : ['opacity']), 'z', 'rx', 'ry', 'ax', 'ay']), l.type !== 'null' && l.type !== 'model' && plain(l, l, 'depth', ['3D thickness', 0, 300, 1, 0]), plain(l, l, 'mblur', ['Motion blur', 0, 1, .01, 0]), S.p.layers.some(x => x.type === 'camera') && chips([[false, 'Moves with camera'], [true, 'Ignores camera']], !!l.flat, v => { l.flat = v; commit(); })] }),
  camera: l => ({ title: '3D camera', body: [note('Give layers a different Depth Z in Transform, then animate these for parallax.'), ...props(l, ['x', 'y', 'z', 'rx', 'ry', 'rot', 'scale'])] }),
  speed: l => ({ title: 'Speed', body: [h('div.chips.scroll', {}, [.25, .5, 1, 1.5, 2, 4].map(v => btn(v + '×', () => { l.props.speed = C.at(l.props.speed, 0) || 1; C.setSpeed(l, v, media.get(l.media)?.dur); commit(); }))),
    control(l, l.props, 'speed', C.PROPS.speed, { path: ['props', 'speed'], set: v => C.setSpeed(l, v, media.get(l.media)?.dur) }), C.TIMED(l) ? chips([[0, 'Pitch follows speed'], [1, 'Keep the pitch']], (l.afx ||= {}).keep || 0, v => { l.afx.keep = v; commit(); }) : null, bar(btn('Reverse', () => { C.reverse(l); commit(); }), btn('Speed ramp', () => { ramp(l); commit(); }), btn('Freeze here', () => { const b = splitAt(l, S.t); if (!b) return toast('Move the playhead inside the clip first.'); b.props.speed = 0; b.dur = Math.max(1, b.dur); b.muted = true; commit(); })), h('p.note', { style: 'margin-top:12px' }, 'Tap the diamond in two places to draw a speed curve. Negative speed plays backwards.')] }),
  volume: l => ({ title: 'Volume', body: [chips([[false, 'Sound on'], [true, 'Muted']], !!l.muted, v => { l.muted = v; commit(); }), ...props(l, ['volume']), ...(l.comp ? [] : [plain(l, l.afx ||= {}, 'pitch', ['Pitch', -12, 12, 1, 0]), ...Object.entries({ reverb: 'Reverb', echo: 'Echo', bass: 'Bass boost', muffle: 'Muffled', phone: 'Phone voice', wide: 'Wide', robot: 'Robot', tremolo: 'Tremble', crush: 'Old game' }).map(([k, n]) => plain(l, l.afx, k, [n, 0, 1, .01, 0]))]), plain(l, l, 'fadeIn', ['Fade in (s)', 0, 5, .1, 0]), plain(l, l, 'fadeOut', ['Fade out (s)', 0, 5, .1, 0]),
    l.type === 'video' && btn('Separate sound from video', () => { const a = C.clone(l); Object.assign(a, { id: C.uid(), type: 'audio', name: l.name + ' sound', fx: [], masks: [], pins: [] }); delete a.group; l.muted = true; S.p.layers.push(a); commit(); toast('The sound is now its own layer.'); })] }),
  blend: l => ({ title: 'Blend mode', body: l.type === 'adjust' ? note('An adjustment layer changes everything below it. Use its opacity in Effects to soften it.') : [chips(BLENDS, l.blend, v => { l.blend = v; commit(); }), ...props(l, ['opacity'])] }),
  fx: l => ({ title: 'Effects', actions: btn('Add effect', () => openPanel('fxadd'), '.hot'), body: [l.type === 'adjust' && note('Effects here change every layer below.'), l.type === 'adjust' && props(l, ['opacity'])[0], l.fx.length ? l.fx.map(f => fxCard(l, f)) : note('No effects yet. Press Add effect to browse them.')] }),
  fxadd: l => {
    const box = h('div'), show = ids => box.replaceChildren(ids.length ? picGrid(ids, (x, id) => { x.fx.push(newFx(id)); return 1.3; }, id => EFFECTS[id].name, id => { l.fx.push(newFx(id)); S.panel = { name: 'fx' }; commit(); }, star) : note('Nothing here yet.'));
    const star = id => { const b = h('span.fav' + (prefs.favs.includes(id) ? '.on' : ''), { role: 'button', tabIndex: 0, 'aria-label': `Favorite ${EFFECTS[id].name}`, onclick: safe(async e => { e.stopPropagation(); const k = prefs.favs.indexOf(id); if (k >= 0) prefs.favs.splice(k, 1); else prefs.favs.push(id); b.classList.toggle('on', k < 0); await savePrefs(); }) }, '★'); return b; };
    const byCat = () => cat.fx === 'Favorites' ? prefs.favs.filter(id => EFFECTS[id]) : CATEGORIES[cat.fx];
    show(byCat()); let wait;
    return { title: 'Add effect', back: () => openPanel('fx'), body: [h('input', { type: 'text', placeholder: `Search ${Object.keys(EFFECTS).length} effects`, 'aria-label': 'Search effects', style: 'margin-bottom:12px', oninput: e => { clearTimeout(wait); wait = setTimeout(() => { const q = e.target.value.trim().toLowerCase(); show(q ? Object.keys(EFFECTS).filter(id => (EFFECTS[id].name + ' ' + EFFECTS[id].cat).toLowerCase().includes(q)).slice(0, 24) : byCat()); }, 200); } }),
      chips(['Favorites', ...Object.keys(CATEGORIES)], cat.fx, c => { cat.fx = c; renderPanel(); }, true), box] };
  },
  presets: l => { const cs = [...new Set(PRESETS.map(p => p[1]))]; const save = async () => { const look = C.lookOf(l); if (!look.fx.length && !Object.keys(look.props).length) throw new Error('Add an effect or some keyframes first, then save them as a preset.'); const name = await promptText('Preset name', l.name); if (!name) return; prefs.mine.push({ id: C.uid(), name, look }); await savePrefs(); cat.presets = 'Mine'; renderPanel(); toast('Saved to Mine. It works on any layer, in any project.'); };
    const mine = () => prefs.mine.length ? stack(...prefs.mine.map(m => bar(btn(m.name, () => { C.applyLookTo(l, m.look); commit(); toast(`Added ${m.name}.`); }), h('button', { style: 'flex:none', 'aria-label': `Share preset ${m.name}`, onclick: safe(() => sharePresets([m], m.name)) }, icon('export')), h('button', { style: 'flex:none', 'aria-label': `Delete preset ${m.name}`, onclick: safe(async () => { prefs.mine = prefs.mine.filter(x => x !== m); await savePrefs(); renderPanel(); }) }, icon('trash'))))) : note('Save the effects and keyframes of any layer here, then use them again with one tap.');
    const files = bar(btn('Open preset file', async () => { const [f] = await pick('.lovapresets,application/json'); if (!f) return; const got = readPresets(await f.text()); prefs.mine.push(...got); await savePrefs(); renderPanel(); toast(`Added ${got.length} to Mine.`); }), prefs.mine.length > 1 && btn('Share all', () => sharePresets(prefs.mine, 'My Lova presets')));
    const grid = h('div'), list = q => PRESETS.filter(p => q ? [p[0], p[1], ...p[2].map(f => EFFECTS[f[0]].name)].join(' ').toLowerCase().includes(q) : p[1] === cat.presets).slice(0, 30); let wait;
    const show = q => grid.replaceChildren(cat.presets === 'Mine' && !q ? stack(mine(), files) : list(q).length ? cards(list(q)) : note('Nothing here yet.'));
    const cards = ps => picGrid(ps, (x, p) => { const keep = S.p; try { S.p = { w: 660, h: 450 }; applyPreset(x, p[0]); } finally { S.p = keep; } return p[0].match(/out|close/i) && !p[0].includes('in &') ? 1.85 : .16; }, p => p[0], p => { applyPreset(l, p[0]); commit(); toast(`Added ${p[0]}.`); });
    show('');
    return { title: 'Presets', actions: [btn('Save', save), l.fx.length > 0 && btn('Clear', () => { l.fx = []; commit(); })], body: [h('input', { type: 'text', placeholder: `Search ${PRESETS.length} presets`, 'aria-label': 'Search presets', style: 'margin-bottom:12px', oninput: e => { clearTimeout(wait); wait = setTimeout(() => show(e.target.value.trim().toLowerCase()), 200); } }), chips(['Mine', ...cs], cat.presets, c => { cat.presets = c; renderPanel(); }, true), grid] }; },
  keys: l => ({ title: 'Keyframes', body: [note(`${C.keyTimes(l).length} keyframes on this layer. Stretching keeps the first one in place.`), chips([[0, 'Rows off'], [1, 'Rows for this layer'], [2, 'Rows for all layers']], S.rows, v => { S.rows = v; refreshAll(); }), h('div.chips', {}, [[.5, '2× faster'], [.75, 'A bit faster'], [1.25, 'A bit slower'], [2, '2× slower']].map(([k, n]) => btn(n, () => { C.stretchKeys(l, k); commit(); }))), bar(btn('Play backwards', () => { C.flipKeys(l); commit(); }), btn('Remove all', () => { const t = local(l); C.animated(l).forEach(o => Object.keys(o).forEach(n => { if (C.isAnim(o[n])) o[n] = C.at(o[n], t); })); S.panel = null; commit(); }))] }),
  link: l => { const others = S.p.layers.filter(x => x !== l && C.MOVABLE(x) && C.canParent(S.p, l, x)), i = S.p.layers.indexOf(l), above = S.p.layers[i - 1]; return { title: 'Link', body: [h('h3.note', {}, 'Moves together with'), chips([['', 'Nothing'], ...others.map(o => [o.id, o.name])], l.parent || '', id => { if (id) l.parent = id; else delete l.parent; commit(); }), C.VISUAL(l) && h('h3.note', {}, 'Shape from the layer above'), C.VISUAL(l) && (above && C.VISUAL(above) && above.type !== 'adjust' || l.matteBy ? chips([['', 'Off'], ...MATTES], l.matteBy || '', v => { if (v) l.matteBy = v; else delete l.matteBy; commit(); }) : note('Put a text, shape or picture directly above this layer to use it as a stencil.'))] }; },
  parts: l => {
    const m = media.get(l.media), still = l.type === 'image', st = part[l.id] ||= { mode: still ? 'full' : 'fast', found: null, on: [] };
    const look = async () => { const f = await task('Finding body parts', 'The AI is looking at this picture.', () => AI.findParts(l, m, st.mode, C.sourceTime(l, local(l)))); if (!f) return; st.found = f; st.on = []; renderPanel(); if (!f.length) toast('No person was found here.'); };
    return { title: 'AI body parts', body: [note('Separates a person into parts, so you can keep, hide or edit each one. Works best when the person is clear and close.'),
      still && chips([['full', 'Detailed'], ['fast', 'Fast']], st.mode, v => { Object.assign(st, { mode: v, found: null, on: [] }); renderPanel(); }), btn(st.found ? 'Look again' : 'Find body parts', look, st.found ? '' : '.hot'),
      st.found?.length > 0 && h('div', { style: 'margin-top:14px' }, h('div.chips', {}, st.found.map(n => h('button' + (st.on.includes(n) ? '.on' : ''), { 'aria-pressed': String(st.on.includes(n)), onclick: () => { st.on = st.on.includes(n) ? st.on.filter(x => x !== n) : [...st.on, n]; renderPanel(); } }, n))),
        h('div.grid', { style: 'grid-template-columns:1fr 1fr' }, ...[['keep', 'Keep only these'], ['hide', 'Hide these'], ['copy', 'Copy to new layer']].map(([k, n]) => h('button', { disabled: !st.on.length, onclick: safe(() => useParts(l, st.mode, st.on, k)) }, n)), btn('Separate every part', () => useParts(l, st.mode, st.found, 'each'), '.hot'))),
      l.cutout && h('div', { style: 'margin-top:14px' }, btn('Show the whole picture again', () => { l.cutout = false; l.cutFlip = false; commit(); })), !still && h('p.note', { style: 'margin-top:12px' }, 'On video this separates hair, face, body skin, clothes and accessories. Arms, legs and single clothes work on pictures.')] };
  },
  look: () => ({ title: 'Look & layout', body: [h('h3.note', {}, 'Theme'), h('div.grid', {}, [...Object.entries(THEMES), ...(prefs.own ? [['Mine', themeOf('Mine')]] : [])].map(([n, c]) => h('button.theme' + (n === prefs.theme ? '.on' : ''), { 'aria-pressed': String(n === prefs.theme), onclick: safe(async () => { prefs.theme = n; await savePrefs(); dispatchEvent(new Event('lovalook')); renderPanel(); }) }, h('i', {}, [0, 2, 6, 7].map(i => h('b', { style: { background: c[i] } }))), n))), ownTheme(), h('h3.note', { style: 'margin-top:14px' }, 'Language'), chips([['', 'Automatic'], ...LANGS], prefs.lang, async v => { prefs.lang = v; await savePrefs(); dispatchEvent(new Event('lovalook')); refreshAll(); }, true), h('h3.note', {}, 'When trimming the start'), chips([[false, 'Keyframes stay in time'], [true, 'Keyframes move along']], prefs.stay, async v => { prefs.stay = v; await savePrefs(); renderPanel(); }), h('h3.note', { style: 'margin-top:14px' }, 'Layout'), chips(Object.entries(LAYOUTS), prefs.layout, async v => { prefs.layout = v; await savePrefs(); dispatchEvent(new Event('lovalook')); renderPanel(); }), h('h3.note', {}, 'Preview quality'), chips([[0, 'Auto'], [1, 'Full'], [.5, 'Half'], [.25, 'Quarter']], prefs.quality, async v => { prefs.quality = v; S.auto = 1; await savePrefs(); layoutStage(); renderPanel(); }), note('Lower it if playback stutters. Exports always use full quality.')] }),
  curve: curvePanel,
  group: l => { const on = S.pickSet ||= new Set(l ? [l.id] : []); [...on].forEach(id => S.p.layers.some(x => x.id === id) || on.delete(id)); return { title: 'Group', body: [note('Choose the layers to put together. A group moves, fades and gets effects as one, and you can open it to edit inside.'), h('div.chips', {}, S.p.layers.map(x => h('button' + (on.has(x.id) ? '.on' : ''), { 'aria-pressed': String(on.has(x.id)), onclick: () => { on.delete(x.id) || on.add(x.id); renderPanel(); } }, x.name))),
    h('button.hot', { disabled: !on.size, onclick: safe(() => { const g = C.groupLayers(S.p, on, 'Group ' + (C.everyLayer(S.root).filter(x => x.comp).length + 1)); S.pickSet = null; S.sel = g.id; S.panel = null; commit(); }) }, `Group ${on.size}`)] }; },
  model: l => { const m = l.model, r = (n, ...d) => plain(l, m, n, d); return { title: '3D model', body: [note('Turn it with Turn Y and Tilt X in Transform.'), r('light', 'Light from', -180, 180, 1, 35), r('bright', 'Brightness', 0, 3, .01, 1), r('shine', 'Shine', 0, 1, .01, 0), r('metal', 'Metal', 0, 1, .01, 0), chips([[false, 'Own colors'], [true, 'One color']], m.paint, v => { m.paint = v; commit(); }), m.paint && colorRow('Color', () => m.color, v => m.color = v)] }; },
  boxes: l => { const x = l.boxes; return { title: 'Moving areas', body: [chips(BOX_STYLES, x.style, v => { x.style = v; commit(); }), h('h3.note', {}, 'Label'), chips(BOX_LABELS, x.label, v => { x.label = v; commit(); }), chips([[false, 'No lines'], [true, 'Connect with lines']], x.links, v => { x.links = v; commit(); }), colorRow('Color', () => x.color, v => x.color = v), plain(l, x, 'line', ['Line width', 1, 40, 1, 4])] }; },
  liquify: l => {
    const st = P.liquify.st ||= { type: 'warp', kind: 0, size: 0 }; if (!st.size) st.size = Math.round(Math.max(...sizeOf(l)) * .16); S.mode = st;
    return { title: 'Liquify', body: [chips(DABS.map((n, i) => [i, cap(n)]), st.kind, v => { st.kind = v; renderPanel(); }, true), plain(l, st, 'size', ['Brush size', 10, 1500, 1, 200]), l.warp && control(l, l.warp.p, 'amount', ['Bend amount', -200, 200, 1, 100], { path: ['warp', 0, 'amount'] }), h('button', { disabled: !l.warp, onclick: () => { delete l.warp; commit(); } }, 'Remove bending'), h('p.note', { style: 'margin-top:12px' }, 'Add keyframes to Bend amount to make the picture move into its new shape.')] };
  },
  cloth: l => { const o = l.cloth, set = (k, v) => { o[k] = v; commit(); }, r = (n, ...d) => plain(l, o, n, d); return { title: 'Cloth', body: [chips([[false, 'Off'], [true, 'On']], !!o, v => { if (v) l.cloth = newCloth(); else delete l.cloth; commit(); }), !o && note('Turns the layer into a sheet of cloth that hangs and blows in the wind.'), o && h('h3.note', {}, 'Held by'), o && chips([['top', 'Top edge'], ['corners', 'Two corners'], ['left', 'Left side'], ['pins', 'Puppet pins']], o.hold, v => set('hold', v)), o?.hold === 'pins' && !l.pins.length && note('Add pins with the Puppet tool first.'), ...(o ? [r('wind', 'Wind', 0, 4, .05, 1), r('gravity', 'Gravity', -2, 4, .05, 1), r('shade', 'Shading', 0, 1, .01, 1)] : [])] }; },
  masks: (l, i = 0) => {
    const m = l.masks[i], [w, ht] = sizeOf(l), add = s => { l.masks.push(C.newMask(s, Math.round(w * .6), Math.round(s === 'ellipse' ? Math.min(w, ht) * .6 : ht * .6), s === 'path' ? { pts: [] } : {})); const n = l.masks.length - 1; S.panel = { name: 'masks', arg: n }; commit(); S.mode = { type: s === 'path' ? 'path' : 'mask', mask: n }; draw(); };
    const room = l.masks.length < C.MAX_MASKS;
    return { title: `Masks ${l.masks.length}/${C.MAX_MASKS}`, body: [bar(...[['rect', '+ Box'], ['ellipse', '+ Oval'], ['path', '+ Draw']].map(([s, n]) => h('button', { disabled: !room, onclick: () => add(s) }, n))), l.masks.length > 1 && h('div', { style: 'height:12px' }), l.masks.length > 1 && chips(l.masks.map((_, j) => [j, `Mask ${j + 1}`]), i, j => { openPanel('masks', j); S.mode = { type: 'mask', mask: j }; draw(); }, true),
      m ? h('div.fx', { style: 'margin-top:12px' }, h('header', {}, h('b', {}, `Mask ${i + 1}`), S.mode?.type === 'path' ? btn('Done', () => { if (m.pts.length < 3) return toast('A drawn mask needs at least 3 points.'); S.mode = { type: 'mask', mask: i }; commit(); }, '.hot') : btn('Move', () => { S.mode = { type: 'mask', mask: i }; draw(); }), iconButton('trash', 'Delete mask', () => { l.masks.splice(i, 1); S.mode = null; S.panel = { name: 'masks', arg: 0 }; commit(); })),
        chips([['add', 'Add'], ['sub', 'Subtract'], ['intersect', 'Intersect']], m.mode, v => { m.mode = v; commit(); }), chips([[false, 'Keep inside'], [true, 'Keep outside']], m.invert, v => { m.invert = v; commit(); }), ...Object.entries(C.MASK_PROPS).filter(([n]) => m.shape !== 'path' || (n !== 'w' && n !== 'h')).map(([n, d]) => control(l, m.p, n, d, { path: ['mask', i, n] }))) : h('p.note', { style: 'margin-top:12px' }, 'A mask shows only part of the layer. Add up to 8 and combine them.')] };
  },
  puppet: l => ({ title: `Puppet pins ${l.pins.length}/${C.MAX_PINS}`, body: [note('Pins you leave alone hold their place. Press Add keyframe, move the playhead, then drag a pin to make it move over time.'), bar(btn(S.mode?.type === 'puppet' ? 'Editing pins' : 'Edit pins', () => { S.mode = { type: 'puppet' }; renderPanel(); draw(); }, S.mode?.type === 'puppet' ? '.on' : ''),
    btn('Add keyframe', () => { if (!l.pins.length) return toast('Add a pin first.'); l.pins.forEach(n => ['dx', 'dy'].forEach(k => { if (!C.isAnim(n[k]) || C.keyAt(n[k], local(l)) < 0) C.toggleKey(n, k, local(l)); })); commit(); }), h('button', { disabled: !l.pins.length, onclick: () => { const i = S.mode?.pin ?? l.pins.length - 1; l.pins.splice(i, 1); if (S.mode) S.mode.pin = undefined; commit(); } }, 'Delete pin'))] }),
  track: l => { const t = l.track, others = S.p.layers.filter(x => x !== l && C.VISUAL(x) && x.type !== 'adjust'); return { title: 'Motion tracking', body: [note('Tap a detail with clear edges in the video. Tracking runs from the playhead to the end of the clip.'),
    bar(btn(S.mode?.type === 'track' ? 'Picking point' : 'Pick point', () => { S.mode = { type: 'track' }; renderPanel(); draw(); }, S.mode?.type === 'track' ? '.on' : ''), h('button.hot', { disabled: !t?.pick?.length, onclick: safe(() => runTrack(l)) }, 'Track')),
    t?.pts && h('div', { style: 'margin-top:16px' }, h('p.note', {}, `Tracked ${t.pts.length} frames. Now choose what to do with it.`), btn('Stabilize this video', () => stabilize(l)), h('h3', { style: 'font-size:14px;margin:16px 0 8px' }, 'Attach a layer to the point'), others.length ? h('div.chips', {}, others.map(o => btn(o.name, () => attach(l, o)))) : note('Add a text, picture or shape first.'))] }; },
  ai: l => { const pic = l.type === 'image'; return { title: 'AI tools', body: [note('These run on your device. Nothing is uploaded and there is nothing to pay.'), h('div.grid', { style: 'grid-template-columns:1fr 1fr' },
    l.cutout ? btn('Show background again', () => { l.cutout = false; commit(); }) : btn('Remove background', () => aiCut(l)), pic && btn('Upscale 4×', () => aiPicture(l, 'Upscaling', AI.upscale)), pic && btn('Colorize', () => aiPicture(l, 'Colorizing', AI.colorize)), btn('Body parts', () => openPanel('parts')), !pic && btn(l.tint ? 'Remove colors' : 'Colorize video', () => { if (!l.tint) return colorVideo(l); delete l.tint; commit(); }), !pic && btn('Moving areas', () => movingAreas(l)), !pic && btn('Follow the face', () => { openPanel('track'); return followFace(l); }), !pic && btn('Split into shots', async () => toast(await splitScenes(l))), !pic && btn('Auto captions', () => openPanel('captions'))),
    h('p.note', { style: 'margin-top:12px' }, pic ? 'Upscaling is for pictures up to 1024 pixels.' : `Works on up to ${AI.CUT_MAX} seconds per clip and takes longer than the clip itself.`)] }; },
  captions: () => ({ title: 'Auto captions', body: [note('The AI listens to your project on this device and adds timed text. Check the words, small mistakes are normal.'), chips(Object.entries(AI.LANGUAGES).map(([n, c]) => [c, n]), lang, v => { lang = v; renderPanel(); }, true), btn('Write captions', async () => { const n = await makeCaptions(lang); if (n) toast(`Added ${n} captions.`); }, '.hot'), h('div', { style: 'height:12px' }), bar(btn('Import SRT', importSubs), btn('Export SRT', exportSubs), btn('Cut silences', () => toast(cutSilences()))), h('p.note', { style: 'margin-top:12px' }, prefs.captionStyle ? 'New captions use your saved style. ' : 'To set your own caption style, edit any text and press Use for captions.', prefs.captionStyle && btn('Reset style', async () => { prefs.captionStyle = null; await savePrefs(); renderPanel(); }))] }),
  beats: () => ({ title: 'Beats', body: [note('Finds the beat in your music.'), h('div.grid', { style: 'grid-template-columns:1fr 1fr' }, btn('Mark beats', () => toast(run.beats())), btn('Cut to the beat', () => toast(beatCut())), btn('Punch on beats', () => toast(beatFx('punch'))), btn('Shake on beats', () => toast(beatFx('shake'))), btn('Flash on beats', () => toast(beatFx('flash'))), h('button', { disabled: !S.p.markers.length, onclick: () => { S.p.markers = []; commit(); } }, 'Clear markers'))] }),
  assistant: () => {
    const i = h('input', { type: 'text', placeholder: 'What should I change?', 'aria-label': 'Ask the assistant', enterKeyHint: 'send', autocomplete: 'off' });
    const go = safe(async text => { if (!text.trim()) return; log.push(['me', text]); const r = await assist(text); r.forEach(x => log.push(['', x])); log.splice(0, log.length - 30); if (!S.panel) S.panel = { name: 'assistant' }; refreshAll(); if (S.panel.name === 'assistant') { const b = document.querySelector('#panel .body'); b.scrollTop = 1e6; } });
    return { title: 'Edit assistant', body: [log.length ? h('div.log', { 'aria-live': 'polite' }, log.map(([w, t]) => h('p' + (w ? '.me' : ''), {}, t))) : note('Tell me what to change and I will edit for you. I understand editing requests in English and work offline.'), h('div.chips.scroll', {}, EXAMPLES.map(e => h('button', { onclick: () => go(e) }, e))), h('form.ask', { onsubmit: e => { e.preventDefault(); go(i.value); } }, i, h('button.hot', {}, 'Send'))] };
  },
  text: l => { const x = l.text, t = h('textarea', { rows: 2, value: x.text, 'aria-label': 'Text', oninput: () => { x.text = t.value; l.name = t.value.split('\n')[0].slice(0, 24) || 'Text'; draw(); }, onchange: () => commit() }); return { title: 'Text', body: [t, h('div', { style: 'height:12px' }),
    h('div.chips.scroll', {}, Object.keys(FONTS).map(f => h('button' + (f === x.font ? '.on' : ''), { style: { fontFamily: FONTS[f] }, onclick: () => { x.font = f; commit(); } }, f)), btn('+ Add font', async () => { const [f] = await pick('.ttf,.otf,.woff,.woff2,font/*'); if (f) { x.font = await importFont(f); commit(); } })), chips([['left', 'Left'], ['center', 'Center'], ['right', 'Right']], x.align, v => { x.align = v; commit(); }),
    h('div.chips', {}, [['Bold', x.weight > 500, () => x.weight = x.weight > 500 ? 400 : 800], ['Italic', x.italic, () => x.italic = !x.italic], ['Box', x.box, () => x.box = !x.box]].map(([n, on, fn]) => h('button' + (on ? '.on' : ''), { 'aria-pressed': String(on), onclick: () => { fn(); commit(); } }, n))),
    plain(l, x, 'size', ['Size', 10, 600, 1, 120]), colorRow('Color', () => x.color, v => x.color = v), x.box && colorRow('Box color', () => x.boxColor, v => x.boxColor = v), plain(l, x, 'stroke', ['Outline', 0, 60, 1, 0]), x.stroke > 0 && colorRow('Outline color', () => x.strokeColor, v => x.strokeColor = v), plain(l, x, 'spacing', ['Letter spacing', -20, 100, 1, 0]), plain(l, x, 'line', ['Line height', .6, 3, .05, 1.15]), plain(l, l, 'depth', ['3D thickness', 0, 300, 1, 0]), btn('Use for captions', async () => { const { text, ...look } = C.clone(x); prefs.captionStyle = { ...look, y: C.at(l.props.y, local(l)) }; await savePrefs(); toast('New captions will look like this.'); })] }; },
  textanim: l => { const x = l.text, set = (k, v) => { x[k] = v; commit(); if (k === 'in') seek(l.start + x.inDur * .55); }; return { title: 'Animate text', body: [h('h3.note', {}, 'Move by'), chips([['char', 'Letter'], ['word', 'Word'], ['line', 'Line']], x.by, v => set('by', v)), h('h3.note', {}, 'Coming in'), chips(Object.keys(TEXT_ANIMS), x.in, v => set('in', v), true), h('h3.note', {}, 'Going out'), chips(Object.keys(TEXT_ANIMS), x.out, v => set('out', v), true), h('h3.note', {}, 'While on screen'), chips(Object.keys(TEXT_LOOPS), x.loop, v => set('loop', v), true),
    plain(l, x, 'inDur', ['In time (s)', .1, 5, .1, .8]), plain(l, x, 'outDur', ['Out time (s)', .1, 5, .1, .6])] }; },
  shapes: () => ({ title: 'Add shape', body: h('div.grid', {}, SHAPES.map(s => btn(cap(s), () => addShape(s)))) }),
  shape: l => { const x = l.shape; return { title: 'Shape', body: [chips(SHAPES, x.kind, v => { x.kind = v; if (l.name === l.name.toLowerCase()) l.name = v; commit(); }, true), colorRow('Fill', () => x.color, v => x.color = v), plain(l, x, 'w', ['Width', 4, 2400, 1, 500]), plain(l, x, 'h', ['Height', 4, 2400, 1, 500]), x.kind === 'rectangle' && plain(l, x, 'round', ['Corners', 0, 600, 1, 0]), /polygon|star/.test(x.kind) && plain(l, x, 'sides', ['Points', 3, 24, 1, 6]), plain(l, x, 'stroke', ['Outline', 0, 100, 1, 0]), x.stroke > 0 && colorRow('Outline color', () => x.strokeColor, v => x.strokeColor = v)] }; },
  solid: l => ({ title: 'Solid color', body: colorRow('Color', () => l.color, v => l.color = v) }),
  project: () => { const p = S.p, i = h('input', { type: 'text', value: p.name, maxLength: 80, 'aria-label': 'Project name', onchange: () => { p.name = i.value.trim() || p.name; commit(); } }); return { title: 'Project', body: [i, h('h3.note', { style: 'margin-top:14px' }, 'Frame'), chips([...RATIOS.map(r => [r[0], r[0]]), ['custom', 'Custom']], RATIOS.find(r => r[1] === p.w && r[2] === p.h)?.[0] || 'custom', async v => { const r = RATIOS.find(r => r[0] === v), s = r ? [r[1], r[2]] : await askSize(p.w, p.h); if (s) setSize(...s); }), h('h3.note', {}, 'Frames per second'), chips([24, 25, 30, 50, 60], p.fps, v => { p.fps = v; commit(); }), colorRow('Background', () => p.bg, v => p.bg = v), h('div', { style: 'height:10px' }), bar(btn('Save as my default', async () => { prefs.fps = p.fps; prefs.bg = p.bg; prefs.size = [p.w, p.h]; await savePrefs(); toast('New projects will start like this. Your size is on the home screen.'); }), btn('Save backup file', () => saveFile(makeBackup(S.root)))), h('p.note', { style: 'margin-top:12px' }, 'Projects save automatically on this device. ', h('a', { href: 'LICENSES.txt', target: '_blank', style: 'color:inherit' }, 'Open-source licenses'))] }; },
  export: () => { const p = S.root, k = out.height / Math.min(p.w, p.h), fps = out.fps || p.fps, w = Math.round(p.w * k / 2) * 2, ht = Math.round(p.h * k / 2) * 2, mb = (w * ht * fps * out.quality + 192000) * C.duration(p) / 8e6; return { title: 'Export', body: [h('h3.note', {}, 'Size'), chips([[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']], out.height, v => { out.height = v; renderPanel(); }), h('h3.note', {}, 'Frames per second'), chips([24, 30, 60], fps, v => { out.fps = v; renderPanel(); }), h('h3.note', {}, 'Quality'), chips([[.06, 'Small file'], [.1, 'Good'], [.18, 'Best']], out.quality, v => { out.quality = v; renderPanel(); }),
    note(`${w}×${ht}, about ${Math.max(1, Math.round(mb))} MB. No watermark.`), btn('Export video', () => runExport({ height: out.height, fps, quality: out.quality }), '.hot')] }; },
};
function ownTheme() {
  const now = prefs.own || [0, 4, 6, 7].map(i => themeOf(prefs.theme)[i]), box = h('div.wrap', { style: 'margin-top:12px' }, h('span.note', { style: 'margin:0' }, 'Your own'), ['Background', 'Text', 'Buttons', 'Keyframes'].map((n, i) => { const c = h('input', { type: 'color', value: now[i], 'aria-label': n, title: n, oninput: () => { now[i] = c.value; prefs.own = [...now]; prefs.theme = 'Mine'; dispatchEvent(new Event('lovalook')); }, onchange: safe(async () => { await savePrefs(); renderPanel(); }) }); return c; }));
  return box;
}
const FREE = new Set(['group', 'look', 'shapes', 'captions', 'beats', 'assistant', 'project', 'export']); // panels that need no selected layer
export function buildPanel({ name, arg }, l) { return P[name] && (l || FREE.has(name)) ? P[name](l, arg) : null; }

async function renderFile(title, p, options) {
  let r;
  return task(title, 'Keep the app open.', async (progress, off) => {
    S.busy = true; dropPreview();
    r = new Renderer(document.createElement('canvas'));
    try { return await exportVideo(p, options, r, progress, off); } finally { r.destroy(); S.busy = false; layoutStage(); draw(); }
  });
}
async function runExport(options) {
  const file = await renderFile('Exporting video', S.root, options);
  if (!file) return;
  const url = URL.createObjectURL(file), v = h('video', { src: url, controls: true, playsInline: true, loop: true, 'aria-label': 'Your finished video' });
  await dialog(done => [h('h2', {}, 'Your video is ready'), v, h('p', {}, `${file.name}, ${(file.size / 1e6).toFixed(1)} MB`), h('div.bar', {}, h('button', { onclick: () => done() }, 'Done'), btn(window.webkit?.messageHandlers?.lova ? 'Save or share' : 'Save file', () => saveFile(file), '.hot'))]); // stays open, so it can be shared more than once
  v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
  return file;
}
