import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import { check, openStore } from './store.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = join(root, 'public');
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'
}));
const missing = '요청한 경로를 찾을 수 없어요.';

async function serveFile(pathname, res) {
  let path;
  try { path = decodeURIComponent(pathname === '/' ? '/index.html' : pathname); }
  catch { check(false, 400, '주소를 확인해 주세요.'); }
  const type = mime.get(extname(path));
  check(type && !/[\\:\x00]/.test(path) && !path.split('/').some(part => part.startsWith('.')), 404, missing);
  try {
    const file = await realpath(join(publicDir, path));
    const local = relative(publicDir, file);
    check(!isAbsolute(local) && !local.startsWith('..'), 404, missing);
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': bytes.length });
    res.end(bytes);
  } catch (error) {
    if (!['ENOENT', 'EISDIR', 'ENOTDIR', 'EINVAL', 'ENAMETOOLONG'].includes(error.code)) throw error;
    check(false, 404, missing);
  }
}

function json(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = status;
  if (body.length > 4096 && /\bgzip\b/i.test(res.req.headers['accept-encoding'] || '')) {
    return gzip(body, { level: 1 }, (err, compressed) => {
      if (res.destroyed) return;
      if (!err) res.setHeader('Content-Encoding', 'gzip');
      res.end(err ? body : compressed);
    });
  }
  res.end(body);
}

async function readJson(req) {
  check(req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json',
    415, 'JSON 형식으로 보내 주세요.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) {
      req.resume();
      check(false, 413, '요청이 너무 커요.');
    }
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
  check(data && typeof data === 'object' && !Array.isArray(data), 400, '요청 내용을 확인해 주세요.');
  return data;
}

function checkOrigin(req, secure) {
  const site = req.headers['sec-fetch-site'];
  const origin = req.headers.origin;
  const expected = (secure ? 'https://' : 'http://') + req.headers.host;
  check((!site || site === 'same-origin' || site === 'none') && (!origin || origin === expected),
    403, '같은 사이트에서 보낸 요청만 허용돼요.');
}

function openLobby() {
  // Multiple tabs with the same cookie count as one resident.
  const clients = new Map();
  function send(res, message) {
    if (res.writableLength > 64 * 1024) return res.destroy();
    res.write(message);
  }
  function broadcast(message) {
    for (const tabs of clients.values()) for (const res of tabs) send(res, message);
  }
  const frame = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const push = (name, data) => broadcast(frame(name, data));
  const heartbeat = setInterval(() => broadcast(': alive\n\n'), 15_000).unref();
  function connect(id, res, seq) {
    const tabs = clients.get(id) ?? new Set();
    check(tabs.size < 8, 429, '열려 있는 다른 지도 탭을 닫아 주세요.');
    clients.set(id, tabs);
    tabs.add(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'
    });
    res.on('close', () => {
      tabs.delete(res);
      if (!tabs.size) {
        clients.delete(id);
        push('presence', { online: clients.size });
      }
    });
    send(res, frame('ready', { seq }));
    if (tabs.size === 1) push('presence', { online: clients.size });
    else send(res, frame('presence', { online: clients.size }));
  }
  return { connect, push, online: () => clients.size, close: () => clearInterval(heartbeat) };
}

export function createEarthServer({
  dataDir = process.env.DATA_DIR || join(root, 'data'), clock = Date.now,
  trustProxy = process.env.TRUST_PROXY === '1'
} = {}) {
  const db = openStore(dataDir, clock());
  const lobby = openLobby();
  const counts = new Map();
  const resetRate = setInterval(() => counts.clear(), 60_000).unref();
  function rate(key, max) {
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    check(count <= max, 429, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }

  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    check(req.url.startsWith('/') && !req.url.startsWith('//') && !req.url.includes('\\'),
      400, '주소를 확인해 주세요.');
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (!pathname.startsWith('/api/')) {
      check(['GET', 'HEAD'].includes(req.method), 405, '지원하지 않는 요청 방식이에요.');
      return serveFile(pathname, res);
    }
    const forwarded = req.headers['x-forwarded-for']?.split(',').at(-1).trim();
    const ip = (trustProxy && forwarded) || req.socket.remoteAddress;
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
    rate('ip:' + ip, 1200);
    checkOrigin(req, secure);
    const read = ['/api/world', '/api/live', '/api/history'].includes(pathname);
    check(read || ['/api/build', '/api/profile', '/api/nations'].includes(pathname), 404, missing);
    check(req.method === (read ? 'GET' : 'POST'), 405, '지원하지 않는 요청 방식이에요.');
    const body = read ? null : await readJson(req);
    let token = req.headers.cookie?.match(/(?:^|;\s*)earth01=([a-f0-9]{64})(?:;|$)/)?.[1];
    let id = token && db.player(token);
    const now = clock();
    if (pathname === '/api/world') {
      if (!id) {
        rate('new:' + ip, 60);
        token = randomBytes(32).toString('hex');
        id = db.player(token, true);
      }
      res.setHeader('Set-Cookie', `earth01=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? '; Secure' : ''}`);
      return json(res, db.world(id, now, lobby.online()));
    }
    if (pathname === '/api/history') {
      const number = key => searchParams.has(key) ? Number(searchParams.get(key)) : undefined;
      return json(res, db.history(number('before'), number('limit')));
    }
    check(id, 401, '지도를 다시 열어 주민 정보를 확인해 주세요.');
    if (pathname === '/api/live') return lobby.connect(id, res, db.seq());
    rate('actions:' + id, 90);
    if (pathname === '/api/build') {
      const result = db.build(id, body, now);
      lobby.push('build', result.event);
      return json(res, result);
    }
    rate('profile:' + id, 20);
    if (pathname === '/api/nations' && !Object.hasOwn(body, 'id')) rate('found:' + id, 5);
    const result = pathname === '/api/profile' ? db.profile(id, body, now) : db.nation(id, body, now);
    lobby.push('refresh', {});
    return json(res, result);
  }

  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    handle(req, res).catch(error => {
      if (!error.status) console.error(error);
      if (res.headersSent || res.destroyed) return res.destroy();
      json(res, { error: error.status ? error.message : '서버에 문제가 생겼어요.' }, error.status || 500);
    });
  });
  server.once('close', () => {
    clearInterval(resetRate);
    lobby.close();
    db.close();
  });
  return server;
}

if (import.meta.main ?? (process.argv[1] === fileURLToPath(import.meta.url))) {
  const server = createEarthServer();
  server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => {
    console.log(`EARTH01 · http://localhost:${server.address().port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    server.close();
    server.closeAllConnections();
  });
}
