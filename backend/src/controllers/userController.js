const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const { User, ROLES } = require('../models/User');
const { Otp, generateResetToken, hashResetToken } = require('../models/Otp');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const config = require('../config/env');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { sendInvitation } = require('../services/invitationService');
const {
  sendAdminPasswordResetEmail,
  sendAdminUniquePasswordEmail,
  isValidRecipientEmail,
} = require('../services/emailService');
const { revokeAllTokensForUser } = require('../services/tokenRevocationService');
const { canManageRole, canAssignRole } = require('../services/authorizationService');

function derivePortalAccess(role, isOwner) {
  if (isOwner || role === 'super_admin') {
    return ['admin', 'teacher', 'student', 'result_publication', 'accounts'];
  }
  switch (role) {
    case 'admin':
      return ['admin', 'result_publication', 'accounts'];
    case 'accounts_admin':
    case 'accounts_staff':
      return ['accounts'];
    case 'teacher':
      return ['teacher'];
    default:
      return ['student'];
  }
}

function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function maskEmailForAudit(email) {
  const clean = String(email || '').trim().toLowerCase();
  const atIndex = clean.lastIndexOf('@');
  if (atIndex <= 0) return '***';
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex);
  return `${local.slice(0, 2)}***${domain}`;
}

const ADMIN_RESET_ELIGIBLE_ROLES = new Set(['teacher', 'student']);

async function findUserForAdminAction(requestedUserId, { includePasswordHash = false } = {}) {
  if (isMongoConnected()) {
    if (!/^[a-f0-9]{24}$/i.test(requestedUserId)) return null;
    let query = User.findById(requestedUserId);
    if (includePasswordHash) query = query.select('+passwordHash');
    const targetUser = await query;
    if (!targetUser) return null;
    return { targetUser, targetUserId: targetUser._id.toString() };
  }

  const snap = await db.collection(COLLECTIONS.USERS).doc(requestedUserId).get();
  if (!snap.exists) return null;
  return { targetUser: { id: snap.id, ...snap.data() }, targetUserId: snap.id };
}

function getAdminIdFromReq(req) {
  return String(req.user?._id || req.user?.id || req.user?.firebaseUid || req.user?.uid || '');
}

function classifyAdminEmailFailure(reason) {
  const reasonUpper = String(reason || 'EMAIL_DELIVERY_FAILED').toUpperCase();
  const isConfigReason =
    reasonUpper === 'EMAIL_NOT_CONFIGURED' ||
    reasonUpper === 'SMTP_NOT_CONFIGURED' ||
    reasonUpper.includes('NOT_CONFIGURED') ||
    reasonUpper === 'RESEND_UNVERIFIED_SENDER_DOMAIN' ||
    reasonUpper === 'RESEND_AUTH_FAILED';
  const isPlaceholderReason = reasonUpper === 'PLACEHOLDER_EMAIL_BLOCKED';
  return { reason: reasonUpper, isConfigReason, isPlaceholderReason };
}

function buildAdminSmtpFailure(reasonUpper, { uniquePassword = false } = {}) {
  const consequence = uniquePassword
    ? ' The account password was not changed.'
    : ' No password reset email was sent.';

  switch (reasonUpper) {
    case 'SMTP_AUTH_FAILED':
      return {
        status: 502,
        errorCode: 'SMTP_AUTH_FAILED',
        reason: reasonUpper,
        message:
          'Gmail SMTP authentication failed (535/EAUTH). Check SMTP_USER and use a Gmail App Password for SMTP_PASS, not the normal Gmail password. Also confirm 2-Step Verification is enabled for that Gmail account.' +
          consequence,
      };
    case 'SMTP_CONNECTION_FAILED':
      return {
        status: 502,
        errorCode: 'SMTP_CONNECTION_FAILED',
        reason: reasonUpper,
        message:
          'Unable to connect to the configured SMTP server. Check SMTP_HOST, SMTP_PORT, SMTP_SECURE (465=true, 587=false), and outbound network/firewall access, then try again.' +
          consequence,
      };
    case 'SMTP_VERIFICATION_FAILED':
      return {
        status: 502,
        errorCode: 'SMTP_VERIFICATION_FAILED',
        reason: reasonUpper,
        message:
          'SMTP verification failed. Verify SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, and SMTP_PASS, then restart the backend and try again.' +
          consequence,
      };
    default:
      return null;
  }
}

function buildResendFailure(reasonUpper, { uniquePassword = false } = {}) {
  const consequence = uniquePassword
    ? ' The account password was not changed.'
    : ' No password reset email was sent.';

  if (
    reasonUpper === 'RESEND_VALIDATION_ERROR' ||
    reasonUpper === 'RESEND_DOMAIN_UNVERIFIED' ||
    reasonUpper === 'RESEND_DOMAIN_NOT_FOUND' ||
    reasonUpper === 'RESEND_UNVERIFIED_SENDER_DOMAIN'
  ) {
    return {
      status: 400,
      errorCode: 'EMAIL_DOMAIN_VERIFICATION_REQUIRED',
      reason: reasonUpper,
      message:
        'Resend sender domain is not verified for external recipients. Verify a custom domain in Resend and set EMAIL_FROM to an address on that domain.' +
        consequence,
    };
  }

  if (reasonUpper === 'RESEND_AUTH_FAILED') {
    return {
      status: 503,
      errorCode: 'EMAIL_SERVICE_UNAVAILABLE',
      reason: reasonUpper,
      message:
        'Resend API authentication failed. Verify RESEND_API_KEY in backend environment configuration.' +
        consequence,
    };
  }

  return null;
}

