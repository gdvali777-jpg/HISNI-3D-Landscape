// Data refresh: node --test tests/data
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyInventory, fetchBitrixRows, aptId, today, parsePerM2, findPerM2Property } from '../../scripts/refresh-inventory.mjs';

const doc = JSON.parse(readFileSync(new URL('../../public/data/apartments.json', import.meta.url), 'utf8'));
const LABEL = { available: 'თავისუფალი', reserved: 'დაჯავშნილი', sold: 'გაყიდული', queue: 'ჯავშნის რიგი', nfs: 'NFS' };
const BLOCK = { I: 'HISNI1', II: 'HISNI2', III: 'HISNI3' };
// Rows that describe the file exactly as it is now.
const asIs = () => doc.apartments.filter((a) => a.block in BLOCK).map((a) => ({ block: BLOCK[a.block], floor: a.floor, number: a.number, status: LABEL[a.status], price: a.price_usd ?? 150000 }));

// Mutation cases use this catalog. They must not read a status off the live file:
// a normal sale can remove the last queue or sold apartment and the lookup would throw.
function fixture() {
  const row = (block, floor, number, status, price) => {
    const apt = { id: aptId(block, floor, number), block, floor, number, status, area_m2: 50, slot: number, type_key: 't' };
    if (price != null) {
      apt.price_usd = price;
      apt.price_per_m2_usd = Math.round((price / apt.area_m2) * 100) / 100;
    }
    return apt;
  };
  return {
    meta: {
      updated: '2020-01-01',
      site_snapshot: { date: '2020-01-01', time: '10:00' },
      bitrix_snapshot: { date: '2020-01-01' },
    },
    blocks: [
      { id: 'I', snapshot: '2020-01-01' },
      { id: 'III', snapshot: '2020-01-01' },
      { id: 'IV', snapshot: 'kept' },
    ],
    apartments: [
      row('I', 6, 1, 'available', 100000),
      row('I', 6, 2, 'sold'),
      row('I', 6, 3, 'reserved'),
      row('I', 6, 4, 'queue'),
      row('I', 6, 5, 'nfs'),
      row('III', 6, 1, 'available', 90000),
    ],
  };
}
const rowsOf = (source) => source.apartments.filter((a) => a.block in BLOCK).map((a) => ({
  block: BLOCK[a.block], floor: a.floor, number: a.number, status: LABEL[a.status], price: a.price_usd ?? 150000,
}));
function take(rows, status) {
  const row = rows.find((r) => r.status === status);
  assert.ok(row, `fixture includes ${status}`);
  return row;
}

test('ids follow the site convention', () => {
  assert.equal(aptId('III', 6, 2), 'B3-06-002');
});

