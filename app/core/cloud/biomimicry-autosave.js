import { contentKey, sameContent } from './request-savings.js';

const STATUSES = ['not_started', 'in_progress', 'completed'];

/** Snapshot now: callers keep mutating the state object they received. */
function envelopeKey(envelope) {
  const content = contentKey(envelope?.state);
  if (content == null || !STATUSES.includes(envelope.status)) return null;
  return envelope.status + ':' + content;
}

function acknowledgedKey(api, envelope) {
  if (api.readOnly || !Number.isSafeInteger(envelope?.revision) || envelope.revision < 0) return null;
  return envelopeKey(envelope);
}

/** Keep unacknowledged edits in memory and retain the revision they were based on. */
export function createProjectAutosave(api, initial, onChange, { delay = 700 } = {}) {
  let revision = initial.revision;
  // Null while a write is in flight or its outcome is unknown.
  let acknowledged = acknowledgedKey(api, initial);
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
      const sent = envelopeKey(draft);
      if (sameContent(acknowledged, sent)) {
        pending = null;
        continue;
      }
      acknowledged = null;
      onChange('saving');
      try {
        const base = revision;
        const stored = await api.write({ ...draft, revision });
        const current = revision === base;
        revision = stored.revision;
        if (current && sameContent(acknowledgedKey(api, stored), sent)) acknowledged = sent;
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
      acknowledged = inFlight ? null : acknowledgedKey(api, latest);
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
