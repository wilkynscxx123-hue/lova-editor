// Project model, keyframes, time remapping and layer geometry. No DOM here, so node can test it.
export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const clone = o => JSON.parse(JSON.stringify(o));

// name: [label, min, max, step, default]
export const PROPS = {
  x: ['Position X', -2000, 2000, 1, 0], y: ['Position Y', -2000, 2000, 1, 0], z: ['Depth Z', -3000, 2000, 1, 0],
  scale: ['Scale %', 0, 500, 1, 100], rot: ['Rotation', -720, 720, 1, 0],
  rx: ['Tilt X', -360, 360, 1, 0], ry: ['Turn Y', -360, 360, 1, 0],
  ax: ['Anchor X', -1000, 1000, 1, 0], ay: ['Anchor Y', -1000, 1000, 1, 0],
  opacity: ['Opacity %', 0, 100, 1, 100], speed: ['Speed', -4, 8, 0.05, 1], volume: ['Volume %', 0, 200, 1, 100],
};
export const MASK_PROPS = {
  x: ['Position X', -2000, 2000, 1, 0], y: ['Position Y', -2000, 2000, 1, 0],
  w: ['Width', 0, 4000, 1, 400], h: ['Height', 0, 4000, 1, 400], rot: ['Rotation', -360, 360, 1, 0],
  feather: ['Feather', 0, 400, 1, 0], expand: ['Expand', -400, 400, 1, 0], opacity: ['Opacity %', 0, 100, 1, 100],
};
export const MAX_MASKS = 8, MAX_PINS = 12, MAX_PATH = 32;
export const EASES = {
  Linear: [0, 0, 1, 1], Smooth: [.42, 0, .58, 1], 'Ease in': [.6, 0, 1, .6], 'Ease out': [0, .4, .3, 1],
  Snap: [.85, 0, .1, 1], Overshoot: [.3, 0, .3, 1.5], Anticipate: [.7, -.5, .7, 1], Hold: 'hold',
};

export function bezier([x1, y1, x2, y2], x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x1 === y1 && x2 === y2) return x;
  const f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; f(x1, x2, m) < x ? lo = m : hi = m; }
  return f(y1, y2, (lo + hi) / 2);
}
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => typeof a === 'number' ? lerp(a, b, k)
  : '#' + hex(a).map((v, i) => clamp(Math.round(lerp(v, hex(b)[i], k)), 0, 255).toString(16).padStart(2, '0')).join('');

