// Tiny local server for trying the app in a browser: npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(new URL('.', import.meta.url)), 'www');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), file = join(root, path === '\\' || path === '/' ? 'index.html' : path);
  try {
    if (!file.startsWith(root)) throw 0;
    const body = await readFile(file);
    r.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(body);
  } catch { r.writeHead(404); r.end('Not found'); }
}).listen(process.env.PORT || 5178, '127.0.0.1', () => console.log('Lova Editor: http://localhost:' + (process.env.PORT || 5178)));
