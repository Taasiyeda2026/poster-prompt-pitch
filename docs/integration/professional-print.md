# Professional poster PDF

In poster management, choose the professional PDF option, then use Chromium's **Save as PDF** with **Headers and footers** disabled. Select that saved PDF in the poster window to download the final file. The finalization runs locally in the browser under the existing management workflow.

The finalizer sets MediaBox, CropBox and TrimBox to 500 × 700 mm in PDF points. It checks the source is a one-page portrait proof with embedded fonts and no page annotations. It leaves the content and compressed image streams intact. The acceptance suite measures final page boxes, checks the fonts and visual layout, and records effective DPI for placed raster assets. Smaller source backgrounds or photos retain their original limitations.

The output retains the original colors and has no printer-specific output intent or PDF/X-4 certification. To deliver certified PDF/X-4, obtain the print shop's approved output condition and run a PDF/X-4-capable preflight with that profile. Do not assume that changing the page boxes alone creates a PDF/X file.

The browser PDF parser is the published pdf-lib 1.17.1 distribution from npm, vendored with its MIT license. The browser downloads the parser only when a professional proof is selected for finalization.
