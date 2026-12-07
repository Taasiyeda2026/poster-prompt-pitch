import {appBasePath} from '../base-path.js';

export function professionalPdfLabel(label) {
  return label('PDF לבית דפוס – 50×70 ס״מ', 'PDF للمطبعة – 50×70 سم');
}

export function professionalPdfErrorMessage(code, label) {
  const messages = {
    session_invalid: ['פג תוקף החיבור. התחברו מחדש למערכת.', 'انتهت صلاحية الجلسة. سجّلوا الدخول مجددًا.'],
    access_denied: ['אין הרשאה להפקת הפוסטר המבוקש. התחברו מחדש ובדקו את ההרשאות.', 'لا توجد صلاحية لإنتاج الملصق المطلوب.'],
    invalid_poster: ['פרטי הפוסטר אינם תקינים. פתחו אותו מחדש.', 'بيانات الملصق غير صالحة. افتحوه مجددًا.'],
    service_unavailable: ['שרת ההפקה אינו זמין כרגע.', 'خدمة الطباعة غير متاحة حاليًا.'],
    authorization_failed: ['לא ניתן לאמת את ההרשאות מול השרת.', 'تعذّر التحقق من الصلاحيات.'],
    poster_load_failed: ['טעינת הפוסטר להדפסה נכשלה. בדקו את התוכן ונסו שוב.', 'تعذّر تحميل الملصق للطباعة.'],
    poster_render_timeout: ['הכנת הפוסטר להדפסה חרגה מזמן ההמתנה.', 'انتهت مهلة إعداد الملصق للطباعة.'],
    poster_pdf_preflight_failed: ['הקובץ לא עבר בדיקת איכות לבית הדפוס.', 'لم يجتز الملف فحص جودة الطباعة.'],
    render_failed: ['שרת ההפקה לא הצליח ליצור את הקובץ.', 'تعذّر على الخادم إنشاء الملف.'],
    network: ['לא ניתן להתחבר לשרת ההפקה. בדקו את החיבור ונסו שוב.', 'تعذّر الاتصال بخدمة الطباعة.'],
  };
  const pair = Object.hasOwn(messages, code) ? messages[code] : messages.render_failed;
  return label(...pair) + ' (' + (Object.hasOwn(messages, code) ? code : 'render_failed') + ')';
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
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const fallback = ({401: 'session_invalid', 403: 'access_denied', 400: 'invalid_poster', 503: 'service_unavailable', 504: 'poster_render_timeout'})[response.status] || 'render_failed';
      throw Error(payload?.code || fallback);
    }
    if (response.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf') throw Error('render_failed');
    const name = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''(.+)$/i)?.[1];
    const href = URL.createObjectURL(await response.blob());
    const download = document.createElement('a');
    download.href = href;
    download.download = name ? decodeURIComponent(name) : 'poster-50x70.pdf';
    download.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch (error) {
    const code = ['TimeoutError', 'AbortError'].includes(error?.name) ? 'poster_render_timeout' : error instanceof TypeError ? 'network' : error?.message;
    alert(professionalPdfErrorMessage(code, label));
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}
