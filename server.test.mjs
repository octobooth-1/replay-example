import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { ASSETS, DEFAULT_HOST, DEFAULT_PORT, parsePort, startServer } from './server.mjs';

const SERVER_PATH = fileURLToPath(new URL('./server.mjs', import.meta.url));
const readAsset = (file) => readFile(new URL(file, import.meta.url), 'utf8');

async function withServer(run) {
  const server = await startServer({ host: DEFAULT_HOST, port: 0 });
  try {
    await run(`http://${DEFAULT_HOST}:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

// fetch() normalises "/../" segments away, so traversal attempts are sent verbatim instead.
function rawStatus(base, path) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request({ hostname, port, path, method: 'GET', agent: false }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

function launchServer(env) {
  const childEnv = { ...process.env, ...env };
  delete childEnv.NODE_TEST_CONTEXT;
  for (const [key, value] of Object.entries(childEnv)) {
    if (value === undefined) delete childEnv[key];
  }

  const child = spawn(process.execPath, [SERVER_PATH], {
    cwd: tmpdir(),
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  const url = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`no "listening on" line within 10s\nstdout: ${stdout}\nstderr: ${stderr}`)),
      10_000,
    );
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const match = stdout.match(/listening on (http:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.once('close', () => {
      clearTimeout(timer);
      reject(new Error(`server exited before it was listening\nstderr: ${stderr}`));
    });
  });
  url.catch(() => {});

  const exited = new Promise((resolve) => {
    child.once('close', (code, signal) => resolve({ code, signal }));
  });

  return { child, url, exited, stderr: () => stderr };
}

describe('static server', () => {
  it('serves every allowlisted asset byte-for-byte with its content type and no-store caching', async () => {
    await withServer(async (base) => {
      for (const [path, { file, type }] of ASSETS) {
        const response = await fetch(base + path);
        assert.equal(response.status, 200, path);
        assert.equal(response.headers.get('content-type'), type, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        assert.equal(await response.text(), await readAsset(file), path);
      }
    });
  });

  it('ignores query strings and fragments when routing', async () => {
    await withServer(async (base) => {
      for (const path of ['/?cache=1', '/styles.css?v=2', '/app.js?x=1#top']) {
        const response = await fetch(base + path);
        assert.equal(response.status, 200, path);
        await response.arrayBuffer();
      }
    });
  });

  it('reports health as JSON', async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/healthz`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.deepEqual(await response.json(), { status: 'ok' });
    });
  });

  it('answers HEAD with headers only', async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/`, { method: 'HEAD' });
      assert.equal(response.status, 200);
      assert.ok(Number(response.headers.get('content-length')) > 0);
      assert.equal(await response.text(), '');
    });
  });

  it('rejects methods other than GET and HEAD', async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/`, { method: 'POST', body: 'x' });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
      await response.text();
    });
  });

  it('answers 404 for files that are not part of the app', async () => {
    await withServer(async (base) => {
      const paths = ['/nope', '/package.json', '/server.mjs', '/replay.config.json', '/server.test.mjs', '/LICENSE', '/.git/config'];
      for (const path of paths) {
        const response = await fetch(base + path);
        assert.equal(response.status, 404, path);
        await response.text();
      }
    });
  });

  it('never maps request paths onto the file system', async () => {
    await withServer(async (base) => {
      const paths = ['/../package.json', '/..%2fpackage.json', '/%2e%2e/server.mjs', '//etc/passwd', '/styles.css/../package.json'];
      for (const path of paths) {
        assert.equal(await rawStatus(base, path), 404, path);
      }
    });
  });
});

describe('parsePort', () => {
  it('defaults to 4173 and accepts 0 for an ephemeral port', () => {
    assert.equal(DEFAULT_PORT, 4173);
    assert.equal(parsePort(undefined), 4173);
    assert.equal(parsePort(''), 4173);
    assert.equal(parsePort('0'), 0);
    assert.equal(parsePort('8080'), 8080);
    assert.equal(parsePort('65535'), 65535);
  });

  it('rejects anything that is not a port number', () => {
    for (const value of ['abc', '-1', '1.5', '65536', '70000', '1e3', ' 80']) {
      assert.throws(() => parsePort(value), /Invalid PORT/, value);
    }
  });
});

describe('server process', () => {
  it('listens on loopback by default from any working directory and stops on SIGTERM', { timeout: 30_000 }, async () => {
    const server = launchServer({ HOST: undefined, PORT: '0' });
    try {
      const url = await server.url;
      assert.match(url, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);

      const response = await fetch(`${url}/`);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /data-testid="checkout"/);
    } finally {
      server.child.kill('SIGTERM');
    }

    const { code, signal } = await server.exited;
    assert.ok(code === 0 || signal === 'SIGTERM', `exit code ${code}, signal ${signal}`);
  });

  it('exits with code 1 and a clear message for an invalid PORT', { timeout: 30_000 }, async () => {
    const server = launchServer({ PORT: 'not-a-port' });
    const { code } = await server.exited;
    assert.equal(code, 1);
    assert.match(server.stderr(), /Invalid PORT "not-a-port"/);
  });
});

describe('browser assets', () => {
  const FORBIDDEN = [
    [/\bhttps?:\/\//i, 'external URL'],
    [/@import|url\(\s*["']?\/\//, 'external stylesheet or font'],
    [/\bDate\b/, 'clock access'],
    [/Math\.random|getRandomValues|randomUUID/, 'randomness'],
    [/performance\.now|setTimeout|setInterval|requestAnimationFrame/, 'timers'],
    [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/, 'network access'],
    [/localStorage|sessionStorage|indexedDB|document\.cookie/, 'persistent browser state'],
    [/@keyframes|animation|transition|scroll-behavior/, 'motion'],
    [/prefers-color-scheme|text-transform/, 'environment- or case-dependent rendering'],
  ];

  const files = [...new Set([...ASSETS.values()].map(({ file }) => file))];

  for (const file of files) {
    it(`${file} is self-contained, deterministic ASCII`, async () => {
      const source = (await readAsset(file)).replaceAll('http://www.w3.org/2000/svg', '');
      assert.doesNotMatch(source, /[^\x00-\x7F]/, 'non-ASCII character');
      for (const [pattern, reason] of FORBIDDEN) {
        assert.doesNotMatch(source, pattern, reason);
      }
    });
  }
});
