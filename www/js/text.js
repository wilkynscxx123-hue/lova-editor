// Draws text and shape layers to a canvas, including per letter, word or line text animation.
import { at, clamp } from './core.js';

export const FONTS = {
  System: 'system-ui, -apple-system, sans-serif', Avenir: '"Avenir Next", Avenir, "Segoe UI", sans-serif', Futura: 'Futura, "Century Gothic", sans-serif',
  Impact: 'Impact, "Arial Narrow Bold", sans-serif', Georgia: 'Georgia, serif', Didot: 'Didot, "Bodoni MT", Garamond, serif', Typewriter: '"American Typewriter", Rockwell, "Courier New", serif',
  Mono: 'Menlo, Consolas, monospace', Marker: '"Marker Felt", "Comic Sans MS", cursive', Chalk: 'Chalkduster, "Segoe Print", fantasy', Script: '"Snell Roundhand", "Segoe Script", cursive', Papyrus: 'Papyrus, fantasy',
};
export const newText = (text = 'Your text') => ({
  text, font: 'System', size: 120, weight: 800, italic: false, color: '#ffffff', align: 'center', spacing: 0, line: 1.15,
  stroke: 0, strokeColor: '#000000', box: false, boxColor: '#000000', by: 'char', in: 'none', out: 'none', loop: 'none', inDur: .8, outDur: .6,
});
const back = p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2, ease = p => 1 - (1 - p) ** 3;
// Each takes progress 0..1 (1 is settled) and the text size; returns offsets for one unit.
export const TEXT_ANIMS = {
  none: null,
  fade: p => ({ a: p }),
  rise: (p, s) => ({ a: p, y: (1 - ease(p)) * s * .8 }),
  drop: (p, s) => ({ a: Math.min(1, p * 2), y: -(1 - back(p)) * s }),
  type: p => ({ a: p > 0 ? 1 : 0 }),
  pop: p => ({ a: Math.min(1, p * 3), s: Math.max(0, back(p)) }),
  slide: (p, s) => ({ a: p, x: -(1 - ease(p)) * s * 1.5 }),
  swing: (p, s) => ({ a: Math.min(1, p * 2), r: (1 - back(p)) * -1.4, y: (1 - ease(p)) * s * .3 }),
  zoom: p => ({ a: p, s: 1 + (1 - ease(p)) * 2 }),
  bounce: (p, s) => ({ a: Math.min(1, p * 4), y: -Math.abs(Math.cos(p * 7.85)) * (1 - p) ** 1.5 * s * 1.6 }),
  spin: p => ({ a: Math.min(1, p * 2), r: (1 - ease(p)) * 6.28, s: .2 + .8 * ease(p) }),
  scatter: (p, s, i) => ({ a: ease(p), x: Math.sin(i * 91.7) * (1 - ease(p)) * s * 4, y: Math.cos(i * 47.3) * (1 - ease(p)) * s * 4, r: Math.sin(i * 13.1) * (1 - ease(p)) * 3 }),
  elastic: p => ({ a: Math.min(1, p * 4), s: p >= 1 ? 1 : 1 - Math.cos(p * 18) * Math.exp(-p * 5.5) }),
  curtain: (p, s, i) => ({ a: p, y: (i % 2 ? 1 : -1) * (1 - ease(p)) * s }),
  flicker: (p, s, i) => ({ a: p >= 1 ? 1 : Math.sin(i * 7 + Math.floor(p * 14) * 5.3) > .3 - p ? 1 : .08 }),
};
export const TEXT_LOOPS = {
  none: null,
  wave: (t, i, s) => ({ y: Math.sin(t * 5 - i * .5) * s * .12 }),
  jitter: (t, i, s) => ({ x: Math.sin(Math.floor(t * 12) * 12.9 + i * 78.2) * s * .035, y: Math.cos(Math.floor(t * 12) * 39.3 + i * 11.1) * s * .035 }),
  pulse: (t, i) => ({ s: 1 + Math.sin(t * 5 - i * .3) * .08 }),
  hop: (t, i, s) => ({ y: -(Math.max(0, Math.sin(t * 6 - i * .45)) ** 2) * s * .3 }),
  blink: (t, i) => ({ a: Math.sin(t * 6 - i * .6) > -.4 ? 1 : .15 }),
  orbit: (t, i, s) => ({ x: Math.cos(t * 4 - i * .5) * s * .07, y: Math.sin(t * 4 - i * .5) * s * .07 }),
  breathe: t => ({ s: 1 + Math.sin(t * 2.5) * .05 }),
  sway: (t, i) => ({ r: Math.sin(t * 3 - i * .4) * .12 }),
};
const graphemes = globalThis.Intl?.Segmenter ? s => [...new Intl.Segmenter().segment(s)].map(x => x.segment) : s => Array.from(s);
const measure = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');

