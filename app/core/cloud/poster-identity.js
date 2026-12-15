import { classNameArabic, schoolNameArabic } from './language.js';

export function posterLanguage(draft, fallback = 'he') {
  if (['ar', 'he'].includes(draft?.language)) return draft.language;
  const authored = Object.entries(draft?.values ?? {})
    .filter(([key, value]) => typeof value === 'string' &&
      !/^(?:poster-(?:school|class|students)|students|studentNames|student\d+|solution-type)$/.test(key))
    .map(([, value]) => value).join(' ');
  const arabic = authored.match(/[\p{Script=Arabic}]/gu)?.length ?? 0;
  const hebrew = authored.match(/[\p{Script=Hebrew}]/gu)?.length ?? 0;
  return arabic === hebrew ? fallback : arabic > hebrew ? 'ar' : 'he';
}

export function posterIdentityDefaults(poster, activity = {}) {
  const school = poster.schoolDefault || activity.school || '';
  const group = poster.classDefault || activity.classGroup || activity.grade || '';
  return {
    'poster-school': { he: school, ar: poster.schoolDefaultArabic || activity.schoolArabic ||
      schoolNameArabic(poster.schoolId ?? activity.schoolId, school) },
    'poster-class': { he: group, ar: poster.classDefaultArabic || activity.classGroupArabic || classNameArabic(group) },
  };
}

export function participantNames(value) {
  if (Array.isArray(value)) return value.flatMap(participantNames);
  if (typeof value === 'object' && value) return participantNames(value.name ?? value.fullName);
  if (typeof value !== 'string') return [];
  return value.split(/[,،;\n]+/).map(name => name.trim()).filter(Boolean);
}

export function preparePosterRoster(draft, groupMembers) {
  const values = draft.values ?? {};
  if (draft.rosterEdited) return draft;
  const displayed = values['poster-students'];
  const names = participantNames(displayed);
  const saved = participantNames(draft.participants);
  const legacy = [values.students, values.studentNames,
    ...Object.entries(values).filter(([key]) => /^student\d+$/.test(key)).map(([, value]) => value)];
  const list = names.length ? names : saved.length ? saved : participantNames(legacy);
  const roster = list.length ? list : participantNames(groupMembers);
  if (!roster.length) return draft;
  // Reuse saved rows (including intentionally empty slots) when they match the poster text.
  const rows = Array.isArray(draft.participants) && draft.participants.every(name => typeof name === 'string') &&
    JSON.stringify(saved) === JSON.stringify(roster) ? draft.participants : roster;
  return { ...draft, participants: rows, values: {
    ...values, 'poster-students': names.length ? displayed : roster.join(', '),
  } };
}
