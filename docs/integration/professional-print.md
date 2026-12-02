# Professional poster PDF

In poster management, click **PDF לבית דפוס – 50×70 ס״מ**. The final file downloads directly. The standard **PDF** button opens the existing A4 print flow.

The print service is a dedicated Vercel project. It checks the Supabase staff account and role, then opens the existing staff-only poster handoff in a fresh headless Chromium context. Existing poster and archive RPCs authorize the specific poster. PDF generation keeps the original rendering and corrects MediaBox, CropBox and TrimBox to 500 × 700 mm after checking for embedded fonts. The server streams the PDF, holds no persistent copy, and uses the same Supabase user session for media. The API accepts poster identifiers and never accepts arbitrary URLs or HTML.

The acceptance suite uses the production handler over loopback and checks direct browser downloads, dimensions, embedded fonts, A4 and role visibility. The PDF preserves source colors. PDF/X-4 certification still depends on a print-shop-approved output condition and separate conformance validation.

For source deployment, run `node print-service/deployment-source.mjs` and send the generated files array to the dedicated Vercel project's deployment API using Node.js 22. The package uses the same pdf-lib release as the browser fixtures. The public Supabase key comes from the application's existing configuration.
