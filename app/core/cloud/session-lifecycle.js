const LAST_ACTIVITY_KEY = 'poster_idle_last_activity_v1';
const IDLE_LIMIT_MS = 90 * 60 * 1000;
const WARNING_AT_MS = 85 * 60 * 1000;
const TICK_MS = 15000;

function readLastActivity(key) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}

function saveLastActivity(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // The in-memory timer still locks the interface when storage is unavailable.
  }
}

function makeDialog(getLanguage) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'poster-session-lock-title');
  dialog.setAttribute('aria-describedby', 'poster-session-lock-message');
  Object.assign(dialog.style, {
    width: 'min(440px, calc(100vw - 32px))',
    border: '1px solid #bcc9d6',
    borderRadius: '14px',
    padding: '22px',
    color: '#172b40',
    font: 'inherit',
    textAlign: 'start',
  });
  const heading = document.createElement('h2');
  heading.id = 'poster-session-lock-title';
  heading.style.marginTop = '0';
  const message = document.createElement('p');
  message.id = 'poster-session-lock-message';
  const countdown = document.createElement('p');
  countdown.setAttribute('role', 'timer');
  countdown.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', gap: '8px' });
  const continueButton = document.createElement('button');
  continueButton.type = 'button';
  const exitButton = document.createElement('button');
  exitButton.type = 'button';
  for (const button of [continueButton, exitButton]) {
    Object.assign(button.style, {
      minHeight: '40px',
      padding: '8px 14px',
      border: '1px solid #126579',
      borderRadius: '8px',
      background: '#126579',
      color: '#fff',
      font: 'inherit',
      fontWeight: '700',
      cursor: 'pointer',
    });
  }
  exitButton.style.background = '#fff';
  exitButton.style.color = '#126579';
  actions.append(continueButton, exitButton);
  dialog.append(heading, message, countdown, actions);
  document.body.append(dialog);
  dialog.addEventListener('cancel', event => event.preventDefault());
  return {
    dialog, heading, message, countdown, continueButton, exitButton,
    labels() {
      const arabic = getLanguage() === 'ar';
      heading.textContent = arabic ? 'ستنتهي الجلسة قريبًا' : 'ההתחברות תינעל בקרוב';
      message.textContent = arabic
        ? 'احفظوا عملكم أو واصلوا العمل لتجديد مدة الجلسة.'
        : 'השינויים נשמרים אוטומטית. לחצו להמשך העבודה ולחידוש זמן ההתחברות.';
      continueButton.textContent = arabic ? 'متابعة العمل' : 'המשך עבודה';
      exitButton.textContent = arabic ? 'تسجيل الخروج' : 'יציאה';
    },
  };
}

function formatRemaining(milliseconds, arabic) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  const rest = String(seconds % 60).padStart(2, '0');
  return arabic
    ? `سيتم القفل خلال ${minutes}:${rest}`
    : `הנעילה בעוד ${minutes}:${rest}`;
}

