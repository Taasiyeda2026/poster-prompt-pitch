import { createBiomimicryModuleApi } from '../../core/cloud/biomimicry-project.js';
import { createProjectAutosave } from '../../core/cloud/biomimicry-autosave.js';
import { element } from '../contract.js';

export const validate = async () => ({ ok: true });
export const serialize = state => structuredClone(state ?? {});
export const restore = serialize;
export const renderPrint = () => null;

export const localized = (ctx, he, ar) => ctx.language === 'ar' ? ar : he;
export const selectedIdea = research => research.ideas?.find(idea => idea.id === research.selectedIdea);
export const fromResearch = (value, language) => typeof value === 'string' ? value : value?.[language] ?? '';

export function formatResearch(research, language) {
  return {
    organism: fromResearch(research.organism?.name, language),
    system: research.system === 'other' ? research.systemOther : fromResearch(research.systemLabel, language),
    mechanism: research.mechanism,
    abilities: fromResearch(research.choiceLabels?.abilities, language),
    principle: research.principle,
    idea: selectedIdea(research)?.idea,
    researchQuestion: research.researchQuestion,
  };
}

export function action(label, perform, props = {}) {
  const button = element('button', { type: 'button', className: 'shell-btn', textContent: label, ...props });
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await perform(); } finally { button.disabled = props.disabled ?? false; }
  });
  return button;
}

export function section(title, content = []) {
  return element('section', { className: 'module-section' }, [element('h2', { textContent: title }), ...content]);
}

export function summary(items, missing) {
  const list = element('dl', { className: 'bio-summary' });
  for (const [label, value] of items) {
    const desc = element('dd', { textContent: value || missing, dir: 'auto' });
    if (!value) desc.classList.add('bio-missing');
    list.append(element('dt', { textContent: label }), desc);
  }
  return list;
}

export function textField(label, target, key, changed, options = {}) {
  const { lines = 3, max = 650, placeholder = '', readOnly = false, languageTarget = target } = options;
  const control = element(lines === 1 ? 'input' : 'textarea', {
    name: key, value: target[key] || '', maxLength: max, placeholder, readOnly, dir: 'auto',
  });
  if (lines !== 1) control.rows = lines;
  const limit = element('small');
  const showLimit = () => {
    limit.hidden = control.value.length < max * .9;
    limit.textContent = document.documentElement.lang === 'ar'
      ? `الحد التقني للحفظ: ${control.value.length} من ${max}`
      : `מגבלת שמירה טכנית: ${control.value.length} מתוך ${max}`;
  };
  control.addEventListener('input', () => {
    target[key] = control.value;
    (languageTarget.inputLanguages ??= {})[key] = document.documentElement.lang;
    showLimit();
    changed();
  });
  showLimit();
  return element('label', { className: 'module-field' }, [element('span', { textContent: label }), control, limit]);
}

export function check(label, value, changed, readOnly = false) {
  const control = element('input', { type: 'checkbox', checked: Boolean(value), disabled: readOnly });
  control.addEventListener('change', () => changed(control.checked));
  return element('label', { className: 'bio-check' }, [control, element('span', { textContent: label })]);
}

