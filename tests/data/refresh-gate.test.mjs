// The refresh job may record UI smoke, merge, and deploy only after the smoke
// run it dispatched passes on the pull request head. Nothing here publishes data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { runChangePath } from '../../scripts/refresh-gate.mjs';

const passed = {
  openedPr: 'https://example.test/pull/1',
  conclusion: 'success',
  headSha: 'abc123',
  event: 'workflow_dispatch',
  url: 'https://example.test/actions/runs/9',
  expectedSha: 'abc123',
};

function actions(calls) {
  return {
    postStatus: async (status) => { calls.push(['status', status]); },
    merge: async () => { calls.push(['merge']); return true; },
    deploy: async () => { calls.push(['deploy']); },
  };
}

test('change path records UI smoke, merges, and deploys when the dispatched run passed on that SHA', async () => {
  const calls = [];
  const result = await runChangePath(passed, actions(calls));
  assert.equal(result.deployed, true);
  assert.deepEqual(calls, [
    ['status', { state: 'success', context: 'UI smoke', targetUrl: passed.url, sha: 'abc123' }],
    ['merge'],
    ['deploy'],
  ]);
});

test('a failed merge does not deploy', async () => {
  const calls = [];
  const result = await runChangePath(passed, {
    postStatus: async (status) => { calls.push(['status', status]); },
    merge: async () => { calls.push(['merge']); return false; },
    deploy: async () => { calls.push(['deploy']); },
  });
  assert.equal(result.deployed, false);
  assert.deepEqual(calls.map((c) => c[0]), ['status', 'merge']);
});

test('no success status, merge, or deploy unless that exact dispatched run passed', async () => {
  const bad = [
    { ...passed, conclusion: 'failure' },
    { ...passed, conclusion: 'action_required', event: 'pull_request' },
    { ...passed, event: 'pull_request' },
    { ...passed, headSha: 'other' },
    { ...passed, url: '' },
    { ...passed, expectedSha: '' },
  ];
  for (const smoke of bad) {
    const calls = [];
    const result = await runChangePath(smoke, actions(calls));
    assert.equal(result.posted, false, JSON.stringify(smoke));
    assert.equal(result.deployed, false);
    assert.deepEqual(calls, []);
  }
});

test('the workflow command refuses every run except a passing workflow_dispatch on the expected SHA', () => {
  const run = (args) => spawnSync(process.execPath, ['scripts/refresh-gate.mjs', ...args], { encoding: 'utf8' });
  const ok = run(['--conclusion', 'success', '--head', 'abc123', '--event', 'workflow_dispatch', '--url', passed.url, '--expected', 'abc123']);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /allow/);
  const refused = run(['--conclusion', 'action_required', '--head', 'abc123', '--event', 'pull_request', '--url', passed.url, '--expected', 'abc123']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Refusing to record UI smoke/);
});
