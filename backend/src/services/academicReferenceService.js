const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const AcademicSession = require('../models/AcademicSession');
const { db, COLLECTIONS } = require('../config/firebase');

const refId = value => {
  if (value == null) return '';
  if (typeof value.toHexString === 'function') return value.toHexString();
  return String(value._id || value.id || value);
};

async function resolveNames(values, model, collection, mongo) {
  const ids = [...new Set(values.map(refId).filter(Boolean))];
  if (!ids.length) return new Map();
  if (mongo) {
    const objectIds = ids.filter(id => /^[a-f\d]{24}$/i.test(id));
    const query = [{ legacyId: { $in: ids } }];
    if (objectIds.length) query.push({ _id: { $in: objectIds } });
    const docs = await model.find({ $or: query }).select('name legacyId').lean();
    const names = new Map();
    for (const doc of docs) {
      if (!doc.name) continue;
      names.set(String(doc._id), doc.name);
      if (doc.legacyId) names.set(String(doc.legacyId), doc.name);
    }
    return names;
  }
  const docs = await Promise.all(ids.map(id => db.collection(collection).doc(id).get()));
  return new Map(docs.filter(doc => doc.exists && doc.data()?.name).map(doc => [String(doc.id), doc.data().name]));
}

async function withAcademicNames(records, { mongo }) {
  if (!Array.isArray(records) || records.length === 0) return [];
  const [classes, sections, sessions] = await Promise.all([
    resolveNames(records.flatMap(r => [r.classId, r.legacyClassId]), ClassModel, COLLECTIONS.CLASSES, mongo),
    resolveNames(records.flatMap(r => [r.sectionId, r.legacySectionId]), Section, COLLECTIONS.SECTIONS, mongo),
    resolveNames(records.flatMap(r => [r.sessionId, r.legacySessionId]), AcademicSession, COLLECTIONS.ACADEMIC_SESSIONS, mongo),
  ]);
  return records.map(record => ({
    ...record,
    className: classes.get(refId(record.classId)) || classes.get(refId(record.legacyClassId)) || record.className || null,
    sectionName: sections.get(refId(record.sectionId)) || sections.get(refId(record.legacySectionId)) || record.sectionName || null,
    sessionName: sessions.get(refId(record.sessionId)) || sessions.get(refId(record.legacySessionId)) || record.sessionName || null,
  }));
}

module.exports = { withAcademicNames };
