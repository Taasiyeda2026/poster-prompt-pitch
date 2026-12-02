export function posterStatus(poster) {
  if (poster.deleted) return 'deleted';
  if (poster.archived) return 'archive';
  return poster.submittedAt ? 'submitted' : 'draft';
}

export function matchesPosterStatus(poster, filter, admin) {
  const status = posterStatus(poster);
  if (status === 'deleted') return admin && filter === 'deleted';
  return !filter || status === filter;
}

export function posterActions(poster, admin) {
  if (poster.deleted) return admin ? [['restore', 'שחזור']] : [];
  const actions = [];
  if (!poster.archived) actions.push(['rotate', 'החלפת קוד']);
  if (admin) actions.push(poster.archived ? ['unarchive', 'הוצאה מהארכיון'] : ['archive', 'ארכוב']);
  actions.push(['delete', 'מחיקה']);
  return actions;
}
