import { element } from '../contract.js';
import { action, check, mountProject, section } from './workspace.js';
import { speakerParts, speechInputs, speechSegments } from './speech-source.js';
// Short bilingual adaptations of the six rules in the approved elementary specification.
const PRACTICE = [
  ['voice', 'ק · קול', 'الصوت', 'דברו בקול ברור ובקצב נוח, בלי ללחוש או לקרוא מהדף.', 'تحدّثوا بوضوح وبوتيرة مريحة، دون همس أو قراءة من الورقة.'],
  ['movement', 'ת · תנועה', 'الحركة', 'עמדו ביציבות ונועו מעט ובשליטה, כשהתנועה מסייעת להסבר.', 'قفوا بثبات وتحركوا باعتدال وبشكل مدروس.'],
  ['hands', 'י · ידיים', 'اليدان', 'השתמשו בידיים להמחשת הרעיון ולהדגשת נקודות חשובות.', 'استخدموا حركات اليدين لتوضيح الفكرة وإبراز النقاط المهمة.'],
  ['eyes', 'מ · מבט', 'النظر', 'הסתכלו על הקהל ושמרו על קשר עין.', 'انظروا إلى الجمهور وحافظوا على التواصل البصري.'],
  ['confidence', 'ב · ביטחון', 'الثقة', 'תרגלו יחד, נשמו ברוגע ועמדו ביציבות.', 'تدرّبوا معًا، وتنفسوا بهدوء وقفوا بثبات.'],
  ['energy', 'ה · התלהבות', 'الحماس', 'דברו באנרגיה והראו עניין ברעיון.', 'تحدّثوا بحيوية وأظهروا اهتمامكم بالفكرة.'],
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
    body.append(action(t('ק.ת.י.מ.ב.ה · פתיחת הפעילות המלאה', 'ص.ح.ي.ن.ث.ح · فتح النشاط الكامل'), () => {
      const page = language === 'ar' ? 'presentation-ar.html' : 'presentation.html';
      window.open(new URL('../../biomimicry-elementary/pitch/' + page, import.meta.url), '_blank');
    }));
    body.append(element('details', { className: 'module-section' }, [
      element('summary', { textContent: 'ק.ת.י.מ.ב.ה · ' + t('תרגול ההצגה', 'التدرّب على العرض') }),
      element('p', { textContent: t('הציגו פעם אחת ברצף. בקשו מהקהל משוב על כל מיומנות ובחרו מה לתרגל שוב.',
        'قدّموا العرض مرة واحدة دون توقّف. اطلبوا ملاحظات حول كل مهارة واختاروا ما ستتدرّبون عليه مجددًا.') }),
      ...PRACTICE.map(([key, title, titleAr, instruction, instructionAr]) => section(t(title, titleAr), [
        element('p', { textContent: t(instruction, instructionAr) }),
        check(t('תרגלנו', 'تدرّبنا'), practice[key], value => {
          practice[key] = value;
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