// A value is either plain (number or #rrggbb) or animated: {k:[{t,v,e}]}, with t in seconds from the layer start.
export const isAnim = p => !!p?.k;
export function at(p, t) {
  if (!p?.k) return p;
  const k = p.k;
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  let i = 0;
  while (k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  return a.e === 'hold' ? a.v : mix(a.v, b.v, bezier(a.e || EASES.Smooth, (t - a.t) / (b.t - a.t)));
}
export const KEY_EPS = 1 / 60;
export const keyAt = (p, t) => p?.k?.findIndex(k => Math.abs(k.t - t) < KEY_EPS) ?? -1;
export function setAt(o, name, t, v) {
  const p = o[name];
  if (!isAnim(p)) return void (o[name] = v);
  const i = keyAt(p, t);
  if (i >= 0) p.k[i].v = v;
  else {
    const prev = p.k.findLast(k => k.t < t);
    p.k.push({ t, v, e: prev?.e || EASES.Smooth });
    p.k.sort((a, b) => a.t - b.t);
  }
}
export function toggleKey(o, name, t) {
  const p = o[name], v = at(p, t), i = keyAt(p, t);
  if (!isAnim(p)) o[name] = { k: [{ t, v, e: EASES.Smooth }] };
  else if (i < 0) setAt(o, name, t, v);
  else if (p.k.length === 1) o[name] = v;
  else p.k.splice(i, 1);
}

// Every object on a layer that can hold animated values.
export const animated = l => [l.props, ...l.fx.map(f => f.p), ...l.masks.map(m => m.p), ...l.pins, ...(l.warp ? [l.warp.p] : [])];
// Every animated value of a layer with a path that finds it again after an undo.
export function tracks(l) {
  const out = [], add = (o, path, of) => Object.keys(o).forEach(n => isAnim(o[n]) && out.push({ o, n, p: o[n], path: [...path, n], of }));
  add(l.props, ['props']); l.fx.forEach(f => add(f.p, ['fx', f.id], f)); l.masks.forEach((m, i) => add(m.p, ['mask', i], m)); l.pins.forEach((n, i) => add(n, ['pin', i], n)); if (l.warp) add(l.warp.p, ['warp', 0], l.warp);
  return out;
}
const eachAnim = (l, fn) => animated(l).forEach(o => Object.keys(o).forEach(n => isAnim(o[n]) && fn(o[n], o, n)));
export function keyTimes(l) {
  const s = new Set();
  eachAnim(l, p => p.k.forEach(k => k.t >= -1e-6 && k.t <= l.dur + 1e-6 && s.add(Math.round(k.t * 1000) / 1000)));
  return [...s].sort((a, b) => a - b);
}
const shiftKeys = (l, d) => eachAnim(l, p => p.k.forEach(k => k.t += d));

export function newProject(name, w, h, fps = 30) {
  return { id: uid(), v: 1, name, w, h, fps, bg: '#000000', layers: [], markers: [], updated: Date.now() };
}
export function newLayer(type, name, start, dur, extra = {}) {
  const props = {};
  for (const n in PROPS) props[n] = PROPS[n][4];
  return { id: uid(), type, name, start, dur, srcIn: 0, props, fx: [], masks: [], pins: [], blend: 'normal', fadeIn: 0, fadeOut: 0, ...extra };
}
export const newMask = (shape, w, h, extra = {}) =>
  ({ shape, mode: 'add', invert: false, p: { x: 0, y: 0, w, h, rot: 0, feather: 0, expand: 0, opacity: 100 }, ...extra });
export const VISUAL = l => l.type !== 'audio' && l.type !== 'camera' && l.type !== 'null';
export const MOVABLE = l => l.type !== 'audio' && l.type !== 'camera' && l.type !== 'adjust';
export const TIMED = l => l.type === 'video' || l.type === 'audio';
export const duration = p => p.layers.reduce((m, l) => Math.max(m, l.start + l.dur), 0);
// Groups hold a small project of their own in l.comp.
export const everyLayer = p => p.layers.flatMap(l => l.comp ? [l, ...everyLayer(l.comp)] : [l]);
export const compTime = (l, t) => Math.min(sourceTime(l, t - l.start), duration(l.comp) - .001);
// Calls fn(layer, time inside its own project, is it showing, how fast that project runs) for layers at every depth.
export function walk(p, t, fn, on = true, rate = 1) {
  for (const l of p.layers) {
    const here = on && active(l, t);
    fn(l, t, here, rate);
    if (l.comp) walk(l.comp, compTime(l, t), fn, here, rate * at(l.props.speed, t - l.start));
  }
}
// A copy needs its own ids at every depth, because videos and pictures are remembered by layer id.
export function renew(l) {
  l.id = uid();
  if (!l.comp) return l;
  const ids = new Map(l.comp.layers.map(x => { const old = x.id; return [old, renew(x).id]; }));
  l.comp.layers.forEach(x => { if (x.parent) x.parent = ids.get(x.parent); x.fx.forEach(f => { if (f.map) f.map = ids.get(f.map); }); });
  return l;
}
export const active = (l, t) => !l.hidden && t >= l.start - 1e-6 && t < l.start + l.dur - 1e-6;

// Speed curves: source time is the integral of the speed property.
const maps = new Map(), STEP = 1 / 120;
export function sourceTime(l, local) {
  const s = l.props.speed;
  if (!isAnim(s)) return l.srcIn + local * s;
  if (local <= 0) return l.srcIn + local * at(s, 0);
  const key = JSON.stringify(s) + l.dur;
  let m = maps.get(l.id);
  if (m?.key !== key) {
    const a = new Float64Array(Math.ceil(l.dur / STEP) + 2);
    for (let i = 1; i < a.length; i++) a[i] = a[i - 1] + at(s, (i - .5) * STEP) * STEP;
    maps.set(l.id, m = { key, a });
  }
  const f = local / STEP, i = Math.min(Math.floor(f), m.a.length - 2);
  return l.srcIn + lerp(m.a[i], m.a[i + 1], Math.min(f - i, 1));
}
// Longest the layer may run before a constant forward or reverse speed runs out of source.
export function maxDur(l, mediaDur) {
  const s = l.props.speed;
  if (!TIMED(l) || isAnim(s) || !s || !mediaDur) return Infinity;
  return s > 0 ? (mediaDur - l.srcIn) / s : l.srcIn / -s;
}
export function setSpeed(l, v, mediaDur) {
  const old = l.props.speed;
  if (!isAnim(old) && old && v && Math.sign(old) === Math.sign(v)) l.dur = Math.max(.1, l.dur * old / v);
  l.props.speed = v;
  l.dur = Math.max(.1, Math.min(l.dur, maxDur(l, mediaDur)));
}
export function reverse(l) {
  l.srcIn = sourceTime(l, l.dur);
  const s = l.props.speed;
  if (isAnim(s)) s.k = s.k.map((k, i, a) => {
    const e = a[i - 1]?.e;
    return { t: l.dur - k.t, v: -k.v, e: Array.isArray(e) ? [1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]] : e || EASES.Smooth };
  }).reverse();
  else l.props.speed = -s;
}

