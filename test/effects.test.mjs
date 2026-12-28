import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECTS, PRESETS, isColor } from '../www/js/effects.js';
test('every preset uses real effects and controls', () => {
  for (const [name, , fx] of PRESETS) for (const [type, p] of fx) {
    assert.ok(EFFECTS[type], `${name}: ${type}`);
    for (const k in p) assert.ok(EFFECTS[type].p[k], `${name}: ${type}.${k}`);
  }
});
test('defaults sit inside their ranges and snippets only use declared controls', () => {
  for (const [id, e] of Object.entries(EFFECTS)) {
    for (const d of Object.values(e.p)) if (!isColor(d)) assert.ok(d[3] >= d[1] && d[3] <= d[2], id);
    for (const [, n] of e.f.matchAll(/p_(\w+)/g)) assert.ok(e.p[n], `${id}: p_${n}`);
  }
  console.log(Object.keys(EFFECTS).length, 'effects', PRESETS.length, 'presets');
});
