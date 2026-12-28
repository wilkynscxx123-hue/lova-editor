// The edit assistant. It understands plain editing requests and turns them into editor actions, fully offline.
// It is a command reader, not a chat model, so it says so when it does not understand.
import { EFFECTS, PRESETS } from './effects.js';

const WORDS = { // effect id -> other ways to ask for it
  blur: 'blurry|blur|soften', glow: 'glow|glowing|bloom', rays: 'sun ?rays|god ?rays|light rays', neon: 'neon', mono: 'black (?:and|&) white|b ?& ?w|monochrome|gr[ae]yscale', exposure: 'brighter|exposure', temp: 'warm(?:er)?|cold(?:er)?|cool(?:er)?',
  vibrance: 'vibrant|colou?rful|vivid', invert: 'invert|negative', split: 'rgb split|chromatic|colou?r split', glitch: 'glitch(?:y)?', tape: 'vhs|retro tape|old tape', grain: 'grain(?:y)?', shake: 'shak(?:e|y|ing)|camera shake', wave: 'wavy|wave',
  kaleido: 'kaleidoscope', mirror: 'mirror', vignette: 'vignette|dark(?:en)? edges', shadow: 'shadow', outline: 'outline', sharpen: 'sharp(?:en|er)?', sketch: 'sketch|drawing', strobe: 'strobe|flicker', leak: 'light leak', bars: 'cinema(?:tic)? bars|letterbox|black bars',
  chroma: 'green ?screen|chroma', snow: 'snow(?:ing)?', rain: 'rain(?:ing)?', sparks: 'sparks?|embers', bokeh: 'bokeh', pixel: 'pixel(?:ate|ated)?|mosaic', dirblur: 'motion blur', lines: 'scan ?lines', basic: 'contrast', twirl: 'twirl|swirl', poster: 'posteri[sz]e',
};
const PRESET_WORDS = { 'Fade in & out': 'fade in and out|fade in & out', 'Slow push': 'slow(?:ly)? zoom(?: in)?|zoom in slowly|slow push|ken burns', 'Rush in': 'zoom in fast|rush in|fast zoom', 'Impact hit': 'impact|hit effect', 'Spin in': 'spin(?: in)?', 'Whip in': 'whip(?: in)?|slide in', 'Heart throb': 'heart ?beat', 'Warm evening': 'sunset look|golden hour', 'Old cinema': 'old (?:movie|film)|vintage', 'Dream haze': 'dreamy', 'Home tape': 'home video', 'Drop & settle': 'drop in|bounce in' };
const BODY = { Hair: 'hair', Face: 'face', 'Body skin': 'skin|body skin', Clothes: 'clothes|clothing|outfit', Arms: 'arms?', Legs: 'legs?', Shoes: 'shoes?', Pants: 'pants|trousers|jeans', Top: 'shirt|top|jacket', Dress: 'dress', Skirt: 'skirt', Hat: 'hat|cap', Bag: 'bag', Glasses: 'glasses|sunglasses' };
const esc = s => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (s, re) => new RegExp(`\\b(?:${re})\\b`, 'i').test(s);
const num = s => { const m = s.match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : null; };

