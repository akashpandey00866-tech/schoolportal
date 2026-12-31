const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const SchoolSetting = require('../models/SchoolSetting');
const { recordAudit } = require('../services/auditService');

const DEFAULT_SETTINGS = {
  schoolName: 'St. Xavier Public Senior Secondary School',
  affiliationCode: 'CBSE/AFF/2026/88392',
  schoolCode: 'SCH-88392',
  address: '124 Academic Enclave, Knowledge Park III, Greater Noida, UP - 201306',
  phone: '+91 98765 43210',
  email: 'admin@stxavierschool.edu.in',
  website: 'https://stxavierschool.edu.in',
  logoUrl: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=150&auto=format&fit=crop&q=80',
  passingPercentage: 33,
  enableRankDisplay: true,
  principalName: 'Dr. S. K. Sharma, M.Sc., Ph.D.',
  principalSignatureText: 'Authorized Signatory / Principal',
  homePalette: 'emerald', homeLayout: 'split', aboutLayout: 'editorial', galleryLayout: 'panorama', siteDepth: true,
  homeTitle: '', homeAccent: '', homeHidden: [], tagline: '', coverImageUrl: '', introduction: '', history: '', vision: '', mission: '', principalMessage: '', establishmentYear: '', schoolTimings: '', workingDays: '', recognitionDetails: '', locationUrl: '', socialLinks: {}, admissionInformation: '', publicProfilePublished: false,
};

const ALLOWED_FIELDS = new Set(Object.keys(DEFAULT_SETTINGS));

async function getSettings(req, res) {
  try {
    if (isMongoConnected()) {
      let settings = await SchoolSetting.findOne({ singletonKey: 'default' });
      if (!settings) {
        settings = await SchoolSetting.create({ singletonKey: 'default', ...DEFAULT_SETTINGS });
      }
      return res.json({ success: true, data: settings.toJSON() });
    }

    const snap = await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').get();
    if (!snap.exists) {
      await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').set(DEFAULT_SETTINGS);
      return res.json({ success: true, data: DEFAULT_SETTINGS });
    }
    return res.json({ success: true, data: snap.data() });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateSettings(req, res) {
  try {
    const rawUpdates = req.body || {};
    const layouts = ['split', 'editorial', 'panorama'];
    const options = {
      homePalette: ['emerald', 'plum', 'ocean', 'copper'],
      homeLayout: layouts, aboutLayout: layouts,
      galleryLayout: ['panorama', 'grid'], siteDepth: [true, false],
    };
    for (const [field, valid] of Object.entries(options)) {
      if (rawUpdates[field] !== undefined && !valid.includes(rawUpdates[field])) {
        return res.status(400).json({ success: false, message: 'Invalid website appearance option.' });
      }
    }
    const sections = new Set(['banner','notices','about','principal','facilities','gallery','news','admissions','illustrations']);
    for (const field of ['homeTitle', 'homeAccent']) {
      const text = rawUpdates[field];
      if (text !== undefined && (typeof text !== 'string' || text.length > 60)) {
        return res.status(400).json({ success: false, message: 'Headlines must be at most 60 characters.' });
      }
    }
    const hidden = rawUpdates.homeHidden;
    if (hidden !== undefined && (!Array.isArray(hidden) || hidden.length > sections.size || hidden.some(key => !sections.has(key)))) {
      return res.status(400).json({ success: false, message: 'Invalid homepage sections.' });
    }
    const updates = {};
    for (const [k, v] of Object.entries(rawUpdates)) {
      if (ALLOWED_FIELDS.has(k)) {
        updates[k] = v;
      }
    }

    if (isMongoConnected()) {
      const prev = await SchoolSetting.findOne({ singletonKey: 'default' });
      const updated = await SchoolSetting.findOneAndUpdate(
        { singletonKey: 'default' },
        { $set: { ...updates, singletonKey: 'default' } },
        { upsert: true, new: true }
      );

      await recordAudit(req, {
        action: 'UPDATE_SCHOOL_SETTINGS',
        module: 'schoolSettings',
        entityType: 'schoolSetting',
        entityId: updated._id.toString(),
        previousValues: prev ? prev.toJSON() : null,
        newValues: updates,
      });

      return res.json({
        success: true,
        message: 'School settings updated successfully.',
        data: updated.toJSON(),
      });
    }

    const docRef = db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default');
    const prevSnap = await docRef.get();

    await docRef.set(
      {
        ...updates,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await recordAudit(req, {
      action: 'UPDATE_SCHOOL_SETTINGS',
      module: 'schoolSettings',
      entityType: 'schoolSetting',
      entityId: 'default',
      previousValues: prevSnap.exists ? prevSnap.data() : null,
      newValues: updates,
    });

    return res.json({
      success: true,
      message: 'School settings updated successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getSettings,
  updateSettings,
};
