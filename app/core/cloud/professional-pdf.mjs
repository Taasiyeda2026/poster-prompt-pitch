import { PDFDocument, PDFDict, PDFName } from '../../vendor/pdf-lib/pdf-lib-1.17.1.min.mjs';

const pointsPerMillimeter = 72 / 25.4;
const key = name => PDFName.of(name);

function verifyFonts(document) {
  let embedded = 0;
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(key('Type')) !== key('Font')) continue;
    const subtype = object.get(key('Subtype'));
    if (subtype === key('Type0')) continue; // Its CID font carries the descriptor.
    const descriptor = object.lookupMaybe(key('FontDescriptor'), PDFDict);
    const hasGlyphs = subtype === key('Type3') && object.lookupMaybe(key('CharProcs'), PDFDict)?.keys().length;
    const hasFontFile = descriptor && ['FontFile', 'FontFile2', 'FontFile3'].some(name => descriptor.has(key(name)));
    if (!hasGlyphs && !hasFontFile) throw Error('unembedded font');
    embedded++;
  }
  if (!embedded) throw Error('no embedded fonts');
}

export async function finalizeProfessionalPdf(bytes, title) {
  const document = await PDFDocument.load(bytes, {updateMetadata: false});
  if (title && document.getTitle() !== title) throw Error('unexpected poster title');
  if (document.getPageCount() !== 1) throw Error('expected one page');
  const [page] = document.getPages();
  const {x, y, width, height} = page.getMediaBox();
  if (page.getRotation().angle !== 0 || x !== 0 || y !== 0 ||
      Math.abs(width / pointsPerMillimeter - 500) >= .35 ||
      Math.abs(height / pointsPerMillimeter - 700) >= .35 ||
      page.node.Annots()?.size()) throw Error('unexpected print geometry or annotations');
  verifyFonts(document);
  const dimensions = [0, 0, 500 * pointsPerMillimeter, 700 * pointsPerMillimeter];
  page.setMediaBox(...dimensions);
  page.setCropBox(...dimensions);
  page.setTrimBox(...dimensions);
  page.node.delete(key('ArtBox'));
  page.node.delete(key('BleedBox'));
  if (title) document.setTitle(title);
  return document.save({useObjectStreams: false});
}