test('unchanged catalog: no changes, file bytes identical', () => {
  const { doc: next, changes, errors } = applyInventory(doc, asIs(), { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
  assert.equal(JSON.stringify(next), JSON.stringify(doc));
});

test('a reserved apartment that becomes available keeps the Bitrix living per-m2 price', () => {
  const source = fixture();
  const reserved = source.apartments.find((a) => a.id === aptId('I', 6, 3));
  reserved.area_m2 = 70.12;
  const rows = rowsOf(source);
  const freed = rows.find((r) => r.block === 'HISNI1' && r.number === 3);
  assert.equal(freed.status, LABEL.reserved);
  freed.status = LABEL.available;
  freed.price = 126379;
  freed.perM2 = '2200|';
  const { doc: next, changes, errors } = applyInventory(source, rows, { date: '2030-01-01', maxChange: 1 });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const freedApt = next.apartments.find((a) => a.id === reserved.id);
  assert.equal(freedApt.status, 'available');
  assert.equal(freedApt.price_usd, 126379);
  assert.equal(freedApt.price_per_m2_usd, 2200);
  assert.notEqual(freedApt.price_per_m2_usd, Math.round((126379 / 70.12) * 100) / 100);
});

test('a total-price change still stores the Bitrix living per-m2 price', () => {
  const source = fixture();
  const apt = source.apartments.find((a) => a.id === aptId('I', 6, 1));
  apt.area_m2 = 67.77;
  apt.price_usd = 130950;
  apt.price_per_m2_usd = 2355;
  const rows = rowsOf(source);
  const av = rows.find((r) => r.block === 'HISNI1' && r.number === 1);
  av.price = 140000;
  av.perM2 = 2355;
  const { doc: next, changes, errors } = applyInventory(source, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(next.apartments.find((a) => a.id === apt.id).price_usd, 140000);
  assert.equal(next.apartments.find((a) => a.id === apt.id).price_per_m2_usd, 2355);
});

test('a stale blended per-m2 is corrected even when status and total price are unchanged', () => {
  const source = fixture();
  const apt = source.apartments.find((a) => a.id === aptId('I', 6, 1));
  apt.area_m2 = 70.12;
  apt.price_usd = 126379;
  apt.price_per_m2_usd = 1802.32;
  const rows = rowsOf(source);
  const av = rows.find((r) => r.block === 'HISNI1' && r.number === 1);
  av.price = 126379;
  av.perM2 = 2200;
  const { doc: next, changes, errors } = applyInventory(source, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(next.apartments.find((a) => a.id === apt.id).price_usd, 126379);
  assert.equal(next.apartments.find((a) => a.id === apt.id).price_per_m2_usd, 2200);
});

test('without a Bitrix per-m2 field, an unchanged available price keeps the stored living rate', () => {
  const source = fixture();
  source.apartments.find((a) => a.id === aptId('I', 6, 1)).price_per_m2_usd = 2200;
  const rows = rowsOf(source);
  const { changes, errors, doc: next } = applyInventory(source, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
  assert.equal(next.apartments.find((a) => a.id === aptId('I', 6, 1)).price_per_m2_usd, 2200);
});

test('without a Bitrix per-m2 field, a new total price falls back to price divided by area', () => {
  const source = fixture();
  const apt = source.apartments.find((a) => a.id === aptId('I', 6, 1));
  apt.price_per_m2_usd = 2200;
  const rows = rowsOf(source);
  const av = rows.find((r) => r.block === 'HISNI1' && r.number === 1);
  av.price = 123456;
  const { doc: next, changes, errors } = applyInventory(source, rows, { date: '2030-01-01' });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  const updated = next.apartments.find((a) => a.id === apt.id);
  assert.equal(updated.price_usd, 123456);
  assert.equal(updated.price_per_m2_usd, Math.round((123456 / updated.area_m2) * 100) / 100);
});

test('parsePerM2 reads Bitrix values and findPerM2Property prefers the living field', () => {
  assert.equal(parsePerM2('2200|'), 2200);
  assert.equal(parsePerM2('2200|1100'), 2200);
  assert.equal(parsePerM2({ value: '2355' }), 2355);
  assert.equal(parsePerM2(2650), 2650);
  assert.equal(parsePerM2(''), null);
  const picked = findPerM2Property([
    { ID: 87, NAME: 'საზაფხულო ფასი მ²' },
    { ID: 85, NAME: 'ფასი მ²' },
    { ID: 90, NAME: 'სხვა' },
  ]);
  assert.equal(picked.ID, 85);
  const byName = findPerM2Property([
    { ID: 12, NAME: 'საზაფხულო ფასი მ²' },
    { ID: 13, NAME: 'საცხოვრებელი ფასი მ²' },
  ]);
  assert.equal(byName.ID, 13);
  assert.equal(findPerM2Property([{ ID: 1, NAME: 'სტატუსი' }]), null);
  assert.equal(findPerM2Property([{ ID: 87, NAME: 'ტერასის ფასი მ²' }]), null);
});

test('status and price change; price only kept for available', () => {
  const source = fixture();
  const rows = rowsOf(source);
  const toSell = rows.find((r) => r.block === 'HISNI3');
  assert.ok(toSell);
  toSell.status = LABEL.sold;
  const freed = rows.find((r) => r.block === 'HISNI1' && r.number === 2);
  assert.equal(freed.status, LABEL.sold);
  freed.status = LABEL.available;
  freed.price = 123456.4;
  const { doc: next, changes, errors } = applyInventory(source, rows, { date: '2030-01-01', maxChange: 1 });
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 2);
  const block = Object.entries(BLOCK).find(([, code]) => code === freed.block)[0];
  const a = next.apartments.find((x) => x.id === aptId(block, freed.floor, freed.number));
  assert.equal(a.status, 'available');
  assert.equal(a.price_usd, 123456);
  assert.equal(a.price_per_m2_usd, Math.round((123456 / a.area_m2) * 100) / 100);
  const s = next.apartments.find((x) => x.status === 'sold' && x.price_usd != null);
  assert.equal(s, undefined, 'sold apartments carry no price');
  assert.equal(next.meta.updated, '2030-01-01');
  assert.equal(next.meta.site_snapshot.date, '2030-01-01');
  assert.equal(next.meta.site_snapshot.time, undefined);
  assert.equal(next.blocks.find((b) => b.id === 'III').snapshot, '2030-01-01');
  assert.equal(next.blocks.find((b) => b.id === 'IV').snapshot, 'kept');
  assert.deepEqual(next.apartments.map((x) => [x.id, x.area_m2, x.slot, x.type_key]), source.apartments.map((x) => [x.id, x.area_m2, x.slot, x.type_key]));
});

test('a same-day status change still writes the snapshot clock', () => {
  const source = fixture();
  const rows = rowsOf(source);
  take(rows, LABEL.queue).status = LABEL.sold;
  const { doc: next, changes, errors } = applyInventory(source, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(next.meta.updated, today());
  assert.equal(next.meta.site_snapshot.date, today());
  assert.match(next.meta.site_snapshot.time, /^\d{2}:\d{2}$/);
});

test('refuses: missing apartment', () => {
  const r = applyInventory(doc, asIs().slice(1));
  assert.match(r.errors.join(), /missing in Bitrix/);
  assert.equal(r.doc, doc);
});

test('refuses: unknown status, duplicate, unknown block, available without price', () => {
  const source = fixture();
  const rows = rowsOf(source);
  rows[0].status = 'რაღაც';
  rows.push({ ...rows[1] });
  rows.push({ block: 'HISNI9', floor: 6, number: 1, status: 'NFS' });
  take(rows, LABEL.available).price = '';
  const r = applyInventory(source, rows);
  const e = r.errors.join('\n');
  assert.match(e, /unknown status/); assert.match(e, /duplicate/); assert.match(e, /unknown block/); assert.match(e, /available without price/);
  assert.equal(r.doc, source);
});

test('refuses a mass status change above the limit', () => {
  const source = fixture();
  const rows = rowsOf(source).map((r) => ({ ...r, status: LABEL.sold }));
  const r = applyInventory(source, rows);
  assert.match(r.errors.join(), /refusing/);
  assert.equal(r.doc, source);
});

test('Bitrix REST: maps list properties, follows pages, read-only methods only', async () => {
  const calls = [];
  const props = [
    { ID: 76, NAME: 'სტატუსი', PROPERTY_TYPE: 'L' },
    { ID: 79, NAME: 'სართული', PROPERTY_TYPE: 'N' },
    { ID: 82, NAME: 'ბინის ნომერი', PROPERTY_TYPE: 'S' },
    { ID: 98, NAME: 'ბლოკი', PROPERTY_TYPE: 'L', VALUES: { 501: { ID: 501, VALUE: 'HISNI3' } } },
  ];
  const pages = [
    { result: [{ ID: 1, PRICE: '130620.00', PROPERTY_76: { valueId: 9, value: '301' }, PROPERTY_79: { value: '6' }, PROPERTY_82: { value: '2' }, PROPERTY_98: { value: '501' } }], next: 50 },
    { result: [{ ID: 2, PRICE: '0', PROPERTY_76: { value: '302' }, PROPERTY_79: { value: '6' }, PROPERTY_82: { value: '1' }, PROPERTY_98: { value: '501' } }] },
  ];
  const fetchImpl = async (url, init) => {
    const method = url.split('/').pop().replace('.json', '');
    calls.push(method);
    const body = JSON.parse(init.body);
    let result;
    if (method === 'crm.product.property.list') result = { result: props };
    else if (method === 'crm.product.property.get') result = { result: { VALUES: { 301: { VALUE: 'თავისუფალი' }, 302: { VALUE: 'გაყიდული' } } } };
    else if (method === 'crm.product.list') { assert.equal(body.filter.SECTION_ID, 68); result = pages[body.start ? 1 : 0]; }
    return { ok: true, json: async () => result };
  };
  const rows = await fetchBitrixRows('https://crm.biograpi.ge/rest/1/secret/', { fetchImpl });
  assert.deepEqual(rows.map(({ block, floor, number, status, price }) => ({ block, floor, number, status, price })), [
    { block: 'HISNI3', floor: '6', number: '2', status: 'თავისუფალი', price: '130620.00' },
    { block: 'HISNI3', floor: '6', number: '1', status: 'გაყიდული', price: '0' },
  ]);
  assert.ok(calls.every((m) => /\.(list|get)$/.test(m)), `only read calls: ${calls}`);
});

test('Bitrix REST: reads PROPERTY_85 living per-m2 and ignores the summer field', async () => {
  const props = [
    { ID: 76, NAME: 'სტატუსი', PROPERTY_TYPE: 'L' },
    { ID: 79, NAME: 'სართული', PROPERTY_TYPE: 'N' },
    { ID: 82, NAME: 'ბინის ნომერი', PROPERTY_TYPE: 'S' },
    { ID: 85, NAME: 'ფასი მ²', PROPERTY_TYPE: 'N' },
    { ID: 87, NAME: 'საზაფხულო ფასი მ²', PROPERTY_TYPE: 'N' },
    { ID: 98, NAME: 'ბლოკი', PROPERTY_TYPE: 'L', VALUES: { 501: { ID: 501, VALUE: 'HISNI3' } } },
  ];
  const pages = [
    { result: [{ ID: 1, PRICE: '130620.00', PROPERTY_76: { value: '301' }, PROPERTY_79: { value: '6' }, PROPERTY_82: { value: '2' }, PROPERTY_85: { value: '2200|' }, PROPERTY_87: { value: '1100|' }, PROPERTY_98: { value: '501' } }] },
  ];
  const fetchImpl = async (url, init) => {
    const method = url.split('/').pop().replace('.json', '');
    const body = JSON.parse(init.body);
    let result;
    if (method === 'crm.product.property.list') result = { result: props };
    else if (method === 'crm.product.property.get') result = { result: { VALUES: { 301: { VALUE: 'თავისუფალი' } } } };
    else if (method === 'crm.product.list') {
      assert.equal(body.filter.SECTION_ID, 68);
      assert.ok(body.select.includes('PROPERTY_85'));
      assert.equal(body.select.includes('PROPERTY_87'), false);
      result = pages[0];
    }
    return { ok: true, json: async () => result };
  };
  const rows = await fetchBitrixRows('https://crm.biograpi.ge/rest/1/secret/', { fetchImpl });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].perM2, 2200);
  assert.equal(rows[0].status, 'თავისუფალი');
});

test('Bitrix REST: rejects a webhook outside crm.biograpi.ge', async () => {
  await assert.rejects(fetchBitrixRows('https://example.com/rest/1/x/'), /crm\.biograpi\.ge/);
});

test('half-dollar rounding is not a price change', () => {
  const source = fixture();
  const rows = rowsOf(source);
  const av = take(rows, LABEL.available);
  av.price = av.price + 0.5;
  const { changes, errors } = applyInventory(source, rows);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 0);
});
