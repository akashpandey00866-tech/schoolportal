const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { getDbFilePath } = require('../config/localDb');
const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const config = require('../config/env');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { revokeToken, revokeAllTokensForUser } = require('../services/tokenRevocationService');
const { Otp, hashOtp, verifyOtp, generateOtp, generateResetToken, hashResetToken } = require('../models/Otp');
const {
  sendOtpEmail,
  sendResetLinkEmail,
  verifyEmailConnection,
  isValidRecipientEmail,
} = require('../services/emailService');

function generateToken(payload, expiresIn = '24h') {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not configured for local fallback session mode.');
  }
  return jwt.sign(
    { ...payload, jti: crypto.randomUUID(), issuedAtMs: Date.now() },
    config.jwtSecret,
    { expiresIn }
  );
}

function getPortalAccess(role, isOwner, savedAccess) {
  if (isOwner || role === 'super_admin') {
    return ['admin', 'teacher', 'student', 'result_publication', 'accounts'];
  }
  if (Array.isArray(savedAccess) && savedAccess.length > 0) return savedAccess;
  if (role === 'admin') return ['admin', 'result_publication', 'accounts'];
  if (role === 'accounts_admin' || role === 'accounts_staff') return ['accounts'];
  if (role === 'teacher') return ['teacher'];
  return ['student'];
}

/**
 * Super Admin Bootstrap (Initial Owner Setup)
 */
