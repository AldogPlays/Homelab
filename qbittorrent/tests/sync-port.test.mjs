import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const script = fileURLToPath(new URL('../scripts/sync-port.sh', import.meta.url));
const privateMarker = 'TEST_PRIVATE_VALUE_MUST_NOT_BE_LOGGED';
const expected = {
  listen_port: 45678, current_network_interface: 'tun0',
  current_interface_address: '', random_port: false, upnp: false,
};

async function fixture(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'vpn-port-sync-test-'));
  const portFile = join(directory, 'port');
  if (!options.missingPort) await writeFile(portFile, options.port ?? '45678\n');
  const state = {
    preferences: { ...expected, listen_port: 0, current_network_interface: 'lo',
      current_interface_address: '10.99.0.2', random_port: true, upnp: true,
      test_private_value: privateMarker, ...options.preferences },
    healthChecks: 0, reads: 0, posts: [], unhealthy: false, denied: false,
  };
  const server = http.createServer(async (req, res) => {
    if (req.url === '/') {
      state.healthChecks++;
      res.writeHead(state.unhealthy || options.healthFailureAt === state.healthChecks ? 503 : 200);
      res.end();
      return;
    }
    if (state.denied || options.denied) {
      res.writeHead(403).end(privateMarker);
      return;
    }
    if (req.url === '/api/v2/app/preferences') {
      state.reads++;
      if (options.rotatePort && state.reads === 1) await writeFile(portFile, '54321\n');
      res.end(options.invalidResponse ?? JSON.stringify(state.preferences));
      return;
    }
    if (req.url === '/api/v2/app/setPreferences' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const payload = JSON.parse(new URLSearchParams(body).get('json'));
      state.posts.push(payload);
      if (options.failPost) {
        res.writeHead(500).end(privateMarker);
        return;
      }
      if (!options.ignorePost) Object.assign(state.preferences, payload);
      res.end(privateMarker);
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const children = new Set();
  t.after(async () => {
    for (const child of children) child.kill('SIGKILL');
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  function run(args = ['--once'], overrides = {}) {
    const child = spawn('/bin/sh', [script, ...args], {
      env: { ...process.env, VPN_SYNC_PORT_FILE: portFile, VPN_SYNC_QBIT_URL: base,
        VPN_SYNC_HEALTH_URL: `${base}/`, VPN_SYNC_INTERVAL: '1', ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const done = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code, signal) => {
        children.delete(child);
        assert.ok(!output.includes(privateMarker), 'API contents must not be logged');
        resolve({ code, signal, output });
      });
    });
    return { child, done, output: () => output };
  }
  return { state, run };
}

async function until(predicate) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (predicate()) return;
    await delay(100);
  }
  assert.fail('Timed out waiting for recovery');
}

test('repairs loopback, stale address and port, and verifies the result', async t => {
  const f = await fixture(t);
  const result = await f.run().done;
  assert.equal(result.code, 0);
  assert.deepEqual(f.state.posts, [expected]);
  assert.equal(f.state.reads, 2);
  assert.match(result.output, /Restored tun0/);
});

test('leaves matching settings untouched', async t => {
  const f = await fixture(t, { preferences: expected });
  assert.equal((await f.run().done).code, 0);
  assert.equal(f.state.posts.length, 0);
});

test('repairs a changed forwarded port even when the interface is correct', async t => {
  const f = await fixture(t, { preferences: { ...expected, listen_port: 12345 } });
  assert.equal((await f.run().done).code, 0);
  assert.deepEqual(f.state.posts, [expected]);
});

for (const options of [
  { healthFailureAt: 1 }, { missingPort: true },
  ...['', '0', '65536', '-1', '12345\n54321', 'abc', '12.5'].map(port => ({ port })),
]) {
  test(`does not touch qBittorrent without healthy VPN and valid port: ${JSON.stringify(options)}`, async t => {
    const f = await fixture(t, options);
    assert.notEqual((await f.run().done).code, 0);
    assert.equal(f.state.reads, 0);
    assert.equal(f.state.posts.length, 0);
  });
}

for (const options of [{ denied: true }, { invalidResponse: '<html>not ready</html>' }]) {
  test(`does not write when API is unavailable: ${JSON.stringify(options)}`, async t => {
    const f = await fixture(t, options);
    assert.notEqual((await f.run().done).code, 0);
    assert.equal(f.state.posts.length, 0);
  });
}

test('cancels repair when the VPN becomes unhealthy during the check', async t => {
  const f = await fixture(t, { healthFailureAt: 2 });
  assert.notEqual((await f.run().done).code, 0);
  assert.equal(f.state.posts.length, 0);
});

test('cancels an obsolete port update and uses the new port on retry', async t => {
  const f = await fixture(t, { rotatePort: true });
  assert.notEqual((await f.run().done).code, 0);
  assert.equal(f.state.posts.length, 0);
  assert.equal((await f.run().done).code, 0);
  assert.deepEqual(f.state.posts, [{ ...expected, listen_port: 54321 }]);
});

for (const options of [{ failPost: true }, { ignorePost: true }]) {
  test(`does not claim success when the update fails: ${JSON.stringify(options)}`, async t => {
    const f = await fixture(t, options);
    const result = await f.run().done;
    assert.notEqual(result.code, 0);
    assert.doesNotMatch(result.output, /Restored tun0/);
  });
}

test('running service retries API readiness, then repairs a later missed callback', async t => {
  const f = await fixture(t);
  f.state.denied = true;
  const process = f.run([]);
  await until(() => process.output().includes('API unavailable'));
  f.state.denied = false;
  await until(() => process.output().includes('Restored tun0'));
  Object.assign(f.state.preferences, { listen_port: 0, current_network_interface: 'lo' });
  await until(() => f.state.posts.length === 2 && f.state.reads >= 4);
  assert.equal(f.state.preferences.current_network_interface, 'tun0');
  process.child.kill('SIGTERM');
  assert.equal((await process.done).code, 0);
});

test('rejects non-loopback endpoints before contacting an API', async t => {
  const f = await fixture(t);
  const result = await f.run(['--once'], { VPN_SYNC_QBIT_URL: 'http://example.invalid:33080' }).done;
  assert.notEqual(result.code, 0);
  assert.equal(f.state.healthChecks, 0);
});
