// The isolated browser tests use the production handler over loopback.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import handler from './api/poster-pdf.js';

const runtime = JSON.parse(await readFile(process.argv[2], 'utf8'));
process.env.POSTER_SUPABASE_URL = runtime.url;
process.env.POSTER_SUPABASE_KEY = runtime.publishableKey;
process.env.POSTER_APP_URL = 'http://127.0.0.1:8056/app/';
if (process.env.POSTER_USE_BUNDLED_CHROMIUM === '1') delete process.env.CHROMIUM_PATH;
else process.env.CHROMIUM_PATH ||= '/usr/bin/chromium';
createServer(async (req, res) => {
  res.status = status => { res.statusCode = status; return res; };
  res.json = body => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify(body));
  };
  try {
    const parts = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 4096) return res.status(413).end();
      parts.push(chunk);
    }
    if (parts.length) req.body = JSON.parse(Buffer.concat(parts));
  } catch {
    res.status(400).end();
    return;
  }
  try {
    await handler(req, res);
  } catch {
    if (res.headersSent) res.destroy();
    else res.status(500).json({code: 'service_unavailable'});
  }
}).listen(8057, '127.0.0.1');
