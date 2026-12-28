import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN, MAX, valid, key, terrain, kinds, canBuild } from '../public/world.js';
import { applyTo, rewind, describe, findSpot, dayOf } from '../public/timeline.js';

test('world keys cover 100 million distinct cells without wrapping at the edges', () => {
  assert.equal(MIN, -5000);
  assert.equal(MAX, 4999);
  for (const x of [MIN, 0, MAX]) for (const y of [MIN, 0, MAX]) assert.ok(valid(x, y));
  assert.equal(key(MIN, MIN), 0);
  assert.equal(key(MAX, MAX), 99_999_999);
  assert.equal(key(0, MAX) + 1, key(1, MIN));
  for (const value of [MIN - 1, MAX + 1, NaN, Infinity, 1.5, '0', null, undefined]) {
    assert.equal(valid(value, 0), false);
    assert.equal(valid(0, value), false);
    for (const kind of kinds) assert.equal(canBuild(value, 0, kind), false);
  }
});

test('seed 1 protects village fixtures and allows bridges only on water', () => {
  for (const [x, y, fixture] of [
    [0, 0, 'road'], [-3, -1, 'tower'], [0, 3, 'house'], [6, -2, 'windmill'],
    [7, -3, 'farm'], [5, 0, 'bridge'], [-5, -3, 'tree'], [-1, -2, 'flower']
  ]) {
    assert.equal(terrain(x, y).fixture?.kind, fixture);
    for (const kind of kinds) assert.equal(canBuild(x, y, kind), false);
  }
  const land = ['road', 'house', 'tree', 'flower', 'wall', 'flag', 'farm', 'erase'];
  const water = ['bridge', 'erase'];
  for (const [x, y, type, allowed] of [
    [0, 1, 'grass', land], [4, 7, 'sand', land], [0, -2, 'river', water], [4, 9, 'water', water]
  ]) {
    assert.equal(terrain(x, y).type, type);
    assert.deepEqual(kinds.filter(kind => canBuild(x, y, kind)), allowed);
    assert.equal(canBuild(x, y, 'tower'), false);
  }
  assert.equal(terrain(-3, -3).decor.kind, 'tree');
  assert.equal(canBuild(-3, -3, 'house'), true);
});

test('deep links require two complete, in-bounds decimal coordinates', () => {
  const spot = query => findSpot(new URLSearchParams(query));
  assert.deepEqual(spot('?x=-5000&y=4999'), { x: -5000, y: 4999 });
  assert.deepEqual(spot('?ref=card&y=-27&x=0'), { x: 0, y: -27 });
  for (const query of ['', 'x=1', 'y=2', 'x=&y=0', 'x=0&y=', 'x=5000&y=0', 'x=0&y=-5001',
    'x=0.5&y=3', 'x=1e2&y=3', 'x=0&y=0x12', 'x=3px&y=4', 'x=%201&y=4']) {
    assert.equal(spot(query), null, query);
  }
});

test('world age starts on day one and advances every 24 hours from creation', () => {
  const start = Date.parse('2026-12-31T23:59:59.999+09:00');
  assert.equal(dayOf(start, start), 1);
  assert.equal(dayOf(start, start + 1), 1);
  assert.equal(dayOf(start, start + 86_399_999), 1);
  assert.equal(dayOf(start, start + 86_400_000), 2);
  assert.equal(dayOf(start, start + 365 * 86_400_000), 366);
});

test('rewind restores the correct owner across repeat erases without changing other snapshots', () => {
  const tree = Object.freeze({ seq: 1, x: 0, y: 1, kind: 'tree', playerId: 8, nationId: 2 });
  const flag = Object.freeze({ seq: 2, x: 1, y: 1, kind: 'flag', playerId: 9, nationId: null });
  const eraseTree = Object.freeze({ ...tree, seq: 3, kind: 'erase', removed: tree });
  const house = Object.freeze({ ...tree, seq: 4, kind: 'house', playerId: 12, nationId: 5 });
  const eraseHouse = Object.freeze({ ...house, seq: 5, kind: 'erase', removed: house });
  const newest = Object.freeze([eraseHouse, house, eraseTree, flag, tree]);
  const current = new Map();
  for (const e of [...newest].reverse()) applyTo(current, e);
  const flagOnly = new Map([[key(1, 1), flag]]);
  assert.deepEqual(current, flagOnly);
  assert.equal(describe(house), '집 건설');
  assert.equal(describe(eraseHouse), '집 철거');

  const latest = rewind(current, newest, 0);
  const beforeErase = rewind(current, newest, 1);
  const original = rewind(current, newest, 3);
  assert.notEqual(latest, current);
  assert.deepEqual(latest, flagOnly);
  assert.deepEqual(beforeErase.get(key(0, 1)), house);
  assert.deepEqual(rewind(current, newest, 2), flagOnly);
  assert.deepEqual(original.get(key(0, 1)), tree);
  assert.deepEqual(rewind(current, newest, 4), new Map([[key(0, 1), tree]]));
  assert.deepEqual(rewind(current, newest), new Map());

  applyTo(beforeErase, eraseHouse);
  applyTo(current, { ...house, seq: 6 });
  assert.deepEqual(beforeErase, flagOnly);
  assert.deepEqual(latest, flagOnly);
  assert.deepEqual(original.get(key(0, 1)), tree);
  assert.equal(current.get(key(0, 1)).seq, 6);
});
