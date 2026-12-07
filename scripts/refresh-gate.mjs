/**
 * Decides whether a refresh job may record "UI smoke" and then merge and deploy.
 * A success status is allowed only when the smoke run the job dispatched
 * finished successfully on the pull request's exact head SHA.
 *
 *   node scripts/refresh-gate.mjs --conclusion success --head <sha> \
 *     --event workflow_dispatch --url <run-url> --expected <sha>
 */
import { fileURLToPath } from 'node:url';

export function smokeAllowsStatus({ conclusion, headSha, event, url, expectedSha }) {
  if (conclusion !== 'success') return { ok: false, reason: `conclusion ${conclusion || 'missing'}` };
  if (!expectedSha || headSha !== expectedSha) return { ok: false, reason: `head ${headSha || 'missing'} is not ${expectedSha || 'missing'}` };
  if (event !== 'workflow_dispatch') return { ok: false, reason: `event ${event || 'missing'}` };
  if (!url || url === 'null') return { ok: false, reason: 'smoke run has no url' };
  return { ok: true };
}

/** After a pull request is open, record status, merge, and deploy only for an allowed smoke run. */
export async function runChangePath(smoke, actions) {
  const decision = smokeAllowsStatus(smoke);
  if (!decision.ok) return { posted: false, merged: false, deployed: false, reason: decision.reason };
  await actions.postStatus({
    state: 'success',
    context: 'UI smoke',
    targetUrl: smoke.url,
    sha: smoke.expectedSha,
  });
  const merged = await actions.merge();
  if (!merged) return { posted: true, merged: false, deployed: false };
  await actions.deploy();
  return { posted: true, merged: true, deployed: true };
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const decision = smokeAllowsStatus({
    conclusion: arg('--conclusion'),
    headSha: arg('--head'),
    event: arg('--event'),
    url: arg('--url'),
    expectedSha: arg('--expected'),
  });
  if (!decision.ok) {
    console.error(`Refusing to record UI smoke: ${decision.reason}`);
    process.exit(1);
  }
  console.log('allow');
}
