/** Small helpers that avoid redundant or bursty database requests. */

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Canonical form of what JSON transport would send; null when it cannot be compared. */
export function contentKey(value) {
  if (!isObject(value)) return null;
  try {
    return JSON.stringify(value, (_, item) => isObject(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  } catch {
    return null;
  }
}

export const sameContent = (known, next) => known != null && known === next;

/** Promise.allSettled over items with at most `limit` running at once, in input order. */
export async function allSettledLimited(items, limit, run) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await run(items[index], index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

/**
 * Polls while the page is visible. Hidden tabs run only the local check.
 * Returning to the tab rechecks at once; the paired focus/visibility event is merged.
 */
export function watchAccess({ recheck, checkLocal, interval = 60000, pairWindow = 1000, win = window, doc = document }) {
  let last = null;
  setInterval(() => {
    if (doc.hidden) void checkLocal();
    else void recheck();
  }, interval);

  function resume(source) {
    if (last && last.source !== source && Date.now() - last.at < pairWindow) {
      last = null;
      void checkLocal();
      return;
    }
    const current = last = { source, at: Date.now() };
    void Promise.resolve(recheck()).then(ok => {
      if (ok === false && last === current) last = null;
    });
  }
  win.addEventListener('focus', () => resume('focus'));
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) last = null;
    else resume('visibility');
  });
}
