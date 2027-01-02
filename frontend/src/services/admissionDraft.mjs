// Session-only admission draft. Never store login credentials or photo content.
const key='school.admissionDraft';
export function clearAdmissionDraft() {
  try {sessionStorage.removeItem(key);} catch { /* private mode */ }
}
function owner() {
  const user=JSON.parse(localStorage.getItem('user') || 'null');
  return user?.id || user?.uid || user?._id;
}
export function saveAdmissionDraft(form) {
  try {
    const account=owner();
    if(!account) return;
    const values={};
    for (const name of ['fullName','enrollmentNumber','rollNumber','email','dob','gender','guardianName','guardianPhone','address','currentClassId','currentSectionId','currentSessionId']) {
      if(typeof form[name]==='string') values[name]=form[name];
    }
    sessionStorage.setItem(key,JSON.stringify({account,values,expires:Date.now()+1800000}));
  } catch { /* Leave the current form available even if storage is disabled. */ }
}
export function restoreAdmissionDraft() {
  try {
    const saved=JSON.parse(sessionStorage.getItem(key));
    if (saved && saved.account===owner() && saved.expires>Date.now()) return saved.values;
    clearAdmissionDraft();
  } catch { clearAdmissionDraft(); }
  return null;
}