export function split(p, l, t) {
  const d = t - l.start;
  if (d < .05 || d > l.dur - .05) return null;
  l.group ||= uid();
  const b = clone(l);
  renew(b); b.start = t; b.dur = l.dur - d; b.srcIn = sourceTime(l, d);
  shiftKeys(b, -d); // keys before 0 stay, so the curve is unchanged across the cut
  l.dur = d; l.fadeOut = 0; b.fadeIn = 0; if (b.cloth) b.cloth.from = (b.cloth.from || 0) + d;
  if (l.text) { l.text.out = 'none'; b.text.in = 'none'; }
  p.layers.splice(p.layers.indexOf(l) + 1, 0, b);
  return b;
}
// stay: keyframes keep their distance from the layer's new start, instead of their place in the project.
export function trimStart(l, t, stay) {
  let d = Math.min(t - l.start, l.dur - .1);
  d = Math.max(d, -l.start);
  if (TIMED(l) && d < 0) {
    const s = at(l.props.speed, 0);
    if (s > 0) d = Math.max(d, -l.srcIn / s);
  }
  l.srcIn = sourceTime(l, d);
  if (!stay) shiftKeys(l, -d); else if (isAnim(l.props.speed)) l.props.speed.k.forEach(k => k.t -= d);
  l.start += d; l.dur -= d;
}
export const trimEnd = (l, t, mediaDur) => { l.dur = clamp(t - l.start, .1, Math.max(.1, maxDur(l, mediaDur))); };