export function startSessionLifecycle({ getLanguage = () => 'he', beforeLock, onLock, onActivity, resetOnStart = false, deferInitialCheck = false, scope = 'default' } = {}) {
  const storageKey = `${LAST_ACTIVITY_KEY}:${scope}`;
  let lastActivity = readLastActivity(storageKey);
  let locked = false;
  let warningOpen = false;
  let lockInProgress = false;
  const ui = makeDialog(getLanguage);
  const channel = typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(`poster-session-lifecycle-v1:${scope}`) : null;

  function touch() {
    if (locked || lockInProgress) return;
    lastActivity = Date.now();
    saveLastActivity(storageKey, lastActivity);
    channel?.postMessage({ type: 'activity', at: lastActivity });
    if (warningOpen && ui.dialog.open) ui.dialog.close();
    warningOpen = false;
    void onActivity?.();
  }

  async function finish(reason, broadcast = true) {
    if (lockInProgress || locked) return;
    lockInProgress = true;
    if (broadcast) channel?.postMessage({ type: 'lock', reason });
    if (!ui.dialog.open) ui.dialog.showModal();
    ui.labels();
    ui.heading.textContent = getLanguage() === 'ar' ? 'جارٍ قفل الجلسة' : 'נועלים את ההתחברות';
    ui.message.textContent = getLanguage() === 'ar'
      ? 'جارٍ حفظ التغييرات قبل القفل…'
      : 'נשמרים שינויים לפני הנעילה…';
    ui.countdown.textContent = '';
    ui.continueButton.disabled = true;
    ui.exitButton.disabled = true;
    let saved = true;
    try {
      if (reason === 'exit' && beforeLock) {
        // Revoke immediately on explicit logout, but start an encrypted backup
        // of the latest input without delaying the logout request.
        try { void Promise.resolve(beforeLock()).catch(()=>{}); } catch {}
      }
      if (reason !== 'exit' && beforeLock) {
        let saveTimer;
        try {
          const result = await Promise.race([
            Promise.resolve().then(beforeLock),
            new Promise((_, reject) => { saveTimer = setTimeout(() => reject(new Error('save_timeout')), 15000); }),
          ]);
          if (result === false) saved = false;
        } finally {
          clearTimeout(saveTimer);
        }
      }
    } catch {
      saved = false;
    }
    locked = true;
    ui.message.textContent = !saved
      ? (getLanguage() === 'ar'
        ? 'تعذّر مزامنة بعض التغييرات. احتُفظ بالنسخة المحلية إن أمكن.'
        : 'חלק מהשינויים לא הסתנכרנו; נשמר עותק מקומי ככל האפשר.')
      : (getLanguage() === 'ar'
        ? 'انتهت الجلسة. أعيدوا التحقق للمتابعة.'
        : 'ההתחברות הסתיימה. יש להזדהות מחדש כדי להמשיך.');
    try {
      await onLock?.({ reason, saved });
    } catch (error) {
      console.error('Session lock handler failed', error);
    }
  }

  function update() {
    if (locked || lockInProgress) return;
    const elapsed = Date.now() - lastActivity;
    const remaining = IDLE_LIMIT_MS - elapsed;
    if (remaining <= 0) {
      void finish('idle');
      return;
    }
    if (elapsed >= WARNING_AT_MS) {
      if (!warningOpen) {
        warningOpen = true;
        ui.labels();
        ui.dialog.showModal();
      }
      ui.countdown.textContent = formatRemaining(remaining, getLanguage() === 'ar');
    } else if (warningOpen && ui.dialog.open) {
      ui.dialog.close();
      warningOpen = false;
    }
  }

  ui.continueButton.addEventListener('click', touch);
  ui.exitButton.addEventListener('click', () => { void finish('exit'); });
  for (const event of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart']) {
    window.addEventListener(event, touch, { passive: true, capture: true });
  }
  const timer = window.setInterval(update, TICK_MS);
  const receive = event => {
    if (event.data?.type === 'activity' && Number(event.data.at) > lastActivity && !lockInProgress) {
      lastActivity = Number(event.data.at);
      saveLastActivity(storageKey, lastActivity);
      if (warningOpen && ui.dialog.open) ui.dialog.close();
      warningOpen = false;
      update();
    } else if (event.data?.type === 'lock') {
      void finish(event.data.reason === 'exit' ? 'remote-exit' : 'remote-idle', false);
    }
  };
  const storage = event => {
    if (event.key !== storageKey || !event.newValue) return;
    const value = Number(event.newValue);
    if (value > lastActivity && !lockInProgress) {
      lastActivity = value;
      if (warningOpen && ui.dialog.open) ui.dialog.close();
      warningOpen = false;
      update();
    }
  };
  channel?.addEventListener('message', receive);
  window.addEventListener('storage', storage);
  if (resetOnStart) touch();
  if (!deferInitialCheck) update();

  return {
    touch,
    syncDeadline({ expiresAt, serverTime } = {}) {
      const remaining = Date.parse(expiresAt) - Date.parse(serverTime);
      if (!Number.isFinite(remaining) || locked || lockInProgress) return;
      lastActivity = Date.now() - IDLE_LIMIT_MS + Math.min(IDLE_LIMIT_MS, remaining);
      saveLastActivity(storageKey, lastActivity);
      update();
    },
    lock: reason => finish(reason === 'exit' ? 'exit' : 'idle'),
    stop({ clearTimestamp = false } = {}) {
      window.clearInterval(timer);
      channel?.removeEventListener('message', receive);
      channel?.close();
      window.removeEventListener('storage', storage);
      for (const event of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart']) {
        window.removeEventListener(event, touch, { capture: true });
      }
      if (ui.dialog.open) ui.dialog.close();
      ui.dialog.remove();
      if (clearTimestamp) {
        try { localStorage.removeItem(storageKey); } catch {}
      }
    },
  };
}
