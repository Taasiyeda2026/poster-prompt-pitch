import { element } from '../contract.js';
import { action, formatResearch, mountProject, section, textField } from './workspace.js';
import { renderPosterImport } from './poster-import.js';
export { validate, serialize, restore, renderPrint } from './workspace.js';

const PARTS = {
  opening: ['פתיחה', 'المقدمة'],
  nature: ['השראה מהטבע', 'الإلهام من الطبيعة'],
  problem: ['הבעיה והצורך', 'المشكلة والحاجة'],
  audience: ['קהל היעד', 'الفئة المستهدفة'],
  solution: ['הפתרון שלנו', 'حلّنا'],
  demonstration: ['הדגמה', 'العرض التوضيحي'],
  innovation: ['מה חדש ברעיון?', 'ما الجديد في الفكرة؟'],
  closing: ['סיום', 'الخاتمة'],
};

const KATIMBA = [
  ['קול', 'الصوت', 'דברו בקול ברור ובקצב נוח כדי שכולם ישמעו.', 'تكلّموا بوضوح وبسرعة مريحة حتى يسمعكم الجميع.'],
  ['תנועה', 'الحركة', 'עמדו ביציבות וזוזו כשצריך כדי לעזור להסבר.', 'قفوا بثبات وتحرّكوا عند الحاجة لتوضيح الشرح.'],
  ['ידיים', 'اليدان', 'השתמשו בידיים כדי להמחיש רעיון או להדגיש נקודה.', 'استخدموا أيديكم لتوضيح الفكرة أو إبراز نقطة مهمة.'],
  ['מבט', 'النظر', 'הסתכלו על הקהל ושתפו אנשים שונים במבט.', 'انظروا إلى الجمهور وحافظوا على التواصل البصري مع أشخاص مختلفين.'],
  ['ביטחון', 'الثقة', 'תרגלו יחד, נשמו עמוק וסמכו על ההכנה שלכם.', 'تدرّبوا معًا وتنفسوا بعمق وثقوا باستعدادكم.'],
  ['התלהבות', 'الحماس', 'הראו לקהל מה מסקרן אתכם ברעיון שלכם.', 'أروا الجمهور ما يثير اهتمامكم في فكرتكم.'],
];

const compact = values => values.filter(Boolean).join(' · ');

function suggestions(research, product, lang, t) {
  const source = formatResearch(research, lang);
  return {
    opening: product.name ? t(`שלום, היום נציג את ${product.name}.`, `مرحبًا، سنعرض اليوم ${product.name}.`) : '',
    nature: compact([source.organism, source.system, source.mechanism, source.principle]),
    problem: compact([product.problem, product.need]),
    audience: compact([product.audience, product.where, product.when]),
    solution: compact([product.ideaUpdate || source.idea, product.function, product.howWorks, product.natureLink]),
    demonstration: product.usageSteps,
    innovation: product.uniqueness,
    closing: compact([research.summary, t('תודה על ההקשבה.', 'شكرًا لإصغائكم.')]),
  };
}

function participants(poster, t) {
  const names = (poster.participants?.length ? poster.participants
    : (poster.values?.['poster-students'] ?? '').split(/[,\n]/)).map(name => String(name).trim());
  if (!names.filter(Boolean).length) return [t('מציג/ה 1', 'المقدّم ١')];
  return names.map((name, i) => name || t(`מציג/ה ${i + 1}`, `المقدّم ${i + 1}`));
}

