import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  const file = path === '/' ? '/index.html' : path;
  const type = types[extname(file)];
  if (request.method === 'GET' && type && /^\/[\w-]+\.[a-z]+$/.test(file)) {
    try {
      const data = await readFile(new URL('./web' + file, import.meta.url));
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(data);
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error.code);
    }
  }
  response.writeHead(404).end();
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', function () {
  console.log('http://127.0.0.1:' + this.address().port);
});
