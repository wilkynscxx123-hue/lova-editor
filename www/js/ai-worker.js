// Runs the AI models off the main thread. Everything is local: no network, no account.
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
const base = new URL('../', import.meta.url).href;
ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which an app page does not have
ort.env.wasm.wasmPaths = { mjs: base + 'vendor/ort/ort-wasm-simd-threaded.mjs', wasm: base + 'vendor/ort/ort-wasm-simd-threaded.wasm' };

let held = null; // one model at a time, so a phone does not run out of memory
async function model(file) {
  if (held?.file === file) return held.session;
  await held?.session.release?.(); held = null;
  const r = await fetch(`${base}models/${file}`);
  if (!r.ok) throw new Error('An AI model is missing from the app.');
  const session = await ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'] });
  held = { file, session };
  return session;
}
async function infer(session, data, dims) {
  const input = new ort.Tensor('float32', data, dims), out = await session.run({ [session.inputNames[0]]: input });
  const first = out[session.outputNames[0]], res = first.data;
  input.dispose?.(); Object.values(out).forEach(o => o !== first && o.dispose?.());
  return res;
}
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const gam = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
const lightness = (r, g, b) => { const y = .212671 * LIN[r] + .71516 * LIN[g] + .072169 * LIN[b]; return y > .008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
const inv = t => t > .206893 ? t ** 3 : (t - 16 / 116) / 7.787;
function labToRgb(L, a, b, out, i) {
  const fy = (L + 16) / 116, x = inv(fy + a / 500) * .950456, y = inv(fy), z = inv(fy - b / 200) * 1.088754;
  out[i] = 255 * gam(Math.max(0, 3.240479 * x - 1.53715 * y - .498535 * z));
  out[i + 1] = 255 * gam(Math.max(0, -.969256 * x + 1.875991 * y + .041556 * z));
  out[i + 2] = 255 * gam(Math.max(0, .055648 * x - .204043 * y + 1.057311 * z));
}

function soften(y, N, K, at, Kind = Uint8Array) { // softmax to 0..255 per class
  const maps = Array.from({ length: K }, () => new Kind(N));
  for (let i = 0; i < N; i++) {
    let top = -Infinity, sum = 0;
    for (let k = 0; k < K; k++) top = Math.max(top, y[at(i, k)]);
    for (let k = 0; k < K; k++) sum += Math.exp(y[at(i, k)] - top);
    for (let k = 0; k < K; k++) maps[k][i] = Math.exp(y[at(i, k)] - top) / sum * 255;
  }
  return maps;
}
const ops = {
  // rgba: 320x320 picture. Returns a 320x320 mask, 255 = subject.
  async matte({ rgba, stretch }) {
    const s = await model('u2netp.onnx'), N = 320 * 320, x = new Float32Array(N * 3), mean = [.485, .456, .406], std = [.229, .224, .225];
    let top = 1;
    for (let i = 0; i < rgba.length; i++) if (i % 4 < 3 && rgba[i] > top) top = rgba[i];
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) x[c * N + i] = (rgba[i * 4 + c] / top - mean[c]) / std[c];
    const y = await infer(s, x, [1, 3, 320, 320]), out = new Uint8Array(N);
    let lo = 0, hi = 1;
    if (stretch) { lo = Infinity; hi = -Infinity; for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < .1) { lo = 0; hi = 1; } }
    for (let i = 0; i < N; i++) out[i] = Math.min(1, Math.max(0, (y[i] - lo) / (hi - lo))) * 255;
    return out;
  },
  // Splits people into parts. Returns one N x N mask per class: {size, maps: [Uint8Array]}.
  async partsFast({ rgba }) { // 256x256 picture, 6 classes, quick enough for video
    const s = await model('parts-fast.onnx'), N = 256 * 256, x = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) x[i * 3 + c] = rgba[i * 4 + c] / 127.5 - 1;
    return { size: 256, maps: soften(await infer(s, x, [1, 256, 256, 3]), N, 6, (i, k) => i * 6 + k) };
  },
  // 512x512 picture, 19 classes, for pictures. The detailed model is weak on close-ups, so the fast model
  // decides hair, face, skin or clothes, and the detailed one splits those into arms, legs and garments.
  async partsFull({ rgba }) {
    const s = await model('parts-full.onnx'), N = 512 * 512, x = new Float32Array(N * 3), mean = [.406, .456, .485], std = [.225, .224, .229]; // blue first, as the model was trained
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) x[c * N + i] = (rgba[i * 4 + 2 - c] / 255 - mean[c]) / std[c];
    const maps = soften(await infer(s, x, [1, 3, 512, 512]), N, 18, (i, k) => k * N + i, Float32Array), half = new Uint8ClampedArray(65536 * 4);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 1024; i++) { const q = j * 4096 + (i >> 2) * 8 + i % 4; half[j * 1024 + i] = (rgba[q] + rgba[q + 4] + rgba[q + 2048] + rgba[q + 2052]) / 4; }
    const rough = (await ops.partsFast({ rgba: half })).maps, out = Array.from({ length: 19 }, () => new Uint8Array(N)), v = new Float32Array(19);
    const INSIDE = [[1, [2]], [2, [12, 13, 14, 15, 18]], [3, [3, 11]], [4, [4, 5, 6, 7, 8, 9, 10, 17]], [5, [1, 3, 8, 9, 10, 16, 17]]]; // fast class: detailed classes it can hold
    maps.push(new Float32Array(N).fill(5)); // 18: skin that is not clearly an arm or a leg, such as a neck
    for (let i = 0; i < N; i++) {
      const q = (i >> 10) * 256 + ((i & 511) >> 1), none = rough[0][q] / 255;
      for (let k = 0; k < 18; k++) v[k] = maps[k][i] * none; // where the fast model sees nobody, trust the detailed one
      v[18] = 0;
      for (const [c, list] of INSIDE) { let sum = 1e-9; for (const k of list) sum += maps[k][i]; for (const k of list) v[k] += rough[c][q] * maps[k][i] / sum; }
      for (let k = 0; k < 19; k++) out[k][i] = Math.min(255, v[k]);
    }
    return { size: 512, maps: out };
  },
  // Returns the picture at 4x. Works in overlapping tiles and keeps only each tile's middle.
  async upscale({ rgba, w, h }, progress) {
    const s = await model('realesr-x4.onnx'), out = new Uint8ClampedArray(w * h * 64), T = 112, P = 8, S = T + P * 2;
    const nx = Math.ceil(w / T), ny = Math.ceil(h / T), cl = (v, m) => Math.min(m - 1, Math.max(0, v));
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      const x = new Float32Array(3 * S * S), ox = tx * T - P, oy = ty * T - P;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = (cl(oy + j, h) * w + cl(ox + i, w)) * 4; for (let c = 0; c < 3; c++) x[c * S * S + j * S + i] = rgba[q + c] / 255; }
      const y = await infer(s, x, [1, 3, S, S]), Z = S * 4;
      for (let j = P * 4; j < (P + T) * 4; j++) {
        const Y = oy * 4 + j; if (Y >= h * 4) break;
        for (let i = P * 4; i < (P + T) * 4; i++) {
          const X = ox * 4 + i; if (X >= w * 4) break;
          const q = (Y * w * 4 + X) * 4;
          for (let c = 0; c < 3; c++) out[q + c] = y[c * Z * Z + j * Z + i] * 255;
          out[q + 3] = rgba[((Y >> 2) * w + (X >> 2)) * 4 + 3];
        }
      }
      progress((ty * nx + tx + 1) / (nx * ny));
    }
    return out;
  },
  // small: the same picture at N x N. The model predicts color only; the sharp light and dark detail stays original.
  async colorize({ rgba, w, h, small, N }) {
    const s = await model('ddcolor.onnx'), x = new Float32Array(3 * N * N), px = [0, 0, 0];
    for (let i = 0; i < N * N; i++) { labToRgb(lightness(small[i * 4], small[i * 4 + 1], small[i * 4 + 2]), 0, 0, px, 0); for (let c = 0; c < 3; c++) x[c * N * N + i] = Math.min(1, px[c] / 255); }
    const ab = await infer(s, x, [1, 3, N, N]), out = new Uint8ClampedArray(rgba.length);
    for (let j = 0; j < h; j++) {
      const v = Math.min(N - 1, Math.max(0, (j + .5) / h * N - .5)), y0 = Math.floor(v), y1 = Math.min(N - 1, y0 + 1), fy = v - y0;
      for (let i = 0; i < w; i++) {
        const u = Math.min(N - 1, Math.max(0, (i + .5) / w * N - .5)), x0 = Math.floor(u), x1 = Math.min(N - 1, x0 + 1), fx = u - x0, q = (j * w + i) * 4;
        const g = o => (ab[o + y0 * N + x0] * (1 - fx) + ab[o + y0 * N + x1] * fx) * (1 - fy) + (ab[o + y1 * N + x0] * (1 - fx) + ab[o + y1 * N + x1] * fx) * fy;
        labToRgb(lightness(rgba[q], rgba[q + 1], rgba[q + 2]), g(0), g(N * N), out, q); out[q + 3] = rgba[q + 3];
      }
    }
    return out;
  },
  // pcm: mono sound at 16 kHz. Returns [{text, from, to}] in seconds.
  async transcribe({ pcm, language }, progress) {
    if (held?.file !== 'whisper') {
      await held?.session.release?.(); held = null;
      const { pipeline, env } = await import('../vendor/transformers/transformers.min.js');
      Object.assign(env, { allowRemoteModels: false, allowLocalModels: true, localModelPath: new URL(base).pathname + 'models/', /* a full http address would skip the library's local-file check */ useBrowserCache: false, useWasmCache: false });
      const pipe = await pipeline('automatic-speech-recognition', 'whisper-tiny', { dtype: 'q8', device: 'wasm' });
      held = { file: 'whisper', session: { pipe, release: () => pipe.dispose() } };
    }
    const R = 16000, out = [], level = (a, b) => { let s = 0; for (let i = a; i < b; i += 4) s += pcm[i] * pcm[i]; return Math.sqrt(s / Math.max(1, (b - a) / 4)); };
    for (let a = 0; a < pcm.length;) {
      let b = Math.min(pcm.length, a + 28 * R);
      if (b < pcm.length) { // end each piece at its quietest moment, not in the middle of a word
        let best = Infinity, cut = b;
        for (let i = b - 6 * R; i < b; i += 1600) { const v = level(i, i + 3200); if (v < best) { best = v; cut = i + 1600; } }
        b = cut;
      }
      if (b - a > R * .2 && level(a, b) > .002) { // the model invents words when it hears silence
        const r = await held.session.pipe(pcm.slice(a, b), { return_timestamps: true, language, task: 'transcribe' }), t = a / R, end = b / R;
        for (const c of r.chunks || []) {
          const from = t + (c.timestamp[0] ?? 0), to = Math.min(end, t + (c.timestamp[1] ?? (b - a) / R)), text = c.text.trim();
          if (text && to > from && !/^[[(].*[\])]$/.test(text)) out.push({ text, from, to });
        }
      }
      a = b; progress(a / pcm.length);
    }
    return out;
  },
};
let queue = Promise.resolve();
onmessage = ({ data: { id, op, args } }) => {
  queue = queue.then(async () => {
    try { postMessage({ id, result: await ops[op](args, progress => postMessage({ id, progress })) }); }
    catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  });
};