// 4x4 matrices, column major. +z points at the viewer, y points down.
export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const S = s => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const D = Math.PI / 180;
const RX = a => { const c = Math.cos(a * D), s = Math.sin(a * D); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const RY = a => { const c = Math.cos(a * D), s = Math.sin(a * D); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const RZ = a => { const c = Math.cos(a * D), s = Math.sin(a * D); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };

export const cameraAt = (p, t) => p.layers.find(l => l.type === 'camera' && active(l, t));
export const parentOf = (p, l) => l.parent ? p.layers.find(x => x.id === l.parent) : null;
export function canParent(p, l, to) { // refuses loops
  for (let x = to, i = 0; x && i <= p.layers.length; x = parentOf(p, x), i++) if (x === l) return false;
  return true;
}
function localMatrix(l, t) {
  const q = n => at(l.props[n], t - l.start);
  return [T(q('x'), q('y'), q('z')), RZ(q('rot')), RY(q('ry')), RX(q('rx')), S(q('scale') / 100), T(-q('ax'), -q('ay'), 0)].reduce(mul);
}
export const layerMatrix = (p, l, t, dz = 0) => toFrame(p, l, t, dz ? mul(localMatrix(l, t), T(0, 0, dz)) : localMatrix(l, t));
// The space a layer's position is measured in, at the layer's depth. Used to make dragging follow the finger.
export const dragMatrix = (p, l, t) => toFrame(p, l, t, new Float32Array(T(0, 0, at(l.props.z, t - l.start))));
export function worldMatrix(p, l, t, m = localMatrix(l, t)) { // before perspective
  for (let q = parentOf(p, l), i = 0; q && i < 32; q = parentOf(p, q), i++) m = mul(localMatrix(q, t), m);
  const cam = !l.flat && l.type !== 'adjust' && cameraAt(p, t);
  if (cam) {
    const c = n => at(cam.props[n], t - cam.start);
    m = [S(c('scale') / 100), RZ(-c('rot')), RX(-c('rx')), RY(-c('ry')), T(-c('x'), -c('y'), -c('z')), m].reduce(mul);
  }
  return m;
}
function toFrame(p, l, t, m) {
  m = worldMatrix(p, l, t, m);
  const dist = Math.max(p.w, p.h) * 1.2; // the z=0 plane maps 1:1 to the frame
  return mul([2 / p.w, 0, 0, 0, 0, -2 / p.h, 0, 0, 0, 0, 0, -1 / dist, 0, 0, 0, 1], m);
}
// Layer pixel (origin at its centre) to frame pixel (origin top left).
export function project(p, m, x, y) {
  const w = m[3] * x + m[7] * y + m[15];
  return [((m[0] * x + m[4] * y + m[12]) / w + 1) * p.w / 2, (1 - (m[1] * x + m[5] * y + m[13]) / w) * p.h / 2];
}
export function unproject(p, m, X, Y) {
  const u = X / p.w * 2 - 1, v = 1 - Y / p.h * 2;
  const a = m[0] - u * m[3], b = m[4] - u * m[7], e = u * m[15] - m[12];
  const c = m[1] - v * m[3], d = m[5] - v * m[7], f = v * m[15] - m[13];
  const det = a * d - b * c;
  return Math.abs(det) < 1e-12 ? null : [(e * d - b * f) / det, (a * f - e * c) / det];
}

// Neighbouring layers of one group (halves of a split clip, a run of captions) share a timeline row if they never overlap.
export function rowsOf(p) {
  const rows = [];
  for (const l of p.layers) {
    const r = rows.at(-1);
    if (r && l.group && r[0].group === l.group && r.every(o => o.start + o.dur <= l.start + 1e-3 || l.start + l.dur <= o.start + 1e-3)) r.push(l);
    else rows.push([l]);
  }
  return rows;
}
// Speeds an animation up or down without moving its first keyframe.
export function stretchKeys(l, k) {
  const ts = keyTimes(l);
  if (ts.length < 2) return;
  eachAnim(l, p => p.k.forEach(x => { x.t = ts[0] + (x.t - ts[0]) * k; }));
}
export function flipKeys(l) {
  const ts = keyTimes(l), a = ts[0], b = ts.at(-1);
  eachAnim(l, p => { const e = p.k.map(x => x.e); p.k = p.k.map((x, i) => ({ ...x, t: a + b - x.t, e: Array.isArray(e[i - 1]) ? [1 - e[i - 1][2], 1 - e[i - 1][3], 1 - e[i - 1][0], 1 - e[i - 1][1]] : e[i - 1] || EASES.Smooth })).reverse(); });
}
// A saved look: effects and movement, but not where the layer sits or what it shows.
export const lookOf = l => clone({ fx: l.fx.map(({ map, ...f }) => f), props: Object.fromEntries(Object.entries(l.props).filter(([n, v]) => isAnim(v) && n !== 'speed')), blend: l.blend, dur: l.dur });
export function applyLookTo(l, look) {
  const k = l.dur / look.dur, x = clone(look), fit = o => Object.values(o).forEach(p => isAnim(p) && p.k.forEach(q => q.t *= k));
  x.fx.forEach(f => { f.id = uid(); fit(f.p); }); fit(x.props);
  l.fx.push(...x.fx); Object.assign(l.props, x.props); l.blend = x.blend;
}
// Removes [from, to] stretches of project time from every layer and closes the gaps.
export function cutOut(p, gaps) {
  for (const [a, b] of [...gaps].sort((x, y) => y[0] - x[0])) {
    for (const l of [...p.layers]) {
      const end = l.start + l.dur;
      if (end <= a || l.start >= b) continue;
      if (!TIMED(l) && l.type !== 'image' && !l.comp) { l.dur = Math.max(.1, l.dur - (Math.min(b, end) - Math.max(a, l.start))); if (l.start > a) l.start = b; continue; } // text and overlays just get shorter
      const before = a - l.start > .05, after = end - b > .05, tail = after && clone(l);
      if (before) { l.dur = a - l.start; l.fadeOut = 0; }
      if (tail) {
        l.group ||= uid(); tail.group = l.group;
        if (before) renew(tail);
        tail.fadeIn = 0; trimStart(tail, b); p.layers.splice(p.layers.indexOf(l) + (before ? 1 : 0), before ? 0 : 1, tail);
      } else if (!before) p.layers.splice(p.layers.indexOf(l), 1);
    }
    p.layers.forEach(l => { if (l.start >= b - 1e-6) l.start -= b - a; });
    p.markers = p.markers.filter(m => m < a || m > b).map(m => m > b ? m - (b - a) : m);
  }
}
// Puts layers into one group. Layers they are linked to come along, so nothing jumps.
export function groupLayers(p, ids, name = 'Group') {
  const inn = new Set(ids);
  for (let n = -1; n !== inn.size;) {
    n = inn.size;
    p.layers.forEach((l, i) => {
      const above = l.matteBy && p.layers[i - 1];
      if (inn.has(l.id)) { if (l.parent) inn.add(l.parent); if (above) inn.add(above.id); l.fx.forEach(f => f.map && inn.add(f.map)); }
      else if (l.parent && inn.has(l.parent) || above && inn.has(above.id) || l.fx.some(f => inn.has(f.map))) inn.add(l.id);
    });
  }
  const list = p.layers.filter(l => inn.has(l.id));
  if (!list.length) return null;
  const from = Math.min(...list.map(l => l.start)), end = Math.max(...list.map(l => l.start + l.dur)), i = p.layers.indexOf(list[0]);
  const g = newLayer('comp', name, from, end - from, { comp: { ...newProject(name, p.w, p.h, p.fps), layers: list } });
  list.forEach(l => { l.start -= from; });
  p.layers = p.layers.filter(l => !inn.has(l.id)); p.layers.splice(i, 0, g);
  return g;
}
// Takes a group apart again. If the group itself was moved, a null carries that movement.
export function ungroup(p, g) {
  const a = g.srcIn, b = a + g.dur, list = g.comp.layers.filter(l => l.start < b - .01 && l.start + l.dur > a + .01);
  const moved = Object.keys(PROPS).some(n => !['speed', 'volume', 'opacity'].includes(n) && (isAnim(g.props[n]) || g.props[n] !== PROPS[n][4])) || g.parent;
  const hub = moved && newLayer('null', g.name, g.start, g.dur, { props: clone(g.props), ...(g.parent ? { parent: g.parent } : {}) });
  list.forEach(l => {
    if (l.start < a) trimStart(l, a);
    if (l.start + l.dur > b) trimEnd(l, b);
    l.start += g.start - a; if (hub && MOVABLE(l) && !l.parent) l.parent = hub.id;
  });
  p.layers.splice(p.layers.indexOf(g), 1, ...(hub ? [hub] : []), ...list);
  p.layers.forEach(l => { if (l.parent === g.id) { if (hub) l.parent = hub.id; else delete l.parent; } });
  return list;
}
export function moveRow(p, l, by) {
  const rows = rowsOf(p), i = rows.findIndex(r => r.includes(l)), j = clamp(i + by, 0, rows.length - 1);
  rows.splice(j, 0, ...rows.splice(i, 1));
  p.layers = rows.flat();
}
// Turns a preset's {s:[[seconds, value, ease?]]} into keyframes for a layer of this length.
export function presetValue(v, dur, map = x => x) {
  if (!v?.s) return map(v);
  const k = v.s.map(([t, x, e], i) => ({ t: t < 0 || (t === 0 && i) ? Math.max(dur + t, dur * .55) : Math.min(t, dur * .45), v: map(x), e: Array.isArray(e) ? e : e === 'lin' ? EASES.Linear : EASES.Smooth }));
  return { k };
}