export async function mount(root, ctx) {
  let mounted;
  let importing;
  const pendingImport = event => {
    if (!importing) return;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', pendingImport);
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    state.sections ??= {};
    state.speakers ??= {};
    const names = participants(ctx.projectBinding.poster.state, t);
    const suggested = suggestions(sources.research.state, sources.product.state, ctx.language, t);
    const script = element('div', { className: 'bio-pitch-script' });
    const complete = element('p', { role: 'status' });
    const caution = element('p', { className: 'bio-review', hidden: true });
    const keys = Object.keys(PARTS);
    const defaultSpeaker = index => Math.floor(index * names.length / keys.length);
    const speaker = (key, index) => state.speakers[key] < names.length && state.speakers[key] >= 0
      ? state.speakers[key] : defaultSpeaker(index);
    function drawScript() {
      script.replaceChildren(...keys.map((key, i) => {
        const chooser = element('select', { disabled: readOnly });
        names.forEach((name, index) => chooser.append(new Option(name, String(index))));
        chooser.value = String(speaker(key, i));
        chooser.addEventListener('change', () => {
          state.speakers[key] = Number(chooser.value);
          changed();
        });
        return section(t(...PARTS[key]), [
          element('label', { className: 'module-field' }, [t('מי מציג?', 'من سيقدّم؟'), chooser]),
          textField(t('מה נגיד לקהל?', 'ماذا سنقول للجمهور؟'), state.sections, key, changed, {
            lines: 4, max: 3000, placeholder: suggested[key], readOnly,
          }),
        ]);
      }));
    }
    drawScript();

    const rehearsal = element('div', { className: 'bio-rehearsal', hidden: true, tabIndex: -1 });
    function practice(index = 0) {
      const key = keys[index];
      rehearsal.hidden = false;
      rehearsal.replaceChildren(element('h3', { textContent: t(...PARTS[key]) }),
        element('p', { textContent: names[speaker(key, index)] }),
        element('p', { className: 'bio-source', textContent: state.sections[key] || t('הוסיפו משפט לחלק הזה.', 'أضيفوا جملةً لهذا الجزء.') }),
        action(t('החלק הקודם', 'الجزء السابق'), () => practice(index - 1), { disabled: index === 0 }),
        action(t('החלק הבא', 'الجزء التالي'), () => practice(index + 1), { disabled: index === keys.length - 1 }),
        action(t('סיום תרגול', 'إنهاء التدريب'), () => { rehearsal.hidden = true; }));
      rehearsal.focus();
    }
    const transfer = renderPosterImport(ctx, {
      research: sources.research.state, product: sources.product.state, prompt: sources.prompt.state,
    }, t, readOnly, async () => {
      if (await mounted.flush()) ctx.navigate('poster');
    }, work => {
      importing = work.finally(() => { importing = null; });
      return importing;
    });
    const noteSource = () => {
      const revisions = state.sourceRevisions;
      caution.hidden = !revisions || ['research','product','prompt'].every(id => revisions[id] === sources[id].revision);
      caution.textContent = t('החקר, האפיון או ההדמיות השתנו. בדקו שההצגה שלכם עדיין מתאימה.',
        'تغيّر البحث أو المواصفات أو الصور. راجعوا العرض للتأكّد من ملاءمته.');
    };
    noteSource();
    body.append(
      element('h1', { textContent: t('מפגש 9 · פוסטר ופיץ׳', 'اللقاء ٩ · الملصق والعرض') }),
      transfer,
      section(t('כללי ק.ת.י.מ.ב.ה', 'قواعد العرض الواضح'), [
        element('ul', {}, KATIMBA.map(([he, ar, heTip, arTip]) => element('li', {}, [
          element('strong', { textContent: t(he, ar) + ' · ' }), t(heTip, arTip),
        ]))),
      ]),
      section(t('נאום ההצגה שלנו', 'نصّ عرضنا'), [
        caution,
        ...(readOnly ? [] : [action(t('מילוי טיוטת פיץ׳ מהנתונים השמורים', 'إنشاء مسوّدة عرض من البيانات المحفوظة'), () => {
          keys.forEach((key, i) => {
            if (!state.sections[key] && suggested[key]) state.sections[key] = suggested[key];
            state.speakers[key] = speaker(key, i);
          });
          state.sourceRevisions = Object.fromEntries(['research','product','prompt'].map(key => [key, sources[key].revision]));
          noteSource();
          changed();
          drawScript();
        })]),
        script,
        action(t('תרגול ההצגה', 'التدرّب على العرض'), () => practice()), rehearsal,
        ...(readOnly ? [] : [action(t('הפיץ׳ מוכן', 'العرض جاهز'), async () => {
          if (!keys.every(key => state.sections[key]?.trim()) ||
              new Set(keys.map(speaker)).size < names.length) {
            complete.textContent = t('השלימו את חלקי הנאום וחלקו אותם בין כל חברי הקבוצה.',
              'أكملوا أجزاء النص ووزّعوها على جميع أفراد المجموعة.');
            return;
          }
          state.sourceRevisions = Object.fromEntries(['research','product','prompt'].map(key => [key, sources[key].revision]));
          noteSource();
          if (await finish()) complete.textContent = t('הפיץ׳ נשמר ומוכן להצגה.', 'حُفظ العرض وأصبح جاهزًا.');
        }), complete]),
      ]),
    );
    if (location.hash === '#poster-import') transfer.scrollIntoView();
  };
  draw.isComplete = state => Object.keys(PARTS).every(key => state.sections?.[key]?.trim());
  draw.describe = state => Object.entries(state.sections ?? {}).map(([key, text]) => [PARTS[key]?.[ctx.language === 'ar' ? 1 : 0] ?? key, text]);
  mounted = await mountProject(root, ctx, 'pitch', ['research', 'product', 'prompt'], draw);
  return {
    async flush() {
      await importing;
      return mounted.flush();
    },
    dispose() {
      mounted.dispose();
      window.removeEventListener('beforeunload', pendingImport);
    },
  };
}