function buildUniquePasswordFailure(reason) {
  const { reason: reasonUpper, isConfigReason, isPlaceholderReason } = classifyAdminEmailFailure(reason);
  if (isPlaceholderReason) {
    return {
      status: 400,
      errorCode: 'INVALID_EMAIL',
      reason: reasonUpper,
      message: 'The registered email address is not eligible to receive password emails.',
    };
  }
  const resendFailure = buildResendFailure(reasonUpper, { uniquePassword: true });
  if (resendFailure) return resendFailure;
  const smtpFailure = buildAdminSmtpFailure(reasonUpper, { uniquePassword: true });
  if (smtpFailure) return smtpFailure;
  if (isConfigReason) {
    return {
      status: 503,
      errorCode: 'EMAIL_NOT_CONFIGURED',
      reason: reasonUpper,
      message:
        'Email delivery is not configured, so the unique password email was not sent and the account password was not changed. For Gmail SMTP, set EMAIL_PROVIDER=smtp, SMTP_HOST=smtp.gmail.com, SMTP_PORT=465 with SMTP_SECURE=true (or port 587 with SMTP_SECURE=false), SMTP_USER, SMTP_PASS, and SMTP_FROM; alternatively configure RESEND_API_KEY and EMAIL_FROM.',
    };
  }
  return {
    status: 502,
    errorCode: 'EMAIL_DELIVERY_FAILED',
    reason: reasonUpper,
    message:
      'Unable to send the unique password email right now, so the account password was not changed. If using Resend, verify your sending domain or send only to verified recipient addresses, then try again.',
  };
}

const UNIQUE_PASSWORD_LENGTH = 16;
const UNIQUE_PASSWORD_CHARACTER_CLASSES = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!@#$%^&*-_=+',
];

function generateStrongRandomPassword() {
  const allCharacters = UNIQUE_PASSWORD_CHARACTER_CLASSES.join('');
  const characters = UNIQUE_PASSWORD_CHARACTER_CLASSES.map(
    (characterClass) => characterClass[crypto.randomInt(characterClass.length)]
  );
  while (characters.length < UNIQUE_PASSWORD_LENGTH) {
    characters.push(allCharacters[crypto.randomInt(allCharacters.length)]);
  }
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
  }
  return characters.join('');
}

function fingerprintPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function getStoredPasswordHashes(targetUser) {
  const hashes = [];
  if (targetUser?.passwordHash) hashes.push(targetUser.passwordHash);
  const history = targetUser?.passwordHistory || targetUser?._doc?.passwordHistory;
  if (Array.isArray(history)) {
    for (const entry of history) {
      if (typeof entry === 'string' && entry.trim()) hashes.push(entry.trim());
    }
  }
  return [...new Set(hashes)];
}

async function generateUniqueNonRepeatingPassword({ targetUser, usedFingerprints }) {
  const existingHashes = getStoredPasswordHashes(targetUser);
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generateStrongRandomPassword();
    const fingerprint = fingerprintPassword(candidate);
    if (usedFingerprints && usedFingerprints.has(fingerprint)) continue;

    let repeatsExisting = false;
    for (const passwordHash of existingHashes) {
      const matches = await bcrypt.compare(candidate, passwordHash).catch(() => false);
      if (matches) {
        repeatsExisting = true;
        break;
      }
    }
    if (repeatsExisting) continue;
    return { password: candidate, fingerprint };
  }
  throw new Error('Unable to generate a unique non-repeating password.');
}

async function syncFirebasePasswordForUser({ user, email, newPassword }) {
  if (!isUsingLiveFirebase()) {
    return { firebasePasswordSynced: false, firebaseUid: user.firebaseUid || null };
  }

  let firebaseUid = user.firebaseUid || null;
  if (!firebaseUid) {
    try {
      const firebaseUser = await auth.getUserByEmail(email);
      firebaseUid = firebaseUser.uid;
    } catch (firebaseError) {
      if (firebaseError.code !== 'auth/user-not-found') throw firebaseError;
    }
  }

  if (firebaseUid) {
    try {
      await auth.updateUser(firebaseUid, { password: newPassword });
    } catch (firebaseError) {
      if (firebaseError.code !== 'auth/user-not-found') throw firebaseError;
      firebaseUid = null;
    }
  }

  if (!firebaseUid) {
    try {
      const created = await auth.createUser({
        email,
        password: newPassword,
        emailVerified: true,
      });
      firebaseUid = created.uid;
    } catch (firebaseError) {
      if (firebaseError.code !== 'auth/email-already-exists') throw firebaseError;
      const existing = await auth.getUserByEmail(email);
      firebaseUid = existing.uid;
      await auth.updateUser(firebaseUid, { password: newPassword });
    }
  }

  try {
    await auth.revokeRefreshTokens(firebaseUid);
  } catch (revokeError) {
    console.warn('[AdminUniquePasswordEmail] Firebase refresh token revocation failed:', {
      message: revokeError?.message || 'unknown error',
    });
  }

  return { firebasePasswordSynced: true, firebaseUid };
}

async function restorePreviousPasswordHash(targetUserId, previousHash) {
  try {
    if (previousHash) {
      await User.updateOne({ _id: targetUserId }, { $set: { passwordHash: previousHash } });
    } else {
      await User.updateOne({ _id: targetUserId }, { $unset: { passwordHash: 1 } });
    }
    return true;
  } catch (rollbackError) {
    console.error('[AdminUniquePasswordEmail] Failed to restore previous password hash:', {
      message: rollbackError?.message || 'unknown error',
    });
    return false;
  }
}

