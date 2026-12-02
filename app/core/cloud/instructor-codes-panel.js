const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

function copyText(value) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(value);
  }
  const input = document.createElement('textarea');
  input.value = value;
  input.setAttribute('readonly', '');
  input.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  document.body.append(input);
  input.select();
  const ok = document.execCommand?.('copy');
  input.remove();
  return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
}

export function mountInstructorCodesPanel({ container, getLanguage, loadCodes, onClose }) {
  const L = (he, ar) => getLanguage() === 'ar' ? ar : he;
  let records = null;
  let query = '';
  let loading = false;
  let errorText = '';
  let requestId = 0;

  function render() {
    container.replaceChildren();
    container.className = 'codes-panel';

    const header = document.createElement('div');
    header.className = 'codes-panel-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'codes-panel-title-wrap';
    const heading = document.createElement('h2');
    heading.textContent = L('קודי יצירת פוסטרים למדריכים', 'رموز إنشاء الملصقات للمرشدين');
    const note = document.createElement('p');
    note.className = 'codes-panel-note';
    note.textContent = L(
      'קוד המדריך מיועד ליצירת פוסטרים על ידי התלמידים בלבד בכל התוכניות ואינו מקנה הרשאות ניהול.',
      'رمز المرشد مخصص لإنشاء الملصقات من قبل الطلاب فقط في جميع البرامج ولا يمنح صلاحيات إدارة.'
    );
    titleWrap.append(heading, note);

    const actions = document.createElement('div');
    actions.className = 'codes-panel-actions';
    if (Array.isArray(records)) {
      const countBadge = document.createElement('span');
      countBadge.className = 'mgmt-chip mgmt-chip-neutral';
      countBadge.textContent = records.length + ' ' + L('מדריכים', 'مرشدين');
      actions.append(countBadge);
    }
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mgmt-btn mgmt-btn-ghost';
    backBtn.textContent = L('חזרה לניהול הפוסטרים', 'العودة إلى إدارة الملصقات');
    backBtn.addEventListener('click', onClose);
    actions.append(backBtn);

    header.append(titleWrap, actions);
    container.append(header);

    if (loading) {
      const state = document.createElement('p');
      state.className = 'codes-panel-state';
      state.setAttribute('role', 'status');
      state.textContent = L('טוען קודי מדריכים...', 'جارٍ تحميل رموز المرشدين...');
      container.append(state);
      return;
    }

    if (errorText) {
      const state = document.createElement('p');
      state.className = 'codes-panel-state is-error';
      state.setAttribute('role', 'status');
      state.textContent = errorText;
      container.append(state);
      return;
    }

    const searchRow = document.createElement('div');
    searchRow.className = 'codes-panel-search';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'mgmt-search';
    searchInput.dataset.codesSearch = 'true';
    searchInput.value = query;
    searchInput.placeholder = L('חיפוש לפי שם מדריך או קוד...', 'بحث حسب اسم المرشد أو الرمز...');
    searchInput.setAttribute('aria-label', L('חיפוש לפי שם מדריך או קוד', 'بحث حسب اسم المرشد أو الرمز'));
    searchRow.append(searchInput);
    container.append(searchRow);

    const listHost = document.createElement('div');
    listHost.className = 'codes-panel-body';
    container.append(listHost);

    function paintRows() {
      listHost.replaceChildren();
      const needle = query.trim().toLocaleLowerCase();
      const filtered = (records ?? []).filter(item => {
        if (!needle) return true;
        return String(item.name ?? '').toLocaleLowerCase().includes(needle)
          || String(item.code ?? '').toLocaleLowerCase().includes(needle);
      });

      if (!filtered.length) {
        const empty = document.createElement('p');
        empty.className = 'codes-panel-state';
        empty.textContent = needle
          ? L('לא נמצאו מדריכים תואמים לחיפוש.', 'لم يتم العثور على مرشدين مطابقين للبحث.')
          : L('אין מדריכים פעילים בתחום האחריות.', 'لا يوجد مرشدون نشطون ضمن نطاق المسؤولية.');
        listHost.append(empty);
        return;
      }

      const tableWrap = document.createElement('div');
      tableWrap.className = 'codes-table-wrap';
      const table = document.createElement('table');
      table.className = 'codes-table';

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const label of [
        L('שם המדריך', 'اسم المرشد'),
        L('קוד קבוע', 'الرمز الثابت'),
        L('קורסים', 'البرامج'),
        L('פעילויות', 'الأنشطة'),
        L('פעולה', 'إجراء'),
      ]) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = label;
        headRow.append(th);
      }
      thead.append(headRow);
      table.append(thead);

      const tbody = document.createElement('tbody');
      for (const item of filtered) {
        const tr = document.createElement('tr');
        tr.dataset.instructorId = String(item.userId ?? '');

        const tdName = document.createElement('td');
        tdName.className = 'codes-col-name';
        tdName.textContent = item.name || item.userId || '';

        const tdCode = document.createElement('td');
        tdCode.className = 'codes-col-code';
        const codePill = document.createElement('code');
        codePill.className = 'mgmt-code-value';
        codePill.dir = 'ltr';
        codePill.textContent = item.code || '----';
        tdCode.append(codePill);

        const tdCourses = document.createElement('td');
        tdCourses.className = 'codes-col-num';
        tdCourses.dataset.label = L('קורסים', 'البرامج');
        tdCourses.textContent = String(item.courseCount ?? 0);

        const tdActivities = document.createElement('td');
        tdActivities.className = 'codes-col-num';
        tdActivities.dataset.label = L('פעילויות', 'الأنشطة');
        tdActivities.textContent = String(item.activityCount ?? 0);

        const tdAction = document.createElement('td');
        tdAction.className = 'codes-col-action';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'mgmt-copy-btn';
        copyBtn.innerHTML = `${COPY_ICON}<span>${L('העתקת קוד', 'نسخ الرمز')}</span>`;
        copyBtn.setAttribute('aria-label', `${L('העתקת קוד עבור', 'نسخ الرمز لـ')} ${item.name || ''}`);
        copyBtn.addEventListener('click', async () => {
          if (!item.code) return;
          try {
            await copyText(item.code);
            copyBtn.classList.add('is-copied');
            copyBtn.innerHTML = `${CHECK_ICON}<span>${L('הועתק', 'تم النسخ')}</span>`;
            setTimeout(() => {
              copyBtn.classList.remove('is-copied');
              copyBtn.innerHTML = `${COPY_ICON}<span>${L('העתקת קוד', 'نسخ الرمز')}</span>`;
            }, 1800);
          } catch {}
        });
        tdAction.append(copyBtn);

        tr.append(tdName, tdCode, tdCourses, tdActivities, tdAction);
        tbody.append(tr);
      }

      table.append(tbody);
      tableWrap.append(table);
      listHost.append(tableWrap);
    }

    searchInput.addEventListener('input', () => {
      query = searchInput.value;
      paintRows();
    });

    paintRows();
  }

  async function load() {
    const current = ++requestId;
    loading = true;
    errorText = '';
    render();
    try {
      const response = await loadCodes();
      if (current !== requestId) return;
      records = Array.isArray(response?.instructors) ? response.instructors : [];
    } catch {
      if (current !== requestId) return;
      records = null;
      errorText = L('לא ניתן לטעון את רשימת קודי המדריכים כרגע.', 'تعذّر تحميل قائمة رموز المرشدين حاليًا.');
    } finally {
      if (current === requestId) {
        loading = false;
        render();
      }
    }
  }

  return {
    section: container,
    async show() {
      container.hidden = false;
      await load();
    },
    async refresh() {
      if (!container.hidden) await load();
    },
    hide() {
      requestId++;
      container.hidden = true;
      container.replaceChildren();
    },
    reset() {
      requestId++;
      records = null;
      query = '';
      errorText = '';
      loading = false;
      container.hidden = true;
      container.replaceChildren();
    },
    refreshLabels() {
      if (!container.hidden) render();
    },
  };
}
