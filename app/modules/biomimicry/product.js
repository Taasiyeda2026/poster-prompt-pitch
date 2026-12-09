import { element } from '../contract.js';
import { action, check, formatResearch, mountProject, section, summary, textField } from './workspace.js';
import { PRODUCT_OPTIONS, productIdea, productValue } from './product-options.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

const fields = {
  problemCategory: ['איזו בעיה המוצר נועד לפתור?', 'ما المشكلة التي صُمم المنتج لحلها؟'],
  solutionType: ['איזה סוג פתרון אנחנו מציעים?', 'ما نوع الحل الذي نقترحه؟'],
  ideaUpdate: ['האם תרצו לעדכן את הרעיון שבחרתם?', 'هل تريدون تعديل الفكرة التي اخترتموها؟'],
  ideaReason: ['למה בחרתם ברעיון הזה?', 'لماذا اخترتم هذه الفكرة؟'],
  problem: ['מה הבעיה האמיתית שזיהיתם?', 'ما المشكلة الحقيقية التي حدّدتموها؟'],
  need: ['מי נתקל בבעיה ומה צריך להשתפר?', 'من يواجه المشكلة، وما الذي يحتاج إلى تحسين؟'],
  audience: ['למי מיועד המוצר?', 'لمن صُمّم المنتج؟'],
  where: ['איפה משתמשים במוצר?', 'أين يُستخدم المنتج؟'],
  when: ['מתי משתמשים בו?', 'متى يُستخدم؟'],
  name: ['שם המוצר', 'اسم المنتج'],
  function: ['מה המוצר עושה?', 'ماذا يفعل المنتج؟'],
  howWorks: ['כיצד המוצר פועל?', 'كيف يعمل المنتج؟'],
  usageSteps: ['איך משתמשים בו? כתבו כל שלב בשורה נפרדת.', 'كيف يُستخدم؟ اكتبوا كل خطوة في سطر منفصل.'],
  natureLink: ['איך המוצר מחקה את המנגנון בטבע?', 'كيف يحاكي المنتج الآلية في الطبيعة؟'],
  materials: ['מאילו חומרים יהיה עשוי המוצר?', 'ما المواد التي سيُصنع منها المنتج؟'],
  materialsReason: ['מדוע החומרים שבחרתם מתאימים לתפקיד שלהם?', 'لماذا تناسب المواد المختارة وظائفها؟'],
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

const required = ['ideaReason', 'problem', 'need', 'audience', 'where', 'when', 'name',
  'function', 'howWorks', 'usageSteps', 'natureLink', 'shape', 'color', 'texture', 'size'];

export async function mount(root, ctx) {
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const { research } = sources;
    const source = formatResearch(research.state, ctx.language);
    const missing = t('טרם מולא במפגש 6', 'لم يُستكمل في اللقاء ٦');
    const field = (key, options) => textField(t(...fields[key]), state, key, changed, { readOnly, ...options });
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
      const select = element('select', { disabled: readOnly, name: key + 'Option' });
      select.append(new Option(t('בחרו אפשרות', 'اختاروا خيارًا'), ''));
      for (const [id, he, ar] of PRODUCT_OPTIONS[key]) select.append(new Option(t(he, ar), id));
      select.append(new Option(t('אחר – פרטו', 'أخرى – وضّحوا'), 'other'));
      select.value = state.options[key] ?? '';
      select.addEventListener('change', () => { state.options[key] = select.value; changed(); });
      return element('div', { className: 'bio-choice' }, [
        element('label', { className: 'module-field' }, [t(...fields[key]), select]),
        showDetail ? field(key, { placeholder: t('פירוט', 'التفاصيل') }) : null,
      ]);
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
      element('h1', { textContent: t('מפגש 7 · הגדרת המוצר', 'اللقاء ٧ · تحديد المنتج') }),
      section(t('השראה מהטבע', 'الإلهام من الطبيعة'), [summary([
        [t('האורגניזם', 'الكائن الحي'), source.organism],
        [t('המערכת', 'الجهاز'), source.system],
        [t('המנגנון', 'الآلية'), source.mechanism],
        [t('העיקרון שלמדנו', 'المبدأ الذي تعلّمناه'), source.principle],
        [t('הרעיון שנבחר בחקר', 'الفكرة التي اخترناها في البحث'), source.idea],
        [t('שאלת החקר', 'سؤال البحث'), source.researchQuestion],
      ], missing), review]),
      section(t('בחירת ההמצאה', 'اختيار الاختراع'), [
        element('label', { className: 'module-field' }, [t('איזה רעיון בחרנו לפתח?', 'أي فكرة اخترنا تطويرها؟'), finalIdea]),
        field('ideaUpdate', { placeholder: source.idea }), field('ideaReason'),
        field('researchQuestion', { placeholder: source.researchQuestion }),
        field('name', { lines: 1, max: 100 }),
      ]),
      section(t('בעיה וקהל יעד', 'المشكلة والفئة المستهدفة'), [
        choice('problemCategory'), field('problem'), field('need'), choice('audience'), choice('where'), choice('when'),
      ]),
      section(t('איך המוצר פועל?', 'كيف يعمل المنتج؟'), [
        choice('solutionType'), choice('function'), choice('howWorks'), field('usageSteps'),
      ]),
      section(t('חלקים וקשר למנגנון בטבע', 'الأجزاء وعلاقتها بالآلية في الطبيعة'), [
        rows, ...(readOnly ? [] : [action(t('הוספת חלק', 'إضافة جزء'), () => {
          state.parts.push({});
          renderParts();
          changed();
        })]), choice('natureLink'),
      ]),
      section(t('חומרים ומראה', 'المواد والمظهر'), [
        ...table('materialRows', t('הוספת חומר', 'إضافة مادة'), [
          ['material','חומר','المادة'], ['property','תכונה','الخاصية'], ['reason','מדוע מתאים?','لماذا يناسب المنتج؟'],
        ]),
        ...(state.materials || state.materialsReason ? [field('materials'), field('materialsReason')] : []),
        ...['shape', 'color', 'texture', 'size'].map(key => choice(key)), field('appearanceOther'),
      ]),
      section(t('משוב עמיתים', 'ملاحظات الزملاء'), [field('peerFeedback'), field('improvement')]),
      section(t('סקר שוק', 'استطلاع السوق'), [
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
          completeMessage.textContent = t('השלימו את השדות באפיון, את תפקידי החלקים ואת הבדיקה העצמית.',
            'أكملوا حقول المواصفات ووظائف الأجزاء والفحص الذاتي.');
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
    (state.materialRows?.some(row => row.material?.trim() && row.property?.trim() && row.reason?.trim()) ||
      (state.materials?.trim() && state.materialsReason?.trim())) &&
    Object.entries(state.options ?? {}).every(([key,value]) => value !== 'other' || state[key]?.trim()) && state.parts?.some(part => part.name?.trim() && part.role?.trim()) &&
    Object.keys(principles).every(key => state.selfCheck?.[key]) &&
    Boolean(productIdea(state, research.state)?.trim() || formatResearch(research.state, ctx.language).idea) &&
    (!research.revision || state.researchReviewedRevision === research.revision);
  return mountProject(root, ctx, 'product', ['research'], draw);
}
