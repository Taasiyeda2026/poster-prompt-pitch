import { renderPortzotCard } from './portzot-card-view.js';
import { mountPosterDetails } from './management-details.js';
import { appBasePath } from '../base-path.js';
import { professionalPdfLabel } from './direct-poster-pdf.js';
import {
  classProfessionalPdfHint,
  classProfessionalPdfLabel,
  confirmClassProfessionalPrint,
  submittedClassPosters,
} from './class-professional-pdf.js';
import { matchesPosterStatus, posterActions, posterStatus } from './poster-management-state.js';

const text = value => String(value ?? '');

const CHEVRON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const MANAGER_FILTER_FIELDS = {
  authority: activity => text(activity.authority),
  school: activity => text(activity.school),
  instructors: activity => text(activity.instructors),
};

function fieldValues(activity, key) {
  if (key === 'instructors') return text(activity.instructors).split(' · ').map(item => item.trim()).filter(Boolean);
  const value = MANAGER_FILTER_FIELDS[key]?.(activity)?.trim() ?? '';
  return value ? [value] : [];
}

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

function formatDate(iso, lang) {
  if (!iso) return '';
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'he-IL', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(time));
  } catch {
    return '';
  }
}

export function mountManagementOverview(root, {
  icons,
  label,
  getLanguage,
  onOpen,
  onRefresh,
  allowProfessionalPrint,
  onPrint,
  onClassPrint,
  onPosterAction,
  getBearer,
  onGroupAction,
  onMessage,
}) {
  const selected = { showAllClasses: true };
  const expandedCourses = new Set();
  const expandedGroups = new Set();

  function el(tag, value, parent, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined && value !== null && value !== '') node.textContent = value;
    parent?.append(node);
    return node;
  }

  function makeCopyButton(value, caption, ariaLabel) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mgmt-copy-btn';
    button.innerHTML = `${COPY_ICON}<span>${caption}</span>`;
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    button.addEventListener('click', async event => {
      event.stopPropagation();
      try {
        await copyText(value);
        button.classList.add('is-copied');
        button.innerHTML = `${CHECK_ICON}<span>${label('הועתק', 'تم النسخ')}</span>`;
        clearTimeout(button._resetTimer);
        button._resetTimer = setTimeout(() => {
          button.classList.remove('is-copied');
          button.innerHTML = `${COPY_ICON}<span>${caption}</span>`;
        }, 1800);
      } catch {
        onMessage?.(label('לא ניתן להעתיק ללוח.', 'تعذّر النسخ إلى الحافظة.'));
      }
    });
    return button;
  }

  function actionLabel(actionKey) {
    const map = {
      rotate: label('החלפת קוד', 'تبديل الرمز'),
      archive: label('ארכוב', 'أرشفة'),
      unarchive: label('הוצאה מהארכיון', 'إلغاء الأرشفة'),
      delete: label('מחיקה', 'حذف'),
      restore: label('שחזור', 'استعادة'),
    };
    return map[actionKey] ?? actionKey;
  }

  function render(scopes, registry, getName, options = {}) {
    root.replaceChildren();
    const role = options.role || (scopes.some(scope => scope.code) ? 'instructor' : 'manager');
    const isInstructor = role === 'instructor';
    const isManager = !isInstructor;
    const anyAdmin = scopes.some(scope => scope.admin === true);

    if (!scopes.length) {
      el('p', label('אין קורסים משויכים להצגה.', 'لا توجد برامج مرتبطة للعرض.'), root, 'mgmt-empty');
      return;
    }

    const allActivities = scopes.flatMap(scope => scope.activities.map(activity => ({
      ...activity,
      school: activity.school || activity.schoolName || '',
      classGroup: activity.classGroup || activity.className || '',
      instructors: activity.instructors || activity.instructorName || '',
      program: scope.program,
      programName: getName(scope.program, registry),
      admin: scope.admin === true,
      posters: activity.posters ?? [],
    })));

    const states = {
      draft: label('טיוטה', 'مسودة'),
      submitted: label('הוגש', 'تم التسليم'),
      archive: label('בארכיון', 'في الأرشيف'),
      deleted: label('נמחק', 'محذوف'),
      empty: label('ללא פוסטר', 'بلا ملصق'),
    };

    const toolbar = el('div', '', root, 'mgmt-toolbar');
    const searchWrap = el('div', '', toolbar, 'mgmt-search-wrap');
    const searchInput = el('input', '', searchWrap, 'mgmt-search');
    searchInput.type = 'search';
    searchInput.dataset.overviewFilter = 'query';
    searchInput.placeholder = isInstructor
      ? label('חיפוש בית ספר, כיתה, קבוצה, פוסטר או קוד...', 'بحث عن مدرسة أو صف أو ملصق أو رمز...')
      : label('חיפוש קורס, בית ספר, רשות, מדריך, פוסטר או קוד...', 'بحث عن برنامج أو مدرسة أو سلطة أو مرشد أو ملصق...');
    searchInput.setAttribute('aria-label', label('חיפוש', 'بحث'));
    searchInput.value = selected.query ?? '';
    searchInput.addEventListener('input', () => {
      selected.query = searchInput.value;
      paint();
    });

    const filterNodes = [];
    if (isManager) {
      const filtersWrap = el('div', '', toolbar, 'mgmt-filters');
      const filterDefs = [
        ['authority', label('רשות', 'السلطة')],
        ['school', label('בית ספר', 'المدرسة')],
        ['instructors', label('מדריך', 'المرشد')],
      ];
      for (const [key, title] of filterDefs) {
        const values = [...new Set(allActivities.flatMap(activity => fieldValues(activity, key)))]
          .sort((a, b) => a.localeCompare(b, getLanguage?.() === 'ar' ? 'ar' : 'he'));
        if (!values.length) {
          delete selected[key];
          continue;
        }
        const holder = el('label', '', filtersWrap, 'mgmt-filter');
        el('span', title, holder);
        const select = el('select', '', holder);
        select.dataset.overviewFilter = key;
        select.setAttribute('aria-label', title);
        el('option', label('הכול', 'الكل'), select).value = '';
        for (const value of values) el('option', value, select).value = value;
        select.value = selected[key] ?? '';
        if (!select.value) delete selected[key];
        select.addEventListener('change', () => {
          selected[key] = select.value;
          paint();
        });
        filterNodes.push(select);
      }

      const statusHolder = el('label', '', filtersWrap, 'mgmt-filter');
      el('span', label('סטטוס', 'الحالة'), statusHolder);
      const statusSelect = el('select', '', statusHolder);
      statusSelect.dataset.overviewFilter = 'status';
      statusSelect.setAttribute('aria-label', label('סטטוס', 'الحالة'));
      el('option', label('הכול', 'الكل'), statusSelect).value = '';
      for (const [key, caption] of Object.entries(states)) {
        if (key === 'deleted' && !anyAdmin) continue;
        el('option', caption, statusSelect).value = key;
      }
      statusSelect.value = selected.status ?? '';
      if (!statusSelect.value) delete selected.status;
      statusSelect.addEventListener('change', () => {
        selected.status = statusSelect.value;
        paint();
      });
      filterNodes.push(statusSelect);
    } else {
      for (const key of ['authority', 'school', 'instructors', 'status']) delete selected[key];
    }

    const toolbarActions = el('div', '', toolbar, 'mgmt-toolbar-actions');
    const clearButton = el('button', label('ניקוי', 'مسح'), toolbarActions, 'mgmt-btn mgmt-btn-ghost');
    clearButton.type = 'button';
    clearButton.hidden = true;
    clearButton.addEventListener('click', () => {
      for (const key of Object.keys(selected)) delete selected[key];
      selected.showAllClasses = true;
      searchInput.value = '';
      for (const node of filterNodes) node.value = '';
      paint();
    });

    const showAllButton = el('button', '', toolbarActions, 'mgmt-btn mgmt-btn-outline');
    showAllButton.type = 'button';
    showAllButton.dataset.overviewFilter = 'showAllClasses';
    showAllButton.addEventListener('click', () => {
      selected.showAllClasses = !selected.showAllClasses;
      paint();
    });

    const refreshButton = el('button', label('רענון', 'تحديث'), toolbarActions, 'mgmt-btn mgmt-btn-ghost');
    refreshButton.type = 'button';
    refreshButton.addEventListener('click', async () => {
      refreshButton.disabled = true;
      try { await onRefresh(); } finally { refreshButton.disabled = false; }
    });

    const coursesList = el('div', '', root, 'mgmt-courses-list');

    function matchesActivity(scope, activity, programName, query, statusFilter) {
      if (isManager) {
        for (const key of Object.keys(MANAGER_FILTER_FIELDS)) {
          if (selected[key] && !fieldValues(activity, key).includes(selected[key])) return null;
        }
      }
      const posters = activity.posters ?? [];
      const livePosters = posters.filter(poster => !poster.deleted && !poster.archived);
      if (!selected.showAllClasses && !livePosters.length && !['empty', 'archive', 'deleted'].includes(statusFilter)) return null;
      if (statusFilter === 'empty' && livePosters.length > 0) return null;

      const contains = values => !query || values.some(value => text(value).toLocaleLowerCase().includes(query));
      const activityMatches = contains([
        activity.id,
        programName,
        activity.school,
        activity.authority,
        activity.instructors,
        activity.grade,
        activity.classGroup,
      ]);

      const visiblePosters = posters.filter(poster => {
        if (!statusFilter && (poster.archived || poster.deleted)) return false;
        if (!matchesPosterStatus(poster, statusFilter === 'empty' ? '' : statusFilter, scope.admin === true)) {
          return false;
        }
        if (!query) return true;
        return activityMatches || contains([poster.title, poster.participants, poster.code]);
      });

      const hasStrictStatus = Boolean(statusFilter && statusFilter !== 'empty');
      if (hasStrictStatus && !visiblePosters.length) return null;
      if (query && !activityMatches && !visiblePosters.length) return null;

      return { activity, livePosters, visiblePosters };
    }

    function renderGroupBody(container, scope, activity, visiblePosters, groupKey) {
      const tools = el('div', '', container, 'mgmt-group-tools');

      if (scope.code && activity.canCreateGroup !== false && onGroupAction) {
        const count = el('select', '', tools, 'mgmt-btn');
        count.hidden = !scope.researchGroups;
        count.setAttribute('aria-label', label('מספר קבוצות לפתיחה', 'عدد المجموعات'));
        for (let n=1; n<=(scope.researchGroups ? 20 : 1); n++) count.add(new Option(String(n), String(n)));
        let pendingBatch;
        const createBtn = el('button', '+ ' + label('פתיחת קבוצות', 'فتح مجموعات'), tools, 'mgmt-btn mgmt-btn-primary');
        createBtn.type = 'button';
        createBtn.addEventListener('click', async () => {
          if (!pendingBatch || pendingBatch.count !== Number(count.value)) {
            if (scope.researchGroups && !window.confirm(label(
              'לפתוח ' + count.value + ' קבוצות?', 'فتح ' + count.value + ' مجموعات؟'))) return;
            pendingBatch = { count: Number(count.value), requestId: crypto.randomUUID() };
          }
          count.disabled = createBtn.disabled = true;
          try {
            if (scope.researchGroups) {
              await onGroupAction(scope.program, 'create', { activityId: activity.id, ...pendingBatch });
            } else {
              await onGroupAction(scope.program, 'staff_create', { activityId: activity.id });
            }
            pendingBatch = null;
            expandedCourses.add(scope.program);
            expandedGroups.add(groupKey);
            await onRefresh();
          } catch {
            onMessage?.(label('לא ניתן ליצור קבוצה חדשה כרגע.', 'تعذّر إنشاء مجموعة جديدة حاليًا.'));
          } finally {
            count.disabled = createBtn.disabled = false;
          }
        });
      }

      tools.append(makeCopyButton(
        activity.id,
        label('מזהה פעילות', 'معرّف النشاط'),
        `${label('העתקת מזהה פעילות', 'نسخ معرّف النشاط')} ${activity.id}`
      ));

      const openCourseBtn = el('button', label('פתיחה בעורך הניהול', 'إدارة البرنامج'), tools, 'mgmt-btn mgmt-btn-subtle');
      openCourseBtn.type = 'button';
      openCourseBtn.addEventListener('click', () => onOpen(scope.program));

      const submitted = submittedClassPosters(activity.posters);
      if (allowProfessionalPrint?.() && onClassPrint) {
        const classPrint = el('div', '', container, 'mgmt-class-print');
        const classBtn = el('button', classProfessionalPdfLabel(submitted.length, label), classPrint, 'mgmt-btn mgmt-btn-outline');
        classBtn.type = 'button';
        classBtn.disabled = submitted.length === 0;
        classBtn.setAttribute('aria-disabled', String(submitted.length === 0));
        classBtn.addEventListener('click', async () => {
          if (classBtn.disabled || classBtn.dataset.busy === 'true' || !submitted.length) return;
          const school = activity.school || activity.schoolName || '';
          const classGroup = activity.classGroup || activity.className || activity.grade || '';
          const programName = getName?.(scope.program, registry) || scope.program;
          const confirmed = await confirmClassProfessionalPrint({
            school,
            classGroup,
            programName,
            count: submitted.length,
            label,
            root: document.body,
          });
          if (!confirmed) return;
          classBtn.dataset.busy = 'true';
          classBtn.disabled = true;
          try {
            await onClassPrint(classBtn, {
              program: scope.program,
              programName,
              activityId: activity.id,
              school,
              classGroup,
              posterIds: submitted.map(poster => poster.id),
            });
          } finally {
            classBtn.dataset.busy = 'false';
            classBtn.disabled = submitted.length === 0;
          }
        });
        el('p', classProfessionalPdfHint(label), classPrint, 'mgmt-class-print-hint');
      }

      if (!visiblePosters.length) {
        el('p', label('אין פוסטרים בקבוצה זו עדיין.', 'لا توجد ملصقات في هذه المجموعة بعد.'), container, 'mgmt-empty-group');
        return;
      }

      const posterList = el('div', '', container, 'mgmt-poster-list');
      const groups = scope.researchGroups && onGroupAction
        ? onGroupAction(scope.program, 'list', { activityId: activity.id }).catch(() => null)
        : Promise.resolve(null);
      for (const poster of visiblePosters) {
        const card = el('div', '', posterList, 'mgmt-poster-card');
        const statusKey = posterStatus(poster);
        card.dataset.posterStatus = statusKey;
        card.dataset.posterId = poster.id;

        const top = el('div', '', card, 'mgmt-poster-top');
        const titleGroup = el('div', '', top, 'mgmt-poster-title-group');
        el('strong', poster.title || label('פוסטר ללא שם', 'ملصق بلا عنوان'), titleGroup, 'mgmt-poster-title');

        const badge = el('span', states[statusKey] ?? statusKey, titleGroup, `mgmt-status-badge is-${statusKey}`);
        badge.dataset.status = statusKey;

        if (!poster.deleted && poster.code) {
          const codeBox = el('div', '', top, 'mgmt-poster-code');
          const codeEl = el('code', poster.code, codeBox, 'mgmt-code-value is-poster');
          codeEl.dir = 'ltr';
          codeBox.append(makeCopyButton(
            poster.code,
            label('העתק', 'نسخ'),
            `${label('העתקת קוד הקבוצה', 'نسخ رمز المجموعة')} ${poster.code}`
          ));
        }

        const metaParts = [];
        const participantsText = Array.isArray(poster.participants)
          ? poster.participants.filter(Boolean).join(', ')
          : String(poster.participants || '').trim();
        if (participantsText) metaParts.push(participantsText);
        const updated = formatDate(poster.updatedAt, getLanguage?.());
        if (updated) metaParts.push(label('עודכן', 'آخر تحديث') + ' ' + updated);
        if (metaParts.length) {
          el('p', metaParts.join(' · '), card, 'mgmt-poster-meta');
        }

        const actionsBar = el('div', '', card, 'mgmt-poster-actions');
        let shareOutput = null;
        void groups.then(data => {
          if (!data || !card.isConnected || poster.archived || poster.deleted) return;
          const group = data.groups[poster.id];
          if (group) {
            const heading = label('קבוצה ', 'المجموعة ') + group.number + (group.name ? ' · ' + group.name : '');
            const title = titleGroup.querySelector('.mgmt-poster-title');
            title.textContent = poster.title ? heading + ' · ' + poster.title : heading;
            actionsBar.querySelector('[data-poster-action="rotate"]')?.remove();
            const states = {
              draft: label('טיוטת רעיון', 'مسودة فكرة'), submitted: label('ממתין לאישור', 'بانتظار الموافقة'),
              approved: label('מאושר', 'تمت الموافقة'), needs_fix: label('נדרש תיקון', 'يلزم التعديل'),
              rejected: label('לא אושר', 'لم تتم الموافقة'),
            };
            const cardStates = {
              not_started: label('האפיון טרם התחיל','لم يبدأ التوصيف'),
              in_progress: label('אפיון בתהליך','جارٍ التوصيف'),
              completed: label('האפיון הושלם','اكتمل التوصيف'),
            };
            const progress = scope.program==='portzot-derech' ? cardStates[group.cardStatus]
              : group.hasProposal ? label('אפיון בתהליך', 'جارٍ التوصيف')
              : group.members.length ? label('הקבוצה הוגדרה', 'تم تعريف المجموعة') : label('ממתין לכניסת הקבוצה', 'بانتظار دخول المجموعة');
            if (scope.program==='portzot-derech') {
              const cardDetails = el('details','',card,'mgmt-poster-meta');
              el('summary',label('כרטיס האפיון המלא','بطاقة التوصيف الكاملة'),cardDetails);
              const body = el('div','',cardDetails);
              cardDetails.addEventListener('toggle',async () => {
                if (!cardDetails.open || body.dataset.loaded) return;
                body.dataset.loaded = 'true';
                body.textContent = label('טוען…','جارٍ التحميل…');
                try {
                  const detail = await onGroupAction(scope.program,'portzot_card_load',{id:poster.id});
                  renderPortzotCard(body,detail,label);
                } catch {
                  delete body.dataset.loaded;
                  body.textContent=label('טעינת האפיון נכשלה.','تعذّر تحميل التوصيف.');
                }
              });
            }
            const text = [group.members.join(', '), progress, states[group.status]].filter(Boolean).join(' · ');
            card.append(el('p', text, null, 'mgmt-poster-meta'));
            return;
          }
          if (!scope.code || activity.canCreateGroup === false) return;
          const link = el('button', label('חיבור למרחב החקר', 'ربط بمساحة البحث'), actionsBar, 'mgmt-btn mgmt-btn-subtle');
          link.type = 'button';
          link.addEventListener('click', async () => {
            let ideaId;
            if (data.manual.length) {
              // Explicit choice from the assigned activity; a group number alone is never used for matching.
              const selector = el('select', '', actionsBar, 'mgmt-btn');
              selector.setAttribute('aria-label', label('שיוך לטיוטת רעיון קיימת', 'الربط بمسودة فكرة موجودة'));
              selector.add(new Option(label('בחרו טיוטה קיימת', 'اختاروا مسودة موجودة'), ''));
              for (const item of data.manual) selector.add(new Option(
                label('קבוצה ', 'المجموعة ') + item.number + (item.name ? ' · ' + item.name : ''), item.id));
              link.hidden = true;
              selector.addEventListener('change', async () => {
                if (!selector.value || !window.confirm(label('לחבר את הפוסטר לטיוטה שנבחרה?', 'ربط الملصق بالمسودة المختارة؟'))) return;
                selector.disabled = true;
                try {
                  await onGroupAction(scope.program, 'adopt', { activityId: activity.id, id: poster.id, ideaId: selector.value });
                  await onRefresh();
                } catch {
                  selector.disabled = false;
                  onMessage?.(label('לא ניתן לחבר את הקבוצה.', 'تعذّر ربط المجموعة.'));
                }
              });
              return;
            }
            if (!window.confirm(label('לחבר את הפוסטר הקיים למרחב החקר?', 'ربط الملصق الموجود بمساحة البحث؟'))) return;
            link.disabled = true;
            try {
              await onGroupAction(scope.program, 'adopt', { activityId: activity.id, id: poster.id, ideaId });
              await onRefresh();
            } catch {
              link.disabled = false;
              onMessage?.(label('לא ניתן לחבר את הקבוצה.', 'تعذّر ربط المجموعة.'));
            }
          });
        });

        if (!poster.deleted) {
          mountPosterDetails(card, scope.program, poster, activity, () => onPosterAction(scope.program, 'load', { id:poster.id }), getBearer, getLanguage() === 'ar');
          const viewBtn = el('button', label('צפייה', 'عرض'), actionsBar, 'mgmt-btn mgmt-btn-outline');
          viewBtn.type = 'button';
          viewBtn.addEventListener('click', () => onOpen(scope.program, { posterId: poster.id, mode: 'view' }));

          if (!poster.archived) {
            const editBtn = el('button', label('עריכה', 'تحرير'), actionsBar, 'mgmt-btn mgmt-btn-primary');
            editBtn.type = 'button';
            editBtn.addEventListener('click', () => onOpen(scope.program, { posterId: poster.id, mode: 'edit' }));
          }

          const pdfBtn = el('button', 'PDF', actionsBar, 'mgmt-btn mgmt-btn-outline');
          pdfBtn.type = 'button';
          pdfBtn.addEventListener('click', () => onOpen(scope.program, { posterId: poster.id, mode: 'pdf' }));

          if (allowProfessionalPrint()) {
            const pressBtn = el('button', professionalPdfLabel(label), actionsBar, 'mgmt-btn mgmt-btn-outline');
            pressBtn.type = 'button';
            pressBtn.addEventListener('click', () => onPrint(pressBtn, { program: scope.program, posterId: poster.id }));
          }

          if (!poster.archived && onGroupAction) {
            shareOutput = el('output', '', card, 'mgmt-share-output');
            shareOutput.hidden = true;
            const shareBtn = el('button', label('קישור קבוצה', 'رابط المجموعة'), actionsBar, 'mgmt-btn mgmt-btn-subtle');
            shareBtn.type = 'button';
            shareBtn.addEventListener('click', async () => {
              shareBtn.disabled = true;
              try {
                const { entryKey, pin } = await onGroupAction(scope.program, 'entry_link', { id: poster.id });
                const url = new URL(appBasePath() + scope.program + '/hub/', location.origin);
                url.searchParams.set('mode', 'cloud');
                if (getLanguage?.() === 'ar') url.searchParams.set('lang', 'ar');
                url.hash = new URLSearchParams({ group: poster.id, key: entryKey }).toString();
                shareOutput.replaceChildren();
                shareOutput.hidden = false;
                const link = el('a', label('פתיחת קישור קבוצה', 'فتح رابط المجموعة'), shareOutput);
                link.href = url.href;
                link.target = '_blank';
                link.rel = 'noopener';
                const pinSpan = el('span', ` · PIN ${pin}`, shareOutput);
                pinSpan.dir = 'ltr';
                await copyText(url.href + '\n' + pin).catch(() => {});
                el('span', ' · ' + label('הועתק', 'تم النسخ'), shareOutput, 'mgmt-share-copied');
              } catch {
                onMessage?.(label('לא ניתן להפיק קישור לקבוצה כרגע.', 'تعذّر إنشاء رابط المجموعة حاليًا.'));
              } finally {
                shareBtn.disabled = false;
              }
            });
          }
        }

        if (onPosterAction) {
          for (const [actionKey] of posterActions(poster, scope.admin === true)) {
            const btn = el(
              'button',
              actionLabel(actionKey),
              actionsBar,
              actionKey === 'delete' ? 'mgmt-btn mgmt-btn-danger' : 'mgmt-btn mgmt-btn-subtle'
            );
            btn.type = 'button';
            btn.dataset.posterAction = actionKey;
            btn.addEventListener('click', async () => {
              if (actionKey === 'delete' && !confirm(label('למחוק את הפוסטר?', 'هل تريد حذف الملصق؟'))) return;
              if (actionKey === 'rotate' && !confirm(label('להחליף את קוד הקבוצה? הקוד הקודם יפסיק לעבוד.', 'هل تريد تبديل رمز المجموعة؟ سيتوقف الرمز السابق عن العمل.'))) return;
              btn.disabled = true;
              try {
                await onPosterAction(scope.program, actionKey, { id: poster.id });
                expandedCourses.add(scope.program);
                expandedGroups.add(groupKey);
                await onRefresh();
              } catch {
                onMessage?.(label('הפעולה נכשלה. נסו שוב.', 'فشل تنفيذ الإجراء. حاولوا مجددًا.'));
              } finally {
                btn.disabled = false;
              }
            });
          }
        }
      }
    }

    function paint() {
      coursesList.replaceChildren();
      const query = text(selected.query).trim().toLocaleLowerCase();
      const statusFilter = selected.status ?? '';
      const hasFilters = Boolean(query || statusFilter || selected.authority || selected.school || selected.instructors);
      clearButton.hidden = !hasFilters;
      showAllButton.textContent = selected.showAllClasses
        ? label('הצגת כיתות פעילות בלבד', 'عرض الصفوف النشطة فقط')
        : label('הצגת כל הכיתות', 'عرض جميع الصفوف');
      showAllButton.setAttribute('aria-pressed', String(Boolean(selected.showAllClasses)));

      let renderedCourses = 0;

      for (const scope of scopes) {
        const program = scope.program;
        const programName = getName(program, registry);
        const matchedEntries = [];

        for (const activity of scope.activities) {
          const matched = matchesActivity(scope, activity, programName, query, statusFilter);
          if (matched) matchedEntries.push(matched);
        }

        if (!matchedEntries.length) continue;

        renderedCourses++;
        const totalGroups = matchedEntries.length;
        const livePosters = matchedEntries.flatMap(entry => entry.livePosters);
        const totalPosters = livePosters.length;
        const submittedPosters = livePosters.filter(poster => Boolean(poster.submittedAt)).length;
        const isCourseOpen = expandedCourses.has(program);

        const courseCard = el('article', '', coursesList, 'mgmt-course');
        courseCard.dataset.program = program;
        courseCard.classList.toggle('is-open', isCourseOpen);

        const header = el('div', '', courseCard, 'mgmt-course-header');

        const toggle = el('button', '', header, 'mgmt-course-toggle');
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded', String(isCourseOpen));

        const iconSpan = el('span', '', toggle, 'mgmt-course-icon');
        iconSpan.innerHTML = icons?.[program] || icons?.premium || '';

        const titleCol = el('span', '', toggle, 'mgmt-course-title-col');
        el('span', programName, titleCol, 'mgmt-course-name');

        const statsCol = el('span', '', toggle, 'mgmt-course-stats');
        el('span', `${totalGroups} ${label('קבוצות', 'مجموعات')}`, statsCol, 'mgmt-chip mgmt-chip-neutral');
        el('span', `${totalPosters} ${label('פוסטרים', 'ملصقات')}`, statsCol, 'mgmt-chip mgmt-chip-info');
        el(
          'span',
          `${submittedPosters} ${label('הוגשו', 'تم التسليم')}`,
          statsCol,
          submittedPosters > 0 ? 'mgmt-chip mgmt-chip-success' : 'mgmt-chip mgmt-chip-muted'
        );

        const chevron = el('span', '', toggle, 'mgmt-chevron');
        chevron.innerHTML = CHEVRON_ICON;

        if (scope.code) {
          const codeBar = el('div', '', header, 'mgmt-course-code-bar');
          el('span', label('קוד מדריך:', 'رمز المرشد:'), codeBar, 'mgmt-course-code-label');
          const codeValue = el('code', scope.code, codeBar, 'mgmt-code-value');
          codeValue.dir = 'ltr';
          codeBar.append(makeCopyButton(
            scope.code,
            label('העתק', 'نسخ'),
            `${label('העתקת קוד מדריך', 'نسخ رمز المرشد')} ${scope.code}`
          ));
        }

        const body = el('div', '', courseCard, 'mgmt-course-body');
        body.hidden = !isCourseOpen;

        function populateGroups() {
          body.replaceChildren();
          if (!matchedEntries.length) {
            el('p', label('אין קבוצות פעילות בקורס זה.', 'لا توجد مجموعات نشطة في هذا البرنامج.'), body, 'mgmt-empty-group');
            return;
          }
          const groupsWrap = el('div', '', body, 'mgmt-groups-list');
          for (const entry of matchedEntries) {
            const { activity, livePosters: groupLive, visiblePosters } = entry;
            const groupKey = `${program}:${activity.id}`;
            const isGroupOpen = expandedGroups.has(groupKey);
            const groupSubmitted = groupLive.filter(poster => Boolean(poster.submittedAt)).length;

            const groupCard = el('article', '', groupsWrap, 'mgmt-group');
            groupCard.dataset.activityId = activity.id;
            groupCard.classList.toggle('is-open', isGroupOpen);

            const groupToggle = el('button', '', groupCard, 'mgmt-group-toggle');
            groupToggle.type = 'button';
            groupToggle.setAttribute('aria-expanded', String(isGroupOpen));

            const groupMain = el('span', '', groupToggle, 'mgmt-group-main');
            el('strong', activity.school || activity.schoolName || activity.id, groupMain, 'mgmt-group-school');

            const metaItems = [
              activity.authority,
              [activity.grade, activity.classGroup || activity.className].filter(Boolean).join(' · '),
              isManager ? (activity.instructors || activity.instructorName) : '',
            ].filter(Boolean);
            if (metaItems.length) {
              el('span', metaItems.join(' · '), groupMain, 'mgmt-group-meta');
            }

            const groupStats = el('span', '', groupToggle, 'mgmt-group-stats');
            el('span', `${groupLive.length} ${label('פוסטרים', 'ملصقات')}`, groupStats, 'mgmt-chip mgmt-chip-info');
            el(
              'span',
              `${groupSubmitted} ${label('הוגשו', 'تم التسليم')}`,
              groupStats,
              groupSubmitted > 0 ? 'mgmt-chip mgmt-chip-success' : 'mgmt-chip mgmt-chip-muted'
            );

            const groupChevron = el('span', '', groupToggle, 'mgmt-chevron');
            groupChevron.innerHTML = CHEVRON_ICON;

            const groupBody = el('div', '', groupCard, 'mgmt-group-body');
            groupBody.hidden = !isGroupOpen;
            if (isGroupOpen) {
              renderGroupBody(groupBody, scope, activity, visiblePosters, groupKey);
            }

            groupToggle.addEventListener('click', () => {
              const nextOpen = !expandedGroups.has(groupKey);
              if (nextOpen) {
                expandedGroups.add(groupKey);
                groupBody.hidden = false;
                if (!groupBody.childElementCount) {
                  renderGroupBody(groupBody, scope, activity, visiblePosters, groupKey);
                }
              } else {
                expandedGroups.delete(groupKey);
                groupBody.hidden = true;
              }
              groupCard.classList.toggle('is-open', nextOpen);
              groupToggle.setAttribute('aria-expanded', String(nextOpen));
            });
          }
        }

        if (isCourseOpen) populateGroups();

        toggle.addEventListener('click', () => {
          const nextOpen = !expandedCourses.has(program);
          if (nextOpen) {
            expandedCourses.add(program);
            body.hidden = false;
            populateGroups();
          } else {
            expandedCourses.delete(program);
            body.hidden = true;
          }
          courseCard.classList.toggle('is-open', nextOpen);
          toggle.setAttribute('aria-expanded', String(nextOpen));
        });
      }

      if (!renderedCourses) {
        el('p', label('לא נמצאו קורסים או קבוצות תואמים.', 'لم يتم العثور على برامج أو مجموعات مطابقة.'), coursesList, 'mgmt-empty');
      }
    }

    paint();
  }

  render.reset = () => {
    expandedCourses.clear();
    expandedGroups.clear();
    for (const key of Object.keys(selected)) delete selected[key];
    selected.showAllClasses = true;
    root.replaceChildren();
  };

  return render;
}
