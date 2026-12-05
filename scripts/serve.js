import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('.');
const port = Number(process.env.PORT) || 5173;
const contentTypes = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
// 개발용 서버도 배포 대상 파일만 제공합니다.
const allowed = new Set([
  'index.html',
  'styles.css',
  'app.js',
  'catalog.js',
  'sources.js',
  'favicon.svg',
  'data/catalog.json',
]);
http
  .createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const name = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
      if (!allowed.has(name)) {
        response.writeHead(404).end('Not found');
        return;
      }
      const content = await fs.readFile(path.join(root, name));
      response.writeHead(200, {
        'Content-Type': `${contentTypes[path.extname(name)]}; charset=utf-8`,
        'Cache-Control': 'no-store',
      });
      response.end(content);
    } catch {
      response.writeHead(404).end('Not found');
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
