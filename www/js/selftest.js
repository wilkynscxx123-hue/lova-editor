// Drives the real app end to end. Open index.html?selftest, or ?selftest=quick to skip the AI models.
import * as C from './core.js';
import * as U from './ui.js';
import * as M from './media.js';
import * as AI from './ai.js';
import { EFFECTS, PRESETS, newFx } from './effects.js';
import { applyPreset, assist, buildPanel, tools, readPresets } from './panels.js';
import { LANGS, setLang } from './lang.js';
import { Renderer, BLENDS } from './gl.js';
import { makeBackup, readBackup } from './backup.js';
import { prefs, THEMES } from './prefs.js';

const results = [], errors = [], quick = new URLSearchParams(location.search).get('selftest') === 'quick';
const say = m => { console.log(m); window.webkit?.messageHandlers?.lova?.postMessage({ op: 'log', text: String(m) }); };
const realError = console.error; console.error = (...a) => { errors.push(a.map(x => x?.stack || x?.message || String(x)).join(' ').slice(0, 400)); realError(...a); };
addEventListener('error', e => errors.push('window: ' + e.message));
const ok = (v, m) => { if (!v) throw new Error(m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const test = async (name, fn) => {
  const t = performance.now(), before = errors.length; let r;
  try { const info = await Promise.race([fn(), wait(240000).then(() => { throw new Error('timed out'); })]); r = { name, ok: true, info: info ?? '' }; } catch (e) { r = { name, ok: false, info: e?.message || String(e) }; }
  if (errors.length > before) { r.ok = false; r.info += ' | logged: ' + errors.slice(before).join(' ; '); }
  r.ms = Math.round(performance.now() - t); results.push(r); say(`${r.ok ? 'PASS' : 'FAIL'} ${name} (${r.ms} ms) ${typeof r.info === 'string' ? r.info : JSON.stringify(r.info)}`);
};
const pixel = (src, x, y) => { const c = M.makeCanvas(1, 1), g = c.getContext('2d'); g.drawImage(src, -x, -y); return [...g.getImageData(0, 0, 1, 1).data]; };
const close = (a, b, d = 40) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= d);
const wav = (fn, sec, rate = 44100) => { const n = sec * rate, b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, fn(i / rate))) * 32000, true); return new File([b], 'beat.wav', { type: 'audio/wav' }); };
const picture = () => { // a simple drawn person on a plain wall
  const c = M.makeCanvas(480, 640), g = c.getContext('2d'), oval = (x, y, a, b, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  g.fillStyle = '#9fb7c4'; g.fillRect(0, 0, 480, 640); oval(240, 205, 112, 132, '#2b1a12'); g.fillStyle = '#c98f6d'; g.fillRect(205, 300, 70, 80); oval(240, 230, 82, 104, '#d8a27f');
  g.fillStyle = '#27457c'; g.beginPath(); g.roundRect(90, 370, 300, 280, 70); g.fill(); oval(208, 215, 11, 7, '#fff'); oval(272, 215, 11, 7, '#fff'); oval(208, 215, 5, 6, '#241610'); oval(272, 215, 5, 6, '#241610'); oval(240, 252, 9, 15, '#c48d6a'); oval(240, 290, 26, 8, '#a9483f'); return c;
};
const exportNow = async (p, opt = {}) => { const r = new Renderer(document.createElement('canvas')); try { return await M.exportVideo(p, { height: 360, fps: 30, quality: .2, ...opt }, r, () => {}, () => false); } finally { r.destroy(); } };
const P = () => U.S.p, keep = {};

await U.boot();
const mine = new Set((await M.db.all('projects')).map(p => p.id)); // projects that were here before the test
await test('home screen opens', () => { ok(!U.$('home').hidden && document.querySelectorAll('.sizes button').length === 4, 'no home screen'); return { gl: !!document.createElement('canvas').getContext('webgl2'), secure: isSecureContext, video: typeof VideoEncoder, audio: typeof AudioEncoder, ua: navigator.userAgent.slice(0, 140) }; });
await test('new project and layers', async () => {
  await U.openProject(C.newProject('Self test', 720, 1280)); U.addText('Hello'); U.addShape('star'); await wait(150); ok(P().layers.length === 2, 'layers missing');
});
await test('every effect draws without a graphics error', async () => {
  const r = new Renderer(document.createElement('canvas')), src = picture(), bad = []; let lost = 0;
  const show = async p => { while (!r.render(p, .7, () => ({ el: src, version: 1, w: 480, h: 640 }))) { ok(++lost < 4, 'graphics lost again and again'); await new Promise((y, n) => { r.onrestore = y; setTimeout(() => n(new Error('graphics never came back')), 15000); }); r.resize(120, 160); } }; r.resize(120, 160);
  for (const id in EFFECTS) { const p = C.newProject('', 480, 640), l = C.newLayer('image', '', 0, 2); l.fx.push(newFx(id)); p.layers.push(l); await show(p); if (r.gl.getError()) bad.push(id); }
  for (const b of BLENDS) { const p = C.newProject('', 480, 640), l = C.newLayer('image', '', 0, 2), k = C.newLayer('image', '', 0, 2); l.blend = b; l.depth = 30; l.props.ry = 30; p.layers.push(l, k); await show(p); if (r.gl.getError()) bad.push(b); }
  r.destroy(); ok(!bad.length, bad.join()); return `${Object.keys(EFFECTS).length} effects, ${BLENDS.length} blend modes, graphics lost ${lost} times`;
});
await test('every preset works on short and long layers', () => {
  const l = P().layers[0]; for (const d of [.4, 5]) for (const x of PRESETS) { l.dur = d; l.fx = []; applyPreset(l, x[0]); U.draw(); } l.fx = []; Object.keys(C.PROPS).forEach(n => l.props[n] = C.PROPS[n][4]); l.dur = 3; U.commit(); return `${PRESETS.length} presets`;
});
await test('export a video with sound', async () => {
  const p = C.newProject('Clip', 640, 360), s = C.newLayer('solid', 's', 0, 1, { color: '#e02020' }), s2 = C.newLayer('solid', 's2', 1, 1, { color: '#2040e0' });
  keep.beat = await M.importFile(wav(t => { const k = t % .5; return Math.sin(440 * k) * Math.exp(-k * 18); }, 4)); ok(keep.beat.audio && Math.abs(keep.beat.dur - 4) < .05, 'wav did not import');
  p.layers.push(s, s2, C.newLayer('audio', 'a', 0, 2, { media: keep.beat.id })); keep.file = await exportNow(p); ok(keep.file.size > 5000, 'file too small'); return `${keep.file.name} ${keep.file.size} bytes`;
});
await test('import that video again', async () => {
  const m = keep.clip = await M.importFile(keep.file); ok(m.w === 640 && m.h === 360 && Math.abs(m.dur - 2) < .15, `${m.w}x${m.h} ${m.dur}s`); ok(m.hasAudio, 'sound is missing');
  const r = await M.frameReader(m); const a = pixel(await r.next(.5), 300, 180), b = pixel(await r.next(1.5), 300, 180), c = pixel(await r.next(.2), 300, 180); await r.close(); ok(close(a, [224, 32, 32]) && close(b, [32, 64, 224]) && close(c, a), `${a} / ${b} / ${c}`); return `${m.dur.toFixed(2)} s`;
});
await test('losing the graphics chip is survived, and never makes a broken video', async () => {
  const c = document.createElement('canvas'), r = new Renderer(c), chip = r.gl.getExtension('WEBGL_lose_context'), p = C.newProject('', 640, 360); p.layers.push(C.newLayer('solid', 's', 0, 1, { color: '#e02020' })); r.resize(64, 36);
  const draw = () => r.render(p, .2, M.sources(p, .1, () => null)); ok(draw() && close(pixel(c, 30, 18), [224, 32, 32]), 'before'); const back = new Promise(y => r.onrestore = y); chip.loseContext(); ok(draw() === false, 'drew without graphics'); await wait(50); chip.restoreContext(); await back; r.resize(64, 36); ok(draw() && close(pixel(c, 30, 18), [224, 32, 32]), 'after ' + pixel(c, 30, 18)); r.destroy();
  const x = new Renderer(document.createElement('canvas')); setTimeout(() => x.destroy(), 0); let e = null; const long = C.clone(p); long.layers[0].dur = 20; await M.exportVideo(long, { height: 360, fps: 30, quality: .2 }, x, () => {}, () => false).catch(v => { e = v; }); ok(/graphics memory/.test(e?.message), 'export said ' + e?.message);
});
await test('reverse, speed curve and cuts export correctly', async () => {
  const p = C.newProject('Rev', 640, 360), l = C.newLayer('video', 'v', 0, 2, { media: keep.clip.id }); p.layers.push(l); C.reverse(l); const b = C.split(p, l, 1.2); ok(b, 'split failed'); b.props.speed = { k: [{ t: 0, v: -1, e: 'hold' }, { t: .8, v: -1 }] };
  const m = await M.importFile(await exportNow(p)), r = await M.frameReader(m), a = pixel(await r.next(.4), 300, 180), z = pixel(await r.next(1.7), 300, 180); await r.close(); ok(close(a, [32, 64, 224]) && close(z, [224, 32, 32]), `${a} / ${z}`);
});
await test('playback runs and shows the picture', async () => {
  const l = U.newMediaLayer(keep.clip, 0); P().layers = [l]; U.S.t = 0; U.commit(); await wait(900); U.play(); await wait(900); const t = U.S.t, c = U.getRenderer().canvas, px = pixel(c, c.width / 2, c.height / 2); ok(U.S.playing, 'stopped early'); await wait(1700); ok(!U.S.playing, 'did not stop at the end'); ok(t > .4 && t < 1.4, 'clock at ' + t); ok(close(px, [224, 32, 32], 60) || close(px, [32, 64, 224], 60), 'picture ' + px); return `clock ${t.toFixed(2)} s`;
});
await test('jumping in a video always shows the right frame', async () => {
  const keepP = U.S.root; for (let i = 0; i < 8; i++) { await U.openProject(C.newProject('Seek', 720, 1280)); U.addLayer(U.newMediaLayer(keep.clip, 0)); for (const [t, want] of [[1.3, [32, 64, 224]], [.3, [224, 32, 32]]]) { U.seek(t); const c = U.getRenderer().canvas; let px; for (let n = 0; n < 30 && !(px && close(px, want, 60)); n++) { await wait(100); px = pixel(c, c.width / 2, c.height / 2); } ok(close(px, want, 60), `try ${i}, ${t} s: ${px}`); } }
  await U.openProject(keepP);
});
await test('cut frames, masks, mattes, links and camera draw', async () => {
  const p = P(), a = U.addShape('ellipse'), v = p.layers.at(-1), n = U.addLayer(C.newLayer('null', 'Null 1', 0, 3)), cam = U.addLayer(C.newLayer('camera', 'Cam', 0, 3)); a.parent = n.id; n.props.x = 100; cam.props.ry = 12;
  p.layers = [cam, n, a, v]; v.matteBy = 'alpha'; v.masks = [C.newMask('rect', 300, 200), C.newMask('path', 9, 9, { pts: [[0, 0], [100, 0], [50, 90]], mode: 'sub' }), C.newMask('ellipse', 80, 80, { mode: 'intersect', invert: true })]; v.pins = [{ u: .2, v: .5, dx: 0, dy: 0 }, { u: .8, v: .5, dx: 60, dy: -30 }]; a.start = n.start = 0; U.seek(.5); U.commit(); await wait(400); ok(!U.getRenderer().gl.getError(), 'graphics error');
});
await test('every tool panel opens for every layer', async () => {
  const p = C.newProject('Panels', 1080, 1920); await U.openProject(p); const img = keep.img = await M.importFile(new File([await M.toBlob(picture())], 'person.png', { type: 'image/png' }));
  const ls = [U.newMediaLayer(keep.clip, 0), U.newMediaLayer(img, 0), U.newMediaLayer(keep.beat, 0)]; for (const l of ls) U.addLayer(l); U.addText('Words'); U.addShape('heart'); U.addLayer(C.newLayer('comp', 'comp', 0, 3, { comp: C.newProject('comp', 1080, 1920) })); U.addLayer(C.newLayer('boxes', 'boxes', 0, 3, { boxes: { data: [[0, [[1, 5, 5, 90, 60], [2, 200, 90, 50, 50]]]], w: 640, h: 360, color: '#ffc24b', style: 'full', label: 'position', links: true, line: 3 } })); for (const t of ['solid', 'adjust', 'camera', 'null']) U.addLayer(C.newLayer(t, t, 0, 3, t === 'solid' ? { color: '#336699' } : {}));
  const names = ['transform', 'camera', 'speed', 'volume', 'blend', 'fx', 'fxadd', 'presets', 'masks', 'puppet', 'track', 'ai', 'parts', 'link', 'keys', 'text', 'textanim', 'shape', 'solid', 'shapes', 'captions', 'beats', 'assistant', 'project', 'export', 'look', 'group', 'boxes', 'liquify', 'cloth']; let n = 0;
  const only = { text: ['text'], textanim: ['text'], shape: ['shape'], solid: ['solid'], speed: ['video', 'audio'], volume: ['video', 'audio'], track: ['video'], ai: ['video', 'image'], parts: ['video', 'image'], camera: ['camera'], boxes: ['boxes'] }, visual = ['fx', 'fxadd', 'presets', 'masks', 'puppet', 'blend', 'liquify', 'cloth'];
  for (const l of p.layers) { U.select(l.id); ok(tools(l).every(t => t[1] && typeof t[2] === 'function'), 'bad tool'); for (const name of names) { if (only[name] && !only[name].includes(l.type) || visual.includes(name) && !C.VISUAL(l)) continue; U.openPanel(name); ok(!U.$('panel').hidden && U.$('panel').querySelector('.body').children.length, `${name} on ${l.type}`); ok(!/undefined|NaN|\[object/.test(U.$('panel').textContent), `${name} on ${l.type} shows a broken value`); n++; } }
  U.openPanel(null); return `${n} panels`;
});
await test('controls, keyframes, undo and redo', async () => {
  const l = P().layers.find(l => l.type === 'shape'); U.select(l.id); U.openPanel('transform'); U.seek(0); await wait(60); const row = [...document.querySelectorAll('.prop')].find(r => r.textContent.includes('Rotation')); row.querySelector('.dia').click(); U.seek(1); await wait(60);
  const s = [...document.querySelectorAll('.prop')].find(r => r.textContent.includes('Rotation')).querySelector('[type=range]'); s.value = 90; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); const now = () => P().layers.find(x => x.id === l.id).props.rot; ok(now().k?.length === 2, 'keyframe missing'); ok(Math.abs(C.at(now(), .5) - 45) < 2, 'motion is wrong');
  U.travel(-1); ok(now().k.length === 1, 'undo'); U.travel(1); ok(now().k.length === 2, 'redo'); U.openPanel('curve', { path: ['props', 'rot'], from: { name: 'transform' } }); ok(document.querySelector('.curve svg'), 'curve editor'); U.openPanel(null);
});
await test('assistant edits the project', async () => {
  U.select(P().layers.find(l => l.type === 'video').id); const r = await assist('Slow motion 50%, add glow and film grain, zoom in slowly then add text "Day one"'); const v = P().layers.find(l => l.type === 'video'); ok(v.props.speed === .5 && v.fx.length === 2 && v.props.scale.k && P().layers[0].text?.text === 'Day one', r.join(' ')); const b = await assist('mark the beats'); ok(P().markers.length >= 6, b.join()); return [...r, ...b].join(' ');
});
await test('save, reload and back up', async () => {
  await U.save(); const id = P().id, n = P().layers.length, back = makeBackup(P()); const p = await readBackup(back); ok(p.id !== id && p.layers.length === n, 'backup'); await U.openProject(p); ok(P().layers.filter(l => l.media).every(l => M.media.has(l.media)), 'backup media'); await wait(500); U.S.p.name = 'Backup copy'; await U.save(); const pic = new Image(); pic.src = P().thumb; await pic.decode(); ok(pixel(pic, 9, 9).slice(0, 3).some(v => v > 30), 'black thumbnail'); const kept = await M.db.keys('media'); await M.sweep(); ok(P().layers.filter(l => l.media).every(l => kept.includes(l.media)), 'media was not stored'); const after = await M.db.keys('media'); ok(P().layers.filter(l => l.media).every(l => after.includes(l.media)), 'clean-up deleted media in use'); await M.db.del('projects', p.id); await readBackup(new File(['nonsense file'], 'x.lova')).then(() => { throw new Error('accepted a broken backup'); }, e => ok(/not a Lova backup/.test(e.message), e.message)); return `${back.size} bytes`;
});
const GIF = 'R0lGODlhPAAoAIMAAP/wAOBwCsRiCqhUCoxGCnA4ClQqCtweHjgcChwOCgAACgAAAAAAAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAPAAoAAAIlgAPCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgLAtjIsSOAjBg9igR5UaRHkhZNdkRZUSVHlhRdboQ5UeZHmhFt4swpcydEnT4dAg3KcChRhUaPIkyq1CDTpgSfQhUodWpVqFebZlW69WhXol+DhvU5dmfZqWjTql3L1qACgwkMIjBowGABgwQMDjAowGCAtoADCw4cEAAh+QQBFAALACwAAAAAPAAoAIP/8AAeyDzgcArEYgqoVAqMRgpwOApUKgo4HAocDgoAAAoAAAAAAAAAAAAAAAAAAAAIkwADCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgpAtjIsSOAjBg9igR5UaRHkhZNdkRZUSVHlhpdfoQpUeZMmhBt4oyoc+fDnj4bAg26cCjRhEaPHkyqtCDTpgOfQg0gFWrVpleVZj26lWjXoF99ht05FmfZqWjTql1LdIFBtwXhEpQ7kK5AuwHw6mXLt6/fvwMDAgAh+QQBHgALACwAAAAAPAAoAIP/8ADgcArEYgqoVAqMRgooPOZwOApUKgo4HAocDgoAAAoAAAAAAAAAAAAAAAAAAAAIkwALCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzKgTAsaNHABovfhwZ0uLIjyUrnvSYkuLKji0nvuQYU+JMkDUh3sypcybPhzt/NgwqdCHRogmPIj2odGnBpk4HQo1aYGpUq06xLtWKlGtRr0LB/hTLk2xOs1TTql3LNuICg28LxiU4d2BdgXcL5N3btq/fv34DAgA7';
const tool = (l, name) => { const t = tools(l).find(t => t[1] === name); ok(t, `no ${name} tool on ${l.type}`); return t[2](); };
const shot = async t => { U.pause(); U.S.t = t; U.draw(); await wait(700); const v = U.getRenderer().canvas, c = M.makeCanvas(36, 64); c.getContext('2d').drawImage(v, 0, 0, 36, 64); return c.getContext('2d').getImageData(0, 0, 36, 64).data; };
const same = (a, b, d, what) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); s /= a.length; ok(s < d, `${what}: pictures differ by ${s.toFixed(1)}`); return s; };
const differ = (a, b, what) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); ok(s / a.length > .6, `${what} changed nothing (${(s / a.length).toFixed(2)})`); };
await test('groups: same picture and sound, open, undo, ungroup', async () => {
  await U.openProject(C.newProject('Groups', 720, 1280)); const v = U.addLayer(U.newMediaLayer(keep.clip, 0)), n = U.addLayer(C.newLayer('null', 'N', 0, 2)), s = U.addShape('star'); s.start = 0; s.parent = n.id; n.props.x = { k: [{ t: 0, v: -150 }, { t: 2, v: 150 }] }; s.fx.push(newFx('glow')); U.commit();
  const a = await shot(1.2), snd = M.mix(P(), .2, 1)[0]; U.select(s.id); tool(s, 'Group'); [...document.querySelectorAll('#panel .chips button')].find(b => b.textContent === v.name).click(); [...document.querySelectorAll('#panel button.hot')].find(b => /^Group 2/.test(b.textContent)).click();
  const g = P().layers[0]; ok(P().layers.length === 1 && g.comp.layers.length === 3, 'group holds ' + P().layers.map(l => l.name)); const d = same(a, await shot(1.2), 3, 'grouped');
  const snd2 = M.mix(P(), .2, 1)[0]; let e = 0; for (let i = 0; i < snd.length; i++) e = Math.max(e, Math.abs(snd[i] - snd2[i])); ok(e < .02, 'sound differs by ' + e); ok(M.hasSound(P()), 'group is silent');
  tool(g, 'Open'); ok(P() !== U.S.root && P().layers.length === 3, 'did not open'); U.select(P().layers.find(l => l.type === 'shape').id); U.setProp(U.sel(), 'scale', 40); U.commit(); U.travel(-1); ok(U.S.path.length === 1 && P().layers.find(l => l.type === 'shape').props.scale === 100, 'undo inside a group'); U.travel(1); U.closeGroup(); ok(P() === U.S.root && P().layers[0].comp.layers.find(l => l.type === 'shape').props.scale === 40, 'edit was lost'); U.travel(-1); ok(P().layers[0].comp?.layers.find(l => l.type === 'shape').props.scale === 100, 'undo after closing');
  const copy = U.duplicate(P().layers[0]); ok(copy.comp.layers.every(x => !P().layers[1].comp.layers.some(y => y.id === x.id)), 'copies share ids'); U.remove(copy); await U.save(); const saved = await M.db.get('projects', U.S.root.id); ok(saved.layers[0].comp?.layers.length === 3, 'group not saved');
  const m = await M.importFile(await exportNow(P())), r = await M.frameReader(m), f = M.makeCanvas(36, 64); f.getContext('2d').drawImage(await r.next(1.2), 0, 0, 36, 64); await r.close(); same(a, f.getContext('2d').getImageData(0, 0, 36, 64).data, 8, 'exported group'); ok(m.hasAudio, 'exported group is silent');
  tool(P().layers[0], 'Ungroup'); ok(P().layers.length === 3, 'ungroup'); same(a, await shot(1.2), 3, 'ungrouped'); return `off by ${d.toFixed(2)}`;
});
await test('pre-render and go back', async () => {
  const s = P().layers.find(l => l.type === 'shape'), v = P().layers.find(l => l.type === 'video'); delete s.parent; s.props.opacity = 60; U.commit(); const a = await shot(.6); await tool(s, 'Pre-render'); const b = P().layers.find(l => l.id === s.id); ok(b.type === 'video' && b.baked, 'not pre-rendered'); await wait(900); const d = same(a, await shot(.6), 6, 'pre-rendered');
  const back = makeBackup(U.S.root), p = await readBackup(back); ok(M.media.has(b.media) && p.layers.length === 3, 'backup'); await M.db.del('projects', p.id);
  await tool(b, 'Go back'); ok(P().layers.find(l => l.id === s.id).type === 'shape', 'did not go back'); same(a, await shot(.6), 3, 'went back'); ok(v, 'video'); return `off by ${d.toFixed(2)}`;
});
await test('GIFs move', async () => {
  const m = await M.importFile(new File([Uint8Array.from(atob(GIF), c => c.charCodeAt(0))], 'dance.gif', { type: 'image/gif' })); ok(m.gif?.frames.length === 3 && m.w === 60, 'frames ' + m.gif?.frames.length); const p = C.newProject('Gif', 60, 40), l = U.newMediaLayer(m, 0); l.dur = 1.2; l.props.scale = 100; p.layers.push(l);
  const r = new Renderer(document.createElement('canvas')); r.resize(60, 40); const at = t => { r.render(p, t, M.sources(p, 1, () => null)); return pixel(r.canvas, 2, 36); }; const all = [at(.05), at(.2), at(.5), at(.65)]; r.destroy(); ok(close(all[0], [220, 30, 30]) && close(all[1], [30, 200, 60]) && close(all[2], [40, 60, 230]) && close(all[3], [220, 30, 30]), all.join(' / '));
});
await test('3D models draw with light and depth', async () => {
  const cube = 'v -1 -1 1\nv 1 -1 1\nv 1 1 1\nv -1 1 1\nv -1 -1 -1\nv 1 -1 -1\nv 1 1 -1\nv -1 1 -1\nf 1 2 3 4\nf 6 5 8 7\nf 2 6 7 3\nf 5 1 4 8\nf 4 3 7 8\nf 5 6 2 1\n', m = await M.importFile(new File([cube], 'cube.obj')), p = C.newProject('3D', 400, 400), l = U.newMediaLayer(m, 0), r = new Renderer(document.createElement('canvas')); p.layers.push(l); r.resize(200, 200); l.props.ry = 30; l.props.rx = -20; l.model.paint = true; l.model.color = '#ff3020';
  const go = () => { ok(r.render(p, 0, M.sources(p, .5, () => null)), 'no draw'); ok(!r.gl.getError(), 'graphics error'); }; go(); const mid = pixel(r.canvas, 120, 100), side = pixel(r.canvas, 38, 100), corner = pixel(r.canvas, 4, 4); ok(mid[0] > 60 && mid[0] > mid[2] * 1.5, 'front ' + mid); ok(corner[0] < 5, 'corner ' + corner); ok(!close(mid, side, 12), `flat light ${mid} / ${side}`); l.props.opacity = 50; l.fx.push(newFx('glow')); l.mblur = 1; l.props.ry = { k: [{ t: -1, v: -90, e: C.EASES.Linear }, { t: 1, v: 90 }] }; go(); r.destroy(); return `front ${mid.slice(0, 3)}, side ${side.slice(0, 3)}`;
});
await test('liquify, cloth, motion blur and effects steered by another layer', async () => {
  const src = picture(), p = C.newProject('', 480, 640), l = C.newLayer('image', 'a', 0, 4), k = C.newLayer('shape', 'b', 0, 4, { shape: { kind: 'star', w: 300, h: 300, color: '#ffffff', stroke: 0, strokeColor: '#ffffff', round: 0, sides: 5 } }), r = new Renderer(document.createElement('canvas')); p.layers.push(l, k); k.hidden = true; r.resize(120, 160);
  const from = M.sources(p, .25, () => null), go = () => { ok(r.render(p, 1.5, (x, t, q) => x === l ? { el: src, version: 1, w: 480, h: 640 } : from(x, t, q)), 'no draw'); ok(!r.gl.getError(), 'graphics error'); const c = M.makeCanvas(36, 64); c.getContext('2d').drawImage(r.canvas, 0, 0, 36, 64); return c.getContext('2d').getImageData(0, 0, 36, 64).data; }, plain = go();
  l.warp = { pts: [[0, -80, 90, 20, 200, 0], [0, 100, 0, 0, 200, 1]], p: { amount: 100 } }; differ(plain, go(), 'liquify'); delete l.warp; l.cloth = { hold: 'left', wind: 1.5, gravity: 1, shade: 1 }; differ(plain, go(), 'cloth'); delete l.cloth; same(plain, go(), .1, 'bending removed');
  l.props.x = { k: [{ t: 1, v: -400, e: C.EASES.Linear }, { t: 2, v: 400 }] }; const sharp = go(); l.mblur = 1; differ(sharp, go(), 'motion blur'); l.mblur = 0; l.props.x = 0;
  for (const id of ['displace', 'refract', 'mapblur', 'mapwipe']) { l.fx = [newFx(id)]; const own = go(); l.fx[0].map = k.id; differ(own, go(), id); } r.destroy();
});
await test('sound effects change the sound and keep its length', async () => {
  const p = C.newProject('', 100, 100), tone = await M.importFile(wav(t => Math.sin(440 * 6.2832 * t) * .6, 2)), l = C.newLayer('audio', 'a', 0, 2, { media: tone.id, afx: {} }); p.layers.push(l); const dry = M.mix(p, 0, 2)[0], hum = a => { let n = 0; for (let i = 4001; i < 34000; i++) if (a[i - 1] < 0 && a[i] >= 0) n++; return n; };
  for (const [k, v] of Object.entries({ pitch: 12, reverb: 1, echo: 1, bass: 1, muffle: 1, phone: 1, wide: 1, robot: 1, tremolo: 1, crush: 1 })) { l.afx = { [k]: v }; const w = M.mix(p, 0, 2)[k === 'wide' ? 1 : 0]; ok(w.length === dry.length && w.every(Number.isFinite), k + ' broke'); ok(w.some((x, i) => Math.abs(x - dry[i]) > .01), k + ' changed nothing'); }
  l.afx = { pitch: 12 }; const up = hum(M.mix(p, 0, 2)[0]) / hum(dry); ok(up > 1.7 && up < 2.3, 'an octave up gave ' + up.toFixed(2)); l.afx = { keep: 1 }; l.props.speed = 2; l.dur = 1; const kept = hum(M.mix(p, 0, 1)[0]) / hum(dry); ok(kept > .75 && kept < 1.3, 'kept pitch gave ' + kept.toFixed(2)); return `octave ${up.toFixed(2)}, kept ${kept.toFixed(2)}`;
});
await test('find moving areas', async () => {
  const p = C.newProject('', 640, 360), s = C.newLayer('shape', 's', 0, 1, { shape: { kind: 'rectangle', w: 90, h: 90, color: '#ffffff', stroke: 0, strokeColor: '#ffffff', round: 0, sides: 4 } }); s.props.x = { k: [{ t: 0, v: -200, e: C.EASES.Linear }, { t: 1, v: 200 }] }; p.layers.push(s); const m = await M.importFile(await exportNow(p)), l = C.newLayer('video', 'v', 0, m.dur, { media: m.id }), d = await AI.findMovement(l, m, .5, () => {}, () => false);
  const a = d[3][1][0], b = d[9][1][0]; ok(a && b && b[1] > a[1] + 80, JSON.stringify([a, b])); return `${d.length} moments`;
});
await test('locked layers stay put, key rows, presets as files', async () => {
  await U.openProject(C.newProject('Rows', 720, 1280)); const s = U.addShape('heart'); s.props.rot = { k: [{ t: 0, v: 0 }, { t: 1, v: 90 }] }; s.fx.push(newFx('blur', { radius: { k: [{ t: 0, v: 0 }, { t: 2, v: 50 }] } })); U.commit(); tool(s, 'Key rows'); ok(document.querySelectorAll('.lane').length === 2, 'rows ' + document.querySelectorAll('.lane').length);
  const key = document.querySelectorAll('.lane')[1].querySelectorAll('.k')[1], box = key.getBoundingClientRect(), ev = (n, x) => new PointerEvent(n, { bubbles: true, pointerId: 5, clientX: x, clientY: box.y + 8 }); key.dispatchEvent(ev('pointerdown', box.x)); dispatchEvent(ev('pointermove', box.x + U.S.zoom)); dispatchEvent(ev('pointerup', box.x + U.S.zoom)); const l = P().layers[0]; ok(Math.abs(l.fx[0].p.radius.k[1].t - 3) < .1 && l.props.rot.k[1].t === 1, 'dragging one key moved ' + JSON.stringify([l.fx[0].p.radius.k.map(k => k.t), l.props.rot.k.map(k => k.t)]));
  tool(l, 'Lock'); U.remove(l); ok(P().layers.length === 1 && !U.splitAt(l, 1), 'a locked layer changed'); tool(l, 'Unlock'); U.S.rows = 0;
  const list = readPresets(JSON.stringify({ lova: 'presets', v: 1, list: [{ name: 'Mine', look: C.lookOf(l) }] })); ok(list[0].look.fx[0].p.radius.k.length === 2 && list[0].look.props.rot, 'preset lost keys'); const evil = readPresets(JSON.stringify({ lova: 'presets', list: [{ name: '<img src=x>', look: { dur: 1, fx: [{ type: 'blur', p: { radius: 'boom' } }, { type: '__proto__' }] } }] })); ok(evil[0].look.fx.length === 1 && Number.isFinite(evil[0].look.fx[0].p.radius), 'bad preset'); let no; try { readPresets('nope'); } catch (e) { no = e; } ok(/No Lova presets/.test(no?.message), 'accepted nonsense');
});
await test('languages', async () => {
  U.select(P().layers[0].id); for (const [c, n] of LANGS) { setLang(c); U.refreshAll(); U.openPanel('look'); ok(!/undefined|\[object/.test(document.body.innerText), n); await wait(20); } ok(U.$('tools').textContent.includes('特效'), 'not translated'); prefs.own = ['#101820', '#f0f4f8', '#20c0ff', '#ffe060']; prefs.theme = 'Mine'; dispatchEvent(new Event('lovalook')); ok(getComputedStyle(document.documentElement).getPropertyValue('--bg') === '#101820', 'own theme'); prefs.own = null; prefs.theme = 'Ember'; setLang(prefs.lang); U.openPanel(null); dispatchEvent(new Event('lovalook'));
});
await test('export button ends on the finished video', async () => {
  P().layers[0].dur = .5; U.commit(); U.openPanel('export'); [...document.querySelectorAll('#panel button.hot')].at(-1).click(); for (let i = 0; i < 300 && !document.querySelector('#dialog video'); i++) await wait(100); const v = document.querySelector('#dialog video'); ok(v, 'no finished screen'); for (let i = 0; i < 80 && !v.duration; i++) await wait(100); ok(v.videoWidth === 1080 && Math.abs(v.duration - .5) < .1, `${v.videoWidth} wide, ${v.duration} s`); document.querySelector('#dialog button').click(); await wait(100); ok(!U.$('dialog').open, 'did not close');
});
await test('themes and layouts', async () => { for (const t in THEMES) for (const l of ['standard', 'preview', 'timeline', 'middle']) { prefs.theme = t; prefs.layout = l; dispatchEvent(new Event('lovalook')); await wait(30); ok(U.$('stage').clientHeight > 60 && U.$('timeline').clientHeight > 40, `${t} ${l}`); } prefs.theme = 'Ember'; prefs.layout = 'standard'; dispatchEvent(new Event('lovalook')); });
if (!quick) {
  const still = C.newLayer('image', 'i', 0, 2), vid = C.newLayer('video', 'v', 0, .5, {}), no = () => false;
  await test('AI: remove background', async () => { const id = await AI.cutSubject(still, keep.img, () => {}, no), x = M.mattes.get(id), at = (u, v) => x.frames[0][Math.floor(v * 320) * 320 + Math.floor(u * 320)]; ok(at(.5, .4) > 180 && at(.04, .05) < 60, `middle ${at(.5, .4)}, corner ${at(.04, .05)}`); return `middle ${at(.5, .4)}, corner ${at(.04, .05)}`; });
  const photo = await fetch('person.jpg').catch(() => null), man = photo?.ok ? await M.importFile(new File([await photo.blob()], 'person.jpg', { type: 'image/jpeg' })) : null; // test files are not shipped
  const spot = (id, u, v) => { const x = M.mattes.get(id), s = x.size; return x.frames[0][Math.floor(v * s) * s + Math.floor(u * s)]; };
  await test('AI: body parts, fast', async () => { const m = man || keep.img, f = await AI.findParts(still, m, 'fast'); if (man) ok(['Hair', 'Face', 'Clothes', 'Body skin'].every(n => f.includes(n)), 'found ' + f); const ids = await AI.cutParts(still, m, 'fast', f.map(x => [x]), () => {}, no); if (man) { const face = ids[f.indexOf('Face')], cloth = ids[f.indexOf('Clothes')]; ok(spot(face, .41, .33) > 180 && spot(face, .5, .75) < 60 && spot(cloth, .3, .8) > 180 && spot(cloth, .41, .33) < 60, `face ${spot(face, .41, .33)}, clothes ${spot(cloth, .3, .8)}`); } ok(ids.length === f.length && ids.every(i => M.mattes.has(i)), 'masks'); return f.join(', '); });
  await test('AI: body parts, detailed', async () => { const f = await AI.findParts(still, man || keep.img, 'full'); ok(f.length && (!man || f.includes('Face') && f.includes('Hair')), 'found ' + f); return f.join(', '); });
  await test('AI: body parts on video', async () => { const ids = await AI.cutParts(vid, keep.clip, 'fast', [['Hair'], ['Clothes']], () => {}, no); ok(M.mattes.get(ids[0]).frames.length === 7, 'frames ' + M.mattes.get(ids[0]).frames.length); });
  await test('AI: follow a face and find shots', async () => {
    const p = C.newProject('', 640, 360), a = C.newLayer('image', 'a', 0, 1, { media: (man || keep.img).id }), b = C.newLayer('solid', 'b', 1, 1, { color: '#e0e020' }); a.props.scale = 60; a.props.x = { k: [{ t: 0, v: -120, e: C.EASES.Linear }, { t: 1, v: 120 }] }; p.layers.push(a, b);
    const m = await M.importFile(await exportNow(p)), l = C.newLayer('video', 'v', 0, m.dur, { media: m.id }), cuts = await AI.sceneCuts(l, m, () => {}, no); ok(cuts.length === 1 && Math.abs(cuts[0] - 1) < .15, 'cuts ' + cuts);
    l.dur = .9; const pts = await AI.followFace(l, m, () => {}, no); if (man) ok(pts.length > 5 && pts.at(-1)[1] - pts[0][1] > .12, JSON.stringify(pts)); return `cut at ${cuts[0].toFixed(2)} s, ${pts.length} face points`;
  });
  await test('AI: upscale', async () => { const c = M.makeCanvas(120, 80); c.getContext('2d').drawImage(picture(), 0, 0, 480, 640, 0, 0, 120, 80); const m = await AI.upscale(await M.addImage(c, 'tiny'), () => {}); ok(m.w === 480 && m.h === 320, `${m.w}x${m.h}`); const a = pixel(m.canvas, 20, 20), b = pixel(c, 5, 5), again = pixel((await M.db.get('media', m.id)).blob ? await createImageBitmap((await M.db.get('media', m.id)).blob) : m.canvas, 20, 20); ok(close(a, b, 30), `colors changed: ${b} became ${a}, saved file ${again}`); });
  await test('AI: colorize', async () => { const c = M.makeCanvas(480, 640), g = c.getContext('2d'); g.drawImage(picture(), 0, 0); const d = g.getImageData(0, 0, 480, 640); for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = d.data[i] * .3 + d.data[i + 1] * .59 + d.data[i + 2] * .11; g.putImageData(d, 0, 0); const m = await AI.colorize(await M.addImage(c, 'gray')), px = pixel(m.canvas, 240, 230); ok(Math.max(...px.slice(0, 3)) - Math.min(...px.slice(0, 3)) > 6, 'still gray ' + px); return 'face ' + px.slice(0, 3); });
  await test('AI: colorize video', async () => { const l = C.newLayer('video', 'v', 0, .5, { media: keep.clip.id }), id = await AI.colorizeVideo(l, keep.clip, () => {}, no), x = M.mattes.get(id); ok(x.frames.length === 3 && x.frames[0].length === 128 * 128 * 4, `${x.frames.length} frames`); l.tint = id; const p = C.newProject('', 640, 360), r = new Renderer(document.createElement('canvas')), f = await M.frameReader(keep.clip); p.layers.push(l); r.resize(64, 36); const el = await f.next(.2); ok(r.render(p, .2, M.sources(p, .1, () => ({ el, version: 1 }))) && !r.gl.getError(), 'did not draw'); await f.close(); r.destroy(); });
  await test('AI: captions', async () => { let snd; const f = await fetch('speech.wav').catch(() => null); if (f?.ok) { const m = await M.importFile(new File([await f.blob()], 'speech.wav', { type: 'audio/wav' })), p = C.newProject('', 9, 9); p.layers.push(C.newLayer('audio', 's', 0, m.dur, { media: m.id })); snd = M.mix(p, 0, m.dur); } else snd = [0, 1].map(() => Float32Array.from({ length: 44100 * 2 }, (_, i) => Math.sin(i / 20) * .3)); const r = await AI.captions(snd, 'en', () => {}); if (f?.ok) ok(/editor/i.test(r.map(x => x.text).join(' ')), JSON.stringify(r)); return JSON.stringify(r).slice(0, 300); });
  AI.stop();
}
if (window.webkit?.messageHandlers?.lova) await test('iPhone: hand a file to the share sheet', async () => { await M.saveFile(keep.file); const n = await window.webkit.messageHandlers.lova.postMessage({ op: 'size' }); ok(n === keep.file.size, `${n} of ${keep.file.size} bytes`); });
U.S.p = null; for (const p of await M.db.all('projects')) if (!mine.has(p.id)) await M.db.del('projects', p.id);
const failed = results.filter(r => !r.ok);
window.__result = { passed: results.length - failed.length, failed: failed.map(f => `${f.name}: ${f.info}`), errors };
say(`DONE ${window.__result.passed} passed, ${failed.length} failed`);
