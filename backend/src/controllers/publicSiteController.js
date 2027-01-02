const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const SchoolSetting = require('../models/SchoolSetting');
const Class = require('../models/Class');
const AcademicSession = require('../models/AcademicSession');
const AdmissionInquiry = require('../models/AdmissionInquiry');
const mongoose = require('mongoose');

const DEFAULT_SETTINGS = {
  schoolName: 'St. Xavier Public Senior Secondary School', affiliationCode: '', schoolCode: '',
  address: '', phone: '', email: '', website: '', logoUrl: '', principalName: '', homePalette: 'emerald', homeLayout: 'split', aboutLayout: 'editorial', galleryLayout: 'panorama', siteDepth: true,
  homeTitle: '', homeAccent: '', homeHidden: [], tagline: '', coverImageUrl: '', introduction: '', history: '', vision: '', mission: '', principalMessage: '', establishmentYear: '', schoolTimings: '', workingDays: '', recognitionDetails: '', locationUrl: '', socialLinks: {}, admissionInformation: '', publicProfilePublished: false,
};
const publicSettings = (settings = {}) => { const profile = Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((key) => [key, settings[key] ?? DEFAULT_SETTINGS[key]])); if (!profile.publicProfilePublished) for (const key of ['homeTitle','homeAccent','tagline','coverImageUrl','introduction','history','vision','mission','principalMessage','establishmentYear','schoolTimings','workingDays','recognitionDetails','locationUrl','socialLinks','admissionInformation']) profile[key] = DEFAULT_SETTINGS[key]; return profile; };

async function getPublicSite(req, res) {
  try {
    if (isMongoConnected()) {
      const [settings, classes, session] = await Promise.all([
        SchoolSetting.findOne({ singletonKey: 'default' }).lean(),
        Class.find({ isActive: true }).sort({ gradeLevel: 1, name: 1 }).select('name gradeLevel').lean(),
        AcademicSession.findOne({ isActive: true, isArchived: false }).select('name startDate endDate').lean(),
      ]);
      return res.json({ success: true, data: { school: publicSettings(settings ?? {}), classes: classes.map((c) => ({ id: c._id.toString(), name: c.name })), session: session ? { name: session.name, startDate: session.startDate, endDate: session.endDate } : null } });
    }

    const [settingsSnap, classesSnap, sessionsSnap] = await Promise.all([
      db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').get(),
      db.collection(COLLECTIONS.CLASSES).where('isActive', '==', true).get(),
      db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('isActive', '==', true).get(),
    ]);
    const classes = classesSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.gradeLevel || 0) - (b.gradeLevel || 0) || a.name.localeCompare(b.name));
    const session = sessionsSnap.docs.map((d) => d.data()).find((s) => !s.isArchived) || null;
    return res.json({ success: true, data: { school: publicSettings(settingsSnap.exists ? settingsSnap.data() : {}), classes: classes.map((c) => ({ id: c.id, name: c.name })), session: session ? { name: session.name, startDate: session.startDate, endDate: session.endDate } : null } });
  } catch (error) { return res.status(500).json({ success: false, message: 'Unable to load school information.' }); }
}

async function createAdmissionInquiry(req, res) {
  try {
    const { studentName, guardianName, phone, email = '', classId = '', message = '', consent } = req.body || {};
    if (!studentName?.trim() || !guardianName?.trim() || !phone?.trim() || consent !== true) {
      return res.status(400).json({ success: false, message: 'Student name, guardian name, phone number, and consent are required.' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    if (classId && !mongoose.isValidObjectId(classId) && isMongoConnected()) return res.status(400).json({ success: false, message: 'Please select a valid class.' });

    if (!isMongoConnected()) {
      const classSnap = classId ? await db.collection(COLLECTIONS.CLASSES).doc(classId).get() : null;
      const ref = await db.collection('admissionInquiries').add({ studentName: studentName.trim(), guardianName: guardianName.trim(), phone: phone.trim(), email: email.trim().toLowerCase(), classId: classSnap?.exists ? classId : null, className: classSnap?.exists ? classSnap.data().name : '', message: message.trim(), consent: true, status: 'new' });
      return res.status(201).json({ success: true, message: 'Your admission enquiry has been received.', data: { id: ref.id } });
    }
    const classDoc = classId ? await Class.findOne({ _id: classId, isActive: true }).lean() : null;
    if (classId && !classDoc) return res.status(400).json({ success: false, message: 'Please select an active class.' });
    const recent = await AdmissionInquiry.findOne({ phone: phone.trim(), studentName: studentName.trim(), createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }).lean();
    if (recent) return res.status(409).json({ success: false, message: 'An enquiry with these details was already received recently.' });
    const inquiry = await AdmissionInquiry.create({ studentName: studentName.trim(), guardianName: guardianName.trim(), phone: phone.trim(), email: email.trim().toLowerCase(), classId: classDoc?._id || null, className: classDoc?.name || '', message: message.trim(), consent: true });
    return res.status(201).json({ success: true, message: 'Your admission enquiry has been received.', data: { id: inquiry._id.toString() } });
  } catch (error) { return res.status(500).json({ success: false, message: 'Unable to submit your enquiry. Please try again.' }); }
}

module.exports = { getPublicSite, createAdmissionInquiry };