function ownerSetupTokenMatches(providedToken, expectedToken) {
  if (!providedToken || !expectedToken) return false;
  const provided = Buffer.from(String(providedToken), 'utf8');
  const expected = Buffer.from(String(expectedToken), 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

async function setupOwner(req, res) {
  try {
    const { email, password, name } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';

    if (!cleanEmail || cleanEmail !== config.ownerEmail) {
      await recordSecurityEvent(req, {
        action: 'OWNER_SETUP_DENIED',
        status: 'DENIED',
        module: 'auth',
        reason: 'Non-owner email attempted Super Admin bootstrap.',
        details: { email: cleanEmail },
      });
      return res.status(403).json({
        success: false,
        message: `Forbidden: Only the designated primary owner email (${config.ownerEmail}) can initialize Super Admin setup.`,
        errorCode: 'OWNER_ONLY',
      });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errorCode: 'WEAK_PASSWORD',
      });
    }

    const fullName = (typeof name === 'string' && name.trim() ? name : 'Akash Pandey').trim();
    const portalAccess = getPortalAccess('super_admin', true);

    // ---------------------------------------------------------------------
    // Takeover protection: owner setup is a ONE-TIME bootstrap.
    // If the owner already exists in Firebase Auth or MongoDB, refuse to
    // continue. This prevents anyone who only knows the owner email from
    // resetting the Super Admin password through this public endpoint.
    // ---------------------------------------------------------------------
    let fbOwnerExists = false;
    if (isUsingLiveFirebase()) {
      try {
        await auth.getUserByEmail(cleanEmail);
        fbOwnerExists = true;
      } catch (err) {
        if (err.code !== 'auth/user-not-found') throw err;
      }
    }

    let mongoOwnerExists = false;
    if (isMongoConnected()) {
      // Any existing ERP profile with the designated owner email blocks
      // bootstrap; otherwise a lower-privileged account could be escalated.
      const existingOwner = await User.findOne({ email: cleanEmail });
      mongoOwnerExists = Boolean(existingOwner);
    } else {
      const ownerSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
      const ownerLockSnap = await db.collection(COLLECTIONS.USERS).doc('owner_super_admin').get();
      mongoOwnerExists = !ownerSnap.empty || ownerLockSnap.exists;
    }

    if (fbOwnerExists || mongoOwnerExists) {
      await recordSecurityEvent(req, {
        action: 'OWNER_SETUP_ALREADY_INITIALIZED',
        status: 'DENIED',
        module: 'auth',
        reason: 'Owner setup attempted after the owner account was already initialized.',
        details: { email: cleanEmail, fbOwnerExists, mongoOwnerExists },
      });
      return res.status(409).json({
        success: false,
        message:
          'Owner account is already initialized. Use the normal sign-in or password-reset flow instead of owner setup.',
        errorCode: 'OWNER_ALREADY_INITIALIZED',
      });
    }

    const expectedSetupToken = config.ownerSetupToken;
    if (config.isProduction && !expectedSetupToken) {
      await recordSecurityEvent(req, {
        action: 'OWNER_SETUP_NOT_CONFIGURED',
        status: 'DENIED',
        module: 'auth',
        reason: 'Production owner bootstrap attempted without OWNER_SETUP_TOKEN configured.',
        details: { email: cleanEmail },
      });
      return res.status(503).json({
        success: false,
        message: 'Owner setup is disabled until an out-of-band owner setup token is configured.',
        errorCode: 'OWNER_SETUP_NOT_CONFIGURED',
      });
    }

    if (expectedSetupToken) {
      const providedSetupToken = req.headers['x-owner-setup-token'] || req.body?.setupToken;
      if (!ownerSetupTokenMatches(providedSetupToken, expectedSetupToken)) {
        await recordSecurityEvent(req, {
          action: 'OWNER_SETUP_TOKEN_DENIED',
          status: 'DENIED',
          module: 'auth',
          reason: 'Owner bootstrap attempted without a valid out-of-band setup token.',
          details: { email: cleanEmail },
        });
        return res.status(403).json({
          success: false,
          message: 'Forbidden: A valid owner setup token is required.',
          errorCode: 'OWNER_SETUP_TOKEN_INVALID',
        });
      }
    }

    let uid = null;
    let mongoUser = null;
    let createdFbUid = null;

    if (isUsingLiveFirebase()) {
      const created = await auth.createUser({
        email: cleanEmail,
        password,
        displayName: fullName,
        emailVerified: true,
      });
      uid = created.uid;
      createdFbUid = created.uid;
      await auth.setCustomUserClaims(uid, { role: 'super_admin', isOwner: true });
    }

    try {
      if (isMongoConnected()) {
        mongoUser = await User.create({
          firebaseUid: uid || undefined,
          email: cleanEmail,
          fullName,
          role: 'super_admin',
          isOwner: true,
          isActive: true,
          portalAccess,
          inviteStatus: 'ACTIVE',
        });
        uid = mongoUser.firebaseUid || mongoUser._id.toString();
      } else {
        uid = 'owner_super_admin';
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);
        await db.collection(COLLECTIONS.USERS).doc(uid).set(
          {
            uid,
            email: cleanEmail,
            name: fullName,
            fullName,
            role: 'super_admin',
            isOwner: true,
            isActive: true,
            passwordHash,
            portalAccess,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
    } catch (dbErr) {
      // Do not leave a half-provisioned Firebase owner behind.
      if (createdFbUid) await auth.deleteUser(createdFbUid).catch(() => {});
      if (dbErr && dbErr.code === 11000) {
        const duplicateErr = new Error(
          'Owner account is already initialized. Use the normal sign-in or password-reset flow instead of owner setup.'
        );
        duplicateErr.statusCode = 409;
        duplicateErr.errorCode = 'OWNER_ALREADY_INITIALIZED';
        throw duplicateErr;
      }
      throw dbErr;
    }

    let token = null;
    if (!isUsingLiveFirebase() && config.jwtSecret) {
      token = generateToken({ uid, email: cleanEmail, name: fullName, role: 'super_admin', isOwner: true });
    }

    await recordAudit(req, {
      action: 'SUPER_ADMIN_SETUP',
      module: 'auth',
      entityType: 'user',
      entityId: uid,
      userId: uid,
      actorName: fullName,
      actorEmail: cleanEmail,
      actorRole: 'super_admin',
      details: { email: cleanEmail },
    });

    return res.status(200).json({
      success: true,
      message: 'Super Admin initialized successfully.',
      token,
      requiresFirebaseSignIn: isUsingLiveFirebase(),
      user: {
        uid,
        email: cleanEmail,
        name: fullName,
        fullName,
        role: 'super_admin',
        isOwner: true,
        portalAccess,
      },
    });
  } catch (error) {
    console.error('[Setup Owner Error]:', error.message);
    if (error.statusCode && error.errorCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: publicErrorMessage(error),
        errorCode: error.errorCode,
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Failed to complete Super Admin setup.',
      errorCode: 'SETUP_OWNER_ERROR',
    });
  }
}

/**
 * Firebase ID Token Session Exchange (Primary Auth Flow when Firebase Auth is active)
 * Frontend authenticates via Firebase Auth SDK, then sends Authorization Bearer <idToken>.
 * `authenticate` middleware verifies token & loads authoritative MongoDB user profile.
 */
async function createFirebaseSession(req, res) {
  try {
    const user = req.user;
    if (isMongoConnected() && user._id) {
      await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    }

    await recordAudit(req, {
      action: 'USER_LOGIN',
      module: 'auth',
      entityType: 'user',
      entityId: user.id,
      details: { email: user.email, role: user.role, provider: 'firebase' },
    });

    return res.json({
      success: true,
      message: 'Authenticated successfully.',
      user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to initialize user session.',
      errorCode: 'SESSION_ERROR',
    });
  }
}

/**
 * Resolve Email or Student Enrollment Number to Email for Firebase Password Sign-In
 * Rate-limited to prevent user enumeration.
 */
async function resolveIdentifier(req, res) {
  try {
    const identifier = String(req.body.identifier || '').trim();
    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: 'Email or Enrollment Number is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (identifier.includes('@')) {
      const email = identifier.toLowerCase();
      if (!isValidRecipientEmail(email)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid email format.',
          errorCode: 'VALIDATION_ERROR',
        });
      }
      return res.json({ success: true, data: { email } });
    }

    const enr = identifier.toUpperCase();
    let email = null;

    if (isMongoConnected()) {
      const student = await Student.findOne({ enrollmentNumber: enr }).select('email userId');
      if (student?.email) {
        email = student.email;
      } else if (student?.userId) {
        const u = await User.findById(student.userId).select('email');
        if (u?.email) email = u.email;
      }
    } else {
      const snap = await db.collection(COLLECTIONS.STUDENTS).where('enrollmentNumber', '==', enr).get();
      if (!snap.empty) {
        const sData = snap.docs[0].data();
        if (sData.email) email = sData.email;
        else if (sData.userId) {
          const uSnap = await db.collection(COLLECTIONS.USERS).doc(sData.userId).get();
          if (uSnap.exists) email = uSnap.data().email;
        }
      }
    }

    if (!email) {
      return res.status(404).json({
        success: false,
        message: 'Invalid login identifier.',
        errorCode: 'IDENTIFIER_NOT_FOUND',
      });
    }

    return res.json({ success: true, data: { email: email.toLowerCase() } });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to resolve login identifier.',
      errorCode: 'RESOLVE_ERROR',
    });
  }
}

