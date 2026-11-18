const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const config = require('../config/env');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { logAudit } = require('../services/auditService');

/**
 * Generate standard JWT for local sessions or API access
 */
function generateToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
}

/**
 * Super Admin Setup / Bootstrap
 * First-time initialization of primary owner: akashpandey00866@gmail.com
 */
async function setupOwner(req, res) {
  try {
    const { email, password, name } = req.body;
    const cleanEmail = (email || '').toLowerCase().trim();

    if (!cleanEmail || cleanEmail !== config.ownerEmail) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Only the designated primary owner email (${config.ownerEmail}) can initialize Super Admin setup.`
      });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.'
      });
    }

    // Check if user already exists in Firestore
    const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
    let uid = null;
    let existingDocId = null;

    if (!userSnap.empty) {
      existingDocId = userSnap.docs[0].id;
      uid = existingDocId;
    } else {
      uid = `owner_${Date.now()}`;
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const ownerData = {
      uid,
      email: cleanEmail,
      name: name || 'Akash Pandey',
      role: 'super_admin',
      isOwner: true,
      isActive: true,
      passwordHash,
      portalAccess: ['admin', 'teacher', 'student', 'result_publication', 'accounts'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existingDocId) {
      await db.collection(COLLECTIONS.USERS).doc(existingDocId).update(ownerData);
    } else {
      await db.collection(COLLECTIONS.USERS).doc(uid).set(ownerData);
    }

    // Set custom claims if Firebase Admin is live
    if (isUsingLiveFirebase()) {
      try {
        await auth.setCustomUserClaims(uid, { role: 'super_admin', isOwner: true });
      } catch (err) {
        console.warn('Firebase setCustomUserClaims notice:', err.message);
      }
    }

    const token = generateToken({
      uid,
      email: cleanEmail,
      name: ownerData.name,
      role: 'super_admin',
      isOwner: true
    });

    await logAudit(
      { user: { uid, email: cleanEmail, role: 'super_admin', name: ownerData.name }, headers: req.headers, socket: req.socket },
      { action: 'SUPER_ADMIN_SETUP', resource: 'auth', details: { email: cleanEmail } }
    );

    return res.status(200).json({
      success: true,
      message: 'Super Admin initialized successfully.',
      token,
      user: {
        uid,
        email: cleanEmail,
        name: ownerData.name,
        role: 'super_admin',
        isOwner: true,
        portalAccess: ownerData.portalAccess
      }
    });
  } catch (error) {
    console.error('[Setup Owner Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to complete Super Admin setup.',
      error: error.message
    });
  }
}

/**
 * Universal Login
 * Handles email + password authentication for Super Admin, Teachers, and Students.
 * Also supports student login via Enrollment Number + Password!
 */
async function login(req, res) {
  try {
    const { identifier, email, enrollmentNumber, password } = req.body;
    const lookup = (identifier || email || enrollmentNumber || '').trim();

    if (!lookup || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide Email or Enrollment Number, and Password.'
      });
    }

    let userDoc = null;

    // 1. Try finding by email
    const emailSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', lookup.toLowerCase()).get();
    if (!emailSnap.empty) {
      userDoc = emailSnap.docs[0];
    } else {
      // 2. Try finding by enrollmentNumber in students collection
      const studentSnap = await db.collection(COLLECTIONS.STUDENTS).where('enrollmentNumber', '==', lookup.toUpperCase()).get();
      if (!studentSnap.empty) {
        const studentData = studentSnap.docs[0].data();
        const studentDocId = studentSnap.docs[0].id;

        if (studentData.userId) {
          const uDoc = await db.collection(COLLECTIONS.USERS).doc(studentData.userId).get();
          if (uDoc.exists) {
            userDoc = uDoc;
          }
        }
        
        if (!userDoc && studentData.email) {
          const uSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', studentData.email.toLowerCase()).get();
          if (!uSnap.empty) {
            userDoc = uSnap.docs[0];
          }
        }

        if (!userDoc) {
          const uSnap = await db.collection(COLLECTIONS.USERS).where('studentId', '==', studentDocId).get();
          if (!uSnap.empty) {
            userDoc = uSnap.docs[0];
          }
        }
      }
    }

    if (!userDoc || !userDoc.exists) {
      // Special case: If user is attempting to log in as owner for the first time
      if (lookup.toLowerCase() === config.ownerEmail) {
        return res.status(404).json({
          success: false,
          needsSetup: true,
          message: 'Primary Owner account detected but not yet initialized. Please complete Super Admin setup.'
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. User not found.'
      });
    }

    const userData = userDoc.data();
    const uid = userDoc.id;

    if (userData.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Please contact the administrator.'
      });
    }

    // Verify password if passwordHash exists
    if (userData.passwordHash) {
      const isMatch = await bcrypt.compare(password, userData.passwordHash);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Invalid password. Please check your credentials.'
        });
      }
    } else {
      // Fallback for default seed accounts: accept default password 'password123' or 'admin123'
      if (password !== 'password123' && password !== 'admin123') {
        return res.status(401).json({
          success: false,
          message: 'Invalid password.'
        });
      }
    }

    const isOwner = Boolean(userData.email === config.ownerEmail || userData.isOwner);
    const role = isOwner ? 'super_admin' : (userData.role || 'student');

    // Super Admin gets access to all 4 portals
    const portalAccess = isOwner
      ? ['admin', 'teacher', 'student', 'result_publication', 'accounts']
      : (userData.portalAccess || [role]);

    const token = generateToken({
      uid,
      email: userData.email,
      name: userData.name || userData.fullName,
      role,
      isOwner,
      teacherId: userData.teacherId || null,
      studentId: userData.studentId || null
    });

    await logAudit(
      { user: { uid, email: userData.email, role, name: userData.name }, headers: req.headers, socket: req.socket },
      { action: 'USER_LOGIN', resource: 'auth', details: { email: userData.email, role } }
    );

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        uid,
        email: userData.email,
        name: userData.name || userData.fullName,
        role,
        isOwner,
        teacherId: userData.teacherId || null,
        studentId: userData.studentId || null,
        portalAccess
      }
    });
  } catch (error) {
    console.error('[Login Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Login failed due to a server error.',
      error: error.message
    });
  }
}

/**
 * Get current authenticated user profile
 */
async function getCurrentUser(req, res) {
  try {
    const user = req.user;
    
    // Fetch additional linked profile data if applicable
    let linkedProfile = null;
    if (user.studentId) {
      const sSnap = await db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get();
      if (sSnap.exists) linkedProfile = sSnap.data();
    } else if (user.teacherId) {
      const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
      if (tSnap.exists) linkedProfile = tSnap.data();
    }

    return res.status(200).json({
      success: true,
      user: {
        ...user,
        linkedProfile
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve user profile.',
      error: error.message
    });
  }
}

/**
 * Logout
 */
async function logout(req, res) {
  try {
    if (req.user) {
      await logAudit(req, {
        action: 'USER_LOGOUT',
        resource: 'auth',
        details: { email: req.user.email }
      });
    }
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Logout error.',
      error: error.message
    });
  }
}

module.exports = {
  setupOwner,
  login,
  getCurrentUser,
  logout
};
