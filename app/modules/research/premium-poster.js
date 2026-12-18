import { transferResearchAnswers } from '../../core/research-transfer.js';

const number = /^(?:(?:שלב|المرحلة|الخطوة)\s+)?([1-3١-٣۱-۳])[.)\-–:،]\s*(.+)$/u;
const normalizeDigit = digit => '١٢٣'.includes(digit) ? '١٢٣'.indexOf(digit) + 1
  : '۱۲۳'.includes(digit) ? '۱۲۳'.indexOf(digit) + 1 : Number(digit);

function numberedParts(answer) {
  const lines = answer.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 3) return [];
  const matches = lines.map(line => line.match(number));
  return matches.every((match, index) => match && normalizeDigit(match[1]) === index + 1)
    ? matches.map(match => match[2].trim()) : [];
}

function completedImprovements(answer) {
  // A plan is useful in research, but must not appear as a completed change.
  const done = /^(?:(?:לאחר המשוב|בעקבות המשוב|بعد الملاحظات)[,:،]?\s+)?(?:שיפרנו|שינינו|הוספנו|הסרנו|תיקנו|עדכנו|החלפנו|קיצרנו|הגדלנו|צמצמנו|حسّ?نّا|حسنا|عدّ?لنا|عدلنا|غيّرنا|غيرنا|أضفنا|أزلنا|حذفنا|أصلحنا|استبدلنا)\s/u;
  return [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(answer)]
    .map(({ segment }) => segment.trim())
    .filter(sentence => done.test(sentence) &&
      !/(?:\b(?:will|plan)\b|נרצה|בעתיד|מתכננים|טרם|עדיין לא|سنقوم|سوف|لم ن)/u.test(sentence))
    .join(' ');
}

export function prefillPremiumPoster(draft, questions) {
  const module = draft.modules?.research;
  const answers = (module?.state ?? module)?.answers ?? {};
  const answer = id => typeof answers[id] === 'string' ? answers[id].trim() : '';
  const join = (...parts) => [...new Set(parts.filter(Boolean))].join('\n');
  const requirements = numberedParts(answer(7));
  const use = numberedParts(answer(29));
  const candidates = {
    problem: answer(1),
    findings: answer(13) || answer(15),
    solution: join(answer(20), answer(24), answer(25)),
    requirements1: requirements[0] ?? answer(7),
    requirements2: requirements[1] ?? answer(25),
    use1: use[0], use2: use[1], use3: use[2],
    feedback: answer(35),
    improvement: completedImprovements(answer(36)),
  };
  return transferResearchAnswers(draft, candidates,
    Object.fromEntries(questions.map(({ id, maxLength }) => [id, maxLength])));
}
