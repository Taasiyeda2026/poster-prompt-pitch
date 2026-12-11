import { element } from '../contract.js';
import { action, check, formatResearch, mountProject, section, summary, textField } from './workspace.js';
import { PRODUCT_OPTIONS, productIdea, productValue } from './product-options.js';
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
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const { research } = sources;
    const source = formatResearch(research.state, ctx.language);
    const chosen = (research.state.ideas ?? []).find(idea => idea.id === (state.finalIdeaId || research.state.selectedIdea));
    const suggestedQuestion = chosen?.problem && source.system && source.organism
      ? t(`כיצד נוכל להשתמש במנגנון ${source.system} של ${source.organism} כדי לפתור את הבעיה: ${chosen.problem}?`, `كيف يمكننا استخدام آلية ${source.system} لدى ${source.organism} لحل المشكلة: ${chosen.problem}؟`)
      : '';
    if (!readOnly && !Object.hasOwn(state, 'problem') && chosen?.problem) state.problem = chosen.problem;
    if (!readOnly && !Object.hasOwn(state, 'researchQuestion') && (source.researchQuestion || suggestedQuestion)) state.researchQuestion = source.researchQuestion || suggestedQuestion;
    const missing = t('טרם מולא', 'لم يُستكمل');
    const field = (key, options) => textField(t(...fields[key]), state, key, changed, { readOnly, lines: 2, ...options });
    const optional = (label, children) => element('details', { className: 'module-section' }, [element('summary', { textContent: label }), ...children]);
    state.parts ??= [];
    state.options ??= {};
    const finalIdea = element('select', { name: 'finalIdeaId', disabled: readOnly });
    finalIdea.append(new Option(t('הרעיון שנבחר בחקר', 'الفكرة المختارة في البحث'), ''));
    for (const idea of research.state.ideas ?? []) if (idea.idea) finalIdea.append(new Option(idea.idea, idea.id));
    finalIdea.value = state.finalIdeaId ?? '';
    finalIdea.addEventListener('change', () => {
      state.finalIdeaId = finalIdea.value;
      changed();
    });
    function choice(key, showDetail = true) {
      const group = element('fieldset', { className: 'bio-choice-grid' }, [
        element('legend', { textContent: t(...fields[key]) }),
      ]);
      const alwaysDetail = ['function', 'natureLink', 'color'].includes(key);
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
        textField(t('למה החומר מתאים?', 'لماذا تناسب هذه المادة؟'), entry, 'materialReason', changed, { lines: 2, max: 250, readOnly }),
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
      ], missing), review]),
      section(t('בחירת ההמצאה', 'اختيار الاختراع'), [
        optional(t('עדכון הרעיון (רשות)', 'تعديل الفكرة (اختياري)'), [element('label', { className: 'module-field' }, [t('איזה רעיון בחרנו לפתח?', 'أي فكرة اخترنا تطويرها؟'), finalIdea]), field('ideaUpdate', { placeholder: source.idea, lines: 3 }), field('ideaReason')]),
        field('researchQuestion', { placeholder: source.researchQuestion || suggestedQuestion }),
        field('name', { lines: 1, max: 100 }),
      ]),
      section(t('בעיה וקהל יעד', 'المشكلة والفئة المستهدفة'), [
        field('problem'), field('need'), choice('audience'), choice('where'), choice('when'),
        optional(t('סוג הבעיה (רשות)', 'نوع المشكلة (اختياري)'), [choice('problemCategory')]),
      ]),
      section(t('איך המוצר פועל?', 'كيف يعمل المنتج؟'), [
        choice('function'), field('howWorks'), field('usageSteps'),
        ...(state.options.howWorks ? [optional(t('אופן פעולה שנשמר קודם', 'طريقة العمل المحفوظة سابقًا'), [choice('howWorks', false)])] : []),
        optional(t('סוג הפתרון (רשות)', 'نوع الحل (اختياري)'), [choice('solutionType')]),
      ]),
      section(t('חלקים וקשר למנגנון בטבע', 'الأجزاء وعلاقتها بالآلية في الطبيعة'), [
        rows, ...(readOnly ? [] : [action(t('הוספת חלק', 'إضافة جزء'), () => {
          state.parts.push({});
          renderParts();
          changed();
        })]), choice('natureLink'),
      ]),
      section(t('מראה המוצר', 'مظهر المنتج'), [
        ...(state.materialRows?.length || state.materials || state.materialsReason ? [optional(t('חומרים שנשמרו קודם', 'المواد المحفوظة سابقًا'), [
          ...table('materialRows', t('הוספת חומר', 'إضافة مادة'), [
            ['material','חומר','المادة'], ['property','תכונה','الخاصية'], ['reason','מדוע מתאים?','لماذا يناسب المنتج؟'],
          ]), ...(state.materials || state.materialsReason ? [field('materials'), field('materialsReason')] : []),
        ])] : []),
        ...['shape', 'color', 'texture', 'size'].map(key => choice(key)), optional(t('פרטים נוספים (רשות)', 'تفاصيل إضافية (اختياري)'), [field('appearanceOther'), textField(t('מידות משוערות', 'الأبعاد التقريبية'), state, 'dimensions', changed, { readOnly, lines: 1, max: 150 })]),
      ]),
      optional(t('משוב קצר על הרעיון (רשות)', 'ملاحظات قصيرة على الفكرة (اختياري)'), [field('peerFeedback'), field('improvement')]),
      optional(t('סקר שוק (רשות)', 'استطلاع السوق (اختياري)'), [
        ...table('marketExamples', t('הוספת דוגמה', 'إضافة مثال'), [
          ['name','שם המוצר','اسم المنتج'], ['description','מה הוא עושה?','ماذا يفعل؟'], ['source','מקור (רשות)','المصدر (اختياري)'],
        ]),
        field('marketFindings'), field('uniqueness'),
      ]),
      section(t('בדיקה עצמית של הממציאים', 'الفحص الذاتي للمخترعين'),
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
    if (!readOnly) {
      body.append(action(t('סיימנו להגדיר את המוצר', 'أنهينا تحديد المنتج'), async () => {
        if (!draw.isComplete(state, sources)) {
          completeMessage.textContent = t('השלימו את פרטי המוצר, את תפקיד החלקים ואת החומרים.',
            'أكملوا تفاصيل المنتج ووظائف الأجزاء والمواد.');
          return;
        }
        if (await finish()) completeMessage.textContent = t('האפיון נשמר והושלם.', 'حُفظت المواصفات واكتمل العمل.');
      }), completeMessage);
    }
  };
  draw.describe = state => Object.entries(fields).filter(([key]) => state[key])
    .map(([key, labels]) => [labels[ctx.language === 'ar' ? 1 : 0], state[key]]);
  draw.isComplete = (state, { research }) =>
    required.every(key => productValue(state, key, ctx.language)?.trim()) &&
    Boolean(state.researchQuestion?.trim() || research.state.researchQuestion?.trim()) &&
    (state.parts?.some(row => row.material?.trim()) || state.materialRows?.some(row => row.material?.trim()) || state.materials?.trim()) &&
    required.every(key => state.options?.[key] !== 'other' || state[key]?.trim()) && state.parts?.some(part => part.name?.trim() && part.role?.trim()) &&
    Boolean(productIdea(state, research.state)?.trim() || formatResearch(research.state, ctx.language).idea) &&
    (!research.revision || state.researchReviewedRevision === research.revision);
  return mountProject(root, ctx, 'product', ['research'], draw);
}
