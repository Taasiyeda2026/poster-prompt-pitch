import { element } from '../contract.js';
import { action, mountProject, section, summary } from './workspace.js';
import { speakerParts, speechInputs, speechSegments } from './speech-source.js';
import presentation from '../content/premium/presentation.json' with { type: 'json' };

const PRACTICE = [
  'الصوت', 'الحركة', 'اليدان', 'النظر', 'الثقة', 'الحماس',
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
    const source = {
      research: sources.research.revision, product: sources.product.revision,
      poster: poster.revision ?? 0,
    };
    const fresh = !approved.sourceRevisions ||
      Object.keys(source).every(key => source[key] === approved.sourceRevisions[key]);
    const status = element('p', { role: 'status', ariaLive: 'polite' });
    body.append(element('h1', { textContent: content.title[language] }));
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
      element('summary', { textContent: presentation.framework + ' · ' + t('תרגול ההצגה', 'التدرّب على العرض') }),
      element('ul', {}, presentation.rules.map((rule, index) => element('li', { textContent: t(rule.title, PRACTICE[index]) }))),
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