async function sendUniquePasswordToUser({ targetUser, req, adminId, usedFingerprints }) {
  const targetEmail = String(targetUser.email || '').trim().toLowerCase();
  const maskedEmail = maskEmailForAudit(targetEmail);
  const targetUserId = targetUser._id ? targetUser._id.toString() : String(targetUser.id || '');
  const referenceId = await resolveEnrollmentOrEmployeeId(targetUser);
  const displayName = targetUser.fullName || targetUser.name || targetEmail;
  const previousHash = targetUser.passwordHash || null;

  let generated;
  try {
    generated = await generateUniqueNonRepeatingPassword({ targetUser, usedFingerprints });
    if (usedFingerprints) usedFingerprints.add(generated.fingerprint);
  } catch (generationError) {
    console.error('[AdminUniquePasswordEmail] Password generation failed:', {
      message: generationError?.message || 'unable to generate password',
    });
    await recordAudit(req, {
      action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_FAILED',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'FAILURE',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        reason: 'PASSWORD_GENERATION_FAILED',
      },
    });
    return {
      success: false,
      status: 500,
      errorCode: 'PASSWORD_GENERATION_FAILED',
      message: 'Unable to generate a unique password right now. The account password was not changed.',
    };
  }

  const newPasswordHash = await bcrypt.hash(generated.password, 12);
  targetUser.passwordHash = newPasswordHash;
  await targetUser.save();

  let emailResult;
  try {
    emailResult = await sendAdminUniquePasswordEmail({
      to: targetEmail,
      name: displayName,
      role: targetUser.role,
      referenceId,
      password: generated.password,
      schoolName: 'School Management Portal',
    });
  } catch (sendError) {
    console.error('[AdminUniquePasswordEmail] Email send threw:', {
      message: sendError?.message || 'unknown error',
    });
    emailResult = { sent: false, reason: 'EMAIL_SEND_EXCEPTION' };
  }

  if (!emailResult.sent) {
    await restorePreviousPasswordHash(targetUserId, previousHash);
    const failure = buildUniquePasswordFailure(emailResult.reason);
    await recordAudit(req, {
      action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_FAILED',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'FAILURE',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        reason: failure.reason,
      },
    });
    return failure;
  }

  let firebaseSync;
  try {
    firebaseSync = await syncFirebasePasswordForUser({
      user: targetUser,
      email: targetEmail,
      newPassword: generated.password,
    });
  } catch (firebaseError) {
    console.error('[AdminUniquePasswordEmail] Firebase password sync failed:', {
      message: firebaseError?.message || 'unknown error',
    });
    await restorePreviousPasswordHash(targetUserId, previousHash);
    await recordAudit(req, {
      action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_FAILED',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'FAILURE',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        reason: 'FIREBASE_SYNC_FAILED',
      },
    });
    return {
      success: false,
      status: 502,
      errorCode: 'FIREBASE_SYNC_FAILED',
      reason: 'FIREBASE_SYNC_FAILED',
      message: 'Unable to sync the new password with Firebase Auth, so the previous password was restored. Please try again later.',
    };
  }

  if (firebaseSync.firebaseUid && !targetUser.firebaseUid) {
    await User.updateOne(
      { _id: targetUser._id },
      { $set: { firebaseUid: firebaseSync.firebaseUid } }
    ).catch(() => {});
  }

  await Otp.updateMany(
    { email: targetEmail, purpose: 'password_reset_token', consumed: false },
    { $set: { consumed: true, consumedAt: new Date() } }
  ).catch(() => {});

  revokeAllTokensForUser({
    uid: targetUserId,
    firebaseUid: firebaseSync.firebaseUid || targetUser.firebaseUid || null,
    email: targetEmail,
  });

  await recordAudit(req, {
    action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_SENT',
    module: 'users',
    entityType: 'user',
    entityId: targetUserId,
    recordReference: maskedEmail,
    status: 'SUCCESS',
    details: {
      adminId,
      targetUserId,
      role: targetUser.role,
      email: maskedEmail,
      maskedEmail,
      firebasePasswordSynced: Boolean(firebaseSync.firebasePasswordSynced),
      status: 'SUCCESS',
    },
  });

  return {
    success: true,
    email: maskedEmail,
    message: `A unique password was generated and emailed to ${maskedEmail}.`,
  };
}

async function resolveEnrollmentOrEmployeeId(targetUser) {
  if (!targetUser) return '';
  try {
    if (targetUser.enrollmentNumber) return String(targetUser.enrollmentNumber).trim();
    if (targetUser.employeeCode) return String(targetUser.employeeCode).trim();

    if (targetUser.role === 'student') {
      if (isMongoConnected()) {
        if (targetUser.studentId) {
          const student = await Student.findById(targetUser.studentId).select('enrollmentNumber').lean();
          if (student?.enrollmentNumber) return student.enrollmentNumber;
        }
        if (targetUser._id) {
          const student = await Student.findOne({ userId: targetUser._id })
            .select('enrollmentNumber')
            .lean();
          if (student?.enrollmentNumber) return student.enrollmentNumber;
        }
      } else if (targetUser.studentId) {
        const snap = await db
          .collection(COLLECTIONS.STUDENTS)
          .doc(String(targetUser.studentId))
          .get();
        if (snap.exists && snap.data()?.enrollmentNumber) {
          return String(snap.data().enrollmentNumber).trim();
        }
      }
    }

    if (targetUser.role === 'teacher') {
      if (isMongoConnected()) {
        if (targetUser.teacherId) {
          const teacher = await Teacher.findById(targetUser.teacherId).select('employeeCode').lean();
          if (teacher?.employeeCode) return teacher.employeeCode;
        }
        if (targetUser._id) {
          const teacher = await Teacher.findOne({ userId: targetUser._id })
            .select('employeeCode')
            .lean();
          if (teacher?.employeeCode) return teacher.employeeCode;
        }
      } else if (targetUser.teacherId) {
        const snap = await db
          .collection(COLLECTIONS.TEACHERS)
          .doc(String(targetUser.teacherId))
          .get();
        if (snap.exists && snap.data()?.employeeCode) {
          return String(snap.data().employeeCode).trim();
        }
      }
    }
  } catch (err) {
    console.warn('[AdminPasswordResetEmail] Unable to resolve reference ID:', {
      message: err?.message || 'lookup failed',
    });
  }
  return '';
}

