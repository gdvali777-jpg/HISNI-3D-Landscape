/**
 * A scheduled refresh should still happen around 10:00 and 22:00 Asia/Tbilisi
 * when GitHub delivers the cron late or not at all. Backup crons call this.
 * They do nothing when a successful refresh already started since that slot.
 *
 *   node scripts/refresh-slot.mjs --event schedule --run-id 1 --runs '[]'
 */
import { fileURLToPath } from 'node:url';

const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000;

function tbilisiParts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** A clock time in Asia/Tbilisi, which is UTC+4 all year. */
function atTbilisi(year, month, day, hour, minute) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - TBILISI_OFFSET_MS);
}

function previousTbilisiDay(parts) {
  const noon = atTbilisi(parts.year, parts.month, parts.day, 12, 0);
  return tbilisiParts(new Date(noon.getTime() - 24 * 60 * 60 * 1000));
}

/**
 * The morning slot is 10:00 and the evening slot is 22:00.
 * An early GitHub delivery (for example 09:51) still belongs to that slot.
 * Returns null between the slots, where a schedule should not be firing.
 */
export function slotFor(now) {
  const p = tbilisiParts(now);
  const hour = p.hour + p.minute / 60;
  if (hour >= 9.5 && hour < 16) {
    return { name: '10:00', since: atTbilisi(p.year, p.month, p.day, 9, 30) };
  }
  if (hour >= 21.5 || hour < 4) {
    const day = hour < 4 ? previousTbilisiDay(p) : p;
    return { name: '22:00', since: atTbilisi(day.year, day.month, day.day, 21, 30) };
  }
  return null;
}

/** Whether this run should read Bitrix. A schedule no-ops after a success for its slot. */
export function shouldRefresh({ event, now = new Date(), runId, runs = [] }) {
  if (event !== 'schedule') return { run: true, reason: 'Manual refresh. Reading Bitrix.' };
  const slot = slotFor(now);
  if (!slot) return { run: true, reason: 'Scheduled outside a slot window. Reading Bitrix.' };
  const since = slot.since.getTime();
  const prior = runs.filter((r) => {
    if (String(r.databaseId) === String(runId)) return false;
    if (r.conclusion !== 'success') return false;
    const created = Date.parse(r.createdAt);
    return Number.isFinite(created) && created >= since;
  });
  if (prior.length) {
    return {
      run: false,
      reason: `Skipped. A successful refresh already ran for the ${slot.name} Tbilisi slot (run ${prior[0].databaseId}).`,
    };
  }
  return { run: true, reason: `No successful refresh yet for the ${slot.name} Tbilisi slot. Reading Bitrix.` };
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let runs = [];
  try {
    runs = JSON.parse(arg('--runs') || '[]');
  } catch {
    console.error('Refresh slot: the run list is not JSON');
    process.exit(1);
  }
  const now = arg('--now') ? new Date(arg('--now')) : new Date();
  if (Number.isNaN(now.getTime())) {
    console.error('Refresh slot: --now is not a time');
    process.exit(1);
  }
  const decision = shouldRefresh({
    event: arg('--event'),
    now,
    runId: arg('--run-id'),
    runs,
  });
  process.stdout.write(`${JSON.stringify(decision)}\n`);
}
