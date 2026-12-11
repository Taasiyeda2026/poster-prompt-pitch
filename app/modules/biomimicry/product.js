import { element } from '../contract.js';
import { moduleUrl } from '../../core/base-path.js';
import { action, check, formatResearch, mountProject, section, summary, textField } from './workspace.js';
import { INVENTION_AREAS, MATERIAL_PROPERTIES, PALETTE, PRODUCT_OPTIONS, paletteIds, colorNotes, productColors, describeMaterial, materialPropertyIds, optionLabel, productIdea, productIdeas, productValue } from './product-options.js';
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
  researchQuestion: ['מה שאלת החקר שלנו?', 'ما سؤال البحث لدينا؟'],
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
  const draw = (body, { state, sources, t, readOnly, changed: saveChange, finish, flush }) => {
    let refreshSummary = () => {};
    function changed() {
      saveChange();
      refreshSummary();
    }
    const { research } = sources;
    const source = formatResearch(research.state, ctx.language);
    state.ideas ??= structuredClone(research.state.ideas ?? []);
    const ideas = productIdeas(state, research.state);
    if (!readOnly) while (ideas.length < 2) ideas.push({ id: crypto.randomUUID() });
    const chosen = ideas.find(idea => idea.id === (state.finalIdeaId ?? research.state.selectedIdea));
    const suggest = idea => idea?.problem && source.system && source.organism
      ? t(`כיצד נוכל להשתמש במנגנון ${source.system} של ${source.organism} כדי להתמודד עם הבעיה: ${idea.problem.trim().replace(/[.?!]+$/, '')}?`, `كيف يمكننا استخدام آلية ${source.system} لدى ${source.organism} للتعامل مع المشكلة: ${idea.problem.trim().replace(/[.?!؟]+$/, '')}؟`)
      : '';
    const suggestedQuestion = suggest(chosen);
    const needPrefix = fields.need.map(value => value.trim());
    if (!readOnly && typeof state.need === 'string') {
      const prefix = needPrefix.find(value => state.need.trimStart().startsWith(value+'\n'));
      if (prefix) { state.legacyNeed ??= state.need; state.need = state.need.trimStart().slice(prefix.length).trim(); }
    }
    if (!readOnly && !Object.hasOwn(state, 'problem') && chosen?.problem) {
      state.problem = chosen.problem;
      state.suggestedProblem = chosen.problem;
    }
    if (!readOnly && !Object.hasOwn(state, 'researchQuestion') && (source.researchQuestion || suggestedQuestion)) {
      state.researchQuestion = source.researchQuestion || suggestedQuestion;
      if (!source.researchQuestion) state.suggestedQuestion = suggestedQuestion;
    }
    const missing = t('טרם מולא', 'لم يُستكمل');
    const field = (key, options) => textField(t(...fields[key]), state, key, changed, { readOnly, lines: 2, ...options });
    const optional = (label, children) => element('details', { className: 'module-section' }, [element('summary', { textContent: label }), ...children]);
    state.parts ??= [];
    state.options ??= {};
    const finalIdea = element('fieldset', { className:'bio-idea-cards' }, [element('legend',{textContent:t('איזה רעיון בחרנו לפתח?', 'أي فكرة اخترنا تطويرها؟')})]);
    const selectedId = () => state.finalIdeaId ?? research.state.selectedIdea ?? '';
    function refreshIdeas() {
      finalIdea.replaceChildren(element('legend',{textContent:t('איזה רעיון בחרנו לפתח?', 'أي فكرة اخترنا تطويرها؟')}));
      for (const idea of ideas) if (idea.idea?.trim()) {
        const input = element('input',{type:'radio',name:'finalIdeaId',value:idea.id,checked:idea.id===selectedId(),disabled:readOnly});
        input.addEventListener('change',()=>{if(!input.checked)return;const previous=ideas.find(item=>item.id===selectedId());state.finalIdeaId=idea.id;
          if(!state.problem || state.problem===state.suggestedProblem || state.problem===previous?.problem){state.problem=idea.problem||'';state.suggestedProblem=state.problem;problem.querySelector('textarea').value=state.problem;}
          problem.hidden=Boolean(idea.problem && state.problem===idea.problem);refreshQuestion(idea);changed();});
        finalIdea.append(element('label',{},[input,element('div',{},[element('strong',{textContent:INVENTION_AREAS[idea.area]?t(...INVENTION_AREAS[idea.area]):idea.areaOther||''}),element('p',{textContent:idea.idea})])]));
      }
    }
    refreshIdeas();
    const problem = field('problem');
    problem.hidden = Boolean(chosen?.problem && state.problem === chosen.problem);
    const question = field('researchQuestion', { placeholder: suggestedQuestion });
    const questionHint = element('p',{className:'bio-question-hint',textContent:t('נסחו שאלה ולא תשובה: כיצד נוכל להיעזר בטבע כדי לפתור את הבעיה?', 'صوغوا سؤالًا لا إجابة: كيف نستفيد من الطبيعة لحل المشكلة؟')});
    questionHint.hidden = !state.researchQuestion || /[?؟]\s*$/.test(state.researchQuestion);
    question.addEventListener('input',()=>{questionHint.hidden=!state.researchQuestion||/[?؟]\s*$/.test(state.researchQuestion);});
    const questionInput = question.querySelector('input,textarea');
    function refreshQuestion(selected) {
      const next = suggest(selected);
      if (!Object.hasOwn(state, 'researchQuestion') || state.researchQuestion === state.suggestedQuestion) {
        state.researchQuestion = next;
        state.suggestedQuestion = next;
        questionInput.value = next;
        questionHint.hidden = !next || /[?؟]\s*$/.test(next);
      }
    }
    const areaRows = element('div', { className: 'bio-parts bio-invention-areas' });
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
          textField(t('בעיה בתחום', 'مشكلة في المجال'), idea, 'problem', () => { if (idea.id === selectedId()) { if (!state.problem || state.problem === state.suggestedProblem) { state.problem = idea.problem; state.suggestedProblem = idea.problem; problem.querySelector('textarea').value = state.problem; } problem.hidden = Boolean(idea.problem && state.problem === idea.problem); refreshQuestion(idea); } changed(); }, { readOnly, lines: 3, max: 350 }),
          textField(t('רעיון לפתרון בהשראת הטבע', 'فكرة لحل مستوحى من الطبيعة'), idea, 'idea', () => { refreshIdeas(); changed(); }, { readOnly, lines: 3, max: 350 }),
        ]);
      }));
    }
    renderAreas();
    function choice(key, showDetail = true) {
      const multi = ['audience','where','texture','howWorks','natureLink'].includes(key);
      const labels = {
        function: ['סוג הפעולה של המוצר','نوع وظيفة المنتج'],
        howWorks: ['איך מפעילים או משתמשים במוצר?','كيف نشغّل المنتج أو نستخدمه؟'],
        natureLink: ['באיזה אופן המוצר מחקה את הטבע?','بأي طريقة يحاكي المنتج الطبيعة؟'],
        color: ['סגנון צבעוניות','نمط الألوان'],
      };
      const group = element('fieldset', { className: 'bio-choice-grid' }, [
        element('legend', { textContent: t(...(labels[key] || fields[key])) }),
      ]);
      const ids = () => Array.isArray(state.options[key]) ? state.options[key] : state.options[key] ? [state.options[key]] : [];
      const alwaysDetail = ['function', 'natureLink','howWorks'].includes(key);
      const detail = showDetail ? field(key, { placeholder: t('פירוט', 'التفاصيل') }) : null;
      if (detail) detail.hidden = !(alwaysDetail || state[key] || ids().includes('other'));
      const shapeSymbols = {round:'○',long:'▭',square:'□',mixed:'◈',organism:'♧',narrow:'▯',thick:'▰',flat:'━',symmetric:'◇',asymmetric:'◩'};
      const sizeSymbols = {tiny:'■',small:'■',medium:'■',large:'■'};
      for (const [id, he, ar] of [...PRODUCT_OPTIONS[key], ['other','אחר – פרטו','أخرى – وضّحوا']]) {
        const input = element('input', { type:multi?'checkbox':'radio', name:key+'Option', value:id, checked:ids().includes(id), disabled:readOnly });
        input.addEventListener('change', () => {
          if (multi) {
            const selected = new Set(ids());
            if (input.checked) selected.add(id); else selected.delete(id);
            state.options[key] = [...selected];
          } else if (input.checked) state.options[key] = id;
          if (detail) detail.hidden = !(alwaysDetail || state[key] || ids().includes('other'));
          changed();
        });
        const symbol = key === 'shape' ? shapeSymbols[id] : key === 'size' ? sizeSymbols[id] : '';
        const visual = symbol ? element('span', {className:'bio-choice-symbol bio-visual-'+key+' bio-size-'+id, textContent:key==='size'?'':symbol, ariaHidden:'true'}) : null;
        group.append(element('label', {}, [input, ...(visual?[visual]:[]), element('span', {textContent:t(he,ar)})]));
      }
      return element('div', { className: 'bio-choice' }, [group, ...(detail?[detail]:[])]);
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
    function materialControl(entry) {
      const label = t('חומר','المادة');
      const select = element('select',{name:'materialChoice',disabled:readOnly,ariaLabel:label});
      const materials = ['פלסטיק','מתכת','עץ','גומי','סיליקון','בד','זכוכית','קרטון'];
      const arabic = ['بلاستيك','معدن','خشب','مطاط','سيليكون','قماش','زجاج','كرتون'];
      const values = materials.map((he,i)=>t(he,arabic[i]));
      select.append(new Option(t('בחרו חומר','اختاروا مادة'),''));
      values.forEach(value=>select.append(new Option(value,value)));
      select.append(new Option(t('אחר – פרטו','أخرى – وضّحوا'),'__other'));
      select.value = entry.material && !values.includes(entry.material) ? '__other' : entry.material || '';
      const detail = textField(t('חומר נוסף','مادة أخرى'),entry,'material',changed,{readOnly,lines:1,max:100});
      detail.hidden = select.value !== '__other';
      select.addEventListener('change',()=>{if(select.value==='__other'){detail.hidden=false;detail.querySelector('input,textarea').focus();}else{entry.material=select.value;detail.querySelector('input,textarea').value=entry.material;detail.hidden=true;changed();}});
      return element('div',{className:'bio-material-control'},[element('label',{className:'module-field'},[label,select]),detail]);
    }
    function renderParts() {
      rows.replaceChildren(...state.parts.map((entry, i) => {
      const extraProperty = textField(t('תכונה נוספת','خاصية إضافية'),entry,'propertyOther',changed,{readOnly,lines:1,max:100});
      extraProperty.hidden = !entry.properties?.includes('other') && !entry.propertyOther;
      return element('div', { className: 'bio-part bio-product-part' }, [
        textField(names[0], entry, 'name', changed, { lines: 1, max: 100, readOnly }),
        textField(names[1], entry, 'role', changed, { lines: 2, max: 250, readOnly }),
        materialControl(entry),
        element('fieldset', { className: 'bio-choice-grid' }, [
          element('legend', { textContent: t('תכונות החומר', 'خصائص المادة') }),
          ...MATERIAL_PROPERTIES.map(([id, he, ar]) => check(t(he, ar), materialPropertyIds(entry).includes(id), selected => {
            const properties = new Set(materialPropertyIds(entry));
            if (selected) properties.add(id);
            else properties.delete(id);
            entry.properties = [...properties];
            extraProperty.hidden = !properties.has('other') && !entry.propertyOther;
            changed();
          }, readOnly)),
        ]),
        ...(entry.materialReason ? [optional(t('הסבר שנשמר בעבר (רשות)', 'شرح محفوظ سابقًا (اختياري)'), [textField(t('התאמת החומר', 'ملاءمة المادة'), entry, 'materialReason', changed, { lines: 1, max: 250, readOnly })])] : []),
        extraProperty,
        ...(readOnly ? [] : [action('🗑', () => {
          if (!window.confirm(t('להסיר את החלק הזה?', 'هل تريدون إزالة هذا الجزء؟'))) return;
          state.parts.splice(i, 1);
          renderParts();
          changed();
        }, {className:'shell-btn bio-remove-part',title:t('הסרת חלק','إزالة الجزء'),ariaLabel:t('הסרת חלק','إزالة الجزء')})]),
      ]); }));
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
      ], missing)]),
      review,
      section(t('מהטבע לחיים', 'من الطبيعة إلى الحياة'), [
        element('p', { textContent: t('בחרו שני תחומים והציעו פתרון לכל בעיה.', 'اختاروا مجالين واقترحوا حلًا لكل مشكلة.') }),
        areaRows,
      ]),
      section(t('חושבים כמו ממציאים', 'نفكّر كمخترعين'), [
        finalIdea,
        ...(source.idea || state.ideaUpdate || state.ideaReason || research.state.decisionReason ? [optional(t('פרטי הרעיון', 'تفاصيل الفكرة'), [
          field('ideaUpdate', { placeholder: source.idea }), field('ideaReason', { placeholder: research.state.decisionReason }),
        ])] : []),
        problem, field('need'), choice('audience'),
        question, questionHint,
        ...(!readOnly ? [action(t('הציעו שאלת חקר לפי הרעיון', 'اقترحوا سؤال بحث حسب الفكرة'), () => {
          const next = suggest(ideas.find(idea => idea.id === selectedId()));
          if (!next) return;
          if (state.researchQuestion && state.researchQuestion !== state.suggestedQuestion && !window.confirm(t('להחליף את שאלת החקר הקיימת בהצעה חדשה?', 'هل تريدون استبدال سؤال البحث الحالي باقتراح جديد؟'))) return;
          state.researchQuestion = next; state.suggestedQuestion = next; questionInput.value = next; questionHint.hidden=true; changed();
        })] : []),
        optional(t('סוג הבעיה (רשות)', 'نوع المشكلة (اختياري)'), [choice('problemCategory')]),
      ]),
      section(t('מתכננים את ההמצאה', 'نخطّط للاختراع'), [
        field('name', { lines: 1, max: 100 }),
        textField(t('סוג המוצר (לדוגמה: נעל)', 'نوع المنتج (مثلًا: حذاء)'),
          state, 'productType', changed, { readOnly, lines: 1, max: 60 }),
        choice('function'),
        choice('howWorks', false), field('usageSteps'), field('howWorks'),
        choice('where'), choice('when'), choice('natureLink'),
        optional(t('פרטי פעולה נוספים (רשות)', 'تفاصيل إضافية عن العمل (اختياري)'), [choice('solutionType'), textField(t('מה גורם למוצר לפעול?', 'ما الذي يجعل المنتج يعمل؟'), state, 'physicalMechanism', changed, { readOnly, lines: 1 })]),
        rows, ...(!readOnly ? [action(t('＋ הוספת חלק', '＋ إضافة جزء'), () => {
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
        ...['shape', 'size', 'texture'].map(key => choice(key)),
        choice('color', false),
        (() => {
          const notes = {colorDetails:colorNotes(state)};
          const colorField = textField(t('פירוט צבעים וגוונים (רשות)','تفاصيل الألوان ودرجاتها (اختياري)'),notes,'colorDetails',()=>{state.legacyColor ??= state.color;state.colorIds ??= paletteIds(state);state.color='';state.colorDetails=notes.colorDetails;changed();},{readOnly,lines:2,max:350});
          const group = element('fieldset',{className:'bio-palette'},[element('legend',{textContent:t('בחרו את צבעי המוצר','اختاروا ألوان المنتج')})]);
          PALETTE.forEach(([id,he,ar,hex])=>{
            const input = element('input',{type:'checkbox',name:'colorIds',value:id,checked:paletteIds(state).includes(id),disabled:readOnly});
            const swatch = element('span',{className:'bio-swatch'}); swatch.style.backgroundColor=hex;
            input.addEventListener('change',()=>{
              const ids = new Set(paletteIds(state));
              if (input.checked) ids.add(id);
              else ids.delete(id);
              if (state.colorIds === undefined) state.paletteSourceText = state.color ?? '';
              state.colorIds = [...ids];
              changed();
            });
            group.append(element('label',{},[input,swatch,element('span',{textContent:t(he,ar)})]));
          });
          return element('div',{},[group,colorField]);
        })(),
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
    refreshSummary = () => {
      if (!reviewSummary.open) return;
      reviewSummary.querySelector('.bio-summary-groups')?.remove();
      const groups = element('div',{className:'bio-summary-groups'});
      for (const [title,keys] of [[t('הרעיון והצורך','الفكرة والحاجة'),['problem','need','audience','researchQuestion']],[t('תכנון המוצר','تخطيط المنتج'),['name','productType','function','howWorks','usageSteps','where','when','solutionType','natureLink','physicalMechanism']],[t('עיצוב המוצר','تصميم المنتج'),['shape','size','texture','color','dimensions','appearanceOther']]]) {
        const pairs=keys.map(key=>[fields[key]?t(...fields[key]):({productType:t('סוג המוצר','نوع المنتج'),physicalMechanism:t('מנגנון הפעולה','آلية العمل'),dimensions:t('מידות','الأبعاد')})[key],key==='color'?productColors(state,ctx.language):productValue(state,key,ctx.language)]);
        groups.append(element('h3',{textContent:title}),summary(pairs.filter(([,value])=>value),'—'));
      }
      groups.append(element('h3',{textContent:t('חלקי המוצר והחומרים','أجزاء المنتج والمواد')}),summary(state.parts.map(part=>[part.name||'—',[part.role,describeMaterial(part,ctx.language),part.materialReason].filter(Boolean).join(' · ')]),'—'));
      reviewSummary.append(groups);
    };
    reviewSummary.addEventListener('toggle', refreshSummary);
    body.append(reviewSummary);
    const imaging = section(t('הופכים רעיון לתמונה', 'نحوّل الفكرة إلى صورة'));
    body.append(imaging);
    imaging.append(element('p',{textContent:t('סיימתם לאפיין את המוצר? עכשיו תוכלו להפוך את הרעיון להדמיה באמצעות בינה מלאכותית.','هل أنهيتم توصيف المنتج؟ الآن يمكنكم تحويل الفكرة إلى تصوّر بالذكاء الاصطناعي.')}));
    const imagingActions=element('div',{className:'bio-imaging-actions'});imaging.append(imagingActions,completeMessage);
    const navigation = element('nav', { className: 'bio-steps-nav', ariaLabel: t('שלבי האפיון', 'مراحل المواصفات') });
    body.querySelectorAll(':scope > section').forEach((step, index) => {
      step.id = 'product-step-' + (index + 1);
      navigation.append(element('a', { href: '#' + step.id, textContent: (index + 1) + ' · ' + step.querySelector('h2').textContent }));
    });
    body.querySelector('h1').after(navigation);
    const links = [...navigation.querySelectorAll('a')];
    const sections = [...body.querySelectorAll(':scope > section')];
    const activate = index => links.forEach((link,i)=> i===index ? link.setAttribute('aria-current','step') : link.removeAttribute('aria-current'));
    activate(0);
    links.forEach((link,i)=>link.addEventListener('click',()=>activate(i)));
    if ('IntersectionObserver' in window) { const observer = new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting);if(visible.length)activate(sections.indexOf(visible[0].target));},{rootMargin:'-15% 0px -65% 0px'}); sections.forEach(step=>observer.observe(step)); }
    if (!readOnly) {
      imagingActions.append(action(t('סיימנו להגדיר את המוצר', 'أنهينا تحديد المنتج'), async () => {
        if (!draw.isComplete(state, sources)) {
          completeMessage.textContent = t('השלימו את פרטי המוצר, את תפקיד החלקים ואת החומרים.',
            'أكملوا تفاصيل المنتج ووظائف الأجزاء والمواد.');
          return;
        }
        if (await finish()) completeMessage.textContent = t('האפיון נשמר והושלם.', 'حُفظت المواصفات واكتمل العمل.');
      }, {className:'shell-btn bio-finish-secondary'}));
    }
    imagingActions.append(action(t('ליצירת הדמיה', 'إلى إنشاء تصوّر'), async () => {
      if (await flush()) location.assign(moduleUrl('biomimicry-elementary', 'prompt') + '?mode=cloud&lang=' + ctx.language);
    }));
  };
  draw.describe = state => Object.entries(fields).map(([key, labels]) => [labels[ctx.language === 'ar' ? 1 : 0], key==='color'?productColors(state,ctx.language):productValue(state,key,ctx.language)]).filter(([,value])=>value);
  draw.isComplete = (state, { research }) =>
    new Set(productIdeas(state, research.state).filter(idea => idea.area &&
      (idea.area !== 'other' || idea.areaOther?.trim()) && idea.problem?.trim() && idea.idea?.trim()).map(idea => idea.area)).size >= 2 &&
    required.every(key => (key === 'color' ? productColors(state, ctx.language) : productValue(state, key, ctx.language))?.trim()) &&
    Boolean(state.researchQuestion?.trim() || research.state.researchQuestion?.trim()) &&

    required.every(key => ![state.options?.[key]].flat().includes('other') || state[key]?.trim()) && state.parts?.length > 0 && state.parts.every(part => part.name?.trim() && part.role?.trim() &&
      part.material?.trim() && (materialPropertyIds(part).length || part.materialReason?.trim()) &&
      (!part.properties?.includes('other') || part.propertyOther?.trim())) &&
    Boolean(productIdea(state, research.state)?.trim() || formatResearch(research.state, ctx.language).idea) &&
    (!research.revision || state.researchReviewedRevision === research.revision);
  return mountProject(root, ctx, 'product', ['research'], draw);
}
