import { element } from '../contract.js';
import { moduleUrl } from '../../core/base-path.js';
import { action, check, formatResearch, mountProject, section, summary, textField } from './workspace.js';
import { INVENTION_AREAS, MATERIAL_PROPERTIES, PRODUCT_OPTIONS, productIdea, productIdeas, productValue } from './product-options.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

const fields = {
  problemCategory: ['איזו בעיה המוצר נועד לפתור?', 'ما المشكلة التي صُمم المنتج لحلها؟'],
  solutionType: ['איזה סוג פתרון אנחנו מציעים?', 'ما نوع الحل الذي نقترحه؟'],
  ideaUpdate: ['האם תרצו לעדכן את הרעיון שבחרתם?', 'هل تريدون تعديل الفكرة التي اخترتموها؟'],
  ideaReason: ['למה בחרתם ברעיון הזה?', 'لماذا اخترتم هذه الفكرة؟'],
  problem: ['מה הבעיה שנרצה לפתור?', 'ما المشكلة التي نريد حلّها؟'],
  need: ['מה המשתמשים צריכים שהמוצר יעזור להם לעשות?', 'ما الذي يحتاج المستخدمون إلى أن يساعدهم المنتج على فعله؟'],
  audience: ['למי מיועד המוצר?', 'لمن صُمّم المنتج؟'],
  where: ['איפה משתמשים במוצר?', 'أين يُستخدم المنتج؟'],
  when: ['מתי משתמשים בו?', 'متى يُستخدم؟'],
  name: ['שם המוצר', 'اسم المنتج'],
  function: ['מה המוצר עושה?', 'ماذا يفعل المنتج؟'],
  howWorks: ['כיצד המוצר פועל?', 'كيف يعمل المنتج؟'],
  usageSteps: ['איך משתמשים במוצר? כתבו כל פעולה בשורה.', 'كيف نستخدم المنتج؟ اكتبوا كل خطوة في سطر.'],
  natureLink: ['איך המוצר מחקה את המנגנון בטבע?', 'كيف يحاكي المنتج الآلية في الطبيعة؟'],
  materials: ['מאילו חומרים יהיה עשוי המוצר?', 'ما المواد التي سيُصنع منها المنتج؟'],
  materialsReason: ['למה החומרים מתאימים?', 'لماذا تناسب المواد المنتج؟'],
  shape: ['צורה', 'الشكل'],
  color: ['צבע', 'اللون'],
  texture: ['מרקם', 'الملمس'],
  size: ['גודל', 'الحجم'],
  appearanceOther: ['מאפיין נוסף (אם יש)', 'صفة إضافية إن وجدت'],
  peerFeedback: ['איזה משוב קיבלתם מחברים?', 'ما الملاحظات التي تلقّيتموها من زملائكم؟'],
  improvement: ['מה החלטתם לשנות בעקבות המשוב?', 'ماذا قرّرتم تغييره بعد تلقّي الملاحظات؟'],
  marketFindings: ['האם מצאתם מוצר דומה? מה גיליתם?', 'هل وجدتم منتجًا مشابهًا؟ ماذا اكتشفتم؟'],
  uniqueness: ['מה ייחודי ברעיון שלכם?', 'ما الذي يميّز فكرتكم؟'],
  researchQuestion: ['כיצד נוכל להשתמש בעיקרון שלמדנו מהטבע כדי לפתור את הבעיה?', 'كيف يمكننا استخدام المبدأ الذي تعلمناه من الطبيعة لحل المشكلة؟'],
};

const principles = {
  need: ['ההמצאה פותרת בעיה אמיתית או עונה על צורך ברור.', 'يحلّ الاختراع مشكلةً حقيقية أو يلبّي حاجةً واضحة.'],
  nature: ['אנחנו יודעים להסביר איזו מערכת בטבע נתנה לנו השראה.', 'نستطيع شرح الجهاز في الطبيعة الذي ألهمنا.'],
  imitation: ['אנחנו יודעים להסביר כיצד ההמצאה מחקה את הטבע.', 'نستطيع شرح كيف يحاكي الاختراع الطبيعة.'],
  function: ['אנחנו יודעים להסביר כיצד ההמצאה פועלת.', 'نستطيع شرح طريقة عمل الاختراع.'],
};

