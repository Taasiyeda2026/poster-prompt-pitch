"""Check the final PDF's page boxes and print-shop geometry."""

import math

import fitz

POINTS_PER_MM = 72 / 25.4


def require(condition, message):
    if not condition:
        raise ValueError(message)


def page_image_dpi(page):
    dpi = []
    for image in page.get_image_info():
        a, b, c, d, _, _ = image['transform']
        width_pt = math.hypot(a, b)
        height_pt = math.hypot(c, d)
        if width_pt and height_pt:
            dpi.append(round(72 * min(image['width'] / width_pt, image['height'] / height_pt), 1))
    return dpi


def preflight(data):
    with fitz.open(stream=data, filetype='pdf') as doc:
        require(len(doc) == 1, 'Expected one final page')
        page = doc[0]
        require(page.rotation == 0, 'Expected portrait orientation')
        for key in ('MediaBox', 'CropBox', 'TrimBox'):
            kind, raw = doc.xref_get_key(page.xref, key)
            require(kind == 'array', f'Missing {key}')
            coordinates = [float(point) / POINTS_PER_MM for point in raw.strip('[]').split()]
            require(len(coordinates) == 4 and all(
                abs(actual - expected) < .0001
                for actual, expected in zip(coordinates, (0, 0, 500, 700))
            ), f'Incorrect coordinates in {key}')
        for key in ('ArtBox', 'BleedBox'):
            require(doc.xref_get_key(page.xref, key)[0] == 'null', f'Unexpected {key}')
        require(not page.get_links() and page.first_annot is None, 'Unexpected links or annotations')
        fonts = page.get_fonts(full=True)
        dpi = page_image_dpi(page)
        text = page.get_text().strip()
        # Chromium print keeps vector text. The browser download path embeds one
        # full-page high-DPI raster because Chrome/Edge print dialogs ignore custom @page sizes.
        if fonts and text:
            for xref, _, subtype, name, *_ in fonts:
                if subtype == 'Type3':
                    embedded = doc.xref_get_key(xref, 'CharProcs')[0] in ('dict', 'xref')
                else:
                    embedded = bool(doc.extract_font(xref)[3])
                require(embedded, f'Font is not embedded: {name}')
            mode = 'vector'
        else:
            require(dpi and min(dpi) >= 290, f'Expected a >=300 DPI page image, got {dpi}')
            require(any(
                abs(image['bbox'][0]) < 1 and abs(image['bbox'][1]) < 1 and
                abs(image['bbox'][2] - page.rect.width) < 1 and
                abs(image['bbox'][3] - page.rect.height) < 1
                for image in page.get_image_info()
            ), 'Expected a full-page print image')
            mode = 'raster'
        has_output_intent = doc.xref_get_key(doc.pdf_catalog(), 'OutputIntents')[0] != 'null'
        return {
            'pages': 1,
            'trim_mm': [500, 700],
            'mode': mode,
            'embedded_fonts': sorted({font[3] for font in fonts}),
            'vector_paths': len(page.get_drawings()),
            'effective_image_dpi': dpi,
            'images_below_300_dpi': sum(value < 300 for value in dpi),
            'has_output_intent': has_output_intent,
            'pdfx4_certified': False,
        }
