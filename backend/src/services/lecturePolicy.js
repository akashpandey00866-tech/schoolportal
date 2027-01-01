const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const statuses = new Set(['PRESENT','ABSENT','LATE','HALF_DAY','LEAVE','EXCUSED']);

function allowedSubject(teacher, section, subject) {
  if (!teacher || teacher.status !== 'active' || !section || !subject ||
      !subject.isActive || !section.isActive || String(subject.classId) !== String(section.classId)) return false;
  return teacher.assignedClasses.some(item =>
    String(item.classId) === String(section.classId) &&
    (!item.sectionId || String(item.sectionId) === String(section._id)) &&
    (item.subjectId
      ? String(item.subjectId) === String(subject._id)
      : !item.isClassTeacher && (teacher.assignedSubjects || []).some(id => String(id) === String(subject._id))));
}

function validRoster(records, students) {
  if (!Array.isArray(records) || !records.length || records.length !== students.length) return false;
  const expected = new Set(students.map(row => String(row._id)));
  return records.every(row => row && validId(row.studentId) && statuses.has(row.status) && expected.delete(row.studentId));
}

function validSlot({ date, period, revision }, session, today) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) return false;
  return date <= today && (!session.startDate || date >= session.startDate.slice(0,10)) &&
    (!session.endDate || date <= session.endDate.slice(0,10)) &&
    Number.isInteger(period) && period >= 1 && period <= 20 && Number.isSafeInteger(revision) && revision >= 0;
}

module.exports = { validId, allowedSubject, validRoster, validSlot };
