/** Compare successful fetches, never the countdown redraws between them. */
import { fmtPercent } from './format.mjs';
import { deriveStatus, isNum, toMs, windowShort } from './model.mjs';

function reset(old, meter, start, end) {
  if (!old || old.window !== meter.window || !isNum(old.usedPercent) || !isNum(meter.usedPercent)) return false;
  if (old.usedPercent > 0 && meter.usedPercent === 0) return true;
  // The next poll may already include some usage in the new window.
  const due = toMs(old.resetsAt);
  return start < due && due <= end && end < toMs(meter.resetsAt);
}

// A missing meter (or just one missing figure) can change the highest usage
// or balance. In that case we can't infer a change in the pool's badge.
function comparable(before, after) {
  return before.size === after.length && after.every((meter) => {
    const old = before.get(meter.id);
    return old && old.window === meter.window && isNum(old.usedPercent) === isNum(meter.usedPercent)
      && isNum(old.remaining) === isNum(meter.remaining);
  });
}

export function watchChanges(previous, current, { previousAt = 0, now = previousAt, thresholds } = {}) {
  const start = toMs(previousAt) ?? 0;
  const end = toMs(now) ?? start;
  const prior = new Map(previous.map((pool) => [pool.id, pool]));
  const changes = [];
  for (const pool of current) {
    const old = prior.get(pool.id);
    if (!old || old.probe?.skipped || pool.probe?.skipped) continue;
    const from = deriveStatus(old, { now: start, thresholds });
    const to = deriveStatus(pool, { now: end, thresholds });
    if (from === 'UNKNOWN' || to === 'UNKNOWN') continue;

    const label = pool.label;
    const before = new Map((old.meters ?? []).map((meter) => [meter.id, meter]));
    for (const meter of pool.meters ?? []) {
      const tag = windowShort(meter.window);
      if (tag && reset(before.get(meter.id), meter, start, end)) {
        changes.push({ label, text: `${tag} window reset (now ${fmtPercent(meter.usedPercent)} used)` });
      }
    }
    if (from !== to && comparable(before, pool.meters ?? [])) changes.push({ label, text: `${from} → ${to}` });
  }
  return changes;
}
