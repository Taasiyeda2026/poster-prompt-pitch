import {appBasePath} from '../base-path.js';

export function professionalPdfLabel(label) {
  return label('PDF לבית דפוס – 50×70 ס״מ', 'PDF للمطبعة – 50×70 سم');
}

export async function downloadProfessionalPoster(button, token, item, label) {
  if (button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    const config = await fetch(appBasePath() + 'cloud-runtime.json', {cache: 'no-store'});
    if (!config.ok) throw Error('network');
    const url = new URL((await config.json()).posterPrintUrl);
    if (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && url.hostname === '127.0.0.1' && location.hostname === '127.0.0.1')) throw Error('network');
    const response = await fetch(url, {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      body: JSON.stringify(item),
      signal: AbortSignal.timeout(65000),
    });
    if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf') throw Error('network');
    const name = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''(.+)$/i)?.[1];
    const href = URL.createObjectURL(await response.blob());
    const download = document.createElement('a');
    download.href = href;
    download.download = name ? decodeURIComponent(name) : 'poster-50x70.pdf';
    download.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch {
    alert(label('לא ניתן להפיק PDF לבית הדפוס. נסו שוב.', 'تعذّر إنشاء PDF للمطبعة. حاولوا مجددًا.'));
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}