function layout(tx, wrap) {
  const c = measure;
  c.font = `${tx.italic ? 'italic ' : ''}${tx.weight} ${tx.size}px ${FONTS[tx.font] || FONTS.System}`;
  const moving = tx.in !== 'none' || tx.out !== 'none' || tx.loop !== 'none';
  const by = tx.spacing ? 'char' : moving ? tx.by : 'line';
  const width = s => c.measureText(s).width + (tx.spacing ? graphemes(s).length * tx.spacing : 0);
  const lines = [];
  for (const raw of tx.text.split('\n')) {
    let cur = '';
    for (const word of raw.split(/(?<=\s)/)) {
      if (cur && width((cur + word).trimEnd()) > wrap) { lines.push(cur.trimEnd()); cur = word; } else cur += word;
    }
    lines.push(cur.trimEnd());
  }
  const widths = lines.map(width), W = Math.max(1, ...widths), units = [], lh = tx.size * tx.line;
  let word = 0;
  lines.forEach((s, i) => {
    let x = tx.align === 'left' ? 0 : tx.align === 'right' ? W - widths[i] : (W - widths[i]) / 2;
    const y = (i + .5) * lh;
    if (by === 'line') units.push({ s, x, y, w: widths[i], n: i });
    else for (const w of s.split(/(?<=\s)/)) {
      const parts = by === 'char' ? graphemes(w) : [w];
      let px = x;
      for (const g of parts) {
        const gw = by === 'char' ? width(g) : width(w);
        if (g.trim()) units.push({ s: g, x: px, y, w: gw, n: tx.by === 'char' ? units.length : tx.by === 'word' ? word : i });
        px += gw;
      }
      x += width(w); if (w.trim()) word++;
    }
  });
  return { font: c.font, units, W, H: lines.length * lh, count: Math.max(1, ...units.map(u => u.n + 1)) };
}
const progress = (t, dur, n, i) => { const d = Math.max(dur * .5, .001), step = n > 1 ? (dur - d) / (n - 1) : 0; return clamp((t - i * step) / d, 0, 1); };

const cache = new Map();
let version = 1;
function surface(l) {
  let c = cache.get(l.id);
  if (!c) {
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    cache.set(l.id, c = { el: document.createElement('canvas') });
  }
  return c;
}
export function drawText(l, k, wrap, scale) {
  const tx = l.text, c = surface(l), key = JSON.stringify(tx) + wrap + scale;
  if (c.key !== key) { c.key = key; c.lay = layout(tx, wrap); c.phase = null; }
  const { units, W, H, count, font } = c.lay;
  const animating = (tx.in !== 'none' && k < tx.inDur) || (tx.out !== 'none' && k > l.dur - tx.outDur) || tx.loop !== 'none';
  const phase = animating ? k : 'still';
  const pad = tx.size * .8 + tx.stroke, w = W + pad * 2, h = H + pad * 2;
  if (c.phase !== phase) {
    c.phase = phase;
    const s = Math.min(scale, 4096 / Math.max(w, h)), el = c.el, g = el.getContext('2d');
    el.width = Math.ceil(w * s); el.height = Math.ceil(h * s);
    g.scale(s, s); g.translate(pad, pad); g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (tx.box && tx.text.trim()) { g.fillStyle = tx.boxColor; const m = tx.size * .28; g.beginPath(); g.roundRect(-m, -m * .5, W + m * 2, H + m, m * .8); g.fill(); }
    const pass = fn => units.forEach(u => {
      const o = { x: 0, y: 0, s: 1, r: 0, a: 1 };
      const add = v => { if (v) { o.x += v.x || 0; o.y += v.y || 0; o.s *= v.s ?? 1; o.r += v.r || 0; o.a *= v.a ?? 1; } };
      if (k < tx.inDur) add(TEXT_ANIMS[tx.in]?.(progress(k, tx.inDur, count, u.n), tx.size, u.n));
      if (k > l.dur - tx.outDur) add(TEXT_ANIMS[tx.out]?.(progress(l.dur - k, tx.outDur, count, u.n), tx.size, u.n));
      add(TEXT_LOOPS[tx.loop]?.(k, u.n, tx.size));
      if (o.a <= 0 || o.s <= 0) return;
      g.save(); g.globalAlpha = clamp(o.a, 0, 1); g.translate(u.x + u.w / 2 + o.x, u.y + o.y); g.rotate(o.r); g.scale(o.s, o.s); fn(u); g.restore();
    });
    if (tx.stroke) { g.strokeStyle = tx.strokeColor; g.lineWidth = tx.stroke * 2; pass(u => g.strokeText(u.s, -u.w / 2, 0)); }
    g.fillStyle = tx.color; pass(u => g.fillText(u.s, -u.w / 2, 0));
    c.version = ++version;
  }
  return { el: c.el, version: c.version, w, h, mip: phase === 'still' };
}

