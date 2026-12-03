import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export const APP_NAME = 'replay-example-checkout';
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 4173;

const TEXT = 'text/plain; charset=utf-8';

// The only files this server will ever send. They are always read from the directory that
// contains this script, so any checkout or worktree serves exactly its own assets.
export const ASSETS = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
  ['/catalog.js', { file: 'catalog.js', type: 'text/javascript; charset=utf-8' }],
  ['/checkout.js', { file: 'checkout.js', type: 'text/javascript; charset=utf-8' }],
  ['/pricing.js', { file: 'pricing.js', type: 'text/javascript; charset=utf-8' }],
]);

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function send(request, response, status, type, body, headers = {}) {
  const payload = typeof body === 'string' ? Buffer.from(body) : body;
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    ...headers,
    'Content-Type': type,
    'Content-Length': payload.length,
  });
  response.end(request.method === 'HEAD' ? undefined : payload);
}

async function handle(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(request, response, 405, TEXT, 'Method Not Allowed\n', { Allow: 'GET, HEAD' });
    return;
  }

  const path = (request.url ?? '/').split(/[?#]/, 1)[0];

  if (path === '/healthz') {
    send(request, response, 200, 'application/json; charset=utf-8', '{"status":"ok"}\n');
    return;
  }

  const asset = ASSETS.get(path);
  if (!asset) {
    send(request, response, 404, TEXT, 'Not Found\n');
    return;
  }

  send(request, response, 200, asset.type, await readFile(new URL(asset.file, import.meta.url)));
}

export function parsePort(value) {
  if (value === undefined || value === '') return DEFAULT_PORT;
  if (!/^\d{1,5}$/.test(value) || Number(value) > 65535) {
    throw new Error(`Invalid PORT "${value}": expected an integer from 0 to 65535.`);
  }
  return Number(value);
}

export function startServer({ host = DEFAULT_HOST, port = DEFAULT_PORT } = {}) {
  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (response.headersSent) response.destroy();
      else send(request, response, 500, TEXT, 'Internal Server Error\n');
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

function formatUrl(host, port) {
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}`;
}

async function main() {
  const host = process.env.HOST || DEFAULT_HOST;
  const server = await startServer({ host, port: parsePort(process.env.PORT) });
  console.log(`${APP_NAME} listening on ${formatUrl(host, server.address().port)}`);

  const shutdown = () => {
    server.close();
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
