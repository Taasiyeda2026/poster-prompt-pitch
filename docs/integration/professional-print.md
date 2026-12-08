# Professional poster PDF

In poster management, click **PDF לבית דפוס – 50×70 ס״מ**. The browser builds and downloads a single-page PDF with MediaBox, CropBox and TrimBox set to **500 × 700 mm**. The standard **PDF** button keeps the existing A4 `window.print` flow unchanged.

Above each class poster list, managers with professional-print permission also get **הפקת PDF כיתתי (X פוסטרים)**. It includes only submitted (non-draft, non-archived, non-deleted) posters for that activity id, ignores overview display filters, confirms the school/class/program, then opens one handoff window that captures posters serially and merges them with `pdf-lib` into a single multi-page 50×70 cm file.

Chrome and Edge print dialogs ignore custom CSS `@page` sizes and fall back to Letter/A4, so the professional path does not rely on the print dialog. It lays the A4 artboard onto a 50×70 cm sheet in the page, captures it at about 300 DPI, and writes the PDF with the vendored `pdf-lib` package. No external render service is required.

Staff role checks and the authenticated poster handoff are unchanged. Acceptance covers the downloaded file’s page boxes, effective image DPI, class merge page counts, and visual parity with the A4 layout.
