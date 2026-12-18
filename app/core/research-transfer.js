/** Keep the last automatic value separate from any answer students edited. */
export function transferResearchAnswers(draft, candidates, limits, fallback = {}) {
  const values = { ...draft.values };
  const previous = draft.researchTransfer ?? {};
  const imported = { ...fallback, ...previous.imported };
  const edited = previous.edited ?? {};
  const suggestions = {};
  for (const [id, answer] of Object.entries(candidates)) {
    if (!answer || edited[id]) continue;
    const current = values[id] ?? '';
    if (current === answer) continue;
    const untouched = current === (imported[id] ?? '');
    if (!untouched || (limits[id] && answer.length > limits[id])) {
      suggestions[id] = answer;
      continue;
    }
    values[id] = answer;
    imported[id] = answer;
  }
  return { ...draft, values, researchTransfer: { ...previous, imported, edited }, researchSuggestions: suggestions };
}

export function recordProposalImports(before, after) {
  const imported = { ...after.researchTransfer?.imported };
  for (const [id, answer] of Object.entries(after.values)) {
    if (!before.values?.[id] && answer) imported[id] = answer;
  }
  return { ...after, researchTransfer: { ...after.researchTransfer, imported } };
}

/** The original text stays in research. This control lets students reuse or shorten it as a whole. */
function addResearchSuggestions(container, suggestions, language, onEdit) {
  const ar = language === 'ar';
  for (const [id, answer] of Object.entries(suggestions)) {
    const field = document.getElementById('panel-' + id);
    const counter = document.getElementById('panel-counter-' + id);
    if (!field || field.readOnly || !counter || !container.contains(field) ||
        counter.previousElementSibling?.dataset.researchSuggestion === id) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pb sec';
    button.dataset.researchSuggestion = id;
    button.textContent = ar ? 'استخدام إجابة البحث' : 'שימוש בתשובת החקר';
    button.addEventListener('click', () => {
      const limit = field.maxLength;
      const message = limit > 0
        ? (ar ? `راجعوا الإجابة واختصروها عند الحاجة إلى ${limit} حرفًا.` : `בדקו את התשובה וקצרו אותה במידת הצורך עד ${limit} תווים.`)
        : (ar ? 'راجعوا إجابة البحث قبل استخدامها.' : 'בדקו את תשובת החקר לפני השימוש בה.');
      const dialog = document.createElement('dialog');
      dialog.dir = 'rtl';
      dialog.lang = language;
      const form = document.createElement('form');
      form.method = 'dialog';
      const label = document.createElement('label');
      label.textContent = message;
      const input = document.createElement('textarea');
      input.rows = 6;
      input.cols = 44;
      input.dir = 'auto';
      input.value = answer;
      if (limit > 0) input.maxLength = limit;
      label.append(document.createElement('br'), input);
      const actions = document.createElement('p');
      const status = document.createElement('p');
      status.setAttribute('role', 'alert');
      const use = document.createElement('button');
      use.textContent = ar ? 'استخدام الإجابة' : 'שימוש בתשובה';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = ar ? 'إلغاء' : 'ביטול';
      cancel.addEventListener('click', () => dialog.close());
      actions.append(use, ' ', cancel);
      form.append(label, status, actions);
      dialog.append(form);
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (!input.value.trim() || (limit > 0 && input.value.length > limit)) {
          status.textContent = message;
          return;
        }
        if (field.isConnected) {
          onEdit(id);
          field.value = input.value;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          button.remove();
        }
        dialog.close();
      });
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      document.body.append(dialog);
      dialog.showModal();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    counter.before(button);
  }
}

export function watchResearchSuggestions(container, getSuggestions, language, onEdit) {
  const render = () => addResearchSuggestions(container, getSuggestions(), language(), onEdit);
  const observer = new MutationObserver(render);
  observer.observe(container, { childList: true, subtree: true });
  render();
  return () => observer.disconnect();
}