async function getUsers(req, res) {
  try {
    if (isMongoConnected()) {
      const users = await User.find({}).sort({ email: 1 });
      return res.json({ success: true, count: users.length, data: users.map((u) => u.toJSON()) });
    }

    const snap = await db.collection(COLLECTIONS.USERS).get();
    const users = snap.docs.map((doc) => {
      const data = doc.data();
      const { passwordHash, ...safeUser } = data;
      return { id: doc.id, ...safeUser };
    });
    users.sort((a, b) => (a.email || '').localeCompare(b.email || ''));
    return res.json({ success: true, count: users.length, data: users });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createUser(req, res) {
  let createdFirebaseUid = null;
  try {
    const { 
      email, 
      name, 
      fullName, 
      role, 
      password,
      // Profile fields
      phone,
      address,
      dateOfBirth,
      gender,
      photoUrl,
      photoPublicId,
    } = req.body;
    const displayName = String(fullName || name || '').trim();
    if (!email || !displayName || !role) {
      return res.status(400).json({ success: false, message: 'Email, full name, and role are required.' });
    }
    if (!ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: `Invalid role. Allowed: ${ROLES.join(', ')}` });
    }
    if (role === 'teacher' || role === 'student') {
      return res.status(400).json({
        success: false,
        message: `Create ${role} accounts from the ${role === 'teacher' ? 'Teachers' : 'Students'} module so their academic profile is linked.`,
        errorCode: 'USE_DEDICATED_ENDPOINT',
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

    // Strict role-creation hierarchy enforcement
    // The configured owner email is promoted below regardless of the
    // requested role, so only the primary owner may provision that identity.
    if (cleanEmail === config.ownerEmail && !req.user.isOwner) {
      return res.status(403).json({ success: false, message: 'Only the primary owner can provision the owner account.' });
    }
    if (role === 'super_admin' && cleanEmail !== config.ownerEmail && !req.user.isOwner) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_SUPER_ADMIN_CREATE',
        status: 'DENIED',
        module: 'users',
        reason: 'Attempted unauthorized Super Admin creation.',
        details: { targetEmail: cleanEmail },
      });
      return res.status(403).json({
        success: false,
        message: 'Only the primary owner can assign or create Super Admin roles.',
      });
    }

    if (!canAssignRole(req.user, role)) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_ROLE_ASSIGNMENT',
        status: 'DENIED',
        module: 'users',
        reason: `Role '${req.user.role}' cannot create '${role}' account.`,
        details: { targetEmail: cleanEmail, targetRole: role },
      });
      return res.status(403).json({
        success: false,
        message: `Forbidden: Role '${req.user.role}' cannot create '${role}' accounts.`,
      });
    }

    const isOwner = cleanEmail === config.ownerEmail;
    const finalRole = isOwner ? 'super_admin' : role;
    const portalAccess = derivePortalAccess(finalRole, isOwner);

    if (isMongoConnected()) {
      const existing = await User.findOne({ email: cleanEmail });
      if (existing) {
        return res.status(409).json({ success: false, message: 'User with this email already exists.' });
      }
    } else {
      const existingSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
      if (!existingSnap.empty) {
        return res.status(409).json({ success: false, message: 'User with this email already exists.' });
      }
    }

    if (isUsingLiveFirebase()) {
      try {
        const fbUser = await auth.createUser({
          email: cleanEmail,
          displayName,
          emailVerified: false,
          disabled: false,
          ...(password ? { password } : {}),
        });
        createdFirebaseUid = fbUser.uid;
        await auth.setCustomUserClaims(createdFirebaseUid, { role: finalRole, isOwner });
      } catch (fbErr) {
        if (fbErr.code === 'auth/email-already-exists') {
          return res.status(409).json({
            success: false,
            message: 'A Firebase account with this email already exists. Sign in or reset its password instead.',
            errorCode: 'FIREBASE_USER_EXISTS',
          });
        }
        throw fbErr;
      }
    }

    let createdRecord = null;
    if (isMongoConnected()) {
      const doc = await User.create({
        firebaseUid: createdFirebaseUid || undefined,
        email: cleanEmail,
        fullName: displayName,
        role: finalRole,
        isOwner,
        isActive: true,
        portalAccess,
        inviteStatus: isUsingLiveFirebase() && !password ? 'PENDING' : 'ACTIVE',
        authProvider: 'invited',
        // Profile fields
        phone: phone || '',
        address: address || '',
        dateOfBirth: dateOfBirth || '',
        gender: gender || 'Not Specified',
        photoUrl: photoUrl || '',
        photoPublicId: photoPublicId || '',
      });
      createdRecord = doc.toJSON();
    } else {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = password ? await bcrypt.hash(password, salt) : undefined;
      const userData = {
        ...(createdFirebaseUid ? { uid: createdFirebaseUid, firebaseUid: createdFirebaseUid } : {}),
        email: cleanEmail,
        name: displayName,
        fullName: displayName,
        role: finalRole,
        isOwner,
        isActive: true,
        portalAccess,
        ...(passwordHash ? { passwordHash } : {}),
        createdAt: new Date().toISOString(),
        // Profile fields
        phone: phone || '',
        address: address || '',
        dateOfBirth: dateOfBirth || '',
        gender: gender || 'Not Specified',
        photoUrl: photoUrl || '',
        photoPublicId: photoPublicId || '',
      };
      const docRef = createdFirebaseUid
        ? db.collection(COLLECTIONS.USERS).doc(createdFirebaseUid)
        : db.collection(COLLECTIONS.USERS).doc();
      await docRef.set(userData);
      const { passwordHash: _, ...safe } = userData;
      createdRecord = { id: docRef.id, ...safe };
    }

    await recordAudit(req, {
      action: 'CREATE_USER',
      module: 'users',
      entityType: 'user',
      entityId: createdRecord.id,
      recordReference: cleanEmail,
      newValues: { email: cleanEmail, fullName: displayName, role: finalRole, portalAccess },
    });

    let invitation = { sent: false, linkGenerated: false };
    if (isUsingLiveFirebase()) {
      try {
        invitation = await sendInvitation({
          email: cleanEmail,
          name: displayName,
          role: finalRole,
          requestContext: { requestId: req.requestId, actorId: req.user?.id }
        });
      } catch (inviteErr) {
        // Account creation must not fail just because delivery failed.
        invitation = { sent: false, linkGenerated: false, reason: 'INVITATION_SEND_FAILED' };
      }
    }

    return res.status(201).json({
      success: true,
      message: 'User created successfully.',
      data: createdRecord,
      invitationLinkGenerated: Boolean(invitation.linkGenerated),
      invitationEmailSent: Boolean(invitation.sent),
      invitationEmailProvider: invitation.provider || null,
      invitationEmailReason: invitation.sent ? null : invitation.reason || null,
    });
  } catch (error) {
    // Compensating rollback of Firebase Auth user if MongoDB/DB step fails
    if (createdFirebaseUid && isUsingLiveFirebase()) {
      await auth.deleteUser(createdFirebaseUid).catch(() => {});
    }
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateUserRole(req, res) {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (!ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: `Invalid role. Allowed: ${ROLES.join(', ')}` });
    }

    let targetUser = null;
    if (isMongoConnected()) {
      targetUser = await User.findById(id);
      if (!targetUser) return res.status(404).json({ success: false, message: 'User not found.' });
    } else {
      const snap = await db.collection(COLLECTIONS.USERS).doc(id).get();
      if (!snap.exists) return res.status(404).json({ success: false, message: 'User not found.' });
      targetUser = snap.data();
    }

    if ((targetUser.email === config.ownerEmail || targetUser.isOwner) && !req.user.isOwner) {
      return res.status(403).json({ success: false, message: 'Only the primary owner can modify the owner account.' });
    }
    if ((targetUser.email === config.ownerEmail || targetUser.isOwner) && role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'The primary owner account cannot be demoted from Super Admin.' });
    }

    if (!canManageRole(req.user, targetUser.role) || !canAssignRole(req.user, role)) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_ROLE_CHANGE',
        status: 'DENIED',
        module: 'users',
        reason: `Role '${req.user.role}' attempted unauthorized role change (${targetUser.role} -> ${role}).`,
        details: { targetUserId: id, targetEmail: targetUser.email },
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Insufficient privileges to assign or modify this role.',
      });
    }

    const oldSnapshot = { role: targetUser.role, portalAccess: targetUser.portalAccess };
    const portalAccess = derivePortalAccess(role, Boolean(targetUser.isOwner));

    if (isMongoConnected()) {
      targetUser.role = role;
      targetUser.portalAccess = portalAccess;
      await targetUser.save();
    } else {
      await db.collection(COLLECTIONS.USERS).doc(id).update({
        role,
        portalAccess,
        updatedAt: new Date().toISOString(),
      });
    }

    const fbUid = targetUser.firebaseUid || id;
    if (isUsingLiveFirebase() && fbUid) {
      await auth.setCustomUserClaims(fbUid, { role, isOwner: Boolean(targetUser.isOwner) }).catch(() => {});
    }

    await recordAudit(req, {
      action: 'UPDATE_USER_ROLE',
      module: 'users',
      entityType: 'user',
      entityId: id,
      recordReference: targetUser.email,
      previousValues: oldSnapshot,
      newValues: { role, portalAccess },
    });

    return res.json({ success: true, message: 'User role updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function toggleUserStatus(req, res) {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    let targetUser = null;
    if (isMongoConnected()) {
      targetUser = await User.findById(id);
      if (!targetUser) return res.status(404).json({ success: false, message: 'User not found.' });
    } else {
      const snap = await db.collection(COLLECTIONS.USERS).doc(id).get();
      if (!snap.exists) return res.status(404).json({ success: false, message: 'User not found.' });
      targetUser = snap.data();
    }

    if (targetUser.email === config.ownerEmail || targetUser.isOwner) {
      return res.status(403).json({ success: false, message: 'Primary owner account cannot be deactivated.' });
    }
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive must be true or false.' });
    }
    if (!canManageRole(req.user, targetUser.role)) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_STATUS_CHANGE',
        status: 'DENIED',
        module: 'users',
        reason: `Role '${req.user.role}' attempted to change status of '${targetUser.role}'.`,
        details: { targetUserId: id, targetEmail: targetUser.email },
      });
      return res.status(403).json({ success: false, message: 'Forbidden: Cannot change status for this role.' });
    }

    const oldStatus = targetUser.isActive !== false;
    const nextStatus = Boolean(isActive);

    if (isMongoConnected()) {
      targetUser.isActive = nextStatus;
      targetUser.inviteStatus = nextStatus ? 'ACTIVE' : 'SUSPENDED';
      await targetUser.save();
    } else {
      await db.collection(COLLECTIONS.USERS).doc(id).update({
        isActive: nextStatus,
        updatedAt: new Date().toISOString(),
      });
    }

    const fbUid = targetUser.firebaseUid || id;
    if (isUsingLiveFirebase() && fbUid) {
      await auth.updateUser(fbUid, { disabled: !nextStatus }).catch(() => {});
    }

    await recordAudit(req, {
      action: 'TOGGLE_USER_STATUS',
      module: 'users',
      entityType: 'user',
      entityId: id,
      recordReference: targetUser.email,
      previousValues: { isActive: oldStatus },
      newValues: { isActive: nextStatus },
    });

    return res.json({
      success: true,
      message: `User ${nextStatus ? 'activated' : 'deactivated'} successfully.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function sendFirebasePasswordReset(req, res) {
  try {
    const { userId } = req.params;
    const requestedUserId = String(userId || '').trim();
    let targetUser = null;
    let targetUserId = requestedUserId;

    if (isMongoConnected()) {
      if (!/^[a-f0-9]{24}$/i.test(requestedUserId)) {
        return res.status(404).json({ success: false, message: 'User not found.', errorCode: 'USER_NOT_FOUND' });
      }
      targetUser = await User.findById(requestedUserId);
      if (!targetUser) {
        return res.status(404).json({ success: false, message: 'User not found.', errorCode: 'USER_NOT_FOUND' });
      }
      targetUserId = targetUser._id.toString();
    } else {
      const snap = await db.collection(COLLECTIONS.USERS).doc(requestedUserId).get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, message: 'User not found.', errorCode: 'USER_NOT_FOUND' });
      }
      targetUser = { id: snap.id, ...snap.data() };
    }

    if (!ADMIN_RESET_ELIGIBLE_ROLES.has(targetUser.role)) {
      return res.status(400).json({
        success: false,
        message: 'Password reset links can only be sent to Teacher and Student accounts.',
        errorCode: 'UNSUPPORTED_ROLE',
      });
    }

    if (targetUser.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Cannot send a password reset link to a deactivated account. Activate the account first.',
        errorCode: 'USER_INACTIVE',
      });
    }

    const targetEmail = String(targetUser.email || '').trim().toLowerCase();
    if (!isValidEmailFormat(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'User does not have a valid registered email address.',
        errorCode: 'INVALID_EMAIL',
      });
    }

    const maskedEmail = maskEmailForAudit(targetEmail);
    const webApiKey = String(config.firebase.webApiKey || process.env.FIREBASE_WEB_API_KEY || '').trim();
    if (!webApiKey) {
      return res.status(503).json({
        success: false,
        message: 'Firebase password reset is not configured. Set FIREBASE_WEB_API_KEY on the backend to enable this feature.',
        errorCode: 'FIREBASE_NOT_CONFIGURED',
      });
    }

    let firebaseSuccess = false;
    let firebaseErrorCode = '';
    try {
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(webApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: targetEmail }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        firebaseSuccess = true;
      } else {
        const rawMessage = String(data?.error?.message || '');
        firebaseErrorCode = rawMessage.split(':')[0].trim().toUpperCase() || 'UNKNOWN_ERROR';
      }
    } catch (error) {
      console.error('[FirebasePasswordReset] Request failed:', { message: error?.message || 'network error' });
      firebaseErrorCode = 'NETWORK_ERROR';
    }

    if (!firebaseSuccess) {
      if (firebaseErrorCode === 'EMAIL_NOT_FOUND') {
        return res.status(404).json({
          success: false,
          message: 'This account is not registered in Firebase Auth.',
          errorCode: 'FIREBASE_USER_NOT_FOUND',
        });
      }
      if (firebaseErrorCode === 'INVALID_EMAIL') {
        return res.status(400).json({
          success: false,
          message: 'The registered email address is not valid for Firebase password reset.',
          errorCode: 'INVALID_EMAIL',
        });
      }
      if (firebaseErrorCode === 'TOO_MANY_ATTEMPTS_TRY_LATER') {
        return res.status(429).json({
          success: false,
          message: 'Too many password reset attempts. Please wait and try again.',
          errorCode: 'RATE_LIMITED',
        });
      }
      return res.status(502).json({
        success: false,
        message: 'Unable to send Firebase password reset email right now. Please try again later.',
        errorCode: 'FIREBASE_RESET_FAILED',
      });
    }

    const adminId = String(req.user?._id || req.user?.id || req.user?.firebaseUid || req.user?.uid || '');
    await recordAudit(req, {
      action: 'ADMIN_SENT_FIREBASE_PASSWORD_RESET',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'SUCCESS',
      details: {
        adminId,
        targetUserId,
        email: maskedEmail,
        maskedEmail,
        status: 'SUCCESS',
      },
    });

    return res.status(200).json({
      success: true,
      email: maskedEmail,
      message: `Password reset link sent to ${maskedEmail} via Firebase.`,
    });
  } catch (error) {
    console.error('[FirebasePasswordReset] Unexpected error:', { message: error?.message || 'unexpected error' });
    return res.status(502).json({
      success: false,
      message: 'Unable to send Firebase password reset email right now. Please try again later.',
      errorCode: 'FIREBASE_RESET_FAILED',
    });
  }
}

async function sendPasswordResetEmail(req, res) {
  try {
    const { userId } = req.params;
    const requestedUserId = String(userId || '').trim();
    const found = await findUserForAdminAction(requestedUserId);
    if (!found) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      });
    }

    const { targetUser, targetUserId } = found;

    if (!ADMIN_RESET_ELIGIBLE_ROLES.has(targetUser.role)) {
      return res.status(400).json({
        success: false,
        message: 'Password reset emails can only be sent to Teacher and Student accounts.',
        errorCode: 'UNSUPPORTED_ROLE',
      });
    }

    if (targetUser.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Cannot send a password reset email to a deactivated account. Activate the account first.',
        errorCode: 'USER_INACTIVE',
      });
    }

    const targetEmail = String(targetUser.email || '').trim().toLowerCase();
    if (!isValidEmailFormat(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'User does not have a valid registered email address.',
        errorCode: 'INVALID_EMAIL',
      });
    }
    if (!isValidRecipientEmail(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'The registered email address is not eligible to receive password reset emails.',
        errorCode: 'INVALID_EMAIL',
      });
    }

    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message:
          'Password reset email requires a database connection. MongoDB is not connected right now, so no reset token can be stored. Check MONGODB_URI and try again.',
        errorCode: 'MONGODB_UNAVAILABLE',
        databaseUnavailable: true,
      });
    }

    const maskedEmail = maskEmailForAudit(targetEmail);
    const referenceId = await resolveEnrollmentOrEmployeeId(targetUser);
    const rawToken = generateResetToken();
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const baseUrl = String(config.appBaseUrl || '').replace(/\/+$/, '');
    const resetLink = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(targetEmail)}`;

    const createdToken = await Otp.create({
      email: targetEmail,
      purpose: 'password_reset_token',
      resetToken: tokenHash,
      expiresAt,
      lastSentAt: new Date(),
      maxAttempts: 1,
    });

    const displayName = targetUser.fullName || targetUser.name || targetEmail;
    let emailResult;
    try {
      emailResult = await sendAdminPasswordResetEmail({
        to: targetEmail,
        name: displayName,
        role: targetUser.role,
        referenceId,
        resetLink,
        schoolName: 'School Management Portal',
        expiryHours: 1,
      });
    } catch (sendErr) {
      console.error('[AdminPasswordResetEmail] Email send threw:', {
        message: sendErr?.message || 'unknown error',
      });
      emailResult = { sent: false, reason: 'EMAIL_SEND_EXCEPTION' };
    }

    const adminId = String(
      req.user?._id || req.user?.id || req.user?.firebaseUid || req.user?.uid || ''
    );

    if (!emailResult.sent) {
      // Invalidate ONLY the token created by this failed request.
      await Otp.updateOne(
        { _id: createdToken._id },
        { $set: { consumed: true, consumedAt: new Date() } }
      );

      const reason = String(emailResult.reason || 'EMAIL_DELIVERY_FAILED');
      const reasonUpper = reason.toUpperCase();
      const isConfigReason =
        reasonUpper === 'EMAIL_NOT_CONFIGURED' ||
        reasonUpper === 'SMTP_NOT_CONFIGURED' ||
        reasonUpper.includes('NOT_CONFIGURED');
      const isPlaceholderReason = reasonUpper === 'PLACEHOLDER_EMAIL_BLOCKED';

      await recordAudit(req, {
        action: 'ADMIN_PASSWORD_RESET_EMAIL_FAILED',
        module: 'users',
        entityType: 'user',
        entityId: targetUserId,
        recordReference: maskedEmail,
        status: 'FAILURE',
        details: {
          adminId,
          targetUserId,
          role: targetUser.role,
          email: maskedEmail,
          reason: isConfigReason ? 'EMAIL_NOT_CONFIGURED' : reasonUpper,
        },
      });

      if (isPlaceholderReason) {
        return res.status(400).json({
          success: false,
          message: 'The registered email address is not eligible to receive password reset emails.',
          errorCode: 'INVALID_EMAIL',
        });
      }
      const resendFailure = buildResendFailure(reasonUpper);
      if (resendFailure) {
        return res.status(resendFailure.status).json({
          success: false,
          message: resendFailure.message,
          errorCode: resendFailure.errorCode,
        });
      }
      const smtpFailure = buildAdminSmtpFailure(reasonUpper);
      if (smtpFailure) {
        return res.status(smtpFailure.status).json({
          success: false,
          message: smtpFailure.message,
          errorCode: smtpFailure.errorCode,
        });
      }
      if (isConfigReason) {
        return res.status(503).json({
          success: false,
          message:
            'Email delivery is not configured, so no password reset email was sent. For Gmail SMTP, set EMAIL_PROVIDER=smtp, SMTP_HOST=smtp.gmail.com, SMTP_PORT=465 with SMTP_SECURE=true (or port 587 with SMTP_SECURE=false), SMTP_USER, SMTP_PASS, and SMTP_FROM; alternatively configure RESEND_API_KEY and EMAIL_FROM.',
          errorCode: 'EMAIL_NOT_CONFIGURED',
        });
      }
      return res.status(502).json({
        success: false,
        message: 'Unable to send the password reset email right now. Please try again later.',
        errorCode: 'EMAIL_DELIVERY_FAILED',
      });
    }

    // Delivery succeeded: invalidate older unconsumed reset link tokens for this account.
    await Otp.updateMany(
      {
        email: targetEmail,
        purpose: 'password_reset_token',
        consumed: false,
        _id: { $ne: createdToken._id },
      },
      { $set: { consumed: true, consumedAt: new Date() } }
    );

    await recordAudit(req, {
      action: 'ADMIN_PASSWORD_RESET_EMAIL_SENT',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'SUCCESS',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        maskedEmail,
        provider: emailResult.provider || 'email',
        status: 'SUCCESS',
      },
    });

    return res.status(200).json({
      success: true,
      email: maskedEmail,
      message: `Password reset / setup email sent to ${maskedEmail}.`,
    });
  } catch (error) {
    console.error('[AdminPasswordResetEmail] Unexpected error:', {
      message: error?.message || 'unexpected error',
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to send the password reset email right now. Please try again later.',
      errorCode: 'ADMIN_PASSWORD_RESET_EMAIL_ERROR',
    });
  }
}