export async function mountProject(root, ctx, moduleId, sources, draw) {
  const t = (he, ar) => localized(ctx, he, ar);
  const api = createBiomimicryModuleApi(ctx.projectBinding, moduleId);
  const reads = sources.map(id => createBiomimicryModuleApi(ctx.projectBinding, id).read());
  const [initial, ...upstream] = await Promise.all([api.read(), ...reads]);
  const shared = Object.fromEntries(sources.map((id, index) => [id, upstream[index]]));
  let draft = initial.state;
  let currentStatus = initial.status;
  let editor;
  const status = element('p', { role: 'status', ariaLive: 'polite', className: 'module-shell-status' });
  const progress = element('p', { className: 'bio-module-progress' });
  const alerts = element('div', { className: 'bio-status' });
  const body = element('div', { className: 'bio-workspace' });
  root.replaceChildren(progress, status, alerts, body);
  function showProgress() {
    progress.dataset.status = currentStatus;
    progress.textContent = {
      not_started: t('טרם התחלתם', 'لم تبدأوا بعد'),
      in_progress: t('העבודה בתהליך', 'العمل قيد الإنجاز'),
      completed: t('השלב הושלם', 'اكتملت المرحلة'),
    }[currentStatus] ?? '';
  }
  showProgress();

  const describe = value => (draw.describe?.(value) ?? Object.entries(value).flatMap(([key, entry]) =>
    typeof entry === 'string' && entry ? [[key, entry]] : []));

  function render() {
    body.replaceChildren();
    if (moduleId === 'prompt' && currentStatus === 'completed' && draw.isComplete && !draw.isComplete(draft, shared)) { currentStatus = 'in_progress'; showProgress(); }
    draw(body, {
      state: draft,
      sources: shared,
      t,
      readOnly: ctx.projectBinding.readOnly,
      flush: editor.flush,
      changed() {
        if (currentStatus !== 'completed' || (draw.isComplete && !draw.isComplete(draft, shared))) currentStatus = 'in_progress';
        showProgress();
        editor.edit(draft, currentStatus);
      },
      async finish() {
        currentStatus = 'completed';
        editor.edit(draft, currentStatus);
        const saved = await editor.flush();
        if (!saved) currentStatus = 'in_progress';
        showProgress();
        return saved;
      },
    });
  }

  async function compare() {
    try {
      const latest = await api.read();
      const columns = element('div', { className: 'bio-conflict' }, [
        section(t('התשובות שלכם כאן', 'إجاباتكم هنا'), [summary(describe(draft), '—')]),
        section(t('התשובות השמורות בענן', 'الإجابات المحفوظة في السحابة'), [summary(describe(latest.state), '—')]),
      ]);
      alerts.replaceChildren(columns,
        action(t('טעינת התשובות מהענן', 'تحميل الإجابات من السحابة'), async () => {
          draft = structuredClone(latest.state);
          currentStatus = latest.status;
          showProgress();
          await editor.resolve(latest);
          render();
        }),
        action(t('שמירת התשובות שלנו כגרסה חדשה', 'حفظ إجاباتنا كنسخة جديدة'), () => editor.resolve(latest, { keepEdits: true })));
    } catch {
      status.textContent = t('לא ניתן לקרוא את הגרסה השמורה. נסו שוב.', 'تعذّرت قراءة النسخة المحفوظة. حاولوا مرة أخرى.');
    }
  }

  editor = createProjectAutosave(api, initial, (phase, error) => {
    status.textContent = {
      pending: t('ממתין לשמירה', 'بانتظار الحفظ'),
      saving: t('שומר בענן…', 'جارٍ الحفظ في السحابة…'),
      saved: t('נשמר בענן', 'حُفظ في السحابة'),
      error: error === 'denied'
        ? t('החיבור לקבוצה הסתיים. יש להיכנס שוב.', 'انتهى اتصال المجموعة. سجّلوا الدخول مجددًا.')
        : t('השמירה נכשלה. התשובות עדיין כאן.', 'تعذّر الحفظ. إجاباتكم ما زالت هنا.'),
      conflict: t('מישהו בקבוצה שמר גרסה חדשה. השוו את התשובות לפני שמירה.', 'حفظ أحد أفراد المجموعة نسخة جديدة. قارنوا الإجابات قبل الحفظ.'),
    }[phase];
    if (phase === 'saved') showProgress();
    alerts.replaceChildren();
    if (phase === 'error') alerts.append(action(t('ניסיון חוזר', 'إعادة المحاولة'), editor.flush));
    if (phase === 'conflict') alerts.append(action(t('השוואת תשובות', 'مقارنة الإجابات'), compare));
  });
  if (currentStatus !== 'not_started') status.textContent = t('נשמר בענן', 'حُفظ في السحابة');
  render();
  return { flush: editor.flush, dispose: editor.dispose };
}
