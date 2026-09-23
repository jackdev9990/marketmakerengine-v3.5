/* Throwaway static server for the local boot smoke (21t). Serves .lc-repo/web on 8123. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs';
import { join, extname } from 'node:path';
const root = new URL('../web/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  readFile(join(root, u), (err, data) => {
    if (err) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', MIME[extname(u)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(Number(process.env.PORT || 8123), () => console.log('serving', root, 'on', process.env.PORT || 8123));