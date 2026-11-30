import { startSessionLifecycle } from './session-lifecycle.js';

export function isSessionDenied(error) {
  return ['denied','login','session_expired'].includes(error?.message);
}

// request delegates to an existing poster RPC with its existing credentials.
// Only onActivity sends a touch; initial loads and polling send status only.
export function startBoundSession({ request, scope, getLanguage, beforeLock, onLock }) {
  let stopped = false;
  let touchTimer = null;
  let pendingTouch = false;
  let busy = false;
  let lifecycle;
  let poll;
  async function check(touch = false) {
    if (stopped) return;
    if (busy) {
      pendingTouch ||= touch;
      return;
    }
    busy = true;
    try {
      const result = await request(touch ? 'session_touch' : 'session_status');
      if (!stopped && result?._session) lifecycle.syncDeadline(result._session);
    } catch (error) {
      if (!stopped && isSessionDenied(error)) void lifecycle.lock('idle');
      // Network failures leave the local deadline and encrypted draft intact.
    } finally {
      busy = false;
      if (pendingTouch && !stopped) {
        pendingTouch = false;
        void check(true);
      }
    }
  }
  lifecycle = startSessionLifecycle({
    scope, getLanguage, beforeLock, deferInitialCheck: true,
    onActivity() {
      if (touchTimer !== null || stopped) return;
      touchTimer = setTimeout(() => { touchTimer = null; void check(true); }, 250);
    },
    async onLock(result) {
      stopped = true;
      clearInterval(poll);
      clearTimeout(touchTimer);
      await onLock?.(result);
    },
  });
  if (!stopped) poll = setInterval(() => { void check(false); }, 60000);
  void check(false);
  return {
    touch: () => lifecycle.touch(),
    lock: reason => lifecycle.lock(reason),
    stop(options) {
      stopped = true;
      clearInterval(poll);
      clearTimeout(touchTimer);
      lifecycle.stop(options);
    },
  };
}
