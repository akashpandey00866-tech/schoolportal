const mongoose = require('mongoose');
const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const Student = require('../models/Student');

function normalizeId(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

// MongoDB-backed records use classId/sectionId/sessionId; legacy/local records
// store the same relationships under currentClassId/currentSectionId/currentSessionId.
function effectiveClassId(student) {
  return normalizeId(student?.classId || student?.currentClassId);
}

function effectiveSectionId(student) {
  return normalizeId(student?.sectionId || student?.currentSectionId);
}

function effectiveSessionId(student) {
  return normalizeId(student?.sessionId || student?.currentSessionId);
}

function normalizeStudent(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    ...plain,
    id: normalizeId(plain.id || plain._id),
  };
}

async function findStudentsByIds(ids) {
  const uniqueIds = [...new Set((ids || []).map(normalizeId).filter(Boolean))];
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  if (isMongoConnected()) {
    const objectIds = uniqueIds.filter((id) => mongoose.isValidObjectId(id));
    const or = [];
    if (objectIds.length > 0) or.push({ _id: { $in: objectIds } });
    or.push({ legacyId: { $in: uniqueIds } });
    const docs = await Student.find(or.length > 1 ? { $or: or } : or[0]);
    for (const doc of docs) {
      const plain = normalizeStudent(doc);
      map.set(normalizeId(plain._id), plain);
      map.set(plain.id, plain);
      if (plain.legacyId) map.set(normalizeId(plain.legacyId), plain);
    }
    return map;
  }

  await Promise.all(
    uniqueIds.map(async (id) => {
      const snap = await db.collection(COLLECTIONS.STUDENTS).doc(id).get();
      if (snap.exists) {
        const plain = normalizeStudent({ id: snap.id, ...snap.data() });
        map.set(id, plain);
        if (plain.legacyId) map.set(normalizeId(plain.legacyId), plain);
      } else {
        const legacySnap = await db
          .collection(COLLECTIONS.STUDENTS)
          .where('legacyId', '==', id)
          .get();
        if (!legacySnap.empty) {
          const plain = normalizeStudent({ id: legacySnap.docs[0].id, ...legacySnap.docs[0].data() });
          map.set(id, plain);
        }
      }
    })
  );
  return map;
}

function studentMatchesScope(student, { classId, sectionId, sessionId } = {}) {
  const expectedClass = normalizeId(classId);
  if (expectedClass && effectiveClassId(student) !== expectedClass) return false;

  const expectedSection = normalizeId(sectionId);
  if (expectedSection && effectiveSectionId(student) !== expectedSection) return false;

  const expectedSession = normalizeId(sessionId);
  if (expectedSession && effectiveSessionId(student) !== expectedSession) return false;

  return true;
}

/**
 * Validate that every supplied student exists and belongs to the submitted
 * class/section/session scope. Empty optional scope fields are not enforced.
 */
async function validateStudentsInScope(studentIds, scope = {}) {
  const uniqueIds = [...new Set((studentIds || []).map(normalizeId).filter(Boolean))];
  if (!scope || !normalizeId(scope.classId)) {
    return {
      ok: false,
      missing: uniqueIds,
      mismatched: [],
      invalid: true,
    };
  }

  const map = await findStudentsByIds(uniqueIds);
  const missing = uniqueIds.filter((id) => !map.has(id));
  const mismatched = uniqueIds.filter((id) => {
    const student = map.get(id);
    return student && !studentMatchesScope(student, scope);
  });

  return {
    ok: missing.length === 0 && mismatched.length === 0,
    missing,
    mismatched,
    invalid: false,
  };
}

module.exports = {
  normalizeId,
  effectiveClassId,
  effectiveSectionId,
  effectiveSessionId,
  findStudentsByIds,
  studentMatchesScope,
  validateStudentsInScope,
};
