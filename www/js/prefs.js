// Settings that belong to the person, not to one project: look, layout, favorites, saved presets and fonts.
import { db } from './media.js';
import { FONTS } from './text.js';
import { setLang } from './lang.js';

export const prefs = { id: 'prefs', theme: 'Ember', layout: 'standard', quality: 0, favs: [], palette: ['#ffffff', '#141210', '#ff5a4e', '#ffc24b', '#2c7a74', '#46679f'], fps: 30, bg: '#000000', captionStyle: null, mine: [], stay: false, lang: '', own: null, size: null };
export const THEMES = { // background, surfaces 1-3, text, dim text, accent, keyframes
  Ember: ['#141210', '#1e1a17', '#2a2521', '#3a332d', '#f5eee5', '#a89d91', '#ff5a4e', '#ffc24b'],
  Lagoon: ['#0c1517', '#12201f', '#1b2e2d', '#284240', '#e6f3ef', '#8fb0aa', '#3ed6b0', '#ffd166'],
  Plum: ['#161018', '#211725', '#2f2135', '#43304a', '#f5eaf6', '#b39bb8', '#f279b2', '#8be0d4'],
  Midnight: ['#0e121b', '#161c29', '#20293a', '#2f3b52', '#e9eef8', '#94a3bf', '#6ea2ff', '#ffb84d'],
  Moss: ['#11140d', '#1a1f14', '#262d1d', '#38422a', '#f0f3e4', '#a3ad8c', '#b5d84b', '#ff9e57'],
  Paper: ['#f4efe6', '#e9e2d6', '#dbd2c3', '#c4b8a5', '#231d17', '#6b6156', '#e0452f', '#a86a00'],
};
const mixHex = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const bright = c => [.3, .59, .11].reduce((s, k, i) => s + k * parseInt(c.slice(1 + i * 2, 3 + i * 2), 16), 0);
// The person's own theme needs only four colors: background, text, buttons and keyframes. The rest is mixed from them.
export const themeOf = name => name === 'Mine' && prefs.own ? (([bg, ink, hot, key]) => [bg, mixHex(bg, ink, .05), mixHex(bg, ink, .1), mixHex(bg, ink, .19), ink, mixHex(ink, bg, .36), hot, key])(prefs.own) : THEMES[name] || THEMES.Ember;
export const LAYOUTS = { standard: 'Standard', preview: 'Big preview', timeline: 'Big timeline', middle: 'Timeline in the middle' };
export function applyLook() {
  const t = themeOf(prefs.theme), light = bright(t[0]) > 128, s = document.documentElement.style;
  ['--bg', '--s1', '--s2', '--s3', '--ink', '--dim', '--hot', '--key'].forEach((n, i) => s.setProperty(n, t[i]));
  s.colorScheme = light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]').content = t[0];
  window.webkit?.messageHandlers?.lova?.postMessage({ op: 'light', on: light });
  document.getElementById('editor').dataset.layout = prefs.layout; setLang(prefs.lang);
}
export const savePrefs = () => db.put('kv', JSON.parse(JSON.stringify(prefs)));
const addFont = async (name, data) => { const f = new FontFace('Lova ' + name, data); await f.load(); document.fonts.add(f); FONTS[name] = `"Lova ${name}", system-ui, sans-serif`; };
export async function loadPrefs() {
  for (const r of await db.all('kv')) {
    if (r.id === 'prefs') Object.assign(prefs, r);
    else if (r.id.startsWith('font:')) await addFont(r.id.slice(5), r.data).catch(() => {});
  }
  applyLook();
}
export async function importFont(file) {
  const name = file.name.replace(/\.\w+$/, '').replace(/["\\]/g, '').slice(0, 40), data = await file.arrayBuffer();
  try { await addFont(name, data); } catch { throw new Error('That file is not a font this device can use.'); }
  await db.put('kv', { id: 'font:' + name, data });
  return name;
}
