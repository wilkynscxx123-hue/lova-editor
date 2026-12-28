import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../www/js/core.js';
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const layer = (o = {}) => C.newLayer('video', 'v', 2, 4, o);

test('keyframes interpolate, hold, and clamp outside the range', () => {
  const o = { v: 0 };
  C.toggleKey(o, 'v', 0); C.setAt(o, 'v', 2, 10);
  o.v.k[0].e = C.EASES.Linear;
  near(C.at(o.v, 1), 5); near(C.at(o.v, -1), 0); near(C.at(o.v, 9), 10);
  o.v.k[0].e = 'hold'; near(C.at(o.v, 1.9), 0);
  C.toggleKey(o, 'v', 2); C.toggleKey(o, 'v', 0); assert.equal(o.v, 0);
});
test('colors interpolate', () => assert.equal(C.at({ k: [{ t: 0, v: '#000000', e: C.EASES.Linear }, { t: 1, v: '#ffffff' }] }, .5), '#808080'));
test('split keeps motion, speed curve and source time continuous', () => {
  const p = C.newProject('p', 100, 100), l = layer(); p.layers.push(l);
  l.props.x = { k: [{ t: 0, v: 0, e: C.EASES.Smooth }, { t: 4, v: 100 }] };
  l.props.speed = { k: [{ t: 0, v: 1, e: C.EASES.Snap }, { t: 4, v: 3 }] };
  const ref = C.clone(l), b = C.split(p, l, 3.5);
  for (const t of [3.5, 4, 5, 5.9]) {
    near(C.at(b.props.x, t - b.start), C.at(ref.props.x, t - ref.start));
    near(C.sourceTime(b, t - b.start), C.sourceTime(ref, t - ref.start), .01);
  }
  near(l.dur + b.dur, 4); assert.equal(C.split(p, l, 2), null);
});
test('speed changes keep the same source range; reverse plays it backwards', () => {
  const l = layer({ srcIn: 1 });
  C.setSpeed(l, 2, 20); near(l.dur, 2); near(C.sourceTime(l, l.dur), 5);
  C.reverse(l); near(C.sourceTime(l, 0), 5); near(C.sourceTime(l, l.dur), 1);
});
test('reversing an animated speed curve mirrors source time', () => {
  const l = layer({ srcIn: 1 });
  l.props.speed = { k: [{ t: 0, v: 1, e: [.6, 0, 1, .6] }, { t: 4, v: 3, e: C.EASES.Smooth }] };
  const ref = C.clone(l); ref.id = 'ref'; C.reverse(l);
  for (const t of [0, 1, 2.5, 4]) near(C.sourceTime(l, t), C.sourceTime(ref, 4 - t), .01);
});
test('trimming the start never goes before the source or the timeline', () => {
  const l = layer({ srcIn: .5 });
  C.trimStart(l, -5); near(l.srcIn, 0); near(l.start, 1.5); near(l.dur, 4.5);
  C.trimStart(l, 100); near(l.dur, .1);
});
test('project and unproject are inverse, with 3D and a camera', () => {
  const p = C.newProject('p', 1080, 1920), l = layer(), c = C.newLayer('camera', 'c', 0, 10);
  Object.assign(l.props, { x: 50, y: -80, z: 200, rot: 20, ry: 35, scale: 140 }); Object.assign(c.props, { x: 30, rx: 10 });
  p.layers.push(c, l);
  const m = C.layerMatrix(p, l, 3), [X, Y] = C.project(p, m, 40, -25), q = C.unproject(p, m, X, Y);
  near(q[0], 40, .1); near(q[1], -25, .1);
});
test('split halves share a row, overlapping ones do not, and rows move together', () => {
  const p = C.newProject('p', 100, 100), a = layer(), z = layer(); p.layers.push(a, z);
  const b = C.split(p, a, 4);
  assert.equal(C.rowsOf(p).length, 2);
  C.moveRow(p, a, 1); assert.deepEqual(p.layers.map(l => l.id), [z.id, a.id, b.id]);
  b.start = 3; assert.equal(C.rowsOf(p).length, 3);
});
test('preset keys stay in order and inside the clip, even on short clips', () => {
  for (const dur of [.3, 1, 8]) for (const s of [[[0, 0], [.6, 1], [-.6, 1], [0, 0, 'end']], [[-.4, 0], [0, 400]], [[0, 1, 'lin'], [-.001, 1.2]]]) {
    const { k } = C.presetValue({ s }, dur);
    k.forEach((x, i) => assert.ok(x.t >= 0 && x.t <= dur + 1e-9 && (!i || x.t > k[i - 1].t), JSON.stringify(k)));
  }
});
test('cutting out gaps closes them, keeps source in step, and shortens overlays', () => {
  const p = C.newProject('p', 100, 100), v = C.newLayer('video', 'v', 0, 10), t = C.newLayer('text', 't', 3, 4), late = C.newLayer('image', 'i', 9, 2);
  p.layers.push(t, late, v); p.markers = [1, 4.5, 9];
  C.cutOut(p, [[2, 3], [4, 6]]);
  const clips = p.layers.filter(l => l.type === 'video').sort((a, b) => a.start - b.start);
  assert.deepEqual(clips.map(l => [l.start, l.dur, l.srcIn].map(n => Math.round(n * 100) / 100)), [[0, 2, 0], [2, 1, 3], [3, 4, 6]]);
  near(t.start, 2); near(t.dur, 2); near(late.start, 6); assert.deepEqual(p.markers, [1, 6]);
  assert.equal(new Set(p.layers.map(l => l.id)).size, p.layers.length);
  const q = C.newProject('q', 9, 9); q.layers.push(C.newLayer('audio', 'a', 0, 5)); C.cutOut(q, [[0, 5]]); assert.equal(q.layers.length, 0);
});
test('stretching and flipping keys, saved looks, and parent loops', () => {
  const l = layer(); l.props.x = { k: [{ t: 1, v: 0, e: C.EASES.Smooth }, { t: 2, v: 9 }] };
  C.stretchKeys(l, 2); near(l.props.x.k[1].t, 3); C.flipKeys(l); near(C.at(l.props.x, 1), 9); near(C.at(l.props.x, 3), 0);
  const to = C.newLayer('image', 'i', 0, 8); C.applyLookTo(to, C.lookOf(l)); near(to.props.x.k.at(-1).t, 6); assert.equal(to.props.scale, 100);
  const p = C.newProject('p', 100, 100), a = layer(), b = layer(); p.layers.push(a, b); a.parent = b.id;
  assert.equal(C.canParent(p, b, a), false); assert.equal(C.canParent(p, a, b), true);
  b.props.x = 30; b.props.rot = 90; a.props.x = 10; const [X, Y] = C.project(p, C.layerMatrix(p, a, 3), 0, 0); near(X, 80, .01); near(Y, 60, .01);
});
