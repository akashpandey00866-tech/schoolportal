const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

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
  principalSignatureText: 'Authorized Signatory / Principal'
};

async function getSettings(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').get();
    if (!snap.exists) {
      await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').set(DEFAULT_SETTINGS);
      return res.json({ success: true, data: DEFAULT_SETTINGS });
    }
    return res.json({ success: true, data: snap.data() });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateSettings(req, res) {
  try {
    const updates = req.body;
    const docRef = db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default');

    await docRef.set(
      {
        ...updates,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );

    await logAudit(req, {
      action: 'UPDATE_SCHOOL_SETTINGS',
      resource: 'schoolSettings',
      details: updates
    });

    return res.json({
      success: true,
      message: 'School settings updated successfully.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getSettings,
  updateSettings
};
