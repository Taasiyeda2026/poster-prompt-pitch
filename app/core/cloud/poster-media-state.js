const slots = ['main', 'one', 'two', 'logo'];
const fileTypes = /^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i;
export const isPosterImage = source => typeof source === 'string' && fileTypes.test(source);

export async function encodePosterState(draft, media, existingMedia) {
  const { images, savedAt, design: { bgImage, ...design } = {}, ...state } = draft;
  const uploaded = await Promise.all(slots.filter(slot => isPosterImage(images?.[slot]))
    .map(async slot => [slot, await media.upload(images[slot])]));
  // Preserve existing storage references on unrelated edits. Background
  // files are never read from the editor, downloaded or uploaded.
  if (existingMedia?.background) uploaded.push(['background', existingMedia.background]);
  return { ...state, design, media: Object.fromEntries(uploaded) };
}

export async function decodePosterState(state = {}, media) {
  const { media: hashes = {}, images: legacyImages = {}, design: { bgImage, ...design } = {}, ...draft } = state;
  const decoded = await Promise.all(slots.map(async slot => {
    const embedded = legacyImages?.[slot];
    const source = hashes?.[slot] ? await media.download(hashes[slot]) : isPosterImage(embedded) ? embedded : null;
    return [slot, source];
  }));
  const images = Object.fromEntries(decoded.filter(([, source]) => source));
  return { ...draft, design, images };
}
