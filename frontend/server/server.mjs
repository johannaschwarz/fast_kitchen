// Server-side rendering for FlotteKüche. Built into dist/server next to
// entry-server.mjs; the browser bundle lives in dist/client. In production Caddy
// serves dist/client itself and only sends page requests here.
//
// Environment:
//   API_INTERNAL  API base URL as seen from this server (default http://127.0.0.1:8080/)
//   HOST, PORT    Listen address (default 127.0.0.1:9082)
//   SERVE_STATIC  Set to 1 to also serve dist/client, for local testing without Caddy.
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadInitialData, render } from './entry-server.mjs';

const CLIENT_DIR = fileURLToPath(new URL('../client/', import.meta.url));
const API = process.env.API_INTERNAL ?? 'http://127.0.0.1:8080/';
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 9082);
const SERVE_STATIC = process.env.SERVE_STATIC === '1';
const API_TIMEOUT_MS = 3000;
const GATE_COOKIE = 'gate_token';

const template = await readFile(join(CLIENT_DIR, 'index.html'), 'utf8');

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

// JSON inside <script type="application/json">: only "<" can end the element.
const escapeJson = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      // Ignore cookies that are not valid URI encoding.
    }
  }
  return cookies;
}

function apiClient(gateToken) {
  return async (path) => {
    try {
      const response = await fetch(new URL(path, API), {
        headers: gateToken ? { cookie: `${GATE_COOKIE}=${encodeURIComponent(gateToken)}` } : {},
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      });
      const data = response.ok ? await response.json() : null;
      return { status: response.status, data };
    } catch (error) {
      console.error(`API ${path}: ${error.message}`);
      return null;
    }
  };
}

function setMeta(html, attribute, key, content) {
  const pattern = new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="[^"]*"\\s*/?>`);
  return html.replace(pattern, `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`);
}

function renderPage({ appHtml, initialData, preview }) {
  let html = template.replace('<html lang="de">', `<html lang="de" data-theme="${initialData.theme}">`);
  if (preview) {
    const description = preview.description || 'FlotteKüche - Rezepte';
    html = html
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(`FlotteKüche - ${preview.title} Rezept`)}</title>`)
      .replace(/<meta property="og:type" content="[^"]*" \/>/, '<meta property="og:type" content="article" />');
    html = setMeta(html, 'property', 'og:title', preview.title);
    html = setMeta(html, 'property', 'og:description', description);
    html = setMeta(html, 'name', 'description', description);
  }
  return html.replace(
    '<div id="root"></div>',
    `<div id="root">${appHtml}</div>\n  <script type="application/json" id="initial-data">${escapeJson(initialData)}</script>`,
  );
}

const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

async function serveStatic(pathname, res) {
  try {
    const file = normalize(join(CLIENT_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(CLIENT_DIR) || file.endsWith(`${sep}index.html`)) return false;
    if (!(await stat(file)).isFile()) return false;
    res.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
    return true;
  } catch {
    return false;
  }
}

async function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  const url = req.url ?? '/';
  const { pathname } = new URL(url, 'http://localhost');
  if (SERVE_STATIC && pathname !== '/' && await serveStatic(pathname, res)) return;

  const cookies = parseCookies(req.headers.cookie);
  const theme = cookies['theme-mode'] === 'dark' ? 'dark' : 'light';
  let page;
  let status = 200;
  try {
    const { data, preview } = await loadInitialData(url, apiClient(cookies[GATE_COOKIE]), theme);
    const rendered = await render(url, data, cookies);
    status = rendered.status;
    page = renderPage({ appHtml: rendered.html, initialData: data, preview });
  } catch (error) {
    // The browser can still render the page on its own.
    console.error(`Render ${pathname}: ${error.stack ?? error}`);
    page = template;
  }

  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    // The HTML can contain gated recipes, so it must not be shared from a cache.
    'cache-control': 'private, no-store',
    vary: 'Cookie',
  });
  res.end(req.method === 'HEAD' ? undefined : page);
}

createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}).listen(PORT, HOST, () => {
  console.log(`FlotteKüche SSR listening on http://${HOST}:${PORT}`);
});
