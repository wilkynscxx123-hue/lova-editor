import test from 'node:test';
import assert from 'node:assert/strict';
// The caption and silence helpers are plain functions inside a browser module, so load just those lines.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../www/js/ai.js', import.meta.url), 'utf8'), at = src.indexOf('// Breaks long sentences');
const m = await import('data:text/javascript,' + encodeURIComponent(src.slice(at)));
test('SRT survives a round trip and WebVTT is read too', () => {
  const list = [{ from: 1.25, to: 2.5, text: 'Hello\nthere' }, { from: 3661.004, to: 3662, text: 'Bye' }];
  assert.deepEqual(m.fromSrt(m.toSrt(list)), list);
  assert.deepEqual(m.fromSrt('WEBVTT\r\n\r\n00:01.000 --> 00:02.000 align:start\r\n<b>Hi</b>'), [{ from: 1, to: 2, text: 'Hi' }]);
});
test('silences are found between words, and none in steady sound', () => {
  const r = 8000, s = Float32Array.from({ length: r * 4 }, (_, i) => (i > r && i < r * 2.5 ? .0005 : .4) * Math.sin(i * .3));
  const g = m.silences(s, r); assert.equal(g.length, 1); assert.ok(Math.abs(g[0][0] - 1.08) < .05 && Math.abs(g[0][1] - 2.42) < .05, JSON.stringify(g));
  assert.equal(m.silences(s.slice(0, r), r).length, 0);
});
test('long captions are split and keep their total time', () => {
  const c = m.shorten([{ text: 'one two three four five six seven eight nine ten', from: 0, to: 4 }]);
  assert.ok(c.length > 1 && c.every(x => x.text.length <= 28)); assert.ok(Math.abs(c.at(-1).to - 4) < 1e-9);
});
