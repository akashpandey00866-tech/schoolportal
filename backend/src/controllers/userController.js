const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const config = require('../config/env');
const bcrypt = require('bcryptjs');
const { logAudit } = require('../services/auditService');

async function getUsers(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.USERS).get();
    const users = snap.docs.map(doc => {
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
  try {
    const { email, name, role, password } = req.body;
    if (!email || !name || !role) {
      return res.status(400).json({ success: false, message: 'Email, name, and role are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Prevent public/unauthorized creation of Super Admin
    if (role === 'super_admin' && cleanEmail !== config.ownerEmail && !req.user.isOwner) {
      return res.status(403).json({
        success: false,
        message: 'Only the primary owner can assign or create Super Admin roles.'
      });
    }

    const existingSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
    if (!existingSnap.empty) {
      return res.status(400).json({ success: false, message: 'User with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password || 'password123', salt);

    const isOwner = cleanEmail === config.ownerEmail;
    const finalRole = isOwner ? 'super_admin' : role;

    let portalAccess = [finalRole];
    if (isOwner) portalAccess = ['admin', 'teacher', 'student', 'result_publication'];
    else if (finalRole === 'admin') portalAccess = ['admin', 'result_publication'];

    const userData = {
      email: cleanEmail,
      name: name.trim(),
      role: finalRole,
      isOwner,
      isActive: true,
      portalAccess,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.USERS).add(userData);

    if (isUsingLiveFirebase()) {
      try {
        await auth.setCustomUserClaims(docRef.id, { role: finalRole, isOwner });
      } catch (e) {}
    }

    await logAudit(req, {
      action: 'CREATE_USER',
      resource: 'users',
      details: { userId: docRef.id, email: cleanEmail, role: finalRole }
    });

    const { passwordHash: _, ...safeData } = userData;
    return res.status(201).json({
      success: true,
      message: 'User created successfully.',
      data: { id: docRef.id, ...safeData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateUserRole(req, res) {
  try {
    const { id } = req.params;
    const { role } = req.body;

    const userRef = db.collection(COLLECTIONS.USERS).doc(id);
    const snap = await userRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const targetUser = snap.data();

    // Prevent demoting primary owner
    if (targetUser.email === config.ownerEmail && role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'The primary owner account cannot be demoted from Super Admin.'
      });
    }

    let portalAccess = [role];
    if (role === 'super_admin') portalAccess = ['admin', 'teacher', 'student', 'result_publication'];
    else if (role === 'admin') portalAccess = ['admin', 'result_publication'];

    await userRef.update({
      role,
      portalAccess,
      updatedAt: new Date().toISOString()
    });

    if (isUsingLiveFirebase()) {
      try {
        await auth.setCustomUserClaims(id, { role, isOwner: Boolean(targetUser.isOwner) });
      } catch (e) {}
    }

    await logAudit(req, {
      action: 'UPDATE_USER_ROLE',
      resource: 'users',
      details: { userId: id, targetEmail: targetUser.email, newRole: role }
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

    const userRef = db.collection(COLLECTIONS.USERS).doc(id);
    const snap = await userRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const targetUser = snap.data();
    if (targetUser.email === config.ownerEmail) {
      return res.status(403).json({
        success: false,
        message: 'Primary owner account cannot be deactivated.'
      });
    }

    await userRef.update({
      isActive: Boolean(isActive),
      updatedAt: new Date().toISOString()
    });

    await logAudit(req, {
      action: 'TOGGLE_USER_STATUS',
      resource: 'users',
      details: { userId: id, isActive: Boolean(isActive) }
    });

    return res.json({
      success: true,
      message: `User ${isActive ? 'activated' : 'deactivated'} successfully.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUserRole,
  toggleUserStatus
};
