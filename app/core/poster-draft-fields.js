/* global window */
window.PosterDraftFields = {
  identity(defaults, draft) {
    const provenance = { ...draft?.identityAuto };
    const automatic = new Map();
    for (const [id, labels] of Object.entries(defaults ?? {})) {
      const current = draft?.values?.[id];
      if (provenance[id] === false) continue;
      // Missing activity metadata is not evidence of a manual edit. Keep the
      // provenance unknown until authoritative defaults are available.
      if (!Object.values(labels).some(value => String(value ?? '').trim())) continue;
      if (!String(current ?? '').trim() || (typeof provenance[id] === 'string'
        ? current === provenance[id] : Object.values(labels).includes(current))) {
        automatic.set(id, labels);
      } else provenance[id] = false;
    }
    return {
      localize(language) {
        for (const [id, labels] of automatic) {
          const value = labels[language];
          if (!value) continue;
          document.getElementById(id).value = value;
          provenance[id] = value;
        }
      },
      edit(id) {
        if (!['poster-school', 'poster-class'].includes(id)) return;
        automatic.delete(id);
        provenance[id] = false;
      },
      state: () => ({ ...provenance }),
    };
  },

  backgroundUpload(gallery, arabic, onRead) {
    const label = document.createElement('label');
    label.textContent = arabic ? 'رفع خلفية' : 'העלאת רקע';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/avif';
    label.append(input);
    gallery.after(label);
    gallery.previousUpload?.remove();
    gallery.previousUpload = label;
    input.addEventListener('change', () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const status = document.getElementById('poster-background-status');
      const error = arabic ? 'اختاروا صورة مدعومة بحجم لا يتجاوز 8 ميغابايت.'
        : 'בחרו תמונה בפורמט נתמך בגודל של עד 8 MB.';
      if (!input.accept.split(',').includes(file.type) || file.size > 8 * 1024 * 1024) {
        status.textContent = error;
        return;
      }
      onRead((async () => {
        try {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          const image = new Image();
          image.src = data;
          await image.decode();
          return data;
        } catch {
          status.textContent = error;
          return null;
        }
      })());
    });
  },

  renderParticipants(count, wrap, size, names, arabic, placeholder, onInput) {
    const n = Math.max(1, parseInt(size) || 1);
    this.participantRows(count, n);
    count.value = String(n);
    const values = names.length ? names : Array.from(wrap.querySelectorAll('.prow input'), input => input.value);
    wrap.replaceChildren();
    for (let i = 0; i < n; i++) {
      const row = document.createElement('div');
      row.className = 'prow';
      const number = document.createElement('span');
      number.textContent = (arabic ? 'ط' : 'ת') + (i + 1);
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = placeholder;
      input.value = values[i] || '';
      input.setAttribute('aria-label', placeholder + ' ' + (i + 1));
      if (onInput) input.addEventListener('input', onInput);
      row.append(number, input);
      wrap.append(row);
    }
  },

  // Legacy groups can have more members than the original eight-row picker.
  participantRows(control, count) {
    const max = Math.max(8, count);
    while (control.options.length > max) control.remove(control.options.length - 1);
    for (let n = control.options.length + 1; n <= max; n++) control.add(new Option(n, n));
  },
};
