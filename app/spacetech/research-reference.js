// Read directly from the saved worksheet. Preserve option order and every
// sub-answer without copying them into editable poster or wizard fields.
export function showResearchReference(before, answers, language) {
  document.getElementById('research-reference')?.remove();
  if (!answers) return;
  const details = document.createElement('details');
  details.id = 'research-reference';
  details.dir = 'rtl';
  const summary = document.createElement('summary');
  summary.textContent = language === 'ar' ? 'إجابات البحث' : 'תשובות החקר';
  details.append(summary);
  for (const line of window.researchSource[language].split('\n')) {
    const [number, title, ...parts] = line.split('|');
    if (!/^\d+$/.test(number)) continue;
    const rows = [];
    parts.forEach((part, index) => {
      const key = 'q' + number + '-' + index;
      const value = answers[key];
      if (/^[#%]/.test(part)) {
        const options = part.slice(1).split(';');
        rows.push(...[value].flat().map(i => options[i]), answers[key + '-other']);
      } else if (typeof value === 'string' && value.trim()) rows.push([part, value].filter(Boolean).join(' — '));
    });
    const text = rows.filter(Boolean).join('\n');
    if (!text) continue;
    const heading = document.createElement('strong');
    heading.textContent = number + '. ' + title;
    const paragraph = document.createElement('p');
    paragraph.style.whiteSpace = 'pre-wrap';
    paragraph.textContent = text;
    details.append(heading, paragraph);
  }
  if (details.children.length > 1) before.before(details);
}
