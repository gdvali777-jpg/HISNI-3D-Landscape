// Every green floor lists at least one free apartment; every other floor lists none under the free chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeOnFloor, floorIsGreen, floorBandState, floorBandFill, FLOOR_BAND_GREEN, FLOOR_BAND_RED, listedOnFloor } from '../../src/floor-match.js';

const doc = JSON.parse(readFileSync(new URL('../../public/data/apartments.json', import.meta.url), 'utf8'));
const FREE = new Set(['available']);

test('prices are stored only for available apartments, and status totals match the file', () => {
  const known = new Set(['available', 'reserved', 'sold', 'queue', 'nfs']);
  const counts = {};
  for (const a of doc.apartments) {
    assert.ok(known.has(a.status), `${a.id} ${a.status}`);
    counts[a.status] = (counts[a.status] || 0) + 1;
    if (a.status === 'available') {
      assert.ok(a.price_usd > 0, a.id);
      assert.ok(a.price_per_m2_usd > 0, a.id);
    } else {
      assert.equal(a.price_usd, undefined, a.id);
      assert.equal(a.price_per_m2_usd, undefined, a.id);
    }
  }
  // Counts move with the catalog. This file runs before Bitrix is read, so a
  // frozen free-apartment snapshot would stop the refresh after every real change.
  assert.equal(Object.values(counts).reduce((sum, n) => sum + n, 0), doc.apartments.length);
});

test('green floors and the free list are the same predicate', () => {
  const report = {};
  for (const block of ['I', 'II', 'III']) {
    let green = 0;
    let freeApts = 0;
    for (let floor = 6; floor <= 36; floor++) {
      const free = freeOnFloor(doc.apartments, block, floor);
      const isGreen = floorIsGreen(doc.apartments, block, floor);
      const listed = listedOnFloor(doc.apartments, block, floor, FREE);
      assert.equal(isGreen, free.length > 0, `${block} floor ${floor} highlight`);
      assert.equal(floorBandFill(doc.apartments, block, floor), isGreen ? FLOOR_BAND_GREEN : FLOOR_BAND_RED);
      assert.equal(listed.length, free.length, `${block} floor ${floor} list`);
      if (isGreen) {
        assert.ok(listed.length >= 1, `${block} floor ${floor} green but empty`);
        green += 1;
        freeApts += listed.length;
      } else {
        assert.equal(listed.length, 0, `${block} floor ${floor} not green but listed free`);
      }
      // String floor numbers must match the numeric ones. A "36" click cannot miss floor 36.
      assert.equal(freeOnFloor(doc.apartments, block, String(floor)).length, free.length);
    }
    const available = doc.apartments.filter((a) => a.block === block && a.status === 'available').length;
    assert.equal(freeApts, available, `${block} free list`);
    assert.equal(green > 0, available > 0, `${block} green floors`);
    report[block] = { greenFloors: green, freeApartments: freeApts };
  }
  const outside = doc.apartments.filter((a) => !['I', 'II', 'III'].includes(a.block) && a.status === 'available');
  assert.deepEqual(outside.map((a) => a.id), []);
  console.log(JSON.stringify(report));
});

test('a floor with no free apartment is red, including a reserved-only floor', () => {
  const reservedOnly = [
    { block: 'I', floor: 9, status: 'reserved' },
    { block: 'I', floor: 9, status: 'queue' },
    { block: 'I', floor: 9, status: 'nfs' },
  ];
  assert.equal(floorIsGreen(reservedOnly, 'I', 9), false);
  assert.equal(floorBandFill(reservedOnly, 'I', 9), FLOOR_BAND_RED);
  const sold = [{ block: 'II', floor: 12, status: 'sold' }];
  assert.equal(floorBandFill(sold, 'II', 12), FLOOR_BAND_RED);
  const oneFree = [...reservedOnly, { block: 'I', floor: 9, status: 'available' }];
  assert.equal(floorBandFill(oneFree, 'I', 9), FLOOR_BAND_GREEN);
  assert.equal(floorBandState([], 'IV', 20), 'nodata');
  assert.equal(floorBandFill([], 'IV', 20), null);
  assert.equal(floorIsGreen([], 'IV', 20), false);
  assert.equal(floorBandState(doc.apartments, 'IV', 20), 'nodata');
  assert.equal(floorBandFill(doc.apartments, 'IV', 20), null);
});