export const SHAPES = ['rectangle', 'ellipse', 'triangle', 'polygon', 'star', 'heart', 'ring', 'arrow'];
export const newShape = kind => ({ kind, w: 500, h: 500, color: '#ff5a4e', stroke: 0, strokeColor: '#ffffff', round: 0, sides: kind === 'star' ? 5 : 6 });
function path(g, s, w, h) {
  const loop = (n, r) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 - Math.PI / 2, k = r(i); g.lineTo(Math.cos(a) * w / 2 * k, Math.sin(a) * h / 2 * k); } g.closePath(); };
  g.beginPath();
  if (s.kind === 'rectangle') g.roundRect(-w / 2, -h / 2, w, h, Math.min(s.round, w / 2, h / 2));
  else if (s.kind === 'ellipse') g.ellipse(0, 0, w / 2, h / 2, 0, 0, 7);
  else if (s.kind === 'ring') { g.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); g.closePath(); g.moveTo(w * .32, 0); g.ellipse(0, 0, w * .32, h * .32, 0, 0, 7, true); }
  else if (s.kind === 'triangle') loop(3, () => 1);
  else if (s.kind === 'polygon') loop(Math.max(3, Math.round(s.sides)), () => 1);
  else if (s.kind === 'star') loop(Math.max(3, Math.round(s.sides)) * 2, i => i % 2 ? .45 : 1);
  else if (s.kind === 'heart') { g.moveTo(0, h * .45); g.bezierCurveTo(-w * .85, -h * .1, -w * .4, -h * .72, 0, -h * .22); g.bezierCurveTo(w * .4, -h * .72, w * .85, -h * .1, 0, h * .45); g.closePath(); }
  else { [[-.5, -.15], [.1, -.15], [.1, -.45], [.5, 0], [.1, .45], [.1, .15], [-.5, .15]].forEach(([x, y]) => g.lineTo(x * w, y * h)); g.closePath(); }
}
export function drawShape(l, scale) {
  const s = l.shape, c = surface(l), key = JSON.stringify(s) + scale, pad = s.stroke + 4, w = s.w + pad * 2, h = s.h + pad * 2;
  if (c.key !== key) {
    c.key = key;
    const k = Math.min(scale, 4096 / Math.max(w, h)), g = c.el.getContext('2d');
    c.el.width = Math.ceil(w * k); c.el.height = Math.ceil(h * k);
    g.scale(k, k); g.translate(w / 2, h / 2); g.lineJoin = 'round'; path(g, s, s.w, s.h);
    if (s.stroke) { g.strokeStyle = s.strokeColor; g.lineWidth = s.stroke * 2; g.stroke(); }
    g.fillStyle = s.color; g.fill(); c.version = ++version;
  }
  return { el: c.el, version: c.version, w, h, mip: true };
}
// Boxes that follow the moving things in a clip. x.data is [[seconds, [[id, x, y, w, h], ...]], ...].
export const BOX_STYLES = ['corners', 'full', 'cross', 'filled'], BOX_LABELS = ['number', 'position', 'none'];
export function drawBoxes(l, k, scale) {
  const x = l.boxes, c = surface(l), s = Math.min(1, Math.max(.25, scale * at(l.props.scale, k) / 100 * 1.5, 640 / Math.max(x.w, x.h)));
  let i = x.data.findLastIndex(d => d[0] <= k + 1e-3); if (i < 0) i = 0;
  const { data, ...look } = x, key = i + JSON.stringify(look) + s;
  if (c.key !== key) {
    c.key = key; c.el.width = Math.ceil(x.w * s); c.el.height = Math.ceil(x.h * s);
    const g = c.el.getContext('2d'), list = data[i]?.[1] || [], u = Math.max(x.w, x.h) / 100;
    g.scale(s, s); g.strokeStyle = g.fillStyle = x.color; g.lineWidth = x.line; g.font = `600 ${u * 1.7}px ${FONTS.Mono}`;
    if (x.links) list.forEach((a, n) => { const b = list[n + 1]; if (b) { g.globalAlpha = .6; g.beginPath(); g.moveTo(a[1] + a[3] / 2, a[2] + a[4] / 2); g.lineTo(b[1] + b[3] / 2, b[2] + b[4] / 2); g.stroke(); g.globalAlpha = 1; } });
    for (const [id, X, Y, W, H] of list) {
      const q = Math.min(W, H) * .25; g.beginPath();
      if (x.style === 'corners') for (const [a, b, p, r] of [[X, Y, 1, 1], [X + W, Y, -1, 1], [X, Y + H, 1, -1], [X + W, Y + H, -1, -1]]) { g.moveTo(a + p * q, b); g.lineTo(a, b); g.lineTo(a, b + r * q); }
      else if (x.style === 'cross') { const a = X + W / 2, b = Y + H / 2; g.moveTo(a - q, b); g.lineTo(a + q, b); g.moveTo(a, b - q); g.lineTo(a, b + q); }
      else g.rect(X, Y, W, H);
      if (x.style === 'filled') { g.globalAlpha = .3; g.fill(); g.globalAlpha = 1; }
      g.stroke();
      if (x.label !== 'none') g.fillText(x.label === 'number' ? String(id).padStart(2, '0') : `${Math.round(X + W / 2)}, ${Math.round(Y + H / 2)}`, X, Y - u * .6);
    }
    c.version = ++version;
  }
  return { el: c.el, version: c.version, w: x.w, h: x.h };
}
export function drawSolid(l, w, h) {
  const c = surface(l), color = l.color || '#ffffff';
  if (c.key !== color) { c.key = color; c.el.width = c.el.height = 4; const g = c.el.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 4, 4); c.version = ++version; }
  return { el: c.el, version: c.version, w, h };
}
