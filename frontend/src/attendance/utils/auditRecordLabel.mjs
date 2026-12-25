const idOf = value => String(value?._id || value?.id || value || '');

// Audit data can outlive the attendance document; never infer a missing name.
export function auditRecordLabel(item, documents = [], classes = []) {
  const match = String(item.recordReference || '').match(/^(.+):(\d{4}-\d{2}-\d{2})$/);
  const values = item.newValues || {};
  const doc = documents.find(entry => idOf(entry) === String(item.entityId || ''));
  const classId = idOf(values.classId || doc?.classId || match?.[1]);
  const sectionId = idOf(values.sectionId || doc?.sectionId);
  const classEntry = classes.find(entry => idOf(entry) === classId);
  const className = classEntry?.name || doc?.className || 'Class unavailable';
  const sectionName = sectionId ? ((classEntry?.sectionsList || []).find(entry => idOf(entry) === sectionId)?.name || (idOf(doc?.sectionId) === sectionId ? doc?.sectionName : '') || 'Section unavailable') : '';
  const date = values.date || doc?.date || match?.[2];
  const formattedDate = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date unavailable';
  return `${className}${sectionName ? ` / ${sectionName}` : ''} · ${formattedDate}`;
}
