import { element } from '../contract.js';
import { action, check, mountProject, section } from './workspace.js';
import { speakerParts, speechInputs, speechSegments } from './speech-source.js';
import presentation from '../content/premium/presentation.json' with { type: 'json' };

const PRACTICE = [
  ['الصوت', 'تحدّثوا بصوت واضح وبسرعة مريحة وأبرزوا الكلمات المهمة.'],
  ['الحركة', 'قفوا بثبات وتحركوا عندما تساعد الحركة على شرح الفكرة.'],
  ['اليدان', 'استخدموا الإشارات لتوضيح الحجم أو للإشارة إلى جزء من الملصق.'],
  ['النظر', 'وزّعوا نظراتكم بين الحاضرين أثناء الشرح.'],
  ['الثقة', 'ابدؤوا بثبات وخذوا نفسًا قصيرًا قبل متابعة الحديث.'],
  ['الحماس', 'اشرحوا بحماس ما الذي تعلّمتموه ولماذا يهمّ الاختراع.'],
];

export function mountApprovedSpeech(root, ctx, pitchCard) {
  const { content, language, projectBinding } = ctx;
  const { poster } = projectBinding;
  const names = Array.isArray(poster.state?.participants) ? poster.state.participants
    .filter(name => typeof name === 'string' && name.trim()) : [];
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const inputs = speechInputs(poster, sources.research.state ?? {}, sources.product.state ?? {}, language);
    const segments = speechSegments(content, inputs, language);
    const speakers = speakerParts(segments, names);
    const approved = state.approvedSpeech ??= {};
    const edited = approved.edits ??= {};
    const practice = approved.practice ??= {};
    const source = {
      research: sources.research.revision, product: sources.product.revision,
      poster: poster.revision ?? 0,
    };
    const fresh = !approved.sourceRevisions ||
      Object.keys(source).every(key => source[key] === approved.sourceRevisions[key]);
    const status = element('p', { role: 'status', ariaLive: 'polite' });
    body.append(element('h1', { textContent: t('מפגש 10 · פיץ׳ ופרזנטציה', 'اللقاء ١٠ · العرض التقديمي') }),
      element('p', { textContent: t('ערכו את חלקי הפיץ׳, חלקו את התפקידים ותרגלו הצגה קבוצתית מול עמיתים.',
        'حرّروا أجزاء العرض، وزّعوا الأدوار وتدرّبوا على العرض الجماعي أمام زملائكم.') }));
    if (!fresh) body.append(element('p', { className: 'bio-review', textContent:
      t('תשובות המקור השתנו. בדקו את הנאום. העריכות שלכם נשמרו.',
        'تغيّرت إجابات المصدر. راجعوا الخطاب. حُفظت تعديلاتكم.') }));
    if (inputs.name?.trim().split(/\s+/).length > 4) {
      body.append(element('p', { role: 'note', textContent:
        t('בתבנית הנאום שם המוצר מוגבל לארבע מילים. אפשר לערוך אותו בנאום.',
          'في قالب الخطاب اسم المنتج محدود بأربع كلمات. يمكن تعديله في الخطاب.') }));
    }
    for (const [index, speaker] of speakers.entries()) {
      const name = speaker.name || t('תלמיד ' + (index + 1), 'طالب ' + (index + 1));
      const lines = speaker.lines.map(line => {
        const value = edited[line.id]?.[language] ?? line.text;
        return pitchCard(line.title, value, readOnly, text => {
          (edited[line.id] ??= {})[language] = text;
          approved.sourceRevisions ??= source;
          changed();
        }, { rows: 2, label: line.title + ' · ' + name });
      });
      body.append(section(name, lines));
    }
    body.append(element('details', { className: 'module-section' }, [
      element('summary', { textContent: 'ק.ת.י.מ.ב.ה · ' + t('תרגול ההצגה', 'التدرّب على العرض') }),
      element('p', { textContent: t('הציגו פעם אחת ברצף. בקשו מהקהל משוב על כל מיומנות ובחרו מה לתרגל שוב.',
        'قدّموا العرض مرة واحدة دون توقّف. اطلبوا ملاحظات حول كل مهارة واختاروا ما ستتدرّبون عليه مجددًا.') }),
      ...presentation.rules.map((rule, index) => section(t(rule.title, PRACTICE[index][0]), [
        element('p', { textContent: t(rule.lead, PRACTICE[index][1]) }),
        check(t('תרגלנו', 'تدرّبنا'), practice[rule.key], value => {
          practice[rule.key] = value;
          changed();
        }, readOnly),
      ])),

    ]), status);
    if (!readOnly) body.append(action(t('שמירה וסיום', 'حفظ وإنهاء'), async () => {
      approved.sourceRevisions = source;
      approved.reviewed = true;
      if (await finish()) status.textContent = t('הנאום נשמר.', 'حُفظ الخطاب.');
    }));
  };
  draw.describe = draft => Object.entries(draft.approvedSpeech?.edits ?? {}).filter(([, variants]) => variants[language]).map(([id, variants]) => [id, variants[language]]);
  return mountProject(root, ctx, 'pitch', ['research', 'product'], draw);
}
