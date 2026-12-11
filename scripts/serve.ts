import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const root = process.env.CALM_DIST ?? join(import.meta.dirname, '..', 'dist');
const port = Number(process.argv[2] ?? 4417);
const host = process.argv[3] ?? '127.0.0.1';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

async function resolveFile(pathname: string): Promise<string | null> {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const candidates = [join(root, safe), join(root, safe, 'index.html'), join(root, `${safe}.html`)];
  for (const candidate of candidates) {
    if (!candidate.startsWith(root)) continue;
    const info = await stat(candidate).catch(() => null);
    if (info?.isFile()) return candidate;
  }
  return null;
}

function notFoundPage(pathname: string): string {
  return pathname.startsWith('/en/') ? join(root, 'en', '404', 'index.html') : join(root, '404.html');
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${host}`);
  const file = await resolveFile(url.pathname);
  const target = file ?? notFoundPage(url.pathname);
  response.writeHead(file ? 200 : 404, { 'content-type': types[extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(response);
}).listen(port, host, () => {
  console.log(`Sirviendo dist en http://${host}:${port}`);
});
