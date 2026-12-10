/** Compact Admin Sandbox panel inside Poster Management (admin role only). */

import { newToken } from '../../spacetech/poster-cloud.js';
import { openSandboxCourse } from './sandbox-handoff.js';

const DEFAULT_ORDER = [
  'spacetech',
  'premium',
  'portzot-derech',
  'rokhim-olam',
  'biomimicry-elementary',
  'biomimicry-middle',
  'artificial-intelligence',
  'applied-ai',
];

function formatUpdated(iso, language) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-IL' : 'he-IL', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function mountAdminSandboxPanel({
  container,
  icons,
  getLanguage,
  getProgramName,
  getRegistry,
  callSandbox,
  onChildOpened,
  onClose,
}) {
  const L = (he, ar) => getLanguage() === 'ar' ? ar : he;
  let unlockToken = null;
  let configured = true;
  let coursesByProgram = new Map();
  let busy = false;
  let statusMessage = '';
  let statusError = false;

  function ensureStyles() {
    if (document.getElementById('admin-sandbox-panel-style')) return;
    const style = document.createElement('style');
    style.id = 'admin-sandbox-panel-style';
    style.textContent = `
      .sandbox-panel{padding:16px;border:1px solid #d7e3ee;border-radius:16px;background:#f9fbfd;margin-top:12px}
      .sandbox-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
      .sandbox-head h2{margin:0;font-size:1.15rem;color:#102f54}
      .sandbox-sub{margin:0 0 14px;font-size:.9rem;color:#52677b}
      .sandbox-status{margin:0 0 12px;font-size:.9rem;font-weight:600;color:#153a66}
      .sandbox-status.is-error{color:#b42318}
      .sandbox-unlock{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;max-width:460px}
      .sandbox-unlock label{display:flex;flex-direction:column;gap:5px;flex:1 1 220px;font-size:.88rem;font-weight:700;color:#153a66}
      .sandbox-unlock input{min-height:40px;padding:8px 12px;border:1px solid #bdd0e2;border-radius:10px;font:inherit;background:#fff}
      .sandbox-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
      .sandbox-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid #d7e3ee;border-radius:14px;background:#fff;box-shadow:0 3px 10px rgba(16,47,84,.06)}
      .sandbox-card-top{display:flex;align-items:center;gap:10px}
      .sandbox-card-icon{width:34px;height:34px;flex:none;color:#153a66;display:grid;place-items:center}
      .sandbox-card-icon svg{width:30px;height:30px;display:block}
      .sandbox-card-title{font-weight:800;font-size:.95rem;color:#0b1b33;line-height:1.25}
      .sandbox-card-meta{font-size:.8rem;color:#52677b;min-height:1.2em}
      .sandbox-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:.76rem;font-weight:700}
      .sandbox-badge.is-saved{background:#e7f6ec;color:#146c2e}
      .sandbox-badge.is-empty{background:#eef3f8;color:#52677b}
      .sandbox-card-actions{display:flex;gap:8px;margin-top:auto}
      .sandbox-card-actions button{flex:1 1 auto;min-height:36px;padding:6px 10px;border-radius:9px;font:inherit;font-size:.84rem;font-weight:700;cursor:pointer}
      .sandbox-btn-primary{border:1px solid #153a66;background:#153a66;color:#fff}
      .sandbox-btn-primary:hover{background:#102f54}
      .sandbox-btn-reset{border:1px solid #d7e3ee;background:#fff;color:#b42318}
      .sandbox-btn-reset:hover{background:#fef3f2;border-color:#fecdca}
      .sandbox-btn-secondary{border:1px solid #c5d7e8;background:#fff;color:#153a66;min-height:36px;padding:6px 12px;border-radius:9px;font:inherit;font-size:.84rem;font-weight:700;cursor:pointer}
      .sandbox-card-actions button:disabled,.sandbox-unlock button:disabled{opacity:.55;cursor:not-allowed}
    `;
    document.head.append(style);
  }

  function applyCourses(list) {
    coursesByProgram = new Map();
    for (const item of Array.isArray(list) ? list : []) {
      if (item?.program) coursesByProgram.set(item.program, item);
    }
  }

  function errorLabel(code) {
    if (code === 'not_configured') {
      return L(
        'קוד המאסטר טרם הוגדר במסד הנתונים. יש להגדירו ב־Supabase לפני הכניסה.',
        'لم يتم تعيين رمز الماستر في قاعدة البيانات بعد. يرجى إعداده في Supabase أولًا.'
      );
    }
    if (code === 'rate_limit') {
      return L(
        'בוצעו יותר מדי ניסיונות שגויים. נסו שוב בעוד מספר דקות.',
        'محاولات خاطئة كثيرة جدًا. حاولوا مجددًا بعد عدة دقائق.'
      );
    }
    if (code === 'code') {
      return L('קוד המאסטר שגוי.', 'رمز الماستر غير صحيح.');
    }
    if (code === 'popup_blocked') {
      return L('יש לאפשר חלונות קופצים בדפדפן כדי לפתוח את הקורס.', 'يرجى السماح بالنوافذ المنبثقة لفتح البرنامج.');
    }
    if (code === 'unlock_required') {
      return L('תוקף פתיחת סביבת הבדיקה פג. הזינו שוב את קוד המאסטר.', 'انتهت صلاحية فتح بيئة الاختبار. أدخلوا رمز الماستر مجددًا.');
    }
    return L('אירעה שגיאה בתקשורת עם סביבת הבדיקה. נסו שוב.', 'حدث خطأ في الاتصال ببيئة الاختبار. حاولوا مجددًا.');
  }

  function orderedPrograms() {
    const registry = getRegistry?.() || {};
    const keys = Object.keys(registry);
    const list = DEFAULT_ORDER.filter(slug => keys.includes(slug));
    for (const slug of keys) {
      if (!list.includes(slug)) list.push(slug);
    }
    return list;
  }

  async function handleUnlock(code) {
    if (busy) return;
    busy = true;
    statusMessage = '';
    statusError = false;
    render();
    try {
      const result = await callSandbox('unlock', { code });
      unlockToken = result.unlockToken;
      configured = true;
      applyCourses(result.courses);
      statusMessage = L('סביבת הבדיקה פתוחה. כל הנתונים מבודדים מנתוני האמת.', 'بيئة الاختبار مفتوحة. جميع البيانات معزولة عن البيانات الحقيقية.');
      statusError = false;
    } catch (error) {
      statusMessage = errorLabel(error?.message);
      statusError = true;
    } finally {
      busy = false;
      render();
    }
  }

  async function handleEnter(program) {
    if (busy || !unlockToken) return;
    busy = true;
    statusMessage = '';
    statusError = false;
    render();
    try {
      const session = newToken();
      const entered = await callSandbox('enter', { unlockToken, program, session });
      const title = entered?.state?.values?.['poster-project'] || '';
      const child = openSandboxCourse(program, getLanguage(), {
        program,
        posterId: entered.id,
        session,
        title,
        revision: entered.revision ?? 0,
      });
      onChildOpened?.(child);
      if (!coursesByProgram.has(program)) {
        coursesByProgram.set(program, {
          program,
          posterId: entered.id,
          revision: entered.revision ?? 0,
          updatedAt: entered.updatedAt,
          hasSavedWork: false,
        });
      }
      statusMessage = L('קבוצת הבדיקה נפתחה בחלון חדש.', 'فُتحت مجموعة الاختبار في نافذة جديدة.');
      statusError = false;
    } catch (error) {
      if (error?.message === 'unlock_required') unlockToken = null;
      statusMessage = errorLabel(error?.message);
      statusError = true;
    } finally {
      busy = false;
      render();
    }
  }

  async function handleReset(program, name) {
    if (busy || !unlockToken) return;
    const confirmed = window.confirm(
      L(
        `לאפס את קבוצת הבדיקה של "${name}"? פעולה זו תמחק את העבודה השמורה בקורס זה בלבד ולא תשפיע על קורסים אחרים או על נתוני אמת.`,
        `إعادة تعيين مجموعة الاختبار لـ "${name}"؟ سيؤدي هذا إلى مسح العمل المحفوظ في هذا البرنامج فقط دون التأثير على البرامج الأخرى أو البيانات الحقيقية.`
      )
    );
    if (!confirmed) return;
    busy = true;
    statusMessage = '';
    statusError = false;
    render();
    try {
      await callSandbox('reset', { unlockToken, program, confirm: 'true' });
      const existing = coursesByProgram.get(program);
      if (existing) {
        coursesByProgram.set(program, { ...existing, revision: 0, hasSavedWork: false, updatedAt: new Date().toISOString() });
      }
      statusMessage = L(`קבוצת הבדיקה של "${name}" אופסה בהצלחה.`, `تمت إعادة تعيين مجموعة الاختبار لـ "${name}" بنجاح.`);
      statusError = false;
    } catch (error) {
      if (error?.message === 'unlock_required') unlockToken = null;
      statusMessage = errorLabel(error?.message);
      statusError = true;
    } finally {
      busy = false;
      render();
    }
  }

  function render() {
    if (!container) return;
    ensureStyles();
    const wrapper = document.createElement('div');
    wrapper.className = 'sandbox-panel';

    const head = document.createElement('div');
    head.className = 'sandbox-head';
    const title = document.createElement('h2');
    title.textContent = L('סביבת בדיקה', 'بيئة اختبار');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sandbox-btn-secondary';
    closeBtn.textContent = L('סגירה', 'إغلاق');
    closeBtn.addEventListener('click', () => onClose?.());
    head.append(title, closeBtn);
    wrapper.append(head);

    const sub = document.createElement('p');
    sub.className = 'sandbox-sub';
    sub.textContent = L(
      'התנסות מלאה בממשקי התלמידים בכל הקורסים, בבידוד מוחלט מנתוני הפעילות האמיתיים.',
      'تجربة كاملة لواجهات الطلاب في جميع البرامج، بعزل تام عن بيانات النشاط الحقيقية.'
    );
    wrapper.append(sub);

    if (statusMessage) {
      const msg = document.createElement('p');
      msg.className = 'sandbox-status' + (statusError ? ' is-error' : '');
      msg.setAttribute('role', statusError ? 'alert' : 'status');
      msg.textContent = statusMessage;
      wrapper.append(msg);
    }

    if (!unlockToken) {
      const form = document.createElement('form');
      form.className = 'sandbox-unlock';
      const label = document.createElement('label');
      label.textContent = L('קוד מאסטר אישי', 'رمز الماستر الشخصي');
      const input = document.createElement('input');
      input.type = 'password';
      input.name = 'masterCode';
      input.autocomplete = 'off';
      input.required = true;
      input.dir = 'ltr';
      input.placeholder = L('הזינו קוד מאסטר', 'أدخلوا رمز الماستر');
      input.disabled = busy || !configured;
      label.append(input);

      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'sandbox-btn-primary';
      submit.style.minHeight = '40px';
      submit.style.padding = '8px 16px';
      submit.style.borderRadius = '10px';
      submit.textContent = busy ? L('מאמת…', 'جارٍ التحقق…') : L('פתיחת סביבת בדיקה', 'فتح بيئة الاختبار');
      submit.disabled = busy || !configured;

      form.addEventListener('submit', event => {
        event.preventDefault();
        const value = input.value.trim();
        if (!value) return;
        input.value = '';
        void handleUnlock(value);
      });
      form.append(label, submit);
      wrapper.append(form);
    } else {
      const grid = document.createElement('div');
      grid.className = 'sandbox-grid';
      const registry = getRegistry?.() || {};
      const lang = getLanguage();

      for (const program of orderedPrograms()) {
        const name = getProgramName(program, registry);
        const info = coursesByProgram.get(program);
        const hasSaved = Boolean(info?.hasSavedWork);

        const card = document.createElement('article');
        card.className = 'sandbox-card';
        card.dataset.sandboxProgram = program;

        const top = document.createElement('div');
        top.className = 'sandbox-card-top';
        const icon = document.createElement('span');
        icon.className = 'sandbox-card-icon';
        icon.innerHTML = icons[program] || icons.premium || '';
        const titleEl = document.createElement('div');
        titleEl.className = 'sandbox-card-title';
        titleEl.textContent = name;
        top.append(icon, titleEl);

        const meta = document.createElement('div');
        meta.className = 'sandbox-card-meta';
        const badge = document.createElement('span');
        badge.className = 'sandbox-badge ' + (hasSaved ? 'is-saved' : 'is-empty');
        badge.textContent = hasSaved
          ? L('יש עבודה שמורה', 'يوجد عمل محفوظ')
          : L('אין עבודה שמורה', 'لا يوجد عمل محفوظ');
        meta.append(badge);
        if (hasSaved && info?.updatedAt) {
          const ts = formatUpdated(info.updatedAt, lang);
          if (ts) {
            const stamp = document.createElement('span');
            stamp.textContent = ' · ' + ts;
            meta.append(stamp);
          }
        }

        const actions = document.createElement('div');
        actions.className = 'sandbox-card-actions';
        const enterBtn = document.createElement('button');
        enterBtn.type = 'button';
        enterBtn.className = 'sandbox-btn-primary';
        enterBtn.textContent = L('כניסה', 'دخول');
        enterBtn.disabled = busy;
        enterBtn.addEventListener('click', () => void handleEnter(program));

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'sandbox-btn-reset';
        resetBtn.textContent = L('איפוס', 'إعادة تعيين');
        resetBtn.disabled = busy || !hasSaved;
        resetBtn.addEventListener('click', () => void handleReset(program, name));

        actions.append(enterBtn, resetBtn);
        card.append(top, meta, actions);
        grid.append(card);
      }
      wrapper.append(grid);
    }

    container.replaceChildren(wrapper);
  }

  async function refresh() {
    if (!container || container.hidden) return;
    try {
      const result = await callSandbox('status', unlockToken ? { unlockToken } : {});
      configured = result?.configured !== false;
      if (result?.unlocked) {
        applyCourses(result.courses);
      } else {
        unlockToken = null;
        if (!configured) {
          statusMessage = errorLabel('not_configured');
          statusError = true;
        }
      }
    } catch (error) {
      statusMessage = errorLabel(error?.message);
      statusError = true;
    }
    render();
  }

  return {
    async show() {
      container.hidden = false;
      statusMessage = '';
      statusError = false;
      render();
      await refresh();
    },
    hide() {
      if (container) container.hidden = true;
    },
    refresh,
    refreshLabels() {
      if (container && !container.hidden) render();
    },
    reset() {
      unlockToken = null;
      coursesByProgram.clear();
      statusMessage = '';
      statusError = false;
      if (container) {
        container.hidden = true;
        container.replaceChildren();
      }
    },
  };
}