const required = ['problem', 'need', 'audience', 'name',
  'function', 'howWorks', 'usageSteps', 'natureLink', 'shape', 'color', 'texture', 'size'];

export async function mount(root, ctx) {
  const draw = (body, { state, sources, t, readOnly, changed, finish, flush }) => {
    const { research } = sources;
    const source = formatResearch(research.state, ctx.language);
    state.ideas ??= structuredClone(research.state.ideas ?? []);
    const ideas = productIdeas(state, research.state);
    if (!readOnly) while (ideas.length < 2) ideas.push({ id: crypto.randomUUID() });
    const chosen = ideas.find(idea => idea.id === (state.finalIdeaId ?? research.state.selectedIdea));
    const suggestedQuestion = chosen?.problem && source.system && source.organism
      ? t(`כיצד נוכל להשתמש במנגנון ${source.system} של ${source.organism} כדי לפתור את הבעיה: ${chosen.problem}?`, `كيف يمكننا استخدام آلية ${source.system} لدى ${source.organism} لحل المشكلة: ${chosen.problem}؟`)
      : '';
    if (!readOnly && !Object.hasOwn(state, 'problem') && chosen?.problem) {
      state.problem = chosen.problem;
      state.suggestedProblem = chosen.problem;
    }
    if (!readOnly && !Object.hasOwn(state, 'researchQuestion') && (source.researchQuestion || suggestedQuestion)) {
      state.researchQuestion = source.researchQuestion || suggestedQuestion;
    }
    const missing = t('טרם מולא', 'لم يُستكمل');
    const field = (key, options) => textField(t(...fields[key]), state, key, changed, { readOnly, lines: 2, ...options });
    const optional = (label, children) => element('details', { className: 'module-section' }, [element('summary', { textContent: label }), ...children]);
    state.parts ??= [];
    state.options ??= {};
    const finalIdea = element('select', { name: 'finalIdeaId', disabled: readOnly });
    function refreshIdeas() {
      finalIdea.replaceChildren(new Option(t('בחרו רעיון', 'اختاروا فكرة'), ''));
      for (const idea of ideas) if (idea.idea?.trim()) finalIdea.append(new Option(idea.idea, idea.id));
      finalIdea.value = state.finalIdeaId ?? research.state.selectedIdea ?? '';
    }
    refreshIdeas();
    finalIdea.addEventListener('change', () => {
      state.finalIdeaId = finalIdea.value;
      const selected = ideas.find(idea => idea.id === finalIdea.value);
      if (!Object.hasOwn(state, 'problem') || state.problem === state.suggestedProblem) {
        state.problem = selected?.problem ?? '';
        state.suggestedProblem = state.problem;
        problem.querySelector('textarea').value = state.problem;
      }
      changed();
    });
    const problem = field('problem');
    const areaRows = element('div', { className: 'bio-parts' });
    function renderAreas() {
      areaRows.replaceChildren(...ideas.map(idea => {
        const area = element('select', { disabled: readOnly, ariaLabel: t('תחום', 'المجال') });
        area.append(new Option(t('בחרו תחום', 'اختاروا مجالًا'), ''));
        for (const [id, names] of Object.entries(INVENTION_AREAS)) area.append(new Option(t(...names), id));
        area.value = idea.area ?? '';
        const other = textField(t('תחום נוסף', 'مجال آخر'), idea, 'areaOther', changed, { readOnly, lines: 1 });
        other.hidden = area.value !== 'other';
        area.addEventListener('change', () => { idea.area = area.value; other.hidden = area.value !== 'other'; changed(); });
        return element('div', { className: 'bio-part' }, [
          area, other,
          textField(t('בעיה בתחום', 'مشكلة في المجال'), idea, 'problem', changed, { readOnly, lines: 1, max: 350 }),
          textField(t('רעיון לפתרון בהשראת הטבע', 'فكرة لحل مستوحى من الطبيعة'), idea, 'idea', () => { refreshIdeas(); changed(); }, { readOnly, lines: 1, max: 350 }),
        ]);
      }));
    }
    renderAreas();
    function choice(key, showDetail = true) {
      const group = element('fieldset', { className: 'bio-choice-grid' }, [
        element('legend', { textContent: t(...fields[key]) }),
      ]);
      const alwaysDetail = ['function', 'natureLink'].includes(key);
      const detail = showDetail ? field(key, { placeholder: t('פירוט', 'التفاصيل') }) : null;
      if (detail) detail.hidden = !(alwaysDetail || state[key] || state.options[key] === 'other');
      for (const [id, he, ar] of [...PRODUCT_OPTIONS[key], ['other','אחר – פרטו','أخرى – وضّحوا']]) {
        const radio = element('input', { type:'radio', name:key+'Option', value:id, checked:state.options[key]===id, disabled:readOnly });
        radio.addEventListener('change', () => {
          if (!radio.checked) return;
          state.options[key] = id;
          if (detail) detail.hidden = !(alwaysDetail || state[key] || id === 'other');
          changed();
        });
        group.append(element('label', {}, [radio, element('span', {textContent:t(he,ar)})]));
      }
      return element('div', { className: 'bio-choice' }, [group, detail]);
    }
    function table(key, title, columns) {
      state[key] ??= [];
      const body = element('div');
      const entries = state[key];
      const drawRows = () => body.replaceChildren(...entries.map((row, i) => element('div', { className: 'bio-part' }, [
        ...columns.map(([fieldKey, he, ar]) => textField(t(he, ar), row, fieldKey, changed, { readOnly, max: 300 })),
        ...(readOnly ? [] : [action(t('הסרה', 'إزالة'), () => { entries.splice(i, 1); drawRows(); changed(); })]),
      ])));
      drawRows();
      return [body, ...(readOnly ? [] : [action(title, () => { entries.push({}); drawRows(); changed(); })])];
    }
    state.selfCheck ??= {};
    const rows = element('div', { className: 'bio-parts' });
    const names = [t('שם החלק', 'اسم الجزء'), t('תפקיד החלק', 'وظيفة الجزء')];
    function renderParts() {
      rows.replaceChildren(...state.parts.map((entry, i) => element('div', { className: 'bio-part' }, [
        textField(names[0], entry, 'name', changed, { lines: 1, max: 100, readOnly }),
        textField(names[1], entry, 'role', changed, { lines: 2, max: 250, readOnly }),
        textField(t('חומר', 'المادة'), entry, 'material', changed, { lines: 1, max: 100, readOnly }),
        element('fieldset', { className: 'bio-choice-grid' }, [
          element('legend', { textContent: t('תכונות החומר', 'خصائص المادة') }),
          ...MATERIAL_PROPERTIES.map(([id, he, ar]) => check(t(he, ar), entry.properties?.includes(id), selected => {
            const properties = new Set(entry.properties ?? []);
            if (selected) properties.add(id);
            else properties.delete(id);
            entry.properties = [...properties];
            changed();
          }, readOnly)),
        ]),
        ...(entry.materialReason ? [textField(t('התאמת החומר', 'ملاءمة المادة'), entry, 'materialReason', changed, { lines: 1, max: 250, readOnly })] : []),
        ...(readOnly ? [] : [action(t('הסרת חלק', 'إزالة الجزء'), () => {
          state.parts.splice(i, 1);
          renderParts();
          changed();
        })]),
      ])));
    }
    renderParts();
    const completeMessage = element('p', { role: 'status' });
    const outside = state.researchReviewedRevision !== research.revision && research.revision > 0;
    const review = element('div', { className: 'bio-review', hidden: !outside }, [
      element('p', { textContent: t('בדקו שהאפיון מתאים לחקר העדכני.', 'تأكّدوا من أنّ مواصفات المنتج تناسب البحث المحدّث.') }),
      ...(readOnly ? [] : [action(t('בדקנו את החקר', 'راجعنا البحث'), () => {
        state.researchReviewedRevision = research.revision;
        review.hidden = true;
        changed();
      })]),
    ]);
    body.append(
      element('h1', { textContent: t('מפגש 8 · ממציא נולד', 'اللقاء ٨ · وُلد مخترع') }),
      optional(t('השראה מהטבע', 'الإلهام من الطبيعة'), [summary([
        [t('האורגניזם', 'الكائن الحي'), source.organism],
        [t('המערכת', 'الجهاز'), source.system],
        [t('המנגנון', 'الآلية'), source.mechanism],
        [t('העיקרון שלמדנו', 'المبدأ الذي تعلّمناه'), source.principle],
        [t('הרעיון שנבחר בחקר', 'الفكرة التي اخترناها في البحث'), source.idea],
        [t('שאלת החקר', 'سؤال البحث'), source.researchQuestion],
      ], missing)]),
      review,
      section(t('מהטבע לחיים', 'من الطبيعة إلى الحياة'), [
        element('p', { textContent: t('בחרו שני תחומים והציעו פתרון לכל בעיה.', 'اختاروا مجالين واقترحوا حلًا لكل مشكلة.') }),
        areaRows,
      ]),
      section(t('חושבים כמו ממציאים', 'نفكّر كمخترعين'), [
        element('label', { className: 'module-field' }, [t('איזה רעיון בחרנו לפתח?', 'أي فكرة اخترنا تطويرها؟'), finalIdea]),
        ...(source.idea || state.ideaUpdate || state.ideaReason || research.state.decisionReason ? [optional(t('פרטי הרעיון', 'تفاصيل الفكرة'), [
          field('ideaUpdate', { placeholder: source.idea }), field('ideaReason', { placeholder: research.state.decisionReason }),
        ])] : []),
        problem, field('need'), choice('audience'),
        field('researchQuestion', { placeholder: source.researchQuestion || suggestedQuestion ||
          t('כיצד נוכל להשתמש במנגנון מהטבע כדי לפתור את הבעיה?', 'كيف نستخدم آلية من الطبيعة لحل المشكلة؟') }),
        optional(t('סוג הבעיה (רשות)', 'نوع المشكلة (اختياري)'), [choice('problemCategory')]),
      ]),
      section(t('מתכננים את ההמצאה', 'نخطّط للاختراع'), [
        field('name', { lines: 1, max: 100 }),
        textField(t('סוג המוצר (לדוגמה: נעל)', 'نوع المنتج (مثلًا: حذاء)'),
          state, 'productType', changed, { readOnly, lines: 1, max: 60 }),
        choice('function'), choice('howWorks'), field('usageSteps'),
        choice('where'), choice('when'), choice('solutionType'), choice('natureLink'),
        textField(t('מה גורם למוצר לפעול?', 'ما الذي يجعل المنتج يعمل؟'), state, 'physicalMechanism', changed, { readOnly, lines: 1 }),
        rows, ...(!readOnly ? [action(t('הוספת חלק', 'إضافة جزء'), () => {
          state.parts.push({});
          renderParts();
          changed();
        })] : []),
        ...(state.materialRows?.length || state.materials || state.materialsReason ? [optional(t('חומרים שנשמרו קודם', 'المواد المحفوظة سابقًا'), [
          ...table('materialRows', t('הוספת חומר', 'إضافة مادة'), [
            ['material','חומר','المادة'], ['property','תכונה','الخاصية'], ['reason','מדוע מתאים?','لماذا يناسب المنتج؟'],
          ]), ...(state.materials || state.materialsReason ? [field('materials'), field('materialsReason')] : []),
        ])] : []),
      ]),
      section(t('מעצבים את המוצר', 'نصمّم المنتج'), [
        ...['shape', 'size', 'color', 'texture'].map(key => choice(key)),
        (() => {
          const picker = element('input', { type: 'color', value: state.colorHex || '#000000', disabled: readOnly });
          picker.addEventListener('input', () => { state.colorHex = picker.value; changed(); });
          return element('label', { className: 'module-field' }, [t('בחרו צבע מדויק', 'اختاروا لونًا محددًا'), picker]);
        })(),
        textField(t('גוונים ומיקום הצבעים (רשות)', 'درجات الألوان ومواقعها (اختياري)'),
          state, 'colorDetails', changed, { readOnly, lines: 1, max: 150 }),
        optional(t('פרטים נוספים (רשות)', 'تفاصيل إضافية (اختياري)'), [field('appearanceOther'), textField(t('מידות משוערות', 'الأبعاد التقريبية'), state, 'dimensions', changed, { readOnly, lines: 1, max: 150 })]),
      ]),
      ...(state.peerFeedback || state.improvement ? [optional(t('משוב שנשמר קודם', 'ملاحظات محفوظة سابقًا'),
        [field('peerFeedback'), field('improvement')])] : []),
      optional(t('סקר שוק (רשות)', 'استطلاع السوق (اختياري)'), [
        ...table('marketExamples', t('הוספת דוגמה', 'إضافة مثال'), [
          ['name','שם המוצר','اسم المنتج'], ['description','מה הוא עושה?','ماذا يفعل؟'], ['source','מקור (רשות)','المصدر (اختياري)'],
        ]),
        field('marketFindings'), field('uniqueness'),
      ]),
      optional(t('בדיקה עצמית של הממציאים', 'الفحص الذاتي للمخترعين'),
        Object.entries(principles).map(([key, copy]) => check(t(...copy), state.selfCheck[key], value => {
          state.selfCheck[key] = value;
          changed();
        }, readOnly))),
    );
    const reviewSummary = element('details', { className: 'module-section' }, [
      element('summary', { textContent: t('סיכום אפיון המוצר', 'ملخّص مواصفات المنتج') }),
    ]);
    reviewSummary.addEventListener('toggle', () => {
      if (!reviewSummary.open) return;
      reviewSummary.querySelector('dl')?.remove();
      reviewSummary.append(summary(draw.describe(state), '—'));
    });
    body.append(reviewSummary);
    const imaging = section(t('הופכים רעיון לתמונה', 'نحوّل الفكرة إلى صورة'));
    body.append(imaging);
    const navigation = element('nav', { className: 'bio-steps-nav', ariaLabel: t('שלבי האפיון', 'مراحل المواصفات') });
    body.querySelectorAll(':scope > section').forEach((step, index) => {
      step.id = 'product-step-' + (index + 1);
      navigation.append(element('a', { href: '#' + step.id, textContent: (index + 1) + ' · ' + step.querySelector('h2').textContent }));
    });
    body.querySelector('h1').after(navigation);
    if (!readOnly) {
      imaging.append(action(t('סיימנו להגדיר את המוצר', 'أنهينا تحديد المنتج'), async () => {
        if (!draw.isComplete(state, sources)) {
          completeMessage.textContent = t('השלימו את פרטי המוצר, את תפקיד החלקים ואת החומרים.',
            'أكملوا تفاصيل المنتج ووظائف الأجزاء والمواد.');
          return;
        }
        if (await finish()) completeMessage.textContent = t('האפיון נשמר והושלם.', 'حُفظت المواصفات واكتمل العمل.');
      }), completeMessage);
    }
    imaging.append(action(t('למחולל הפרומפט וההדמיות', 'إلى منشئ الموجّهات والصور'), async () => {
      if (await flush()) location.assign(moduleUrl('biomimicry-elementary', 'prompt') + '?mode=cloud&lang=' + ctx.language);
    }));
  };
  draw.describe = state => Object.entries(fields).filter(([key]) => state[key])
    .map(([key, labels]) => [labels[ctx.language === 'ar' ? 1 : 0], state[key]]);
  draw.isComplete = (state, { research }) =>
    new Set(productIdeas(state, research.state).filter(idea => idea.area &&
      (idea.area !== 'other' || idea.areaOther?.trim()) && idea.problem?.trim() && idea.idea?.trim()).map(idea => idea.area)).size >= 2 &&
    required.every(key => productValue(state, key, ctx.language)?.trim()) &&
    Boolean(state.researchQuestion?.trim() || research.state.researchQuestion?.trim()) &&

    required.every(key => state.options?.[key] !== 'other' || state[key]?.trim()) && state.parts?.length > 0 && state.parts.every(part => part.name?.trim() && part.role?.trim() &&
      part.material?.trim() && (part.properties?.length || part.materialReason?.trim())) &&
    Boolean(productIdea(state, research.state)?.trim() || formatResearch(research.state, ctx.language).idea) &&
    (!research.revision || state.researchReviewedRevision === research.revision);
  return mountProject(root, ctx, 'product', ['research'], draw);
}