async function resolveUserFromAcademicProfile({
  collectionName,
  codeField,
  normalizedCode,
  linkField,
  allUsersDocs,
  strategyPrefix,
}) {
  let snap = await db.collection(collectionName).where(codeField, '==', normalizedCode).get();
  let matchedDoc = !snap.empty ? snap.docs[0] : null;
  if (!matchedDoc) {
    const allDocsSnap = await db.collection(collectionName).get();
    matchedDoc =
      allDocsSnap.docs.find(
        (d) => String(d.data()?.[codeField] || '').toUpperCase().trim() === normalizedCode
      ) || null;
  }
  if (!matchedDoc) return null;

  const profileData = matchedDoc.data();
  const profileDocId = matchedDoc.id;

  if (profileData.userId) {
    const uDoc = await db.collection(COLLECTIONS.USERS).doc(profileData.userId).get();
    if (uDoc.exists) {
      return { uid: uDoc.id, userRecord: uDoc.data(), lookupStrategy: `${strategyPrefix}_userId` };
    }
  }
  if (profileData.email) {
    const targetEmail = String(profileData.email).toLowerCase().trim();
    const matched = allUsersDocs.find(
      (d) => String(d.data()?.email || '').toLowerCase().trim() === targetEmail
    );
    if (matched) {
      return { uid: matched.id, userRecord: matched.data(), lookupStrategy: `${strategyPrefix}_email` };
    }
  }
  const byLinkId = await db.collection(COLLECTIONS.USERS).where(linkField, '==', profileDocId).get();
  if (!byLinkId.empty) {
    return {
      uid: byLinkId.docs[0].id,
      userRecord: byLinkId.docs[0].data(),
      lookupStrategy: `${strategyPrefix}_linkId`,
    };
  }
  return null;
}

async function findLocalUserByIdentifier(lookup) {
  const cleanLookup = String(lookup || '').trim();
  const normalizedEmail = cleanLookup.toLowerCase();
  const normalizedCode = cleanLookup.toUpperCase();

  if (!cleanLookup) return { uid: null, userRecord: null, lookupStrategy: 'empty' };

  // 1. Direct exact email match in localDb
  const emailSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', normalizedEmail).get();
  if (!emailSnap.empty) {
    return {
      uid: emailSnap.docs[0].id,
      userRecord: emailSnap.docs[0].data(),
      lookupStrategy: 'localdb_exact_email',
    };
  }

  // 2. Normalized (case/whitespace-insensitive) email scan in localDb
  const allUsersSnap = await db.collection(COLLECTIONS.USERS).get();
  for (const doc of allUsersSnap.docs) {
    const data = doc.data();
    if (String(data?.email || '').toLowerCase().trim() === normalizedEmail) {
      return {
        uid: doc.id,
        userRecord: data,
        lookupStrategy: 'localdb_normalized_email',
      };
    }
  }

  // 3. Student by enrollmentNumber, then Teacher by employeeCode
  const profileConfigs = [
    {
      collectionName: COLLECTIONS.STUDENTS,
      codeField: 'enrollmentNumber',
      linkField: 'studentId',
      strategyPrefix: 'localdb_student',
    },
    {
      collectionName: COLLECTIONS.TEACHERS,
      codeField: 'employeeCode',
      linkField: 'teacherId',
      strategyPrefix: 'localdb_teacher',
    },
  ];
  for (const cfg of profileConfigs) {
    const resolved = await resolveUserFromAcademicProfile({
      ...cfg,
      normalizedCode,
      allUsersDocs: allUsersSnap.docs,
    });
    if (resolved) return resolved;
  }

  return { uid: null, userRecord: null, lookupStrategy: 'not_found' };
}

/**
 * Legacy / Local-Mode Login (ONLY active when Firebase Admin is NOT configured).
 * Hardened: removes plaintext fallback ('password123'/'admin123') and logs failed logins.
 */
