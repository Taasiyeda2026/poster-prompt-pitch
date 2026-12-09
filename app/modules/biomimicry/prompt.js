import { element } from '../contract.js';
import { action, check, formatResearch, mountProject, section, summary, textField } from './workspace.js';
import { projectMedia } from './media.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

export const VIEWS = {
  overview: ['מבט כללי', 'نظرة عامة'],
  usage: ['אופן השימוש', 'طريقة الاستخدام'],
  inspiration: ['השראה מהטבע', 'الإلهام من الطبيعة'],
};
const instructions = {
  overview: ['הציגו את המוצר בשלמותו, על רקע פשוט, כך שרואים את הצורה ואת כל החלקים.',
    'أظهر المنتج كاملًا على خلفية بسيطة توضح شكله وجميع أجزائه.'],
  usage: ['הציגו את אותו מוצר בפעולה במקום שבו משתמשים בו. הראו בבירור איך משתמשים בו.',
    'أظهر المنتج نفسه أثناء استخدامه في المكان المناسب، ووضّح طريقة استخدامه.'],
  inspiration: ['הציגו תקריב של החלק שמחקה את הטבע. המחישו את ההקבלה בין החלק לבין המנגנון באורגניזם.',
    'اعرض صورة مقرّبة للجزء الذي يحاكي الطبيعة، وبيّن علاقته بالآلية في الكائن الحي.'],
};
const evaluations = {
  function: ['ברור מה המוצר עושה', 'من الواضح ماذا يفعل المنتج'],
  usage: ['ברור איך משתמשים בו', 'طريقة الاستخدام واضحة'],
  nature: ['רואים את ההשראה מהטבע', 'يظهر الإلهام من الطبيعة'],
  appearance: ['המראה מתאים לאפיון', 'المظهر يناسب المواصفات'],
  consistent: ['כל התמונות מציגות את אותו מוצר', 'تعرض الصور كلها المنتج نفسه'],
};
const improvements = {
  shape: ['צורה', 'الشكل'], color: ['צבעים', 'الألوان'], materials: ['חומרים', 'المواد'],
  proportions: ['פרופורציות', 'التناسب'], usage: ['אופן השימוש', 'طريقة الاستخدام'],
  nature: ['הקשר לטבע', 'العلاقة بالطبيعة'], details: ['פרטים חסרים או מיותרים', 'تفاصيل ناقصة أو زائدة'],
  other: ['אחר', 'أخرى'],
};

const compact = parts => parts.filter(Boolean).join(' · ');

export function promptSource(research, product, language) {
  const source = formatResearch(research, language);
  return [
    [['המוצר', 'المنتج'], compact([product.name, product.ideaUpdate || source.idea])],
    [['מטרה', 'الهدف'], compact([product.problem, product.need, product.function])],
    [['קהל יעד', 'الفئة المستهدفة'], product.audience],
    [['הקשר ואופן שימוש', 'سياق الاستخدام وطريقته'], compact([product.where, product.when, product.howWorks, product.usageSteps])],
    [['חלקים', 'الأجزاء'], product.parts?.filter(p => p.name).map(p => compact([p.name, p.role])).join('; ')],
    [['חומרים', 'المواد'], compact([product.materials, product.materialsReason])],
    [['מראה', 'المظهر'], compact([product.shape, product.color, product.texture, product.size, product.appearanceOther])],
    [['הקשר למנגנון הביולוגי', 'العلاقة بالآلية الحيوية'],
      compact([source.organism, source.system, source.mechanism, source.principle, product.natureLink])],
  ];
}

