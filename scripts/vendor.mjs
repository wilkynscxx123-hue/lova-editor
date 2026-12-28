// Copies the open-source libraries the app ships with. Run after changing a version in package.json.
import { cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const n = 'node_modules/', v = 'www/vendor/';
mkdirSync(v + 'ort', { recursive: true }); mkdirSync(v + 'transformers', { recursive: true });
cpSync(n + 'mediabunny/dist/bundles/mediabunny.min.mjs', v + 'mediabunny.min.mjs');
for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) cpSync(`${n}onnxruntime-web/dist/${f}`, `${v}ort/${f}`);
// Workers cannot use import maps, so point the library straight at the shared runtime.
const src = readFileSync(n + '@huggingface/transformers/dist/transformers.web.min.js', 'utf8');
const out = src.replace(/"onnxruntime-web\/webgpu"|"onnxruntime-common"/g, '"../ort/ort.wasm.min.mjs"');
if (/from\s*"onnxruntime/.test(out)) throw new Error('A bare onnxruntime import is left');
writeFileSync(v + 'transformers/transformers.min.js', out);
const lic = [['mediabunny', 'MPL-2.0'], ['onnxruntime-web', 'MIT'], ['@huggingface/transformers', 'Apache-2.0']];
writeFileSync('www/LICENSES.txt', 'Lova Editor includes these open-source parts:\n\n' + lic.map(([p, l]) => `${p} ${JSON.parse(readFileSync(n + p + '/package.json')).version} - ${l}`).join('\n') +
  '\n\nAI models:\nU-2-Netp (background removal) - Apache-2.0 - github.com/xuebinqin/U-2-Net\nReal-ESRGAN general x4 v3 (upscaling) - BSD-3-Clause - github.com/xinntao/Real-ESRGAN\nDDColor tiny (colorizing) - Apache-2.0 - github.com/piddnad/DDColor\nWhisper tiny (captions) - Apache-2.0 - github.com/openai/whisper\nMediaPipe selfie multiclass (body parts) - Apache-2.0 - ai.google.dev/edge/mediapipe\nSCHP ATR (detailed body parts) - MIT - github.com/GoGoDuck912/Self-Correction-Human-Parsing\n');
