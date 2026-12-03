const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const { User, ROLES } = require('../models/User');
const config = require('../config/env');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { sendInvitation } = require('../services/invitationService');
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
    return res.status(500).json({ success: false, message: error.message });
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
        invitation = await sendInvitation({ email: cleanEmail, name: displayName, role: finalRole });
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
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUserRole,
  toggleUserStatus,
};
