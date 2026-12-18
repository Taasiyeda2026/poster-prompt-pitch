import {chromium} from 'playwright-core';

const fontOrigins = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

export async function renderPoster({appUrl, supabaseUrl, token, item, executablePath, args, runtime}) {
  const browser = await chromium.launch({executablePath, args, headless: true, timeout: 10000});
  try {
    const context = await browser.newContext({serviceWorkers: 'block', acceptDownloads: false});
    const origins = new Set([new URL(appUrl).origin, new URL(supabaseUrl).origin, ...fontOrigins]);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return origins.has(url.origin) ? route.continue() : route.abort();
    });
    await context.addInitScript(config => {
      if (config) window.posterCloudConfig = config;
    }, runtime || null);
    const parent = await context.newPage();
    await parent.goto(appUrl, {waitUntil: 'domcontentloaded', timeout: 12000});
    const popup = parent.waitForEvent('popup', {timeout: 8000});
    await parent.evaluate(async ({item, token}) => {
      const {openManagement} = await import('./core/cloud/management-handoff.js');
      const selection = item.activityId ? null : {posterId: item.posterId, mode: 'pdf-large'};
      const archive = item.activityId ? {...item, mode: 'pdf-large'} : null;
      openManagement(item.program, item.language, token, window, archive, selection);
    }, {item, token});
    const poster = await popup;
    let rejected = false;
    poster.on('dialog', async dialog => { rejected = true; await dialog.dismiss(); });
    try {
      await poster.waitForFunction(
        () => ['ready', 'failed', 'overflow'].includes(window.professionalPdfStatus),
        null, {timeout: 33000},
      );
    } catch {
      throw Object.assign(new Error('Poster did not become print ready'), {
        code: rejected ? 'poster_load_failed' : 'poster_render_timeout',
      });
    }
    const result = await poster.evaluate(() => {
      const status = window.professionalPdfStatus;
      if (status !== 'ready') return {status};
      const bytes = window.professionalPdfBytes;
      if (!(bytes instanceof Uint8Array) || !bytes.length) return {status: 'invalid'};
      const chunks = [];
      for (let offset = 0; offset < bytes.length; offset += 32768) {
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
      }
      const title = window.professionalPdfFileName?.replace(/\.pdf$/i, '') || document.title;
      return {status, title, data: btoa(chunks.join(''))};
    });
    if (result.status !== 'ready') {
      throw Object.assign(new Error('Poster PDF generation failed'), {
        code: result.status === 'overflow' ? 'poster_content_overflow'
          : result.status === 'invalid' ? 'poster_pdf_preflight_failed' : 'poster_load_failed',
      });
    }
    return {bytes: Buffer.from(result.data, 'base64'), title: result.title};
  } finally {
    await browser.close();
  }
}
