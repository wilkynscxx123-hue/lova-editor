import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../www/js/core.js';
import { readGif, gifFrame } from '../www/js/gif.js';
import { readModel } from '../www/js/mesh.js';
import { field, GRID } from '../www/js/warp.js';
import { Mover } from '../www/js/track.js';
import { table, setLang, tr } from '../www/js/lang.js';
const GIF = 'R0lGODlhPAAoAIMAAP/wAOBwCsRiCqhUCoxGCnA4ClQqCtweHjgcChwOCgAACgAAAAAAAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAPAAoAAAIlgAPCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgLAtjIsSOAjBg9igR5UaRHkhZNdkRZUSVHlhRdboQ5UeZHmhFt4swpcydEnT4dAg3KcChRhUaPIkyq1CDTpgSfQhUodWpVqFebZlW69WhXol+DhvU5dmfZqWjTql3L1qACgwkMIjBowGABgwQMDjAowGCAtoADCw4cEAAh+QQBFAALACwAAAAAPAAoAIP/8AAeyDzgcArEYgqoVAqMRgpwOApUKgo4HAocDgoAAAoAAAAAAAAAAAAAAAAAAAAIkwADCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgpAtjIsSOAjBg9igR5UaRHkhZNdkRZUSVHlhpdfoQpUeZMmhBt4oyoc+fDnj4bAg26cCjRhEaPHkyqtCDTpgOfQg0gFWrVpleVZj26lWjXoF99ht05FmfZqWjTql1LdIFBtwXhEpQ7kK5AuwHw6mXLt6/fvwMDAgAh+QQBHgALACwAAAAAPAAoAIP/8ADgcArEYgqoVAqMRgooPOZwOApUKgo4HAocDgoAAAoAAAAAAAAAAAAAAAAAAAAIkwALCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzKgTAsaNHABovfhwZ0uLIjyUrnvSYkuLKji0nvuQYU+JMkDUh3sypcybPhzt/NgwqdCHRogmPIj2odGnBpk4HQo1aYGpUq06xLtWKlGtRr0LB/hTLk2xOs1TTql3LNuICg28LxiU4d2BdgXcL5N3btq/fv34DAgA7';
const near = (a, b, d = .01) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const scene = () => { const p = C.newProject('t', 1080, 1920), a = C.newLayer('image', 'a', 1, 3), b = C.newLayer('text', 'b', 2, 4), n = C.newLayer('null', 'n', 0, 8), c = C.newLayer('image', 'c', 0, 5); a.parent = n.id; a.props.x = { k: [{ t: 0, v: 0, e: C.EASES.Linear }, { t: 2, v: 100 }] }; n.props.x = 50; p.layers.push(a, b, c, n); return { p, a, b, c, n }; };