async function processResetLinkForUser({ targetUser, req, adminId }) {
  const targetEmail = String(targetUser.email || '').trim().toLowerCase();
  const maskedEmail = maskEmailForAudit(targetEmail);
  const targetUserId = targetUser._id ? targetUser._id.toString() : String(targetUser.id || '');
  let createdToken = null;

  try {
    const referenceId = await resolveEnrollmentOrEmployeeId(targetUser);
    const rawToken = generateResetToken();
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const baseUrl = String(config.appBaseUrl || '').replace(/\/+$/, '');
    const resetLink = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(targetEmail)}`;

    createdToken = await Otp.create({
      email: targetEmail,
      purpose: 'password_reset_token',
      resetToken: tokenHash,
      expiresAt,
      lastSentAt: new Date(),
      maxAttempts: 1,
    });

    const displayName = targetUser.fullName || targetUser.name || targetEmail;
    let emailResult;
    try {
      emailResult = await sendAdminPasswordResetEmail({
        to: targetEmail,
        name: displayName,
        role: targetUser.role,
        referenceId,
        resetLink,
        schoolName: 'School Management Portal',
        expiryHours: 1,
      });
    } catch (sendError) {
      console.error('[AdminPasswordResetEmail] Bulk email send threw:', {
        message: sendError?.message || 'unknown error',
      });
      emailResult = { sent: false, reason: 'EMAIL_SEND_EXCEPTION' };
    }

    if (!emailResult.sent) {
      await Otp.updateOne(
        { _id: createdToken._id },
        { $set: { consumed: true, consumedAt: new Date() } }
      ).catch(() => {});
      const failure = classifyAdminEmailFailure(emailResult.reason);
      await recordAudit(req, {
        action: 'ADMIN_PASSWORD_RESET_EMAIL_FAILED',
        module: 'users',
        entityType: 'user',
        entityId: targetUserId,
        recordReference: maskedEmail,
        status: 'FAILURE',
        details: {
          adminId,
          targetUserId,
          role: targetUser.role,
          email: maskedEmail,
          reason: failure.reason,
        },
      });
      return { success: false, reason: failure.reason };
    }

    await Otp.updateMany(
      {
        email: targetEmail,
        purpose: 'password_reset_token',
        consumed: false,
        _id: { $ne: createdToken._id },
      },
      { $set: { consumed: true, consumedAt: new Date() } }
    );

    await recordAudit(req, {
      action: 'ADMIN_PASSWORD_RESET_EMAIL_SENT',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'SUCCESS',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        maskedEmail,
        provider: emailResult.provider || 'email',
        status: 'SUCCESS',
      },
    });

    return { success: true, email: maskedEmail };
  } catch (error) {
    if (createdToken?._id) {
      await Otp.updateOne(
        { _id: createdToken._id },
        { $set: { consumed: true, consumedAt: new Date() } }
      ).catch(() => {});
    }
    console.error('[AdminPasswordResetEmail] Bulk processing failed for user:', {
      message: error?.message || 'unknown error',
    });
    await recordAudit(req, {
      action: 'ADMIN_PASSWORD_RESET_EMAIL_FAILED',
      module: 'users',
      entityType: 'user',
      entityId: targetUserId,
      recordReference: maskedEmail,
      status: 'FAILURE',
      details: {
        adminId,
        targetUserId,
        role: targetUser.role,
        email: maskedEmail,
        reason: 'PROCESSING_ERROR',
      },
    }).catch(() => {});
    return { success: false, reason: 'PROCESSING_ERROR' };
  }
}

async function sendAllPasswordResetEmails(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message:
          'Bulk password reset emails require a database connection. MongoDB is not connected right now, so no reset tokens can be stored. Check MONGODB_URI and try again.',
        errorCode: 'MONGODB_UNAVAILABLE',
        databaseUnavailable: true,
      });
    }

    const candidates = await User.find({
      role: { $in: ['teacher', 'student'] },
      isActive: { $ne: false },
    }).sort({ email: 1 });

    const summary = {
      totalEligible: candidates.length,
      sent: 0,
      skipped: 0,
      skippedMissingEmail: 0,
      failed: 0,
    };
    const adminId = getAdminIdFromReq(req);

    for (const targetUser of candidates) {
      const targetEmail = String(targetUser.email || '').trim().toLowerCase();
      if (!isValidEmailFormat(targetEmail) || !isValidRecipientEmail(targetEmail)) {
        summary.skipped += 1;
        summary.skippedMissingEmail += 1;
        await recordAudit(req, {
          action: 'ADMIN_PASSWORD_RESET_EMAIL_SKIPPED',
          module: 'users',
          entityType: 'user',
          entityId: targetUser._id ? targetUser._id.toString() : '',
          recordReference: targetEmail ? maskEmailForAudit(targetEmail) : '',
          status: 'SUCCESS',
          details: {
            adminId,
            targetUserId: targetUser._id ? targetUser._id.toString() : '',
            role: targetUser.role,
            email: targetEmail ? maskEmailForAudit(targetEmail) : '',
            skipped: true,
            reason: 'MISSING_OR_INVALID_EMAIL',
          },
        }).catch(() => {});
        continue;
      }

      try {
        const result = await processResetLinkForUser({ targetUser, req, adminId });
        if (result.success) summary.sent += 1;
        else summary.failed += 1;
      } catch (perUserError) {
        console.error('[AdminPasswordResetEmail] Unexpected bulk user error:', {
          message: perUserError?.message || 'unknown error',
        });
        summary.failed += 1;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Reset link emails processed: ${summary.sent} sent, ${summary.skipped} skipped (missing/invalid email), ${summary.failed} failed out of ${summary.totalEligible} eligible account(s).`,
      summary,
    });
  } catch (error) {
    console.error('[AdminPasswordResetEmail] Bulk unexpected error:', {
      message: error?.message || 'unexpected error',
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to send bulk password reset emails right now. Please try again later.',
      errorCode: 'ADMIN_PASSWORD_RESET_EMAIL_BULK_ERROR',
    });
  }
}

