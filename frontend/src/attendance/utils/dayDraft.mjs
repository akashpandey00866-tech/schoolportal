// One tab-local register, no roster names, notes, credentials or automatic uploads.
const slot = 'portal.dayDraft.v1';
const ttl = 8 * 60 * 60 * 1000;
export function dayScope(user, filters) {
  const owner = user?.id || user?._id || user?.uid;
  const { sessionId, classId, sectionId, date } = filters;
  return owner && sessionId && classId && sectionId && date
    ? JSON.stringify([owner,sessionId,classId,sectionId,date]) : null;
}
export function clearDayDraft(scope) {
  try {
    if (!scope || JSON.parse(sessionStorage.getItem(slot))?.scope === scope) sessionStorage.removeItem(slot);
  } catch { /* Storage can be disabled on shared devices. */ }
}
export function saveDayDraft(scope, attendance) {
  if (!scope) return false;
  try {
    sessionStorage.setItem(slot, JSON.stringify({scope,attendance,expires:Date.now()+ttl}));
    return true;
  } catch { return false; }
}
export function readDayDraft(scope, roster, statuses) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(slot));
    if (!draft) return null;
    if (!Number.isFinite(draft.expires) || draft.expires <= Date.now()) {
      clearDayDraft();
      return null;
    }
    if (!scope || draft.scope !== scope) return null;
    const values = draft.attendance;
    if (!values || Object.keys(values).length !== roster.length ||
        !roster.every(s=>Object.hasOwn(values,s.id) && statuses.includes(values[s.id]))) {
      clearDayDraft();
      return null;
    }
    return values;
  } catch { return null; }
}