test('grouping keeps every layer in the same place at the same time, and ungrouping undoes it', () => {
  const { p, a, b, c, n } = scene(), before = [...C.layerMatrix(p, a, 2)], g = C.groupLayers(p, [a.id, b.id]);
  assert.deepEqual(p.layers.map(l => l.name), ['Group', 'c']); // the null came along because a is linked to it
  assert.equal(g.start, 0); assert.equal(g.dur, 8);
  assert.deepEqual([...C.layerMatrix(g.comp, a, C.compTime(g, 2))], before);
  g.start = 1; const seen = []; C.walk(p, 3, (l, t, on) => seen.push([l.name, t, on])); assert.deepEqual(seen.find(s => s[0] === 'a'), ['a', 2, true]); g.start = 0;
  C.ungroup(p, g); assert.deepEqual([...C.layerMatrix(p, a, 2)], before); assert.deepEqual(p.layers.map(l => l.name), ['a', 'b', 'n', 'c']); assert.equal(c.start, 0); assert.ok(n);
});
test('ungrouping a moved and trimmed group keeps the picture', () => {
  const { p, a, b } = scene(), g = C.groupLayers(p, [a.id, b.id]); g.props.scale = 50; g.props.x = 200; C.trimStart(g, 2.5);
  const l = g.comp.layers.find(x => x.name === 'b'), q = C.layerMatrix(g.comp, l, C.compTime(g, 3)), at = C.project(p, C.layerMatrix(p, g, 3), ...C.project(p, q, 10, 20).map((v, i) => v - [p.w, p.h][i] / 2));
  C.ungroup(p, g); const now = C.project(p, C.layerMatrix(p, p.layers.find(x => x.name === 'b'), 3), 10, 20); near(now[0], at[0], .1); near(now[1], at[1], .1);
  assert.ok(p.layers.every(x => x.start >= 0));
});
test('copies of a group share no ids', () => {
  const { p, a, b } = scene(), g = C.groupLayers(p, [a.id, b.id]), copy = C.renew(C.clone(g)), ids = l => C.everyLayer({ layers: [l] }).map(x => x.id);
  assert.equal(new Set([...ids(g), ...ids(copy)]).size, 8);
  const kid = copy.comp.layers.find(x => x.name === 'a'); assert.equal(kid.parent, copy.comp.layers.find(x => x.name === 'n').id);
  const half = C.split(p, g, 4); assert.equal(new Set([...ids(g), ...ids(half)]).size, 8); near(C.compTime(half, 4), 4);
});
test('trimming can carry the keyframes along', () => {
  const mk = () => { const l = C.newLayer('image', 'x', 0, 5); l.props.x = { k: [{ t: 1, v: 0 }, { t: 2, v: 9 }] }; return l; }, a = mk(), b = mk();
  C.trimStart(a, 1); C.trimStart(b, 1, true); assert.deepEqual(C.keyTimes(a), [0, 1]); assert.deepEqual(C.keyTimes(b), [1, 2]);
});
test('a GIF gives the right pictures at the right times', () => {
  const shots = [], make = (w, h) => ({ width: w, height: h, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: i => shots.push(i.data.slice()), drawImage() {} }) });
  const g = readGif(Uint8Array.from(atob(GIF), c => c.charCodeAt(0)).buffer, make), px = (n, x, y) => [...shots[n].slice((y * 60 + x) * 4, (y * 60 + x) * 4 + 4)];
  assert.equal(g.w, 60); assert.equal(g.frames.length, 3); near(g.total, .6);
  assert.deepEqual([px(0, 50, 20), px(1, 50, 38), px(2, 2, 2)], [[220, 30, 30, 255], [30, 200, 60, 255], [40, 60, 230, 255]]);
  assert.deepEqual([px(0, 10, 10), px(1, 25, 10), px(2, 40, 10)], Array(3).fill([255, 240, 0, 255])); assert.deepEqual(px(2, 10, 10), [40, 60, 230, 255]);
  assert.deepEqual([0, .15, .35, .65, -.1].map(t => gifFrame(g, t)), [0, 1, 2, 0, 2]);
  assert.equal(readGif(new TextEncoder().encode('not a gif at all').buffer, make), null);
});
test('3D files are read, centred and sized', async () => {
  const obj = await readModel(new Blob(['v 0 0 0\nv 4 0 0\nv 4 2 0\nv 0 2 0\nf 1 2 3 4\n']));
  assert.equal(obj.parts[0].pos.length, 18); near(Math.max(...obj.parts[0].pos), .5); near(Math.min(...obj.parts[0].pos), -.5); near(Math.abs(obj.parts[0].nrm[2]), 1);
  const bin = new Uint8Array(44); new Float32Array(bin.buffer, 0, 9).set([0, 0, 0, 1, 0, 0, 0, 1, 0]); new Uint16Array(bin.buffer, 36, 3).set([0, 1, 2]);
  const json = { asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, translation: [5, 5, 5], scale: [3, 3, 3] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0 } }], buffers: [{ byteLength: 44 }], bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }] };
  let t = JSON.stringify(json); while (t.length % 4) t += ' ';
  const head = new Uint32Array([0x46546c67, 2, 12 + 8 + t.length + 8 + 44, t.length, 0x4e4f534a]), glb = await readModel(new Blob([head, t, new Uint32Array([44, 0x004e4942]), bin]));
  assert.deepEqual(glb.parts[0].color, [1, 0, 0, 1]); near(Math.max(...glb.parts[0].pos), .5);
  await assert.rejects(readModel(new Blob(['hello'])), /No 3D shape/);
});
test('liquify moves only what the brush touched, and cloth hangs from its top edge', () => {
  const l = C.newLayer('image', 'x', 0, 4), N = GRID + 1, mid = (GRID / 2 * N + GRID / 2) * 4; l.warp = { pts: [[0, 0, 30, 0, 50, 0]], p: { amount: 100 } };
  let f = field(l, 0, 400, 400); near(f[mid], 30); near(f[0], 0); l.warp.p.amount = 50; near(field(l, 0, 400, 400)[mid], 15);
  delete l.warp; assert.equal(field(l, 0, 400, 400), null); l.cloth = { hold: 'top', wind: 1, gravity: 1, shade: 1 };
  f = field(l, 2, 400, 400); near(f[0], 0); near(f[1], 0); const low = (GRID * N + GRID / 2) * 4; assert.ok(Math.hypot(f[low], f[low + 1], f[low + 2]) > 5 && f.every(Number.isFinite), 'cloth did not move');
  const again = field(l, 2, 400, 400); assert.deepEqual([...again], [...f]); field(l, 3.5, 400, 400); assert.deepEqual([...field(l, 2, 400, 400)], [...f]); // the same moment always looks the same
});
test('moving areas are found and keep their number', () => {
  const m = new Mover(.5), pic = x => { const g = new Float32Array(160 * 90).fill(30); for (let j = 30; j < 60; j++) for (let i = x; i < x + 25; i++) g[j * 160 + i] = 220; return { g, w: 160, h: 90 }; };
  assert.deepEqual(m.step(pic(20)), []); const a = m.step(pic(26)), b = m.step(pic(32)); assert.equal(a.length, 1); assert.equal(b[0][0], a[0][0]); assert.ok(b[0][1] > a[0][1]);
});
test('languages', () => { for (const [k, v] of table) assert.equal(v.length, 9, k); setLang('ja'); assert.equal(tr('Delete'), '削除'); assert.equal(tr('Masks 2/8'), 'マスク 2/8'); assert.equal(tr('my own words'), 'my own words'); setLang('en'); assert.equal(tr('Delete'), 'Delete'); });