async function login(req, res) {
  const isDevDiag = config.nodeEnv === 'development' && !config.isProduction;
  try {
    const authMode = isUsingLiveFirebase()
      ? 'firebase_admin'
      : isMongoConnected()
        ? 'local_jwt_mongodb'
        : 'local_jwt_localdb';

    if (isDevDiag) {
      console.log('[AuthLoginDebug] Request received:', {
        authMode,
        localDbPath: isMongoConnected() ? null : getDbFilePath(),
      });
    }

    if (isUsingLiveFirebase()) {
      return res.status(400).json({
        success: false,
        message: 'Live Firebase Authentication is active. Sign in via Firebase Auth and exchange ID token at /api/auth/session.',
        errorCode: 'FIREBASE_AUTH_REQUIRED',
      });
    }

    const { identifier, email, enrollmentNumber, password } = req.body || {};
    const lookup = (identifier || email || enrollmentNumber || '').trim();

    if (!lookup || !password) {
      if (isDevDiag) {
        console.log('[AuthLoginDebug] Rejected: missing identifier or password', { authMode });
      }
      return res.status(400).json({
        success: false,
        message: 'Please provide Email or Enrollment Number, and Password.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    let userRecord = null;
    let uid = null;
    let lookupStrategy = 'none';

    if (isMongoConnected()) {
      let mUser = await User.findOne({ email: lookup.toLowerCase() }).select('+passwordHash');
      if (mUser) lookupStrategy = 'mongodb_email';
      if (!mUser) {
        const s = await Student.findOne({ enrollmentNumber: lookup.toUpperCase() });
        if (s?.userId) {
          mUser = await User.findById(s.userId).select('+passwordHash');
          if (mUser) lookupStrategy = 'mongodb_student_userId';
        } else if (s?.email) {
          mUser = await User.findOne({ email: s.email }).select('+passwordHash');
          if (mUser) lookupStrategy = 'mongodb_student_email';
        }
      }
      if (mUser) {
        uid = mUser._id.toString();
        userRecord = mUser.toObject();
      }
    } else {
      const localMatch = await findLocalUserByIdentifier(lookup);
      uid = localMatch.uid;
      userRecord = localMatch.userRecord;
      lookupStrategy = localMatch.lookupStrategy;
    }

    if (isDevDiag) {
      console.log('[AuthLoginDebug] User lookup result:', {
        authMode,
        lookupStrategy,
        userFound: Boolean(userRecord),
        uid: uid || null,
        role: userRecord?.role || null,
        isActive: userRecord ? userRecord.isActive !== false : null,
        hasPasswordHash: Boolean(userRecord?.passwordHash),
      });
    }

    if (!userRecord) {
      if (lookup.toLowerCase() === config.ownerEmail) {
        return res.status(404).json({
          success: false,
          needsSetup: true,
          message: 'Primary Owner account detected but not yet initialized. Please complete Super Admin setup.',
        });
      }
      await recordSecurityEvent(req, {
        action: 'LOGIN_FAILED',
        status: 'FAILURE',
        module: 'auth',
        reason: 'User not found.',
        details: { identifier: lookup.toLowerCase() },
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (userRecord.isActive === false) {
      await recordSecurityEvent(req, {
        action: 'LOGIN_DENIED_INACTIVE',
        status: 'DENIED',
        module: 'auth',
        userId: uid,
        reason: 'Deactivated account attempted login.',
        details: { email: userRecord.email },
      });
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Please contact the administrator.',
        errorCode: 'ACCOUNT_DEACTIVATED',
      });
    }

    if (!userRecord.passwordHash) {
      await recordSecurityEvent(req, {
        action: 'LOGIN_FAILED_NO_HASH',
        status: 'FAILURE',
        module: 'auth',
        userId: uid,
        reason: 'No passwordHash configured; password reset or Firebase Auth required.',
      });
      return res.status(401).json({
        success: false,
        message: 'Password login not enabled for this account. Please reset your password or use Firebase sign-in.',
        errorCode: 'PASSWORD_NOT_SET',
      });
    }

    const isMatch = await bcrypt.compare(password, userRecord.passwordHash);
    if (isDevDiag) {
      console.log('[AuthLoginDebug] Password verification result:', {
        authMode,
        uid,
        passwordMatch: isMatch,
      });
    }

    if (!isMatch) {
      await recordSecurityEvent(req, {
        action: 'LOGIN_FAILED',
        status: 'FAILURE',
        module: 'auth',
        userId: uid,
        reason: 'Incorrect password.',
        details: { email: userRecord.email },
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    const isOwner = Boolean(String(userRecord.email || '').toLowerCase().trim() === config.ownerEmail || userRecord.isOwner);
    const role = isOwner ? 'super_admin' : (userRecord.role || 'student');
    const portalAccess = getPortalAccess(role, isOwner, userRecord.portalAccess);
    const displayName = userRecord.fullName || userRecord.name || '';

    const token = generateToken({
      uid,
      email: String(userRecord.email || '').toLowerCase().trim(),
      name: displayName,
      role,
      isOwner,
      teacherId: userRecord.teacherId || null,
      studentId: userRecord.studentId || null,
    });

    let requiresAdminFactor=false;
    if (isMongoConnected()) {
      const sessionRequest = { headers:req.headers, user:{ _id:userRecord._id, isOwner, role } };
      const admitted = await require('../services/deviceSessions').checkSession(sessionRequest,jwt.decode(token),token,false);
      if (!admitted) return require('../services/loginCapacity').maintenance(res);
      requiresAdminFactor=await require('../services/adminFactor').required(sessionRequest);
    }

    if (isDevDiag) {
      console.log('[AuthLoginDebug] JWT generation result:', {
        authMode,
        uid,
        role,
        jwtGenerated: Boolean(token),
      });
    }

    await recordAudit(req, {
      action: requiresAdminFactor ? 'ADMIN_2FA_PENDING' : 'USER_LOGIN',
      module: 'auth',
      entityType: 'user',
      entityId: uid,
      userId: uid,
      actorName: displayName,
      actorEmail: userRecord.email,
      actorRole: role,
      details: { email: userRecord.email, role },
    });

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        ...(requiresAdminFactor ? {requiresAdminFactor:true} : {}),
        uid,
        email: userRecord.email,
        name: displayName,
        fullName: displayName,
        role,
        isOwner,
        teacherId: userRecord.teacherId || null,
        studentId: userRecord.studentId || null,
        portalAccess,
      },
    });
  } catch (error) {
    console.error('[Login Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Login failed due to a server error.',
      errorCode: 'LOGIN_SERVER_ERROR',
    });
  }
}

/**
 * Forgot Password — Generic non-enumerating response + rate limited
 */
async function forgotPassword(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email || !isValidRecipientEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'A valid email address is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    // Verify account exists (but don't reveal if it doesn't)
    const accountCheck = await verifyTargetAccountExists(email);
    if (!accountCheck.exists) {
      await recordAudit(req, {
        action: 'PASSWORD_RESET_REQUESTED',
        module: 'auth',
        entityType: 'user',
        details: { email, reason: accountCheck.reason },
      });
      // Generic response to prevent account enumeration
      return res.json({
        success: true,
        message: 'If an active account matches that email, password reset instructions have been issued.',
      });
    }

    await recordAudit(req, {
      action: 'PASSWORD_RESET_REQUESTED',
      module: 'auth',
      entityType: 'user',
      details: { email },
    });

    return res.json({
      success: true,
      message: 'If an active account matches that email, password reset instructions have been issued.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Unable to process password reset request.',
      errorCode: 'PASSWORD_RESET_ERROR',
    });
  }
}

async function ensureDatabaseReady(res) {
  if (!isMongoConnected()) {
    res.status(503).json({
      success: false,
      message:
        'Password reset requires a database connection. MongoDB is not connected right now, so no reset token can be stored or verified. Check MONGODB_URI and the database network access, then try again.',
      errorCode: 'MONGODB_UNAVAILABLE',
      databaseUnavailable: true,
    });
    return false;
  }
  return true;
}

function isEmailUnconfigured(emailCheck) {
  return Boolean(
    !emailCheck?.ready &&
      (emailCheck.reason === 'EMAIL_NOT_CONFIGURED' || emailCheck.reason === 'SMTP_NOT_CONFIGURED')
  );
}

function isProductionEnvironment() {
  return Boolean(config.isProduction || process.env.NODE_ENV === 'production');
}

function isEmailUnconfiguredOutsideProduction(emailCheck) {
  return Boolean(!isProductionEnvironment() && isEmailUnconfigured(emailCheck));
}

function respondEmailNotConfigured(res) {
  return res.status(200).json({
    success: true,
    emailDelivered: false,
    emailConfigured: false,
    devPreview: false,
    message:
      'Email delivery is not configured, so no password reset email was sent. Configure RESEND_API_KEY and EMAIL_FROM, or SMTP_HOST, SMTP_USER, and SMTP_PASS, to enable password reset emails.',
  });
}

async function ensureSmtpReady(res) {
  const emailCheck = await verifyEmailConnection();
  if (!emailCheck.ready) {
    const isUnconfigured =
      emailCheck.reason === 'EMAIL_NOT_CONFIGURED' ||
      emailCheck.reason === 'SMTP_NOT_CONFIGURED';
    const errorCode =
      emailCheck.reason === 'SMTP_NOT_CONFIGURED'
        ? 'SMTP_NOT_CONFIGURED'
        : isUnconfigured
          ? 'EMAIL_NOT_CONFIGURED'
          : emailCheck.provider === 'resend'
            ? 'EMAIL_SERVICE_UNAVAILABLE'
            : 'SMTP_UNAVAILABLE';
    res.status(503).json({
      success: false,
      message: isUnconfigured
        ? 'Email delivery is not configured, so a reset email cannot be sent. Set RESEND_API_KEY + EMAIL_FROM (or SMTP_HOST, SMTP_USER and SMTP_PASS) to enable password reset emails.'
        : 'Email delivery service is temporarily unavailable. Please try again later.',
      errorCode,
    });
    return false;
  }
  return true;
}

async function verifyTargetAccountExists(email) {
  const mongoUser = await User.findOne({ email }).select('_id isActive');
  if (!mongoUser || mongoUser.isActive === false) {
    return { exists: false, reason: 'USER_NOT_FOUND_OR_INACTIVE' };
  }
  if (isUsingLiveFirebase()) {
    try {
      const fbUser = await auth.getUserByEmail(email);
      return { exists: true, mongoUser, firebaseUid: fbUser.uid };
    } catch (fbErr) {
      if (fbErr.code === 'auth/user-not-found') {
        // The active MongoDB profile is the source of truth. An OTP/reset-link
        // proves ownership of the registered email, so allow the reset to
        // create the missing Firebase Auth identity with the new password.
        return { exists: true, mongoUser, firebaseUid: null, firebaseUserMissing: true };
      }
      throw fbErr;
    }
  }
  return { exists: true, mongoUser, firebaseUid: null };
}

async function updateAccountPassword(email, newPassword, firebaseUid = null) {
  let resolvedFbUid = firebaseUid || null;
  let firebasePasswordSynced = false;

  if (isUsingLiveFirebase()) {
    if (!resolvedFbUid) {
      try {
        const fbUser = await auth.getUserByEmail(email);
        resolvedFbUid = fbUser.uid;
      } catch (fbErr) {
        if (fbErr.code !== 'auth/user-not-found') throw fbErr;
      }
    }

    if (resolvedFbUid) {
      try {
        await auth.updateUser(resolvedFbUid, { password: newPassword });
        firebasePasswordSynced = true;
      } catch (fbErr) {
        if (fbErr.code !== 'auth/user-not-found') throw fbErr;
        resolvedFbUid = null;
      }
    }

    if (!resolvedFbUid) {
      try {
        const created = await auth.createUser({
          email,
          password: newPassword,
          emailVerified: true,
        });
        resolvedFbUid = created.uid;
        firebasePasswordSynced = true;
      } catch (fbErr) {
        if (fbErr.code !== 'auth/email-already-exists') throw fbErr;
        const existing = await auth.getUserByEmail(email);
        resolvedFbUid = existing.uid;
        await auth.updateUser(resolvedFbUid, { password: newPassword });
        firebasePasswordSynced = true;
      }
    }

    await auth.revokeRefreshTokens(resolvedFbUid);
  }

  const user = await User.findOne({ email });
  if (user) {
    const salt = await bcrypt.genSalt(12);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    if (resolvedFbUid && !user.firebaseUid) {
      user.firebaseUid = resolvedFbUid;
    }
    await user.save();
  }

  // Local fallback JWTs cannot be revoked through Firebase Admin. Invalidate
  // every previously issued local session for this identity after a password
  // change while preserving the account's identity, role, and status fields.
  revokeAllTokensForUser({
    uid: user && user._id ? user._id.toString() : null,
    firebaseUid: resolvedFbUid || (user && user.firebaseUid) || null,
    email,
  });

  return { firebaseUid: resolvedFbUid, firebasePasswordSynced };
}

/**
 * Send Password Reset Link via Email (Default Method)
 * POST /api/auth/forgot-password/send-link
 * Stores only SHA-256 hashed opaque token in MongoDB.
 */
async function sendResetLink(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email || !isValidRecipientEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'A valid email address is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    // Check email readiness up front. If no email provider is configured we
    // must never claim delivery or return a direct reset link. Non-production
    // returns a clear status message; production requires a real provider.
    const emailCheck = await verifyEmailConnection();
    if (isEmailUnconfiguredOutsideProduction(emailCheck)) {
      return respondEmailNotConfigured(res);
    }
    if (!emailCheck.ready && !(await ensureSmtpReady(res))) return;

    // Rate limit: check for recent reset link sent to this email (correct purpose: password_reset_token)
    const recentLink = await Otp.findOne({
      email,
      purpose: 'password_reset_token',
      lastSentAt: { $gte: new Date(Date.now() - 60000) },
    });
    if (recentLink) {
      await recordSecurityEvent(req, {
        action: 'RESET_LINK_RESEND_COOLDOWN',
        status: 'DENIED',
        module: 'auth',
        reason: 'Reset link resend attempted during cooldown period.',
        details: { email },
      });
      return res.status(429).json({
        success: false,
        message: 'Please wait before requesting another reset link.',
        errorCode: 'RESEND_COOLDOWN',
      });
    }

    // Verify account exists in MongoDB and/or Firebase Auth
    const accountCheck = await verifyTargetAccountExists(email);
    if (!accountCheck.exists) {
      await recordAudit(req, {
        action: 'PASSWORD_RESET_LINK_IGNORED',
        module: 'auth',
        entityType: 'user',
        details: { email, reason: accountCheck.reason },
      });
      // Generic response to prevent account enumeration
      return res.json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent for delivery. Please check your inbox (and spam folder).',
      });
    }

    const rawToken = generateResetToken();
    const tokenHash = hashResetToken(rawToken);
    const resetLink = `${config.appBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const lastSentAt = new Date();

    const createdToken = await Otp.create({
      email,
      purpose: 'password_reset_token',
      resetToken: tokenHash,
      expiresAt,
      lastSentAt,
      maxAttempts: 1,
    });

    const emailResult = await sendResetLinkEmail({
      to: email,
      resetLink,
      schoolName: 'School Management Portal',
      expiryHours: 1,
    });

    if (!emailResult.sent) {
      // Invalidate ONLY the record created by this failed request
      await Otp.updateOne(
        { _id: createdToken._id },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
      await recordAudit(req, {
        action: 'PASSWORD_RESET_LINK_FAILED',
        status: 'FAILURE',
        module: 'auth',
        entityType: 'otp',
        details: { email, reason: emailResult.reason },
      });
      return res.status(502).json({
        success: false,
        message: 'Unable to send reset link email right now. Please try again later.',
        errorCode: 'EMAIL_DELIVERY_FAILED',
      });
    }

    // Delivery succeeded: invalidate older unconsumed reset link tokens for this email
    await Otp.updateMany(
      { email, purpose: 'password_reset_token', consumed: false, _id: { $ne: createdToken._id } },
      { $set: { consumed: true, consumedAt: new Date() } }
    );

    await recordAudit(req, {
      action: 'PASSWORD_RESET_LINK_SENT',
      module: 'auth',
      entityType: 'otp',
      details: { email, emailSent: true },
    });

    return res.json({
      success: true,
      emailDelivered: true,
      devPreview: false,
      message: 'If an account with that email exists, a password reset link has been sent for delivery. Please check your inbox (and spam folder).',
    });
  } catch (error) {
    console.error('[Send Reset Link Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to send reset link. Please try again later.',
      errorCode: 'RESET_LINK_SEND_ERROR',
    });
  }
}

/**
 * Reset password using reset link token
 * POST /api/auth/forgot-password/reset-with-link
 */
async function resetPasswordWithLink(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');
    const resetToken = String(req.body?.token || '').trim();

    if (!email || !newPassword || !confirmPassword || !resetToken) {
      return res.status(400).json({
        success: false,
        message: 'Email, new password, confirm password, and token are required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errorCode: 'WEAK_PASSWORD',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    const tokenHash = hashResetToken(resetToken);
    const now = new Date();
    const linkRecord = await Otp.findOne({
      resetToken: tokenHash,
      purpose: 'password_reset_token',
      consumed: false,
      expiresAt: { $gt: now },
    });

    if (!linkRecord || linkRecord.email !== email) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset link. Please request a new one.',
        errorCode: 'INVALID_RESET_LINK',
      });
    }

    const accountCheck = await verifyTargetAccountExists(email);
    if (!accountCheck.exists) {
      return res.status(404).json({
        success: false,
        message: 'Account not found or inactive.',
        errorCode: accountCheck.reason === 'FIREBASE_USER_NOT_FOUND' ? 'FIREBASE_USER_NOT_FOUND' : 'USER_NOT_FOUND',
      });
    }

    // Atomically consume this token before updating password so concurrent requests cannot reuse it
    const consumedRecord = await Otp.findOneAndUpdate(
      {
        _id: linkRecord._id,
        email,
        purpose: 'password_reset_token',
        consumed: false,
        expiresAt: { $gt: new Date() },
      },
      { $set: { consumed: true, consumedAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!consumedRecord) {
      return res.status(400).json({
        success: false,
        message: 'Reset link has already been used or expired. Please request a new one.',
        errorCode: 'INVALID_RESET_LINK',
      });
    }

    const passwordUpdate = await updateAccountPassword(email, newPassword, accountCheck.firebaseUid);

    await Otp.updateMany(
      { email, purpose: 'password_reset_token', consumed: false },
      { $set: { consumed: true, consumedAt: new Date() } }
    );

    await recordAudit(req, {
      action: 'PASSWORD_RESET_LINK_COMPLETED',
      module: 'auth',
      entityType: 'user',
      details: {
        email,
        firebaseUid: passwordUpdate.firebaseUid,
        firebasePasswordSynced: passwordUpdate.firebasePasswordSynced,
      },
    });

    return res.json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('[Reset Password With Link Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Password reset failed. Please try again.',
      errorCode: 'PASSWORD_RESET_ERROR',
    });
  }
}

async function getCurrentUser(req, res) {
  try {
    const user = req.user;
    let linkedProfile = null;

    if (isMongoConnected()) {
      if (user.studentId) {
        const s = await Student.findById(user.studentId).populate('classId sectionId sessionId');
        if (s) linkedProfile = s.toJSON();
      } else if (user.teacherId) {
        const t = await Teacher.findById(user.teacherId);
        if (t) linkedProfile = t.toJSON();
      }
    } else {
      if (user.studentId) {
        const sSnap = await db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get();
        if (sSnap.exists) linkedProfile = { id: sSnap.id, ...sSnap.data() };
      } else if (user.teacherId) {
        const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
        if (tSnap.exists) linkedProfile = { id: tSnap.id, ...tSnap.data() };
      }
    }

    return res.status(200).json({
      success: true,
      user: {
        ...user,
        linkedProfile,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve user profile.',
      errorCode: 'PROFILE_FETCH_ERROR',
    });
  }
}

async function logout(req, res) {
  try {
    if (req.deviceSession) await require('../services/deviceSessions').revoke(req, req.deviceSession);
    if (!isUsingLiveFirebase()) {
      const authHeader = req.headers.authorization || '';
      const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (rawToken) revokeToken(rawToken);
    }
    if (req.user) {
      await recordAudit(req, {
        action: 'USER_LOGOUT',
        module: 'auth',
        entityType: 'user',
        entityId: req.user.id,
        details: { email: req.user.email },
      });
    }
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Logout error.',
      errorCode: 'LOGOUT_ERROR',
    });
  }
}

/**
 * Send OTP for password reset
 * POST /api/auth/forgot-password/send-otp
 */
async function sendOtp(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email || !isValidRecipientEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'A valid email address is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    const emailCheck = await verifyEmailConnection();
    if (isEmailUnconfiguredOutsideProduction(emailCheck)) {
      return respondEmailNotConfigured(res);
    }
    if (!emailCheck.ready && !(await ensureSmtpReady(res))) return;

    // Rate limit: check for recent OTP sent to this email
    const recentOtp = await Otp.findOne({
      email,
      purpose: 'password_reset',
      lastSentAt: { $gte: new Date(Date.now() - 60000) },
    });
    if (recentOtp) {
      await recordSecurityEvent(req, {
        action: 'OTP_RESEND_COOLDOWN',
        status: 'DENIED',
        module: 'auth',
        reason: 'OTP resend attempted during cooldown period.',
        details: { email },
      });
      return res.status(429).json({
        success: false,
        message: 'Please wait before requesting another OTP.',
        errorCode: 'RESEND_COOLDOWN',
      });
    }

    // Verify account exists in MongoDB and/or Firebase Auth
    const accountCheck = await verifyTargetAccountExists(email);
    if (!accountCheck.exists) {
      await recordAudit(req, {
        action: 'PASSWORD_RESET_OTP_IGNORED',
        module: 'auth',
        entityType: 'user',
        details: { email, reason: accountCheck.reason },
      });
      // Generic response to prevent account enumeration
      return res.json({
        success: true,
        message: 'If an account with that email exists, a 6-digit OTP has been sent for delivery. Please check your inbox (and spam folder).',
      });
    }

    const otp = generateOtp();
    const otpHash = await hashOtp(otp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
    const lastSentAt = new Date();

    const createdOtp = await Otp.create({
      email,
      purpose: 'password_reset',
      otpHash,
      expiresAt,
      lastSentAt,
      maxAttempts: 5,
    });

    const emailResult = await sendOtpEmail({
      to: email,
      otp,
      schoolName: 'School Management Portal',
      expiryMinutes: 5,
    });

    if (!emailResult.sent) {
      // Invalidate ONLY the OTP record created by this failed request
      await Otp.updateOne(
        { _id: createdOtp._id },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
      await recordAudit(req, {
        action: 'PASSWORD_RESET_OTP_FAILED',
        status: 'FAILURE',
        module: 'auth',
        entityType: 'otp',
        details: { email, reason: emailResult.reason },
      });
      return res.status(502).json({
        success: false,
        message: 'Unable to send OTP email right now. Please try again later.',
        errorCode: 'EMAIL_DELIVERY_FAILED',
      });
    }

    // Delivery succeeded: invalidate older unconsumed OTPs for this email
    await Otp.updateMany(
      { email, purpose: 'password_reset', consumed: false, _id: { $ne: createdOtp._id } },
      { $set: { consumed: true, consumedAt: new Date() } }
    );

    await recordAudit(req, {
      action: 'PASSWORD_RESET_OTP_SENT',
      module: 'auth',
      entityType: 'otp',
      details: { email, emailSent: true },
    });

    return res.json({
      success: true,
      emailDelivered: true,
      devPreview: false,
      message: 'If an account with that email exists, a 6-digit OTP has been sent for delivery. Please check your inbox (and spam folder).',
    });
  } catch (error) {
    console.error('[Send OTP Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to send OTP. Please try again later.',
      errorCode: 'OTP_SEND_ERROR',
    });
  }
}

/**
 * Verify OTP for password reset
 * POST /api/auth/forgot-password/verify-otp
 */
async function verifyOtpHandler(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const otp = String(req.body?.otp || '').trim();

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'OTP must be a 6-digit number.',
        errorCode: 'INVALID_OTP_FORMAT',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    const now = new Date();
    const otpRecord = await Otp.findOne({
      email,
      purpose: 'password_reset',
      consumed: false,
      verified: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      await recordSecurityEvent(req, {
        action: 'OTP_VERIFY_FAILED',
        status: 'FAILURE',
        module: 'auth',
        reason: 'OTP not found, expired, or already used.',
        details: { email },
      });
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP.',
        errorCode: 'OTP_INVALID_OR_EXPIRED',
      });
    }

    const maxAttempts = otpRecord.maxAttempts || 5;
    if ((otpRecord.attempts || 0) >= maxAttempts) {
      await Otp.updateOne(
        { _id: otpRecord._id, consumed: false },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
      await recordSecurityEvent(req, {
        action: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        status: 'DENIED',
        module: 'auth',
        reason: 'Maximum OTP verification attempts exceeded.',
        details: { email, attempts: otpRecord.attempts },
      });
      return res.status(400).json({
        success: false,
        message: 'Maximum verification attempts exceeded. Please request a new OTP.',
        errorCode: 'OTP_MAX_ATTEMPTS',
      });
    }

    // Atomically claim one verification attempt slot to prevent concurrent brute-force races
    const claimed = await Otp.findOneAndUpdate(
      {
        _id: otpRecord._id,
        consumed: false,
        verified: false,
        expiresAt: { $gt: new Date() },
        attempts: { $lt: maxAttempts },
      },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      const latestState = await Otp.findById(otpRecord._id).select('attempts maxAttempts');
      if (latestState && latestState.attempts >= (latestState.maxAttempts || 5)) {
        await Otp.updateOne(
          { _id: otpRecord._id, consumed: false },
          { $set: { consumed: true, consumedAt: new Date() } }
        );
        return res.status(400).json({
          success: false,
          message: 'Maximum verification attempts exceeded. Please request a new OTP.',
          errorCode: 'OTP_MAX_ATTEMPTS',
        });
      }
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP.',
        errorCode: 'OTP_INVALID_OR_EXPIRED',
      });
    }

    const isValid = await verifyOtp(claimed.otpHash, otp);

    if (!isValid) {
      const attemptsExhausted = claimed.attempts >= maxAttempts;
      if (attemptsExhausted) {
        await Otp.updateOne(
          { _id: claimed._id, consumed: false },
          { $set: { consumed: true, consumedAt: new Date() } }
        );
      }
      await recordSecurityEvent(req, {
        action: attemptsExhausted ? 'OTP_MAX_ATTEMPTS_EXCEEDED' : 'OTP_VERIFY_FAILED',
        status: attemptsExhausted ? 'DENIED' : 'FAILURE',
        module: 'auth',
        reason: attemptsExhausted ? 'Maximum OTP verification attempts exceeded.' : 'Invalid OTP provided.',
        details: { email, attempts: claimed.attempts },
      });
      return res.status(400).json({
        success: false,
        message: attemptsExhausted
          ? 'Maximum verification attempts exceeded. Please request a new OTP.'
          : 'Invalid OTP. Please try again.',
        errorCode: attemptsExhausted ? 'OTP_MAX_ATTEMPTS' : 'OTP_INVALID',
      });
    }

    // Atomically mark verified so concurrent valid requests cannot both succeed for the same OTP
    const verifiedDoc = await Otp.findOneAndUpdate(
      {
        _id: claimed._id,
        consumed: false,
        verified: false,
        expiresAt: { $gt: new Date() },
      },
      { $set: { verified: true, verifiedAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!verifiedDoc) {
      return res.status(400).json({
        success: false,
        message: 'OTP has already been used or expired. Please request a new one.',
        errorCode: 'OTP_INVALID_OR_EXPIRED',
      });
    }

    await recordAudit(req, {
      action: 'PASSWORD_RESET_OTP_VERIFIED',
      module: 'auth',
      entityType: 'otp',
      details: { email },
    });

    const resetToken = generateToken(
      {
        email,
        purpose: 'password_reset',
        otpVerified: true,
        otpId: verifiedDoc._id.toString(),
      },
      '10m'
    );

    return res.json({
      success: true,
      message: 'OTP verified successfully. You can now reset your password.',
      data: { resetToken },
    });
  } catch (error) {
    console.error('[Verify OTP Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'OTP verification failed. Please try again.',
      errorCode: 'OTP_VERIFY_ERROR',
    });
  }
}

/**
 * Reset password after OTP verification
 * POST /api/auth/forgot-password/reset-password
 */
async function resetPassword(req, res) {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');
    const resetToken = String(req.body?.resetToken || '');

    if (!email || !newPassword || !confirmPassword || !resetToken) {
      return res.status(400).json({
        success: false,
        message: 'Email, new password, confirm password, and reset token are required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errorCode: 'WEAK_PASSWORD',
      });
    }

    if (!(await ensureDatabaseReady(res))) return;

    let tokenPayload = null;
    try {
      tokenPayload = jwt.verify(resetToken, config.jwtSecret);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    if (
      tokenPayload.email !== email ||
      tokenPayload.purpose !== 'password_reset' ||
      !tokenPayload.otpVerified ||
      !tokenPayload.otpId
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset token for this email.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    const accountCheck = await verifyTargetAccountExists(email);
    if (!accountCheck.exists) {
      return res.status(404).json({
        success: false,
        message: 'Account not found or inactive.',
        errorCode: accountCheck.reason === 'FIREBASE_USER_NOT_FOUND' ? 'FIREBASE_USER_NOT_FOUND' : 'USER_NOT_FOUND',
      });
    }

    // Atomically consume the verified OTP so concurrent reset requests cannot reuse it
    const consumedOtp = await Otp.findOneAndUpdate(
      {
        _id: tokenPayload.otpId,
        email,
        purpose: 'password_reset',
        verified: true,
        consumed: false,
        expiresAt: { $gt: new Date() },
      },
      { $set: { consumed: true, consumedAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!consumedOtp) {
      return res.status(400).json({
        success: false,
        message: 'OTP verification expired or already used. Please start over.',
        errorCode: 'OTP_EXPIRED_OR_USED',
      });
    }

    const passwordUpdate = await updateAccountPassword(email, newPassword, accountCheck.firebaseUid);

    await recordAudit(req, {
      action: 'PASSWORD_RESET_COMPLETED',
      module: 'auth',
      entityType: 'user',
      details: {
        email,
        firebaseUid: passwordUpdate.firebaseUid,
        firebasePasswordSynced: passwordUpdate.firebasePasswordSynced,
      },
    });

    return res.json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('[Reset Password Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Password reset failed. Please try again.',
      errorCode: 'PASSWORD_RESET_ERROR',
    });
  }
}

module.exports = {
  setupOwner,
  login,
  createFirebaseSession,
  resolveIdentifier,
  forgotPassword,
  getCurrentUser,
  logout,
  sendOtp,
  verifyOtp: verifyOtpHandler,
  resetPassword,
  sendResetLink,
  resetPasswordWithLink,
};