// Splits a request into steps, leaving quoted text whole.
export function steps(text) {
  const quotes = [], safe = text.replace(/["“”]([^"“”]*)["“”]/g, (_, q) => `\u0001${quotes.push(q) - 1}\u0001`);
  const keep = safe.replace(/black and white/gi, 'black & white').replace(/fade in and out/gi, 'fade in & out').replace(/(\d)[.,](\d)/g, '$1\u0002$2');
  return keep.split(/\s*(?:[,;.!\n]|\bthen\b|\band\b)\s*/i).map(s => s.replace(/\u0002/g, '.').replace(/\u0001(\d+)\u0001/g, (_, i) => `"${quotes[i]}"`).trim()).filter(Boolean);
}
// Turns one step into {do, ...} for the editor, or null.
export function parse(s) {
  const all = has(s, 'all|every|everything|each|whole'), n = num(s), q = s.match(/"([^"]*)"/)?.[1], off = has(s, 'remove|delete|without|turn off|clear|no');
  const o = (action, extra) => ({ do: action, all, ...extra });
  if (has(s, 'undo')) return o('undo');
  if (has(s, 'redo')) return o('redo');
  if (has(s, 'captions?|subtitles?|transcribe')) return o('captions');
  const parts = Object.entries(BODY).filter(([, re]) => has(s, re)).map(([n]) => n);
  if (has(s, 'body parts?|separate the body') || has(s, 'separate|split') && has(s, 'person|body')) return o('parts', { parts: [], how: 'each' });
  if (parts.length && has(s, 'only|keep|isolate|separate|select|cut out|copy|mask')) return o('parts', { parts, how: has(s, 'copy|separate|new layer') ? 'copy' : 'keep' });
  if (parts.length && has(s, 'remove|hide|erase|delete')) return o('parts', { parts, how: 'hide' });
  if (has(s, 'silences?|pauses?')) return o('silences');
  if (has(s, 'scenes?|shots?') && has(s, 'split|cut|find|detect|separate')) return o('scenes');
  if (/background/i.test(s) && has(s, 'remove|cut|delete|erase|no')) return o('cutout');
  if (has(s, 'upscale|enhance|higher quality|hd')) return o('upscale');
  if (has(s, 'colou?ri[sz]e|add colou?r')) return o('colorize');
  if (has(s, 'stabili[sz]e|steady')) return o('track');
  if (has(s, 'beats?|music|rhythm')) return o(has(s, 'cut|split|chop|edit|sync') ? 'beatcut' : has(s, 'shak\\w*|flash\\w*|punch\\w*|zoom\\w*|pulse') ? 'beatfx' : 'beats', { fx: has(s, 'flash\\w*') ? 'flash' : has(s, 'shak\\w*') ? 'shake' : 'punch' });
  const ratio = s.match(/\b(9|16|1|4|3|21)\s*[:x]\s*(16|9|1|5|3|4)\b/);
  if (ratio) return o('ratio', { w: +ratio[1], h: +ratio[2] });
  if (has(s, 'vertical|tik ?tok|reels?|shorts')) return o('ratio', { w: 9, h: 16 });
  if (has(s, 'square')) return o('ratio', { w: 1, h: 1 });
  if (has(s, 'export|save (?:the )?video|render')) return o('export');
  if (q !== undefined && !off) return o('text', { text: q });
  const title = s.match(/\b(?:add|write|put)\s+(?:a\s+|the\s+)?(?:text|title)\s+(?:saying\s+|that says\s+)?(.+)/i);
  if (title) return o('text', { text: title[1] });
  if (has(s, 'reverse|backwards?')) return o('reverse');
  if (has(s, 'freeze')) return o('speed', { v: 0 });
  if (has(s, 'velocity|speed ramp|ramp')) return o('ramp');
  if (has(s, 'slow ?mo(?:tion)?|slow(?:er)?(?: down)?|speed|fast(?:er)?') && !has(s, 'zoom\\w*|push')) {
    const v = n === null ? has(s, 'slow\\w*|slow ?mo\\w*') ? .5 : 2 : /%/.test(s) ? n / 100 : n;
    return o('speed', { v: Math.min(8, Math.max(.05, n !== null && has(s, 'slow\\w*') && v > 1 ? 1 / v : v)) });
  }
  if (has(s, 'mute|silence|no sound')) return o('volume', { v: 0 });
  if (has(s, 'volume|louder|quieter')) return o('volume', { v: n ?? (has(s, 'quieter') ? 50 : 150) });
  if (off && has(s, 'effects?')) return o('nofx');
  if (off && !has(s, 'glow|blur|shadow')) return has(s, 'clip|layer|this|it') ? o('delete') : null;
  if (has(s, 'split|cut')) return o('split');
  if (has(s, 'duplicate|copy')) return o('duplicate');
  if (has(s, 'fill(?: the)?(?: screen| frame)?')) return o('fit', { fill: true });
  if (has(s, 'fit')) return o('fit', { fill: false });
  if (has(s, 'rotate|turn')) return o('prop', { name: 'rot', v: n ?? 90 });
  if (has(s, 'scale|bigger|smaller|resize')) return o('scale', { v: n ? n / 100 : has(s, 'smaller') ? .75 : 1.3 });
  if (has(s, 'opacity|transparent|see.through')) return o('prop', { name: 'opacity', v: n ?? 50 });
  for (const [name, , ,] of PRESETS) if (has(s, esc(name) + (PRESET_WORDS[name] ? '|' + PRESET_WORDS[name] : ''))) return o('preset', { name });
  if (has(s, 'fade')) return o('preset', { name: 'Fade in & out' });
  for (const [id, e] of Object.entries(EFFECTS)) {
    if (!has(s, esc(e.name) + (WORDS[id] ? '|' + WORDS[id] : ''))) continue;
    if (off) return o('nofx', { type: id });
    const over = {};
    if (id === 'temp') over.warm = has(s, 'cold\\w*|cool\\w*') ? -.45 : .45;
    if (n !== null) { const [k, d] = Object.entries(e.p).find(([, d]) => typeof d[1] === 'number') || []; if (k) over[k] = Math.min(d[2], Math.max(d[1], /%/.test(s) ? d[1] + (d[2] - d[1]) * n / 100 : n)); }
    return o('fx', { type: id, over });
  }
  if (has(s, 'zoom')) return o('preset', { name: 'Slow push' });
  if (has(s, 'dark(?:er)?')) return o('fx', { type: 'exposure', over: { stops: -.6 } });
  return null;
}
export const EXAMPLES = ['Cut to the beat', 'Slow motion 50%', 'Add glow and film grain', 'Separate the body parts', 'Remove the background', 'Keep only the hair', 'Cut silences', 'Add captions', 'Zoom in slowly', 'Speed ramp', 'Add text "Day one"', 'Shake on the beat', 'Black and white'];
