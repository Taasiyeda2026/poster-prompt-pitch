import { professionalPdfLabel } from './direct-poster-pdf.js';
import { matchesPosterStatus, posterStatus } from './poster-management-state.js';

const text = value => String(value ?? '');
const fields = {
  program: row => row.programName,
  school: row => row.school,
  authority: row => row.authority,
  instructors: row => row.instructors,
  grade: row => row.grade,
  classGroup: row => row.classGroup,
};

const fieldValues = (row, key) => key === 'instructors' ? text(row.instructors).split(' · ') : [text(fields[key](row))];

export function mountManagementOverview(root, { label, onOpen, onRefresh, allowProfessionalPrint, onPrint }) {
  const selected = {};
  function element(tag, value, parent) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    parent?.append(node);
    return node;
  }
  return function render(scopes, registry, getName) {
    root.replaceChildren();
    const rows = scopes.flatMap(scope => scope.activities.map(activity => ({
      ...activity, program: scope.program, programName: getName(scope.program, registry), admin: scope.admin === true,
      posters: activity.posters ?? [],
    })));
    const active = rows.flatMap(row => row.posters.filter(poster => !poster.deleted));
    element('h2', label('תמונת מצב', 'نظرة عامة'), root);
    element('p', [
      scopes.length + ' ' + label('תוכניות', 'برامج'),
      rows.length + ' ' + label('פעילויות', 'أنشطة'),
      active.length + ' ' + label('קבוצות / פוסטרים', 'مجموعات / ملصقات'),
      active.filter(poster => poster.submittedAt).length + ' ' + label('הוגשו', 'تم التسليم'),
      rows.filter(row => !row.posters.some(poster => !poster.deleted)).length + ' ' + label('פעילויות ללא פוסטר', 'أنشطة بلا ملصق'),
    ].join(' · '), root).className = 'overview-totals';
    const controls = element('div', '', root);
    controls.className = 'overview-filters';
    const list = element('div', '', root);
    function input(key, title, options) {
      const holder = element('label', title, controls);
      const node = element(options ? 'select' : 'input', '', holder);
      node.dataset.overviewFilter = key;
      if (options) for (const [value, caption] of options) element('option', caption, node).value = value;
      else node.type = 'search';
      node.value = selected[key] ?? '';
      if (options && !node.value) delete selected[key];
      node.addEventListener(options ? 'change' : 'input', () => {
        selected[key] = node.value;
        paint();
      });
    }
    input('query', label('חיפוש', 'بحث'));
    for (const [key, title] of Object.entries({
      program: label('תוכנית', 'البرنامج'), school: label('בית ספר', 'المدرسة'),
      authority: label('רשות', 'السلطة'), instructors: label('מדריך', 'المرشد'),
      grade: label('שכבה', 'المرحلة'), classGroup: label('כיתה', 'الصف'),
    })) {
      const values = [...new Set(rows.flatMap(row => fieldValues(row, key)).filter(Boolean))].sort((a,b) => a.localeCompare(b));
      if (values.length) input(key, title, [['', label('הכול', 'الكل')], ...values.map(value => [value, value])]);
    }
    const states = {
      draft: label('טיוטה', 'مسودة'), submitted: label('הוגש', 'تم التسليم'),
      archive: label('בארכיון', 'في الأرشيف'), deleted: label('נמחק', 'محذوف'),
      empty: label('ללא פוסטר', 'بلا ملصق'), missing: label('שיוך חסר', 'ربط ناقص'),
    };
    input('status', label('סטטוס', 'الحالة'), [['', label('הכול', 'الكل')], ...Object.entries(states)
      .filter(([state]) => state !== 'deleted' || scopes.some(scope => scope.admin === true))]);
    const refresh = element('button', label('רענון', 'تحديث'), controls);
    refresh.type = 'button';
    refresh.addEventListener('click', async () => {
      refresh.disabled = true;
      try { await onRefresh(); } finally { refresh.disabled = false; }
    });

    const expanded = new Set();
    function paint() {
      list.replaceChildren();
      const query = text(selected.query).trim().toLocaleLowerCase();
      const contains = values => values.some(value => text(value).toLocaleLowerCase().includes(query));
      const status = selected.status ?? '';
      for (const row of rows) {
        if (Object.keys(fields).some(key => selected[key] && !fieldValues(row, key).includes(selected[key]))) continue;
        const live = row.posters.filter(poster => !poster.deleted);
        const missing = [!row.grade && label('שכבה', 'المرحلة'), !row.classGroup && label('כיתה', 'الصف'),
          !row.schoolId && label('בית ספר', 'المدرسة'),
          row.hasInstructor === false && label('מדריך', 'المرشد')].filter(Boolean);
        if (status === 'empty' && live.length || status === 'missing' && !missing.length) continue;
        const activityMatches = contains([row.id, row.programName, row.school, row.authority, row.instructors, row.grade, row.classGroup]);
        const posters = row.posters.filter(poster =>
          matchesPosterStatus(poster, ['empty','missing'].includes(status) ? '' : status, row.admin) &&
          (activityMatches || contains([poster.title, poster.participants, poster.code])));
        if ((status && !['empty','missing'].includes(status) || !activityMatches) && !posters.length) continue;
        const group = element('details', '', list);
        group.className = 'overview-activity';
        const key = row.program + ':' + row.id;
        group.open = Boolean(query || status || expanded.has(key));
        const summary = element('summary', '', group);
        element('strong', row.school || row.id, summary);
        element('span', [row.programName, row.classGroup, row.instructors, live.length + ' ' + label('פוסטרים', 'ملصقات'),
          live.filter(poster => poster.submittedAt).length + ' ' + label('הוגשו', 'تم التسليم')].filter(Boolean).join(' · '), summary);
        if (missing.length) element('small', label('חסר', 'ناقص') + ' — ' + missing.join(', '), summary);
        let populated = false;
        function populate() {
          if (populated) return;
          populated = true;
          const manage = element('button', label('לניהול התוכנית', 'إدارة البرنامج'), group);
          manage.type = 'button';
          manage.addEventListener('click', () => onOpen(row.program));
          for (const poster of posters) {
            const item = element('div', '', group);
            item.className = 'overview-poster';
            element('span', (poster.title || label('פוסטר ללא שם', 'ملصق بلا عنوان')) + ' · ' + states[posterStatus(poster)], item);
            if (poster.deleted) continue;
            for (const [mode, title] of [['view', label('צפייה','عرض')], ['edit', label('עריכה','تحرير')], ['pdf','PDF']]) {
              if (mode === 'edit' && poster.archived) continue;
              const action = element('button', title, item);
              action.type = 'button';
              action.addEventListener('click', () => onOpen(row.program, {posterId: poster.id, mode}));
            }
            if (allowProfessionalPrint()) {
              const press = element('button', professionalPdfLabel(label), item);
              press.type = 'button';
              press.addEventListener('click', () => onPrint(press, {program: row.program, posterId: poster.id}));
            }
          }
        }
        if (group.open) populate();
        group.addEventListener('toggle', () => {
          if (group.open) { expanded.add(key); populate(); }
          else expanded.delete(key);
        });
      }
      if (!list.childElementCount) element('p', label('לא נמצאו פעילויות מתאימות.', 'لم يتم العثور على أنشطة مطابقة.'), list);
    }
    paint();
  };
}
