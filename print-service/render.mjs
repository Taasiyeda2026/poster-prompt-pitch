import {chromium} from 'playwright-core';
import {finalizeProfessionalPdf} from '../app/core/cloud/professional-pdf.mjs';

const fontOrigins = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

export async function renderPoster({appUrl, supabaseUrl, token, item, executablePath, args, runtime}) {
  const browser = await chromium.launch({executablePath, args, headless: true, timeout: 10000});
  try {
    const context = await browser.newContext({serviceWorkers: 'block'});
    const origins = new Set([new URL(appUrl).origin, new URL(supabaseUrl).origin, ...fontOrigins]);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return origins.has(url.origin) ? route.continue() : route.abort();
    });
    await context.addInitScript(config => {
      if (config) window.posterCloudConfig = config;
      window.print = () => { window.posterProofReady = true; };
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
      await poster.waitForFunction('window.posterProofReady === true', null, {timeout: 22000});
    } catch (error) {
      throw Object.assign(new Error('Poster did not become print ready'), {code: rejected ? 'poster_load_failed' : 'poster_render_timeout'});
    }
    const title = await poster.title();
    const proof = await poster.pdf({preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false});
    try {
      return {bytes: await finalizeProfessionalPdf(proof, title), title};
    } catch {
      throw Object.assign(new Error('PDF preflight failed'), {code: 'poster_pdf_preflight_failed'});
    }
  } finally {
    await browser.close();
  }
}
