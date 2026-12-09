/** Keep unacknowledged edits in memory and retain the revision they were based on. */
export function createProjectAutosave(api, initial, onChange, { delay = 700 } = {}) {
  let revision = initial.revision;
  let pending;
  let inFlight;
  let timer;
  let error;
  let disposed = false;

  function warnBeforeLeaving(event) {
    if (!pending && !inFlight) return;
    event.preventDefault();
    event.returnValue = '';
  }
  window.addEventListener('beforeunload', warnBeforeLeaving);

  async function writeAll() {
    while (pending && !disposed) {
      const draft = pending;
      onChange('saving');
      try {
        const stored = await api.write({ ...draft, revision });
        revision = stored.revision;
        if (pending === draft) pending = null;
      } catch (failure) {
        error = failure.message || 'network';
        if (!disposed) onChange(error === 'conflict' ? 'conflict' : 'error', error);
        return false;
      }
    }
    if (!disposed) onChange('saved');
    return true;
  }

  const flush = () => {
    clearTimeout(timer);
    if (inFlight) return inFlight;
    if (error === 'conflict' || disposed) return Promise.resolve(false);
    return inFlight = writeAll().finally(() => { inFlight = null; });
  };

  return {
    edit(state, status = 'in_progress') {
      if (disposed) return;
      pending = { state: structuredClone(state), status };
      if (error === 'conflict') return;
      onChange('pending');
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flush,
    get dirty() { return Boolean(pending || inFlight); },
    get revision() { return revision; },
    async resolve(latest, { keepEdits = false } = {}) {
      revision = latest.revision;
      error = null;
      if (!keepEdits) pending = null;
      return flush();
    },
    dispose() {
      disposed = true;
      pending = null;
      clearTimeout(timer);
      window.removeEventListener('beforeunload', warnBeforeLeaving);
    },
  };
}
