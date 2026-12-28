import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { valid, canBuild, kinds } from './public/world.js';

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const DAILY_LIMIT = 10;
const nextReset = now => (Math.floor((now + KST) / DAY) + 1) * DAY - KST;

export function check(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function cleanName(value) {
  check(typeof value === 'string', 400, '이름을 입력해 주세요.');
  const name = value.normalize('NFKC').trim().replace(/ +/g, ' ');
  check([...name].length <= 16 && /[\p{L}\p{N}]/u.test(name) &&
    /^[\p{L}\p{M}\p{N} _-]+$/u.test(name) && !/\p{Default_Ignorable_Code_Point}/u.test(name),
    400, '이름은 문자, 숫자, 공백, 밑줄, 하이픈으로 1~16자까지 입력할 수 있어요.');
  return name;
}

const displayName = "COALESCE(p.name, '주민#' || p.id)";
const eventQuery = `SELECT e.seq, e.x, e.y, e.kind, e.playerId, ${displayName} AS name, e.nationId, e.at
                    FROM events e JOIN players p ON p.id = e.playerId`;

export function openStore(dir, createdAt) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'earth01.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY, createdAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS nations (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, color TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, tokenHash BLOB NOT NULL UNIQUE,
      name TEXT COLLATE NOCASE UNIQUE, nationId INTEGER REFERENCES nations
    );
    CREATE INDEX IF NOT EXISTS membership ON players(nationId);
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY, x INTEGER NOT NULL, y INTEGER NOT NULL,
      kind TEXT NOT NULL, playerId INTEGER NOT NULL REFERENCES players,
      nationId INTEGER REFERENCES nations, at INTEGER NOT NULL, active INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS occupied ON events(x, y) WHERE active = 1;
    CREATE INDEX IF NOT EXISTS tile_history ON events(x, y, seq);
    CREATE INDEX IF NOT EXISTS daily ON events(playerId, at);
    CREATE INDEX IF NOT EXISTS territories ON events(nationId) WHERE active = 1;
    CREATE INDEX IF NOT EXISTS ownership ON events(playerId) WHERE active = 1;
  `);
  // Only fixed query strings enter the cache. All user input is bound separately.
  const statements = new Map();
  function sql(query) {
    if (!statements.has(query)) statements.set(query, db.prepare(query));
    return statements.get(query);
  }
  sql('INSERT OR IGNORE INTO world VALUES(1, ?)').run(createdAt);
  const start = sql('SELECT createdAt FROM world WHERE id = 1').get().createdAt;
  // All connected clients can request the same map after a refresh broadcast.
  // Cache only the shared portion, and expire it on every committed change.
  let snapshot;

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      snapshot = undefined;
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function player(token, create = false) {
    const hash = createHash('sha256').update(token).digest();
    if (create) return sql('INSERT INTO players(tokenHash) VALUES(?)').run(hash).lastInsertRowid;
    return sql('SELECT id FROM players WHERE tokenHash = ?').get(hash)?.id;
  }

  function me(id, now) {
    const reset = nextReset(now);
    const { used } = sql('SELECT COUNT(*) AS used FROM events WHERE playerId=? AND at>=? AND at<?')
      .get(id, reset - DAY, reset);
    const user = sql(`SELECT id, ${displayName} AS name, nationId FROM players p WHERE id=?`).get(id);
    return { ...user, remaining: Math.max(0, DAILY_LIMIT - used) };
  }
  const seq = () => sql('SELECT COALESCE(MAX(seq),0) AS seq FROM events').get().seq;
  const nations = () => sql(`
    SELECT id, name, color,
      (SELECT COUNT(*) FROM players WHERE nationId=n.id) AS members,
      (SELECT COUNT(*) FROM events WHERE nationId=n.id AND active=1) AS tiles
    FROM nations n ORDER BY tiles DESC, members DESC, id`).all();

  // Each successful erase immediately follows an occupied state at the same coordinates.
  function withRemoved(event) {
    if (event.kind === 'erase') {
      event.removed = sql(`${eventQuery} WHERE e.x=? AND e.y=? AND e.seq<? ORDER BY e.seq DESC LIMIT 1`)
        .get(event.x, event.y, event.seq);
    }
    return event;
  }

  function history(before = Number.MAX_SAFE_INTEGER, limit = 50) {
    check(Number.isSafeInteger(before) && before > 0 && Number.isInteger(limit) &&
      limit >= 1 && limit <= 100, 400, '기록 번호 또는 조회 개수를 확인해 주세요.');
    const events = sql(`${eventQuery} WHERE e.seq < ? ORDER BY e.seq DESC LIMIT ?`).all(before, limit + 1);
    const hasMore = events.length > limit;
    if (hasMore) events.pop();
    return { events: events.map(withRemoved), hasMore };
  }

  function world(id, now, online) {
    snapshot ??= {
      seq: seq(),
      tiles: sql(`${eventQuery} WHERE e.active=1 ORDER BY e.seq`).all(),
      recent: history().events, nations: nations(),
      leaders: sql(`SELECT p.id, ${displayName} AS name, COUNT(*) AS tiles
        FROM events e JOIN players p ON p.id=e.playerId WHERE e.active=1
        GROUP BY e.playerId ORDER BY tiles DESC, p.id LIMIT 10`).all()
    };
    return { me: me(id, now), createdAt: start, now, resetAt: nextReset(now), online, ...snapshot };
  }

  function build(id, { x, y, kind, expectedSeq }, now) {
    check(valid(x, y) && kinds.includes(kind), 400, '좌표 또는 건설 종류를 확인해 주세요.');
    check(Number.isSafeInteger(expectedSeq) && expectedSeq >= 0, 400, '칸의 상태를 확인해 주세요.');
    return transaction(() => {
      const user = me(id, now);
      check(user.remaining > 0, 429, '오늘 쓸 수 있는 10칸을 모두 썼어요. 한국 시간 자정에 다시 만나요.');
      const tile = sql('SELECT seq, playerId FROM events WHERE x=? AND y=? AND active=1').get(x, y);
      check((tile?.seq ?? 0) === expectedSeq, 409, '그사이 칸이 바뀌었어요. 지도를 다시 확인해 주세요.');
      if (kind === 'erase') {
        check(tile, 409, '이미 비어 있는 칸이에요.');
        check(tile.playerId === id, 403, '내가 만든 칸만 지울 수 있어요.');
        sql('UPDATE events SET active=0 WHERE seq=?').run(tile.seq);
      } else {
        check(!tile, 409, '이미 사용 중인 칸이에요.');
        check(canBuild(x, y, kind), 422, '이 지형에는 지을 수 없어요.');
      }
      // The original affiliation stays with the tile even if its owner later changes nations.
      const result = sql('INSERT INTO events(x,y,kind,playerId,nationId,at,active) VALUES(?,?,?,?,?,?,?)')
        .run(x, y, kind, id, user.nationId, now, kind === 'erase' ? 0 : 1);
      const event = sql(`${eventQuery} WHERE e.seq=?`).get(result.lastInsertRowid);
      return { event: withRemoved(event), me: { ...user, remaining: user.remaining - 1 } };
    });
  }

  function profile(id, { name }, now) {
    const normalized = name === '주민#' + id ? null : cleanName(name);
    const result = sql('UPDATE OR IGNORE players SET name=? WHERE id=?').run(normalized, id);
    check(result.changes, 409, '이미 사용 중인 이름이에요.');
    snapshot = undefined;
    return { me: me(id, now) };
  }

  function nation(id, input, now) {
    return transaction(() => {
      let nationId = input.id;
      if (Object.hasOwn(input, 'id')) {
        check(!Object.hasOwn(input, 'name') && !Object.hasOwn(input, 'color') &&
          (nationId === null || (Number.isSafeInteger(nationId) && nationId > 0)),
          400, '가입할 국가를 확인해 주세요.');
        check(nationId === null || sql('SELECT id FROM nations WHERE id=?').get(nationId),
          404, '해당 국가를 찾을 수 없어요.');
      } else {
        const name = cleanName(input.name);
        check(typeof input.color === 'string' && /^#[\da-f]{6}$/i.test(input.color),
          400, '국가 색상은 #RRGGBB 형식이어야 해요.');
        const result = sql('INSERT OR IGNORE INTO nations(name,color) VALUES(?,?)').run(name, input.color);
        check(result.changes, 409, '이미 있는 국가 이름이에요.');
        nationId = result.lastInsertRowid;
      }
      sql('UPDATE players SET nationId=? WHERE id=?').run(nationId, id);
      return { me: me(id, now), nations: nations() };
    });
  }

  return { player, seq, world, history, build, profile, nation, close: () => db.close() };
}
