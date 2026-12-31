import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = {
  'index.html': 'text/html', 'style.css': 'text/css',
  'guest.js': 'text/javascript', 'api.js': 'text/javascript', 'app.js': 'text/javascript', 'art.js': 'text/javascript',
  'sky.svg': 'image/svg+xml', 'cloud.svg': 'image/svg+xml', 'illustrations.js':'text/javascript'
};

export function createPreview() {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const path = req.url.split('?')[0];
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (!path.startsWith('/') || !Object.hasOwn(types, file)) return res.writeHead(404).end();
    try {
      const contents = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, { 'Content-Type': types[file] + '; charset=utf-8' }).end(contents);
    } catch {
      res.writeHead(404).end();
    }
  });
}

if (import.meta.main) {
  const port = Number(process.argv[2] || 3011);
  const preview = createPreview().listen(port, '127.0.0.1', () => {
    console.log('Mây Nhỏ · Bản thử · http://127.0.0.1:' + preview.address().port + '/');
  });
}
