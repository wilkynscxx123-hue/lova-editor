import test from 'node:test';
import assert from 'node:assert/strict';
import { PointTracker, toGray, beats } from '../www/js/track.js';
import { steps, parse, EXAMPLES } from '../www/js/assistant.js';

test('tracker follows a moving textured target to within half a pixel', () => {
  const w = 160, h = 120, frame = (ox, oy) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x - ox, Y = y - oy, v = 120 + 60 * Math.sin(X * .31 + Y * .11) + 50 * Math.cos(Y * .37 - X * .07) + 20 * Math.sin(X * Y * .004); d.set([v, v, v, 255], (y * w + x) * 4); }
    return toGray(d, w, h);
  };
  const t = new PointTracker(frame(0, 0), 60.3, 50.6);
  for (let i = 1; i <= 15; i++) assert.ok(t.step(frame(i * 2.3, Math.sin(i / 3) * 9)) > .7);
  assert.ok(Math.abs(t.x - 94.8) < .5 && Math.abs(t.y - (50.6 + Math.sin(5) * 9)) < .5, `${t.x},${t.y}`);
});
test('beats are found at 120 bpm and silence has none', () => {
  const r = 44100, pcm = new Float32Array(r * 6);
  for (let i = 0; i < pcm.length; i++) { const t = i / r, k = t % .5; pcm[i] = Math.sin(2 * Math.PI * 70 * k) * Math.exp(-k * 18) + Math.sin(i * 1.7) * .02; }
  const b = beats(pcm, r);
  assert.ok(b.length >= 11 && b.length <= 12, b.join());
  b.slice(1).forEach((t, i) => assert.ok(Math.abs(t - b[i] - .5) < .03));
  assert.deepEqual(beats(new Float32Array(r), r), []);
});
test('assistant splits requests and understands every example', () => {
  assert.deepEqual(steps('Make it black and white, add glow and "Me, and you" then cut.'), ['Make it black & white', 'add glow', '"Me, and you"', 'cut']);
  for (const e of EXAMPLES) for (const s of steps(e)) assert.ok(parse(s), s);
  const is = (s, o) => { const r = parse(s); for (const k in o) assert.deepEqual(r?.[k], o[k], `${s} -> ${JSON.stringify(r)}`); };
  is('slow motion 50%', { do: 'speed', v: .5 }); is('speed up 2x', { do: 'speed', v: 2 }); is('slow down 4x', { do: 'speed', v: .25 });
  is('remove the background', { do: 'cutout' }); is('make it 9:16', { do: 'ratio', w: 9, h: 16 }); is('Make it black & white', { do: 'fx', type: 'mono' });
  is('cut to the beat', { do: 'beatcut' }); is('shake on the beat', { do: 'beatfx', fx: 'shake' }); is('add text Hello World', { do: 'text', text: 'Hello World' });
  is('zoom in slowly', { do: 'preset', name: 'Slow push' }); is('make all clips warmer', { do: 'fx', type: 'temp', all: true }); is('remove the glow', { do: 'nofx', type: 'glow' }); is('delete this clip', { do: 'delete' });
  assert.equal(parse('what is the weather'), null);
});
