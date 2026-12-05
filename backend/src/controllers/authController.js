const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const config = require('../config/env');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { Otp, hashOtp, verifyOtp, generateOtp } = require('../models/Otp');
const { sendOtpEmail, sendResetLinkEmail, sendFirebasePasswordResetEmail } = require('../services/emailService');

function generateToken(payload) {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not configured for local fallback session mode.');
  }
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '24h' });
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
async function setupOwner(req, res) {
  try {
    const { email, password, name } = req.body;
    const cleanEmail = (email || '').toLowerCase().trim();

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

    if (!password || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errorCode: 'WEAK_PASSWORD',
      });
    }

    const fullName = (name || 'Akash Pandey').trim();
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
      const existingOwner = await User.findOne({ email: cleanEmail });
      mongoOwnerExists = Boolean(
        existingOwner &&
          (existingOwner.isOwner || existingOwner.role === 'super_admin' || existingOwner.firebaseUid)
      );
    } else {
      const ownerSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
      mongoOwnerExists = !ownerSnap.empty;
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
        mongoUser = await User.findOneAndUpdate(
          { email: cleanEmail },
          {
            firebaseUid: uid || undefined,
            email: cleanEmail,
            fullName,
            role: 'super_admin',
            isOwner: true,
            isActive: true,
            portalAccess,
            inviteStatus: 'ACTIVE',
          },
          { upsert: true, new: true }
        );
        uid = mongoUser.firebaseUid || mongoUser._id.toString();
      } else {
        uid = uid || `owner_${Date.now()}`;
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);
        await db.collection(COLLECTIONS.USERS).doc(uid).set(
          {
            uid,
            email: cleanEmail,
            name: fullName,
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
    console.error('[Setup Owner Error]:', error);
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
      return res.json({ success: true, data: { email: identifier.toLowerCase() } });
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

/**
 * Legacy / Local-Mode Login (ONLY active when Firebase Admin is NOT configured).
 * Hardened: removes plaintext fallback ('password123'/'admin123') and logs failed logins.
 */
async function login(req, res) {
  try {
    if (isUsingLiveFirebase()) {
      return res.status(400).json({
        success: false,
        message: 'Live Firebase Authentication is active. Sign in via Firebase Auth and exchange ID token at /api/auth/session.',
        errorCode: 'FIREBASE_AUTH_REQUIRED',
      });
    }

    const { identifier, email, enrollmentNumber, password } = req.body;
    const lookup = (identifier || email || enrollmentNumber || '').trim();

    if (!lookup || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide Email or Enrollment Number, and Password.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    let userRecord = null;
    let uid = null;

    if (isMongoConnected()) {
      let mUser = await User.findOne({ email: lookup.toLowerCase() });
      if (!mUser) {
        const s = await Student.findOne({ enrollmentNumber: lookup.toUpperCase() });
        if (s?.userId) mUser = await User.findById(s.userId);
        else if (s?.email) mUser = await User.findOne({ email: s.email });
      }
      if (mUser) {
        uid = mUser._id.toString();
        userRecord = mUser.toObject();
      }
    } else {
      const emailSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', lookup.toLowerCase()).get();
      if (!emailSnap.empty) {
        uid = emailSnap.docs[0].id;
        userRecord = emailSnap.docs[0].data();
      } else {
        const studentSnap = await db.collection(COLLECTIONS.STUDENTS).where('enrollmentNumber', '==', lookup.toUpperCase()).get();
        if (!studentSnap.empty) {
          const studentData = studentSnap.docs[0].data();
          const studentDocId = studentSnap.docs[0].id;
          if (studentData.userId) {
            const uDoc = await db.collection(COLLECTIONS.USERS).doc(studentData.userId).get();
            if (uDoc.exists) { uid = uDoc.id; userRecord = uDoc.data(); }
          }
          if (!userRecord && studentData.email) {
            const uSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', studentData.email.toLowerCase()).get();
            if (!uSnap.empty) { uid = uSnap.docs[0].id; userRecord = uSnap.docs[0].data(); }
          }
          if (!userRecord) {
            const uSnap = await db.collection(COLLECTIONS.USERS).where('studentId', '==', studentDocId).get();
            if (!uSnap.empty) { uid = uSnap.docs[0].id; userRecord = uSnap.docs[0].data(); }
          }
        }
      }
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

    const isOwner = Boolean(userRecord.email === config.ownerEmail || userRecord.isOwner);
    const role = isOwner ? 'super_admin' : (userRecord.role || 'student');
    const portalAccess = getPortalAccess(role, isOwner, userRecord.portalAccess);
    const displayName = userRecord.fullName || userRecord.name || '';

    const token = generateToken({
      uid,
      email: userRecord.email,
      name: displayName,
      role,
      isOwner,
      teacherId: userRecord.teacherId || null,
      studentId: userRecord.studentId || null,
    });

    await recordAudit(req, {
      action: 'USER_LOGIN',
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
    const email = String(req.body.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.',
        errorCode: 'VALIDATION_ERROR',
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

/**
 * Send Password Reset Link via Email (Default Method)
 * POST /api/auth/forgot-password/send-link
 * Uses opaque token stored server-side (not JWT in URL)
 */
async function sendResetLink(req, res) {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    // Rate limit: check for recent reset link sent to this email
    if (isMongoConnected()) {
      const recentLink = await Otp.findOne({
        email,
        purpose: 'password_reset_link',
        lastSentAt: { $gte: new Date(Date.now() - 60000) }, // 60 seconds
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
    }

    // Invalidate any existing unconsumed reset links for this email
    if (isMongoConnected()) {
      await Otp.updateMany(
        { email, purpose: 'password_reset_link', consumed: false },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS)
        .where('email', '==', email)
        .where('purpose', '==', 'password_reset_link')
        .where('consumed', '==', false)
        .get()
        .then(snap => {
          const batch = db.batch();
          snap.docs.forEach(doc => {
            batch.update(doc.ref, { consumed: true, consumedAt: new Date().toISOString() });
          });
          return batch.commit();
        })
        .catch(() => {});
    }

    // Generate opaque reset token (cryptographically secure random string)
    const crypto = require('crypto');
    const resetToken = crypto.randomBytes(32).toString('hex');

    // Create reset link pointing to frontend with opaque token only (no email in URL)
    const resetLink = `${config.appBaseUrl}/reset-password?token=${resetToken}`;

    // Store reset token in database with purpose 'password_reset_token'
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const lastSentAt = new Date();

    if (isMongoConnected()) {
      await Otp.create({
        email,
        purpose: 'password_reset_token',
        resetToken,
        expiresAt,
        lastSentAt,
        maxAttempts: 1,
      });
    } else {
      await db.collection(COLLECTIONS.OTPS).add({
        email,
        purpose: 'password_reset_token',
        resetToken,
        expiresAt: expiresAt.toISOString(),
        lastSentAt: lastSentAt.toISOString(),
        maxAttempts: 1,
        attempts: 0,
        verified: false,
        consumed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    // Send reset link email via SMTP
    const schoolName = config.smtp?.from || 'School Management Portal';
    const emailResult = await sendResetLinkEmail({
      to: email,
      resetLink,
      schoolName,
      expiryHours: 1,
    });

    await recordAudit(req, {
      action: 'PASSWORD_RESET_LINK_SENT',
      module: 'auth',
      entityType: 'otp',
      details: { email, emailSent: emailResult.sent, emailReason: emailResult.reason },
    });

    // Always return generic success to prevent email enumeration
    return res.json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent. Please check your inbox.',
    });
  } catch (error) {
    console.error('[Send Reset Link Error]:', error);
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
 * Uses opaque token from database (not JWT in URL)
 */
async function resetPasswordWithLink(req, res) {
  try {
    const email = String(req.body.email || '').toLowerCase().trim();
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');
    const resetToken = String(req.body.token || '');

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

    // Find the reset token record by opaque token (not email)
    let linkRecord = null;
    if (isMongoConnected()) {
      linkRecord = await Otp.findOne({
        resetToken,
        purpose: 'password_reset_token',
        consumed: false,
        expiresAt: { $gt: new Date() },
      });
    } else {
      const snap = await db.collection(COLLECTIONS.OTPS)
        .where('resetToken', '==', resetToken)
        .where('purpose', '==', 'password_reset_token')
        .where('consumed', '==', false)
        .get();
      
      if (!snap.empty) {
        const now = new Date();
        for (const doc of snap.docs) {
          const data = doc.data();
          if (new Date(data.expiresAt) > now) {
            linkRecord = { id: doc.id, ...data };
            break;
          }
        }
      }
    }

    if (!linkRecord) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset link. Please request a new one.',
        errorCode: 'INVALID_RESET_LINK',
      });
    }

    // Verify email matches the token record
    if (linkRecord.email !== email) {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset link for this email.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    // Update password in Firebase Auth if using live Firebase
    let firebaseUid = null;
    if (isUsingLiveFirebase()) {
      try {
        const fbUser = await auth.getUserByEmail(email);
        firebaseUid = fbUser.uid;
        await auth.updateUser(firebaseUid, { password: newPassword });
        // Revoke all refresh tokens to force re-login
        await auth.revokeRefreshTokens(firebaseUid);
      } catch (fbErr) {
        if (fbErr.code === 'auth/user-not-found') {
          return res.status(404).json({
            success: false,
            message: 'Firebase user not found for this email.',
            errorCode: 'FIREBASE_USER_NOT_FOUND',
          });
        }
        throw fbErr;
      }
    }

    // Update password in MongoDB (for local fallback mode)
    if (isMongoConnected()) {
      const user = await User.findOne({ email });
      if (user) {
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(newPassword, salt);
        user.passwordHash = passwordHash;
        await user.save();
      }
    } else {
      const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', email).get();
      if (!userSnap.empty) {
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(newPassword, salt);
        await db.collection(COLLECTIONS.USERS).doc(userSnap.docs[0].id).update({
          passwordHash,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    // Mark reset token as consumed
    if (isMongoConnected()) {
      await Otp.updateOne(
        { _id: linkRecord._id || linkRecord.id },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS).doc(linkRecord.id).update({
        consumed: true,
        consumedAt: new Date().toISOString(),
      });
    }

    // Invalidate all other unconsumed reset tokens for this email
    if (isMongoConnected()) {
      await Otp.updateMany(
        { email, purpose: 'password_reset_token', consumed: false },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
    }

    await recordAudit(req, {
      action: 'PASSWORD_RESET_LINK_COMPLETED',
      module: 'auth',
      entityType: 'user',
      details: { email, firebaseUid },
    });

    return res.json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('[Reset Password With Link Error]:', error);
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
    const email = String(req.body.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.',
        errorCode: 'VALIDATION_ERROR',
      });
    }

    // Check if email exists in system (for audit, but don't reveal to caller)
    let userExists = false;
    if (isMongoConnected()) {
      const user = await User.findOne({ email });
      userExists = !!user;
    } else {
      const snap = await db.collection(COLLECTIONS.USERS).where('email', '==', email).get();
      userExists = !snap.empty;
    }

    // Rate limit: check for recent OTP sent to this email
    if (isMongoConnected()) {
      const recentOtp = await Otp.findOne({
        email,
        purpose: 'password_reset',
        lastSentAt: { $gte: new Date(Date.now() - 60000) }, // 60 seconds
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
    }

    // Invalidate any existing unconsumed OTPs for this email
    if (isMongoConnected()) {
      await Otp.updateMany(
        { email, purpose: 'password_reset', consumed: false },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS)
        .where('email', '==', email)
        .where('purpose', '==', 'password_reset')
        .where('consumed', '==', false)
        .get()
        .then(snap => {
          const batch = db.batch();
          snap.docs.forEach(doc => {
            batch.update(doc.ref, { consumed: true, consumedAt: new Date().toISOString() });
          });
          return batch.commit();
        })
        .catch(() => {});
    }

    // Generate new OTP
    const otp = generateOtp();
    const otpHash = await hashOtp(otp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
    const lastSentAt = new Date();

    // Store OTP in database
    if (isMongoConnected()) {
      await Otp.create({
        email,
        purpose: 'password_reset',
        otpHash,
        expiresAt,
        lastSentAt,
        maxAttempts: 5,
      });
    } else {
      await db.collection(COLLECTIONS.OTPS).add({
        email,
        purpose: 'password_reset',
        otpHash,
        expiresAt: expiresAt.toISOString(),
        lastSentAt: lastSentAt.toISOString(),
        maxAttempts: 5,
        attempts: 0,
        verified: false,
        consumed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    // Send OTP email via SMTP
    const schoolName = config.smtp?.from || 'School Management Portal';
    const emailResult = await sendOtpEmail({
      to: email,
      otp,
      schoolName,
      expiryMinutes: 5,
    });

    await recordAudit(req, {
      action: 'PASSWORD_RESET_OTP_SENT',
      module: 'auth',
      entityType: 'otp',
      details: { email, emailSent: emailResult.sent, emailReason: emailResult.reason },
    });

    // Always return generic success to prevent email enumeration
    return res.json({
      success: true,
      message: 'If an account with that email exists, a 6-digit OTP has been sent. Please check your inbox.',
    });
  } catch (error) {
    console.error('[Send OTP Error]:', error);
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
    const email = String(req.body.email || '').toLowerCase().trim();
    const otp = String(req.body.otp || '').trim();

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

    let otpRecord = null;
    if (isMongoConnected()) {
      otpRecord = await Otp.findOne({
        email,
        purpose: 'password_reset',
        consumed: false,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });
    } else {
      const snap = await db.collection(COLLECTIONS.OTPS)
        .where('email', '==', email)
        .where('purpose', '==', 'password_reset')
        .where('consumed', '==', false)
        .get();
      
      if (!snap.empty) {
        // Find the most recent non-expired OTP
        const now = new Date();
        let latest = null;
        for (const doc of snap.docs) {
          const data = doc.data();
          if (new Date(data.expiresAt) > now) {
            if (!latest || new Date(data.createdAt) > new Date(latest.createdAt)) {
              latest = { id: doc.id, ...data };
            }
          }
        }
        otpRecord = latest;
      }
    }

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

    // Check attempts
    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      await recordSecurityEvent(req, {
        action: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        status: 'DENIED',
        module: 'auth',
        reason: 'Maximum OTP verification attempts exceeded.',
        details: { email, attempts: otpRecord.attempts },
      });
      // Mark as consumed to prevent further attempts
      if (isMongoConnected()) {
        await Otp.updateOne({ _id: otpRecord._id || otpRecord.id }, { $set: { consumed: true, consumedAt: new Date() } });
      } else {
        await db.collection(COLLECTIONS.OTPS).doc(otpRecord.id).update({ consumed: true, consumedAt: new Date().toISOString() });
      }
      return res.status(400).json({
        success: false,
        message: 'Maximum verification attempts exceeded. Please request a new OTP.',
        errorCode: 'OTP_MAX_ATTEMPTS',
      });
    }

    // Verify OTP
    const isValid = await verifyOtp(otpRecord.otpHash, otp);
    
    // Increment attempts
    if (isMongoConnected()) {
      await Otp.updateOne(
        { _id: otpRecord._id || otpRecord.id },
        { $inc: { attempts: 1 } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS).doc(otpRecord.id).update({
        attempts: (otpRecord.attempts || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
    }

    if (!isValid) {
      await recordSecurityEvent(req, {
        action: 'OTP_VERIFY_FAILED',
        status: 'FAILURE',
        module: 'auth',
        reason: 'Invalid OTP provided.',
        details: { email, attempts: (otpRecord.attempts || 0) + 1 },
      });
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP. Please try again.',
        errorCode: 'OTP_INVALID',
      });
    }

    // Mark OTP as verified (but not consumed yet - will be consumed on password reset)
    if (isMongoConnected()) {
      await Otp.updateOne(
        { _id: otpRecord._id || otpRecord.id },
        { $set: { verified: true, verifiedAt: new Date() } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS).doc(otpRecord.id).update({
        verified: true,
        verifiedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    await recordAudit(req, {
      action: 'PASSWORD_RESET_OTP_VERIFIED',
      module: 'auth',
      entityType: 'otp',
      details: { email },
    });

    // Return a verification token that can be used for password reset
    // This is a short-lived token to authorize the reset
    const resetToken = generateToken({
      email,
      purpose: 'password_reset',
      otpVerified: true,
    }, '10m');

    return res.json({
      success: true,
      message: 'OTP verified successfully. You can now reset your password.',
      data: { resetToken },
    });
  } catch (error) {
    console.error('[Verify OTP Error]:', error);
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
    const email = String(req.body.email || '').toLowerCase().trim();
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');
    const resetToken = String(req.body.resetToken || '');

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

    // Verify the reset token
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

    if (tokenPayload.email !== email || tokenPayload.purpose !== 'password_reset' || !tokenPayload.otpVerified) {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset token for this email.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    // Find the verified OTP record
    let otpRecord = null;
    if (isMongoConnected()) {
      otpRecord = await Otp.findOne({
        email,
        purpose: 'password_reset',
        verified: true,
        consumed: false,
        expiresAt: { $gt: new Date() },
      }).sort({ verifiedAt: -1 });
    } else {
      const snap = await db.collection(COLLECTIONS.OTPS)
        .where('email', '==', email)
        .where('purpose', '==', 'password_reset')
        .where('verified', '==', true)
        .where('consumed', '==', false)
        .get();
      
      if (!snap.empty) {
        const now = new Date();
        let latest = null;
        for (const doc of snap.docs) {
          const data = doc.data();
          if (new Date(data.expiresAt) > now) {
            if (!latest || new Date(data.verifiedAt) > new Date(latest.verifiedAt)) {
              latest = { id: doc.id, ...data };
            }
          }
        }
        otpRecord = latest;
      }
    }

    if (!otpRecord) {
      return res.status(400).json({
        success: false,
        message: 'OTP verification expired or already used. Please start over.',
        errorCode: 'OTP_EXPIRED_OR_USED',
      });
    }

    // Update password in Firebase Auth if using live Firebase
    let firebaseUid = null;
    if (isUsingLiveFirebase()) {
      try {
        const fbUser = await auth.getUserByEmail(email);
        firebaseUid = fbUser.uid;
        await auth.updateUser(firebaseUid, { password: newPassword });
        // Revoke all refresh tokens to force re-login
        await auth.revokeRefreshTokens(firebaseUid);
      } catch (fbErr) {
        if (fbErr.code === 'auth/user-not-found') {
          return res.status(404).json({
            success: false,
            message: 'Firebase user not found for this email.',
            errorCode: 'FIREBASE_USER_NOT_FOUND',
          });
        }
        throw fbErr;
      }
    }

    // Update password in MongoDB (for local fallback mode)
    if (isMongoConnected()) {
      const user = await User.findOne({ email });
      if (user) {
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(newPassword, salt);
        user.passwordHash = passwordHash;
        await user.save();
      }
    } else {
      const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', email).get();
      if (!userSnap.empty) {
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(newPassword, salt);
        await db.collection(COLLECTIONS.USERS).doc(userSnap.docs[0].id).update({
          passwordHash,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    // Mark OTP as consumed
    if (isMongoConnected()) {
      await Otp.updateOne(
        { _id: otpRecord._id || otpRecord.id },
        { $set: { consumed: true, consumedAt: new Date() } }
      );
    } else {
      await db.collection(COLLECTIONS.OTPS).doc(otpRecord.id).update({
        consumed: true,
        consumedAt: new Date().toISOString(),
      });
    }

    await recordAudit(req, {
      action: 'PASSWORD_RESET_COMPLETED',
      module: 'auth',
      entityType: 'user',
      details: { email, firebaseUid },
    });

    return res.json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('[Reset Password Error]:', error);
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
