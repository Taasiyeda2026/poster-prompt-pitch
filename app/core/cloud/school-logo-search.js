export function schoolLogoSearch(section, label, select, schools, {isArabic, displayName}) {
  const field = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'search';
  field.append(input);
  section.insertBefore(field, label);

  function render() {
    const arabic = isArabic();
    const prompt = arabic ? 'البحث عن مدرسة' : 'חיפוש בית ספר';
    input.placeholder = prompt;
    input.setAttribute('aria-label', prompt);
    const selected = select.value;
    const query = input.value.trim().toLocaleLowerCase();
    const matches = schools.filter(school =>
      [school.name, displayName(school), school.authority, school.institutionCode]
        .some(value => value != null && String(value).toLocaleLowerCase().includes(query)));
    const options = matches.map(school => {
      const suffix = school.logo ? '' : arabic ? ' · بلا شعار' : ' · ללא לוגו';
      return new Option(displayName(school) + suffix, school.id);
    });
    if (!options.length) options.push(new Option(arabic ? 'لا توجد نتائج' : 'אין תוצאות', ''));
    select.replaceChildren(...options);
    if (matches.some(school => school.id === selected)) select.value = selected;
    if (select.value !== selected) select.dispatchEvent(new Event('change'));
  }

  input.addEventListener('input', render);
  render();
  return render;
}
