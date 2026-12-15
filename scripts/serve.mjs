import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const position = process.argv.indexOf('--port');
const port = position === -1 ? 4173 : Number(process.argv[position + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Use --port with an integer from 1 to 65535.');
const allowed = new Set(['/index.html', '/styles.css', '/app.js', '/favicon.svg', '/tests/browser.html', '/tests/browser-runner.js']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405); response.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400); response.end('Invalid path'); return; }
  if (pathname === '/') pathname = '/index.html';
  if (!allowed.has(pathname) && !/^\/src\/[a-z-]+\.js$/.test(pathname)) { response.writeHead(404); response.end('Not found'); return; }
  try {
    const bytes = await readFile(path.join(root, pathname));
    response.writeHead(200, {
      'Content-Type': types[path.extname(pathname)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404); response.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`ROOM Audio Lab: http://127.0.0.1:${port}`));
