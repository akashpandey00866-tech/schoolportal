const { auth, db, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const config = require('../config/env');
const jwt = require('jsonwebtoken');

/**
 * Authentication Middleware
 * Verifies Firebase ID Token (in live mode) or signed dev token (in local mode),
 * validates the user in Firestore, and enforces server-side Super Admin identity.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No authorization token provided.'
      });
    }

    const token = authHeader.split('Bearer ')[1].trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Malformed authorization token.'
      });
    }

    let decodedToken = null;

    // Verify token
    if (isUsingLiveFirebase()) {
      try {
        decodedToken = await auth.verifyIdToken(token);
      } catch (fbErr) {
        // Fallback check if it's a signed dev JWT for local testing
        try {
          decodedToken = jwt.verify(token, config.jwtSecret);
        } catch (jwtErr) {
          return res.status(401).json({
            success: false,
            message: 'Invalid or expired Firebase ID token.',
            error: fbErr.message
          });
        }
      }
    } else {
      // Local emulation mode
      try {
        decodedToken = jwt.verify(token, config.jwtSecret);
      } catch (jwtErr) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired session token.',
          error: jwtErr.message
        });
      }
    }

    const uid = decodedToken.uid || decodedToken.sub;
    const email = (decodedToken.email || '').toLowerCase().trim();

    // Check Firestore user record
    const userDocRef = db.collection(COLLECTIONS.USERS).doc(uid);
    let userSnap = await userDocRef.get();

    let userData = null;
    const isOwnerEmail = email === config.ownerEmail;

    if (!userSnap.exists) {
      // If user does not exist in Firestore yet:
      // If the email is the primary owner email, automatically initialize as Super Admin
      if (isOwnerEmail) {
        userData = {
          uid,
          email,
          name: decodedToken.name || 'Akash Pandey (Primary Owner)',
          role: 'super_admin',
          isOwner: true,
          isActive: true,
          portalAccess: ['admin', 'teacher', 'student', 'result_publication', 'accounts'],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await userDocRef.set(userData);

        // Assign Firebase custom claims if live
        if (isUsingLiveFirebase()) {
          try {
            await auth.setCustomUserClaims(uid, { role: 'super_admin', isOwner: true });
          } catch (claimErr) {
            console.warn('[Auth] Failed setting custom claims:', claimErr.message);
          }
        }
      } else {
        return res.status(403).json({
          success: false,
          message: 'User account not registered in School Portal database. Contact the administrator.'
        });
      }
    } else {
      userData = userSnap.data();

      // Ensure Owner account always retains super_admin role and isOwner flag
      if (isOwnerEmail && (userData.role !== 'super_admin' || !userData.isOwner)) {
        userData.role = 'super_admin';
        userData.isOwner = true;
        userData.portalAccess = ['admin', 'teacher', 'student', 'result_publication', 'accounts'];
        await userDocRef.update({
          role: 'super_admin',
          isOwner: true,
          portalAccess: userData.portalAccess,
          updatedAt: new Date().toISOString()
        });

        if (isUsingLiveFirebase()) {
          try {
            await auth.setCustomUserClaims(uid, { role: 'super_admin', isOwner: true });
          } catch (e) {}
        }
      }
    }

    if (userData.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact the administrator.'
      });
    }

    // Attach verified user payload to request
    req.user = {
      uid,
      email: userData.email,
      name: userData.name || userData.fullName || '',
      role: userData.role || 'student',
      isOwner: Boolean(userData.isOwner || isOwnerEmail),
      teacherId: userData.teacherId || null,
      studentId: userData.studentId || null,
      portalAccess: userData.portalAccess || [userData.role]
    };

    next();
  } catch (error) {
    console.error('[Auth Middleware Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal authentication error.',
      error: error.message
    });
  }
}

module.exports = authenticate;
