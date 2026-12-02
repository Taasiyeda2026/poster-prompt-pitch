// Prepare a standalone Vercel source payload when the project is not linked to GitHub.
import {readFile} from 'node:fs/promises';

const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const [handler, render, finalize, print, packageSource, vercel, runtime] = await Promise.all([
  read('./api/poster-pdf.js'), read('./render.mjs'), read('../app/core/cloud/professional-pdf.mjs'),
  read('../app/core/cloud/poster-print.js'), read('./package.json'), read('./vercel.json'),
  read('../app/cloud-runtime.json'),
]);
const dependencies = JSON.parse(packageSource);
dependencies.dependencies['pdf-lib'] = '1.17.1';
const files = {
  'api/poster-pdf.js': handler
    .replace('../../app/core/cloud/poster-print.js', '../poster-print.js')
    .replace('process.env.POSTER_SUPABASE_KEY', 'process.env.POSTER_SUPABASE_KEY || ' +
      JSON.stringify(JSON.parse(runtime).publishableKey)),
  'render.mjs': render.replace('../app/core/cloud/professional-pdf.mjs', './professional-pdf.mjs'),
  'professional-pdf.mjs': finalize.replace('../../vendor/pdf-lib/pdf-lib-1.17.1.min.mjs', 'pdf-lib'),
  'poster-print.js': print,
  'package.json': JSON.stringify(dependencies),
  'vercel.json': vercel,
};
process.stdout.write(JSON.stringify(Object.entries(files).map(([file, data]) => ({file, data, encoding: 'utf-8'}))));
