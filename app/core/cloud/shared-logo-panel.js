import { schoolLogoRequest, schoolLogoMedia } from '../../spacetech/poster-cloud.js';
import { schoolLogoSearch } from './school-logo-search.js';

export function mountSharedLogoPanel(section, schools, access, getLanguage) {
  const L = (he, ar) => getLanguage() === 'ar' ? ar : he;
  section.replaceChildren();
  section.className = 'poster-school-logos';
  const label = section.appendChild(document.createElement('label'));
  label.append(L('בית ספר', 'المدرسة'));
  const select = label.appendChild(document.createElement('select'));
  const refreshOptions = schoolLogoSearch(section, label, select, schools, {
    isArabic: () => getLanguage() === 'ar', displayName: school => school.name,
  });
  const image = section.appendChild(document.createElement('img'));
  image.alt = L('לוגו בית הספר','شعار المدرسة');
  image.style.cssText = 'display:block;max-width:160px;max-height:100px;object-fit:contain;margin:12px auto';
  const uploadLabel = section.appendChild(document.createElement('label'));
  uploadLabel.append(L('העלאה או החלפה של לוגו', 'رفع الشعار أو استبداله'));
  const upload = uploadLabel.appendChild(document.createElement('input'));
  upload.type = 'file';
  upload.accept = 'image/png,image/jpeg,image/webp,image/gif,image/avif';
  const status = section.appendChild(document.createElement('p'));
  status.setAttribute('role', 'status');
  let revision = 0;
  const mediaFor = id => schoolLogoMedia(id, access, null, true, 'all');

  async function preview() {
    const current = ++revision;
    const school = schools.find(item => item.id === select.value);
    image.style.visibility = 'hidden';
    image.removeAttribute('src');
    upload.disabled = !school;
    upload.value = '';
    status.textContent = '';
    if (!school?.logo) return;
    try {
      const src = await mediaFor(school.id).download(school.logo);
      if (current === revision) {
        image.src = src;
        image.style.visibility = 'visible';
      }
    } catch {
      if (current === revision) status.textContent = L('לא ניתן לטעון את הלוגו.', 'تعذّر تحميل الشعار.');
    }
  }

  select.addEventListener('change', preview);
  upload.addEventListener('change', async () => {
    const school = schools.find(item => item.id === select.value);
    const file = upload.files?.[0];
    if (!school || !file) return;
    if (file.size > 8388608 || !upload.accept.split(',').includes(file.type)) {
      status.textContent = L('יש לבחור תמונה עד 8 MB.', 'اختر صورة حتى 8 MB.');
      return;
    }
    const search = section.querySelector('input[type=search]');
    search.disabled = upload.disabled = select.disabled = true;
    try {
      const source = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const hash = await mediaFor(school.id).upload(source);
      await schoolLogoRequest('set', {schoolId:school.id, hash}, access, true, 'all');
      school.logo = hash;
      refreshOptions();
      await preview();
      status.textContent = L('הלוגו נשמר.', 'تم حفظ الشعار.');
    } catch {
      status.textContent = L('לא ניתן לשמור את הלוגו.', 'تعذّر حفظ الشعار.');
    } finally {
      search.disabled = upload.disabled = select.disabled = false;
    }
  });
  void preview();
}
