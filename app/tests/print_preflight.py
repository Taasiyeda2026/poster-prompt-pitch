"""Check the final PDF's page boxes, embedded fonts, vectors and placed image DPI."""

import math

import fitz

POINTS_PER_MM = 72 / 25.4


def require(condition, message):
    if not condition:
        raise ValueError(message)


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
        require(fonts and page.get_text().strip(), 'Expected embedded, extractable text')
        for xref, _, subtype, name, *_ in fonts:
            if subtype == 'Type3':
                # Type 3 subsets store their glyph programs directly in the PDF.
                embedded = doc.xref_get_key(xref, 'CharProcs')[0] in ('dict', 'xref')
            else:
                embedded = bool(doc.extract_font(xref)[3])
            require(embedded, f'Font is not embedded: {name}')
        dpi = []
        for image in page.get_image_info():
            a, b, c, d, _, _ = image['transform']
            if math.hypot(a, b) and math.hypot(c, d):
                dpi.append(round(72 * min(image['width']/math.hypot(a, b), image['height']/math.hypot(c, d)), 1))
        has_output_intent = doc.xref_get_key(doc.pdf_catalog(), 'OutputIntents')[0] != 'null'
        return {
            'pages': 1,
            'trim_mm': [500, 700],
            'embedded_fonts': sorted({font[3] for font in fonts}),
            'vector_paths': len(page.get_drawings()),
            'effective_image_dpi': dpi,
            'images_below_300_dpi': sum(value < 300 for value in dpi),
            'has_output_intent': has_output_intent,
            'pdfx4_certified': False,
        }