export function generatePrompts(items, t, state, improve = false) {
  const details = items.filter(([, value]) => value).map(([labels, value]) => `${t(...labels)} – ${value}`).join('\n');
  const areas = Object.entries(improvements).filter(([key]) => state.improvements?.[key]).map(([, labels]) => t(...labels));
  const changes = compact([...areas, state.changes]);
  const update = improve && changes
    ? t(`שמרו על המוצר המקורי ושפרו לפי ההנחיות האלה: ${changes}`, `حافظ على فكرة المنتج الأصلية وحسّنها وفق هذه التعليمات: ${changes}`)
    : '';
  return Object.fromEntries(Object.entries(instructions).map(([slot, copy]) => [slot, [
    t('צרו הדמיה אחת של המוצר המתוכנן לפי האפיון הזה.', 'أنشئ صورة تصوّر المنتج المخطّط وفق هذه المواصفات.'),
    details,
    t(...copy),
    update,
    t('שמרו על אותם צורה, חומרים וצבעים בכל ההדמיות. אם יש תמונת ייחוס, היעזרו בה.', 'حافظ على الشكل والمواد والألوان نفسها في جميع الصور، واستخدم الصورة المرجعية إن توفّرت.'),
  ].filter(Boolean).join('\n\n')]));
}

export async function mount(root, ctx) {
  const media = projectMedia(ctx.projectBinding);
  const uploads = new Set();
  let mounted;
  const warn = event => {
    if (uploads.size) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', warn);
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const items = promptSource(sources.research.state, sources.product.state, ctx.language);
    state.prompts ??= {};
    state.history ??= [];
    state.images ??= {};
    state.imageHistory ??= [];
    state.evaluation ??= {};
    state.improvements ??= {};
    const status = element('p', { role: 'status', className: 'bio-prompt-status' });
    const cards = element('div', { className: 'bio-prompt-cards' });
    const versions = element('ol');
    const selected = element('div', { className: 'bio-image-history' });
    const revisionNotice = element('p', { className: 'bio-review' });
    function showNotice() {
      const changedUpstream = state.sourceRevisions &&
        (state.sourceRevisions.product !== sources.product.revision || state.sourceRevisions.research !== sources.research.revision);
      revisionNotice.hidden = !changedUpstream;
      revisionNotice.textContent = changedUpstream
        ? t('החקר או האפיון השתנו. תוכלו ליצור פרומפטים מעודכנים ולשמור את הקודמים.', 'تغيّر البحث أو المواصفات. يمكنكم إنشاء موجّهات محدّثة والاحتفاظ بالنسخ السابقة.')
        : '';
    }
    showNotice();

    function showPhoto(host, hash, copy, localFile) {
      host.replaceChildren();
      if (!hash) return;
      const img = element('img', { alt: copy });
      host.append(img);
      const load = localFile ? Promise.resolve(localFile) : media.read(hash);
      void load.then(file => {
        if (!img.isConnected) return;
        const url = URL.createObjectURL(file);
        img.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
        img.addEventListener('error', () => URL.revokeObjectURL(url), { once: true });
        img.src = url;
      }).catch(() => {
        host.textContent = t('לא ניתן להציג את התמונה כרגע.', 'تعذّر عرض الصورة حاليًا.');
      });
    }

    function showHistory() {
      versions.replaceChildren(...state.history.map((version, i) => {
        const details = element('details', {}, [
          element('summary', { textContent: t(`גרסה ${i + 1}`, `النسخة ${i + 1}`) }),
          summary(Object.entries(VIEWS).map(([slot, copy]) => [t(...copy), version.prompts[slot]]), '—'),
        ]);
        return element('li', {}, [details]);
      }));
    }

    function renderCards() {
      for (const [slot, labels] of Object.entries(VIEWS)) {
        const photo = element('div', { className: 'bio-photo' });
        const label = t(...labels);
        const copy = action(t('העתקת הפרומפט', 'نسخ الموجّه'), async () => {
          const text = state.prompts[slot];
          if (!text) return;
          try {
            await navigator.clipboard.writeText(text);
            status.textContent = t('הפרומפט הועתק.', 'نُسخ الموجّه.');
          } catch {
            status.textContent = t('סמנו והעתיקו את הטקסט משדה הפרומפט.', 'حدّدوا النص في حقل الموجّه وانسخوه.');
          }
        });
        const gemini = element('a', {
          className: 'shell-btn', href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener noreferrer',
          textContent: t('פתיחת Gemini', 'فتح Gemini'),
        });
        const file = element('input', {
          type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif',
        });
        file.addEventListener('change', () => {
          const selected = file.files?.[0];
          if (!selected || readOnly) return;
          file.disabled = true;
          status.textContent = t('מעלה תמונה…', 'جارٍ رفع الصورة…');
          const job = (async () => {
            try {
              const hash = await media.upload(selected);
              const current = state.images[slot];
              if (current && current !== hash && !state.imageHistory.some(entry => entry.slot === slot && entry.hash === current)) {
                state.imageHistory.push({ slot, hash: current });
              }
              state.images[slot] = hash;
              changed();
              if (!mounted || await mounted.flush()) {
                status.textContent = t('התמונה נשמרה בתיק הפרויקט.', 'حُفظت الصورة في ملف المشروع.');
              }
              showPhoto(photo, hash, label, selected);
              showImageHistory();
            } catch (error) {
              status.textContent = error.message === 'image'
                ? t('בדקו שזהו קובץ תמונה בגודל עד 8 מגה־בייט.', 'تأكّدوا أنه ملف صورة حجمه لا يتجاوز ٨ ميغابايت.')
                : t('העלאת התמונה נכשלה. נסו שוב.', 'تعذّر رفع الصورة. حاولوا مرة أخرى.');
            } finally {
              file.disabled = false;
              file.value = '';
            }
          })();
          uploads.add(job);
          void job.finally(() => uploads.delete(job));
        });
        const upload = element('label', { className: 'module-field' }, [
          element('span', { textContent: t('העלאת הדמיית מוצר', 'رفع صورة توضيحية للمنتج') }), file,
        ]);
        cards.append(section(label, [
          textField(t('פרומפט ל־Gemini', 'الموجّه لـ Gemini'), state.prompts, slot, changed, { lines: 9, max: 12000, readOnly }),
          element('div', { className: 'module-toolbar-row' }, [copy, gemini]),
          ...(readOnly ? [] : [upload]), photo,
        ]));
        showPhoto(photo, state.images[slot], label);
      }
    }
    function create(improve = false) {
      if (!sources.product.state.name?.trim() || !sources.product.state.function?.trim()) {
        status.textContent = t('השלימו את שם המוצר ואת התפקוד במפגש 7.', 'أكملوا اسم المنتج ووظيفته في اللقاء ٧.');
        return;
      }
      if (improve && !state.changes?.trim() && !Object.values(state.improvements).some(Boolean)) {
        status.textContent = t('בחרו מה לשפר או כתבו הנחיות לשיפור.', 'اختاروا ما تريدون تحسينه أو اكتبوا تعليمات للتحسين.');
        return;
      }
      const next = generatePrompts(items, t, state, improve);
      if (Object.values(state.prompts).some(Boolean) && Object.keys(VIEWS).some(key => state.prompts[key] !== next[key])) {
        state.history.push({ prompts: { ...state.prompts }, savedAt: new Date().toISOString() });
      }
      state.prompts = next;
      state.sourceRevisions = { research: sources.research.revision, product: sources.product.revision };
      changed();
      cards.replaceChildren();
      renderCards();
      showHistory();
      showNotice();
      status.textContent = t('שלושת הפרומפטים מוכנים לעריכה ולהעתקה.', 'الموجّهات الثلاثة جاهزة للتعديل والنسخ.');
    }

    function showImageHistory() {
      selected.replaceChildren();
      for (const previous of state.imageHistory) {
        const label = t(...(VIEWS[previous.slot] ?? VIEWS.overview));
        const photo = element('div', { className: 'bio-photo' });
        selected.append(section(label, [photo]));
        showPhoto(photo, previous.hash, label);
      }
    }
    showImageHistory();
    showHistory();
    renderCards();
    body.append(
      element('h1', { textContent: t('מפגש 8 · הדמיית המוצר', 'اللقاء ٨ · تصوير المنتج') }),
      section(t('האפיון שלנו', 'مواصفات منتجنا'), [
        summary(items.map(([copy, value]) => [t(...copy), value]), t('חסר באפיון', 'غير موجود في المواصفات')),
        action(t('חזרה להגדרת המוצר', 'العودة إلى تحديد المنتج'), async () => {
          await Promise.allSettled([...uploads]);
          if (await mounted.flush()) ctx.navigate('product');
        }),
        revisionNotice,
      ]),
      element('p', { textContent: t('צרו הדמיות ב־Gemini והעלו את התמונות לכאן. השתמשו בתמונה הראשונה כתמונת ייחוס לשתי הבאות.',
        'أنشئوا الصور في Gemini وارفعوها هنا. استخدموا الصورة الأولى مرجعًا للصورتين التاليتين.') }),
      status,
      ...(readOnly ? [] : [action(t('יצירת שלושה פרומפטים', 'إنشاء ثلاثة موجّهات'), () => create())]),
      cards,
      section(t('בדיקת ההדמיות', 'فحص الصور التوضيحية'), [
        ...Object.entries(evaluations).map(([key, labels]) => check(t(...labels), state.evaluation[key], value => {
          state.evaluation[key] = value;
          changed();
        }, readOnly)),
        textField(t('משוב שקיבלנו', 'الملاحظات التي تلقّيناها'), state, 'feedback', changed, { readOnly }),
      ]),
      section(t('מה נרצה לשפר?', 'ماذا نريد أن نحسّن؟'), [
        ...Object.entries(improvements).map(([key, labels]) => check(t(...labels), state.improvements[key], value => {
          state.improvements[key] = value;
          changed();
        }, readOnly)),
        textField(t('הנחיות לשיפור', 'تعليمات التحسين'), state, 'changes', changed, { readOnly }),
        ...(readOnly ? [] : [action(t('יצירת גרסה משופרת', 'إنشاء نسخة محسّنة'), () => create(true))]),
      ]),
      element('details', { className: 'module-section' }, [element('summary', {
        textContent: t('גרסאות פרומפט קודמות', 'النسخ السابقة من الموجّهات'),
      }), versions]),
      element('details', { className: 'module-section' }, [element('summary', {
        textContent: t('הדמיות קודמות', 'الصور السابقة'),
      }), selected]),
      ...(readOnly ? [] : [action(t('סיימנו את ההדמיות', 'أنهينا الصور التوضيحية'), async () => {
        await Promise.allSettled([...uploads]);
        if (!draw.isComplete(state, sources)) {
          status.textContent = t('שמרו שלושה פרומפטים ושלוש הדמיות ובדקו אותן.', 'احفظوا ثلاثة موجّهات وثلاث صور توضيحية وافحصوها.');
          return;
        }
        if (await finish()) status.textContent = t('מפגש ההדמיות הושלם.', 'اكتمل لقاء الصور التوضيحية.');
      })]),
    );
  };
  draw.isComplete = (state, { research, product }) =>
    Object.keys(VIEWS).every(key => state.prompts?.[key]?.trim() && state.images?.[key]) &&
    Object.keys(evaluations).every(key => state.evaluation?.[key]) &&
    state.sourceRevisions?.research === research.revision && state.sourceRevisions?.product === product.revision;
  draw.describe = state => Object.entries(state.prompts ?? {}).map(([key, text]) => [VIEWS[key]?.[ctx.language === 'ar' ? 1 : 0] ?? key, text]);
  mounted = await mountProject(root, ctx, 'prompt', ['research', 'product'], draw);
  return {
    async flush() {
      await Promise.allSettled([...uploads]);
      return mounted.flush();
    },
    dispose() {
      mounted.dispose();
      window.removeEventListener('beforeunload', warn);
    },
  };
}
