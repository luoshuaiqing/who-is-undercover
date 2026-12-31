import { api, json } from './access.js';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { extname } from 'node:path';

const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

// Only the public game shell is eligible for offline storage.
const files = new Map();
const hash = createHash('sha256');
const directory = new URL('./web/', import.meta.url);
for (const name of (await readdir(directory)).sort()) {
  if (!types[extname(name)] || !/^[\w-]+\.[a-z]+$/.test(name)) continue;
  const bytes = await readFile(new URL(name, directory));
  files.set('/' + name, bytes);
  hash.update(name).update(bytes);
}
const assets = [...files.keys()].map(path => path === '/index.html' ? '/' : path);
const version = hash.digest('hex');
files.set('/worker.js', `const version="${version}", assets=${JSON.stringify(assets)};\n`
  + await readFile(new URL('./worker.js', import.meta.url), 'utf8'));

createServer((request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  const path = request.url.split('?')[0];
  if (path.startsWith('/api/')) {
    api(request, response, path).catch(() => json(response, 500));
    return;
  }
  const file = path === '/' ? '/index.html' : path;
  if (['GET', 'HEAD'].includes(request.method) && files.has(file)) {
    response.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : files.get(file));
    return;
  }
  response.writeHead(404).end();
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', function () {
  console.log('http://127.0.0.1:' + this.address().port);
});
