/** Active school-year policy for every central poster program. */

export const ACTIVE_ACTIVITY_SEASON = 'school_2027';

const SEASON_LABELS = {
  school_2027: { he: 'תשפ״ז 2027', ar: 'تسفاز 2027' },
  school_2026: { he: 'תשפ״ו 2026', ar: 'تسفاو 2026' },
  regular: { he: 'שנה רגילה', ar: 'سنة عادية' },
};

export function isActiveSeason(value) {
  return String(value ?? '') === ACTIVE_ACTIVITY_SEASON;
}

export function seasonLabel(value, language = 'he') {
  const key = String(value ?? '');
  const labels = SEASON_LABELS[key];
  if (!labels) return key;
  return language === 'ar' ? labels.ar : labels.he;
}

export function filterActiveSeasonActivities(activities) {
  return (Array.isArray(activities) ? activities : []).filter(item => {
    const season = item?.season ?? item?.activitySeason ?? item?.snapshot?.season;
    // Older payloads without season were already scoped by the server map.
    return season == null || season === '' || isActiveSeason(season);
  });
}