async function sendUniquePasswordEmail(req, res) {
  try {
    const requestedUserId = String(req.params?.userId || '').trim();
    const found = await findUserForAdminAction(requestedUserId, { includePasswordHash: true });
    if (!found) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      });
    }

    const { targetUser, targetUserId } = found;

    if (!ADMIN_RESET_ELIGIBLE_ROLES.has(targetUser.role)) {
      return res.status(400).json({
        success: false,
        message: 'Unique passwords can only be sent to Teacher and Student accounts.',
        errorCode: 'UNSUPPORTED_ROLE',
      });
    }

    if (targetUser.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Cannot send a unique password to a deactivated account. Activate the account first.',
        errorCode: 'USER_INACTIVE',
      });
    }

    const targetEmail = String(targetUser.email || '').trim().toLowerCase();
    if (!isValidEmailFormat(targetEmail) || !isValidRecipientEmail(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'User does not have a valid registered email address eligible to receive password emails.',
        errorCode: 'INVALID_EMAIL',
      });
    }

    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message:
          'Sending unique passwords requires a database connection. MongoDB is not connected right now, so the password cannot be updated. Check MONGODB_URI and try again.',
        errorCode: 'MONGODB_UNAVAILABLE',
        databaseUnavailable: true,
      });
    }

    const adminId = getAdminIdFromReq(req);
    const result = await sendUniquePasswordToUser({
      targetUser,
      req,
      adminId,
      usedFingerprints: new Set(),
    });

    if (!result.success) {
      return res.status(result.status || 502).json({
        success: false,
        message: result.message,
        errorCode: result.errorCode || 'EMAIL_DELIVERY_FAILED',
      });
    }

    return res.status(200).json({
      success: true,
      email: result.email,
      message: result.message,
    });
  } catch (error) {
    console.error('[AdminUniquePasswordEmail] Unexpected error:', {
      message: error?.message || 'unexpected error',
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to send the unique password right now. The account password was not changed. Please try again later.',
      errorCode: 'ADMIN_UNIQUE_PASSWORD_EMAIL_ERROR',
    });
  }
}

