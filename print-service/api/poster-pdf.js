import chrome from '@sparticuz/chromium';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {renderPoster} from '../render.mjs';
import {canPrintProfessional} from '../../app/core/cloud/poster-print.js';

const productionApp = 'https://taasiyeda2026.github.io/poster-prompt-pitch/app/';
const productionSupabase = 'https://szinlhjuwyiyszdpsdop.supabase.co';
const programs = new Set([
  'spacetech', 'premium', 'rokhim-olam', 'biomimicry-elementary',
  'biomimicry-middle', 'artificial-intelligence', 'applied-ai',
]);
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const authPattern = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

function validItem(item) {
  return item && programs.has(item.program) && ['he', 'ar'].includes(item.language) &&
    typeof item.posterId === 'string' && idPattern.test(item.posterId) &&
    (item.activityId === undefined ||
      (typeof item.activityId === 'string' && /^[a-z0-9._:-]{1,128}$/i.test(item.activityId) &&
      (item.sourceSystem === 'central' ||
        (item.sourceSystem === 'spacetech' && item.program === 'spacetech'))));
}

async function authorize(base, apikey, authorization) {
  const headers = {apikey, Authorization: authorization, 'Content-Type': 'application/json'};
  const opts = {headers, cache: 'no-store', signal: AbortSignal.timeout(8000)};
  const [identity, actor] = await Promise.all([
    fetch(base + '/auth/v1/user', opts),
    fetch(base + '/rest/v1/rpc/get_current_app_user', {...opts, method: 'POST', body: '{}'}),
  ]);
  if (!identity.ok || !actor.ok) return false;
  const user = await identity.json();
  const data = await actor.json();
  const record = Array.isArray(data) ? data.length === 1 && data[0] : data;
  return Boolean(user.id && record?.auth_user_id === user.id && record.is_active === true &&
    canPrintProfessional(record.role));
}

export default async function handler(req, res) {
  const appUrl = process.env.POSTER_APP_URL || productionApp;
  const supabaseUrl = process.env.POSTER_SUPABASE_URL || productionSupabase;
  const apikey = process.env.POSTER_SUPABASE_KEY;
  if (req.headers.origin !== new URL(appUrl).origin) return res.status(403).end();
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    return res.status(204).end();
  }
  if (req.method !== 'POST') return res.status(405).end();
  const token = authPattern.exec(req.headers.authorization || '')?.[1];
  const fail = (status, code) => {
    console.warn('[poster-pdf]', code, status);
    return res.status(status).json({code});
  };
  if (!token || token.length > 8192) return fail(401, 'session_invalid');
  if (!validItem(req.body)) return fail(400, 'invalid_poster');
  if (!apikey) return fail(503, 'service_unavailable');
  let stage = 'authorization_failed';
  try {
    if (!await authorize(supabaseUrl, apikey, req.headers.authorization)) return fail(403, 'access_denied');
    stage = 'render_failed';
    const {bytes, title} = await renderPoster({
      appUrl, supabaseUrl, token,
      item: req.body,
      executablePath: process.env.CHROMIUM_PATH || await chrome.executablePath(),
      // Keep CORS active so storage requests carry their validated Origin.
      args: process.env.CHROMIUM_PATH ? [] : chrome.args.filter(arg => arg !== '--disable-web-security'),
      runtime: process.env.POSTER_SUPABASE_URL ? {url: supabaseUrl, publishableKey: apikey} : null,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(title + '.pdf'));
    function* chunks() {
      const body = Buffer.from(bytes);
      for (let offset = 0; offset < body.length; offset += 65536) {
        yield body.subarray(offset, offset + 65536);
      }
    }
    await pipeline(Readable.from(chunks()), res);
  } catch (error) {
    const allowed = new Set(['poster_content_overflow', 'poster_load_failed', 'poster_render_timeout', 'poster_pdf_preflight_failed']);
    const code = allowed.has(error?.code) ? error.code : stage;
    if (res.headersSent) { console.warn('[poster-pdf]', code); res.destroy(); }
    else return fail(502, code);
  }
}
