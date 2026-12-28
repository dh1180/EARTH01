import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEarthServer } from '../server.mjs';
import { canBuild } from '../public/world.js';

const reset = Date.parse('2026-12-29T00:00:00+09:00');
const plots = [];
for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) {
  if (canBuild(x, y, 'house')) plots.push({ x, y, kind: 'house', expectedSeq: 0 });
}

async function setup(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'earth01-test-'));
  let server, url, now = reset - 1;
  async function stop() {
    if (!server?.listening) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  async function restart() {
    await stop();
    server = createEarthServer({ dataDir, clock: () => now });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port;
  }
  t.after(async () => {
    await stop();
    rmSync(dataDir, { recursive: true, force: true });
  });
  await restart();

  function client() {
    let cookie;
    const request = (path, opts = {}) => fetch(url + path, {
      ...opts, headers: { ...(cookie ? { cookie } : {}), ...opts.headers }
    });
    async function api(path, body, status = 200, headers) {
      const res = await request('/api/' + path, body === undefined ? { headers } : {
        method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)
      });
      const result = await res.json();
      assert.equal(res.status, status, JSON.stringify(result));
      if (status >= 400) assert.match(result.error, /[가-힣]/);
      const session = res.headers.get('set-cookie');
      if (session) {
        assert.match(session, /HttpOnly; SameSite=Lax/);
        cookie = session.split(';')[0];
        assert.ok(!JSON.stringify(result).includes(cookie.split('=')[1]));
      }
      return result;
    }
    const build = (tile, status) => api('build', tile, status);
    const world = () => api('world');
    return { request, api, build, world };
  }
  return { client, restart, setTime: ms => { now = ms; } };
}

test('anonymous identities, origin, static root and input validation', async t => {
  const { client } = await setup(t);
  const a = client(), b = client();
  await a.build(plots[0], 401);
  const first = await a.world();
  assert.equal(first.me.remaining, 10);
  assert.equal(first.seq, 0);
  assert.deepEqual((await a.world()).me, first.me);
  assert.notEqual((await b.world()).me.id, first.me.id);
  const js = await a.request('/world.js');
  assert.match(js.headers.get('content-type'), /javascript/);
  await js.text();
  const https = await a.request('/api/world', { headers: { 'x-forwarded-proto': 'https' } });
  assert.match(https.headers.get('set-cookie'), /; Secure/);
  await https.json();
  for (const path of ['/server.mjs', '/data/earth01.sqlite', '/..%2fpackage.json', '/%2e%2e%5Cpackage.json']) {
    const res = await a.request(path);
    assert.equal(res.status, 404);
    assert.ok((await res.json()).error);
  }
  await a.api('build', plots[0], 403, { origin: 'https://example.org' });
  await a.api('build', plots[0], 403, { 'sec-fetch-site': 'cross-site' });
  await a.api('build', plots[0], 415, { 'content-type': 'text/plain' });
  await a.api('profile', { name: 'a'.repeat(5000) }, 413);
  for (const invalid of [null, [], {}]) await a.build(invalid, 400);
  for (const invalid of [{ x: 5000 }, { y: -5001 }, { x: '1' },
    { y: 1.5 }, { kind: 'tower' }, { expectedSeq: null }, { expectedSeq: -1 }]) {
    await a.build({ ...plots[0], ...invalid }, 400);
  }
  await a.build({ ...plots[0], x: 0, y: 0 }, 422);
  await a.build({ ...plots[0], kind: 'bridge' }, 422);
  await a.build({ ...plots[0], kind: 'erase' }, 409);
  await a.api('history?before=0', undefined, 400);
  await a.api('history?limit=101', undefined, 400);
  assert.equal((await a.world()).me.remaining, 10);
});

