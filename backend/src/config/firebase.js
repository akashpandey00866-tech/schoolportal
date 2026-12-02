const admin = require('firebase-admin');
const config = require('./env');
const { localDb, FieldValue: LocalFieldValue } = require('./localDb');

let isUsingLiveFirebase = false;
let dbInstance = null;
let authInstance = null;
let FieldValueInstance = LocalFieldValue;

// Try initializing Firebase Admin if credentials are provided
if (config.firebase.projectId && (config.firebase.privateKey || process.env.FIRESTORE_EMULATOR_HOST)) {
  try {
    if (admin.apps.length === 0) {
      if (process.env.FIRESTORE_EMULATOR_HOST) {
        admin.initializeApp({
          projectId: config.firebase.projectId,
        });
      } else {
        admin.initializeApp({
          credential: admin.credential.cert({
            projectId: config.firebase.projectId,
            clientEmail: config.firebase.clientEmail,
            privateKey: config.firebase.privateKey,
          }),
          storageBucket: config.firebase.storageBucket,
        });
      }
    }
    dbInstance = admin.firestore();
    authInstance = admin.auth();
    FieldValueInstance = admin.firestore.FieldValue;
    isUsingLiveFirebase = true;
    console.log(`[Firebase] Initialized live Firebase Admin SDK for project: ${config.firebase.projectId}`);
  } catch (error) {
    console.warn('[Firebase] Failed to initialize Firebase Admin with provided credentials:', error.message);
    console.warn('[Firebase] Falling back to high-fidelity local database provider.');
  }
}

if (!isUsingLiveFirebase) {
  console.log('[Database] Running in zero-setup mode with file-persisted local Firestore emulation.');
  console.log(`[Database] Super Admin is configured as: ${config.ownerEmail}`);
  dbInstance = localDb;
  
  // Create an auth wrapper for local emulation mode
  authInstance = {
    verifyIdToken: async (token) => {
      // In local mode, accept JWT tokens signed with our secret or dev tokens
      const jwt = require('jsonwebtoken');
      try {
        const decoded = jwt.verify(token, config.jwtSecret);
        return {
          uid: decoded.uid,
          email: decoded.email,
          role: decoded.role,
          name: decoded.name,
          email_verified: true,
          ...decoded
        };
      } catch (err) {
        throw new Error('Invalid authentication token');
      }
    },
    setCustomUserClaims: async (uid, claims) => {
      // Update role/claims in users collection
      const userRef = dbInstance.collection('users').doc(uid);
      await userRef.set(claims, { merge: true });
      return true;
    },
    getUserByEmail: async (email) => {
      const snap = await dbInstance.collection('users').where('email', '==', email.toLowerCase()).get();
      if (snap.empty) {
        const error = new Error('User not found');
        error.code = 'auth/user-not-found';
        throw error;
      }
      return { uid: snap.docs[0].id, ...snap.docs[0].data() };
    },
    createUser: async (userData) => {
      const snap = await dbInstance.collection('users').where('email', '==', userData.email.toLowerCase()).get();
      if (!snap.empty) {
        const error = new Error('Email already in use');
        error.code = 'auth/email-already-exists';
        throw error;
      }
      const uid = userData.uid || require('uuid').v4();
      await dbInstance.collection('users').doc(uid).set({
        uid,
        email: userData.email.toLowerCase(),
        displayName: userData.displayName || '',
        createdAt: new Date().toISOString()
      });
      return { uid, email: userData.email };
    }
  };
}

module.exports = {
  admin,
  db: dbInstance,
  auth: authInstance,
  FieldValue: FieldValueInstance,
  isUsingLiveFirebase: () => isUsingLiveFirebase,
  COLLECTIONS: {
    USERS: 'users',
    STUDENTS: 'students',
    TEACHERS: 'teachers',
    CLASSES: 'classes',
    SECTIONS: 'sections',
    ACADEMIC_SESSIONS: 'academicSessions',
    SUBJECTS: 'subjects',
    EXAMINATIONS: 'examinations',
    MARKS: 'marks',
    RESULTS: 'results',
    RESULT_HISTORY: 'resultHistory',
    PROMOTION_REQUESTS: 'promotionRequests',
    SCHOOL_SETTINGS: 'schoolSettings',
    AUDIT_LOGS: 'auditLogs',
    FEE_STRUCTURES: 'feeStructures',
    STUDENT_FEES: 'studentFees',
    FEE_PAYMENTS: 'feePayments',
    EXPENSES: 'expenses',
    STAFF_SALARIES: 'staffSalaries',
    DISCOUNTS: 'discounts',
    TRANSACTIONS: 'transactions',
    ATTENDANCE: 'attendance',
    NOTIFICATIONS: 'notifications',
  }
};