async function sendAllUniquePasswords(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message:
          'Bulk unique passwords require a database connection. MongoDB is not connected right now, so passwords cannot be updated. Check MONGODB_URI and try again.',
        errorCode: 'MONGODB_UNAVAILABLE',
        databaseUnavailable: true,
      });
    }

    const candidates = await User.find({
      role: { $in: ['teacher', 'student'] },
      isActive: { $ne: false },
    })
      .select('+passwordHash')
      .sort({ email: 1 });

    const summary = {
      totalEligible: candidates.length,
      sent: 0,
      skipped: 0,
      skippedMissingEmail: 0,
      failed: 0,
    };
    const usedFingerprints = new Set();
    const adminId = getAdminIdFromReq(req);

    for (const targetUser of candidates) {
      const targetUserId = targetUser._id ? targetUser._id.toString() : '';
      const targetEmail = String(targetUser.email || '').trim().toLowerCase();
      if (!isValidEmailFormat(targetEmail) || !isValidRecipientEmail(targetEmail)) {
        summary.skipped += 1;
        summary.skippedMissingEmail += 1;
        await recordAudit(req, {
          action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_SKIPPED',
          module: 'users',
          entityType: 'user',
          entityId: targetUserId,
          recordReference: targetEmail ? maskEmailForAudit(targetEmail) : '',
          status: 'SUCCESS',
          details: {
            adminId,
            targetUserId,
            role: targetUser.role,
            email: targetEmail ? maskEmailForAudit(targetEmail) : '',
            skipped: true,
            reason: 'MISSING_OR_INVALID_EMAIL',
          },
        }).catch(() => {});
        continue;
      }

      try {
        const result = await sendUniquePasswordToUser({
          targetUser,
          req,
          adminId,
          usedFingerprints,
        });
        if (result.success) summary.sent += 1;
        else summary.failed += 1;
      } catch (perUserError) {
        console.error('[AdminUniquePasswordEmail] Unexpected bulk user error:', {
          message: perUserError?.message || 'unknown error',
        });
        summary.failed += 1;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Unique password emails processed: ${summary.sent} sent, ${summary.skipped} skipped (missing/invalid email), ${summary.failed} failed out of ${summary.totalEligible} eligible account(s).`,
      summary,
    });
  } catch (error) {
    console.error('[AdminUniquePasswordEmail] Bulk unexpected error:', {
      message: error?.message || 'unexpected error',
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to send bulk unique passwords right now. Please try again later.',
      errorCode: 'ADMIN_UNIQUE_PASSWORD_BULK_ERROR',
    });
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUserRole,
  toggleUserStatus,
  sendFirebasePasswordReset,
  sendPasswordResetEmail,
  sendAllPasswordResetEmails,
  sendUniquePasswordEmail,
  sendAllUniquePasswords,
};