test('two concurrent builders cannot overwrite, erase others, or replay stale actions', async t => {
  const { client } = await setup(t);
  const players = [client(), client()];
  await Promise.all(players.map(p => p.world()));
  const responses = await Promise.all(players.map(p => p.request('/api/build', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(plots[0])
  })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const winner = responses.findIndex(r => r.ok);
  const a = players[winner], b = players[1 - winner];
  const { event } = await responses[winner].json();
  const taken = { ...plots[0], expectedSeq: event.seq };
  const erase = { ...taken, kind: 'erase' };
  await a.build(taken, 409);
  await b.build(erase, 403);
  assert.equal((await b.world()).me.remaining, 10);
  const erased = await a.build(erase);
  assert.equal(erased.me.remaining, 8);
  assert.deepEqual(erased.event.removed, event);
  assert.deepEqual((await b.world()).tiles, []);
  await a.build(plots[0]);
  await a.build(erase, 409);
  const world = await b.world();
  assert.equal(world.tiles.length, 1);
  assert.equal(world.tiles[0].seq, 3);
  assert.deepEqual(world.recent.map(e => e.kind), ['house', 'erase', 'house']);
  assert.deepEqual(world.recent[1].removed, event);
  assert.deepEqual((await a.api('history?before=3&limit=1')).events[0].removed, event);
  assert.equal(Object.hasOwn(world.recent[0], 'removed'), false);
  assert.equal(world.leaders[0].tiles, 1);
});

test('daily quota is atomic, survives a restart and resets exactly at KST midnight', async t => {
  const { client, restart, setTime } = await setup(t);
  const a = client();
  const first = await a.world();
  assert.equal(first.resetAt, reset);
  const results = await Promise.all(plots.slice(0, 14).map(async tile => {
    const res = await a.request('/api/build', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tile)
    });
    await res.json();
    return res.status;
  }));
  assert.equal(results.filter(status => status === 200).length, 10);
  assert.equal(results.filter(status => status === 429).length, 4);
  await restart();
  const persisted = await a.world();
  assert.equal(persisted.me.id, first.me.id);
  assert.equal(persisted.me.remaining, 0);
  assert.equal(persisted.tiles.length, 10);
  assert.equal(persisted.seq, 10);
  await a.build(plots[15], 429);
  setTime(reset);
  const fresh = await a.world();
  assert.equal(fresh.me.remaining, 10);
  assert.equal(fresh.createdAt, reset - 1);
  assert.equal(fresh.resetAt, reset + 86_400_000);
  assert.equal((await a.build(plots[15])).me.remaining, 9);
  const page = await a.api('history?limit=3');
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.events.map(e => e.seq), [11, 10, 9]);
  const last = await a.api('history?before=9&limit=8');
  assert.equal(last.hasMore, false);
  assert.deepEqual(last.events.map(e => e.seq), [8, 7, 6, 5, 4, 3, 2, 1]);
});

test('renaming, nation membership and territory have consistent semantics', async t => {
  const { client, restart } = await setup(t);
  const a = client(), b = client();
  const original = await a.world();
  await b.world();
  for (const name of ['', '가'.repeat(17), '<img>', '\u3164', '---', null]) {
    await a.api('profile', { name }, 400);
  }
  await a.api('profile', { name: '  Kim  ' });
  await b.api('profile', { name: 'kim' }, 409);
  await b.api('profile', { name: original.me.name }, 400);
  assert.deepEqual((await a.api('profile', { name: original.me.name })).me, original.me);
  const country = { name: '별빛', color: '#22ccff' };
  await a.api('nations', { ...country, color: 'red' }, 400);
  const { me } = await a.api('nations', country);
  await b.api('nations', country, 409);
  await b.api('nations', { id: 800 }, 404);
  const joined = await b.api('nations', { id: me.nationId });
  assert.equal(joined.nations[0].members, 2);
  await a.build(plots[0]);
  await a.api('nations', { id: null });
  await a.api('profile', { name: '동현' });
  await restart();
  const world = await a.world();
  assert.equal(world.me.nationId, null);
  assert.equal(world.tiles[0].nationId, me.nationId);
  assert.equal(world.tiles[0].name, '동현');
  assert.deepEqual(world.leaders, [{ id: me.id, name: '동현', tiles: 1 }]);
  assert.deepEqual(world.nations, [{ ...country, id: me.nationId, members: 1, tiles: 1 }]);
  await a.build({ ...plots[0], kind: 'erase', expectedSeq: 1 });
  assert.equal((await b.world()).nations[0].tiles, 0);
});

async function live(client) {
  const res = await client.request('/api/live');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  return {
    close: () => reader.cancel(),
    async next(name) {
      while (!buffer.includes('\n\n')) {
        const chunk = await reader.read();
        assert.ok(!chunk.done);
        buffer += chunk.value;
      }
      const end = buffer.indexOf('\n\n');
      const [event, data] = buffer.slice(0, end).split('\n');
      buffer = buffer.slice(end + 2);
      assert.equal(event, 'event: ' + name);
      return JSON.parse(data.slice(6));
    }
  };
}

test('SSE ready, unique presence, refresh, builds and reconnect', { timeout: 8000 }, async t => {
  const { client } = await setup(t);
  const a = client(), b = client();
  await a.world();
  await b.world();
  const one = await live(a);
  assert.deepEqual(await one.next('ready'), { seq: 0 });
  assert.deepEqual(await one.next('presence'), { online: 1 });
  const tab = await live(a);
  assert.equal((await a.world()).online, 1);
  const two = await live(b);
  assert.deepEqual(await one.next('presence'), { online: 2 });
  await tab.close();
  await b.api('profile', { name: '별' });
  await one.next('refresh');
  const { event } = await b.build(plots[0]);
  assert.deepEqual(await one.next('build'), event);
  const erase = await b.build({ ...plots[0], kind: 'erase', expectedSeq: event.seq });
  assert.deepEqual((await one.next('build')).removed, event);
  assert.deepEqual(erase.event.removed, event);
  await two.close();
  assert.deepEqual(await one.next('presence'), { online: 1 });
  const back = await live(b);
  assert.deepEqual(await back.next('ready'), { seq: 2 });
  await back.close();
  await one.close();
});
