// Backup crons no-op only after a successful refresh for that Tbilisi slot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldRefresh, slotFor } from '../../scripts/refresh-slot.mjs';

const success = (id, createdAt) => ({ databaseId: id, createdAt, conclusion: 'success' });

test('10:00 and 22:00 are the two slots, including an early or after-midnight delivery', () => {
  assert.equal(slotFor(new Date('2026-12-10T06:05:00Z')).name, '10:00');
  assert.equal(slotFor(new Date('2026-12-10T05:51:00Z')).name, '10:00');
  assert.equal(slotFor(new Date('2026-12-10T18:10:00Z')).name, '22:00');
  assert.equal(slotFor(new Date('2026-12-10T20:30:00Z')).name, '22:00');
  assert.equal(slotFor(new Date('2026-12-10T12:00:00Z')), null);
});

test('a backup run skips when this slot already succeeded, including an early one', () => {
  const morning = shouldRefresh({
    event: 'schedule',
    now: new Date('2026-12-10T07:05:00Z'),
    runId: '2',
    runs: [success(1, '2026-12-10T05:51:00Z')],
  });
  assert.equal(morning.run, false);
  assert.match(morning.reason, /10:00/);
  assert.match(morning.reason, /run 1/);

  const evening = shouldRefresh({
    event: 'schedule',
    now: new Date('2026-12-10T20:30:00Z'),
    runId: '4',
    runs: [success(3, '2026-12-10T18:10:00Z')],
  });
  assert.equal(evening.run, false);
  assert.match(evening.reason, /22:00/);
});

test('a missed or failed slot still runs, and a manual run always reads Bitrix', () => {
  const missed = shouldRefresh({
    event: 'schedule',
    now: new Date('2026-12-10T08:00:00Z'),
    runId: '9',
    runs: [success(1, '2026-12-09T18:10:00Z'), { databaseId: 8, createdAt: '2026-12-10T06:05:00Z', conclusion: 'failure' }],
  });
  assert.equal(missed.run, true);

  const self = shouldRefresh({
    event: 'schedule',
    now: new Date('2026-12-10T06:05:00Z'),
    runId: '5',
    runs: [success(5, '2026-12-10T06:05:00Z')],
  });
  assert.equal(self.run, true);

  const manual = shouldRefresh({
    event: 'workflow_dispatch',
    now: new Date('2026-12-10T07:05:00Z'),
    runId: '6',
    runs: [success(1, '2026-12-10T06:05:00Z')],
  });
  assert.equal(manual.run, true);
});
