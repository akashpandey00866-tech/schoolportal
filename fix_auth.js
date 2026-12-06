const fs = require('fs');
const content = `const { auth, isUsingLiveFirebase } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const config = require('../config/env');
const jwt = require('jsonwebtoken');
const { recordSecurityEvent } = require('../services/auditService');
const { canAccessPortal } = require('../services/authorizationService');

function derivePortalAccess(role, isOwner, existing = []) {
  if (isOwner || role === 'super_admin') {
    return ['admin', 'teacher', 'student', 'result_publication', 'accounts'];
  }
  if (Array.isArray(existing) && existing.length > 0) return existing;
  switch (role) {
    case 'admin':
      return ['admin', 'result_publication', 'accounts'];
    case 'accounts_admin':
    case 'accounts_staff':
      return ['accounts'];
    case 'teacher':
      return ['teacher'];
    case 'student':
    default:
      return ['student'];
  }
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No authorization token provided.',
        errorCode: 'AUTH_TOKEN_MISSING',
      });
    }

    const token = authHeader.split('Bearer ')[1].trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Malformed authorization token.',
        errorCode: 'AUTH_TOKEN_MALFORMED',
      });
    }

    let decodedToken = null;
    if (isUsingLiveFirebase()) {
      try {
        decodedToken = await auth.verifyIdToken(token, true);
      } catch (fbErr) {
        await recordSecurityEvent(req, {
          action: 'INVALID_FIREBASE_TOKEN',
          status: 'DENIED',
          module: 'auth',
          reason: fbErr.message,
        });
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired authentication session.',
          errorCode: 'AUTH_TOKEN_INVALID',
        });
      }
    } else {
      if (config.isProduction) {
        return res.status(503).json({
          success: false,
          message: 'Firebase Admin authentication is required in production mode.',
          errorCode: 'FIREBASE_REQUIRED_IN_PROD',
        });
      }
      if (!config.jwtSecret) {
        return res.status(503).json({
          success: false,
          message: 'Authentication service is not configured.',
          errorCode: 'AUTH_NOT_CONFIGURED',
        });
      }
      try {
        decodedToken = jwt.verify(token, config.jwtSecret);
      } catch (jwtErr) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired session token.',
          errorCode: 'AUTH_TOKEN_INVALID',
        });
      }
    }

    const uid = decodedToken.uid || decodedToken.sub;
    const email = (decodedToken.email || '').toLowerCase().trim();
    const isOwnerEmail = Boolean(
      email &&
        email === config.ownerEmail &&
        (!isUsingLiveFirebase() || decodedToken.email_verified === true)
    );

    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    let mongoUser = await User.findOne({ firebaseUid: uid });
    if (!mongoUser && email) {
      mongoUser = await User.findOne({ email });
      if (
        mongoUser &&
        (mongoUser.isOwner || mongoUser.role === 'super_admin') &&
        isUsingLiveFirebase() &&
        decodedToken.email_verified !== true
      ) {
        await recordSecurityEvent(req, {
          action: 'UNVERIFIED_OWNER_EMAIL',
          status: 'DENIED',
          module: 'auth',
          userId: uid,
          reason: 'Unverified Firebase email attempted to access a Super Admin profile.',
          details: { email },
        });
        return res.status(403).json({
          success: false,
          message: 'Please verify your email address before signing in.',
          errorCode: 'EMAIL_VERIFICATION_REQUIRED',
        });
      }
      if (mongoUser && uid && String(mongoUser.firebaseUid || '') !== String(uid)) {
        mongoUser.firebaseUid = uid;
        mongoUser.emailVerified = Boolean(decodedToken.email_verified);
        if (mongoUser.inviteStatus === 'PENDING') {
          mongoUser.inviteStatus = 'ACTIVE';
        }
        await mongoUser.save();
      } else if (mongoUser) {
        if (
          (mongoUser.isOwner || mongoUser.role === 'super_admin') &&
          isUsingLiveFirebase() &&
          decodedToken.email_verified !== true
        ) {
          await recordSecurityEvent(req, {
            action: 'UNVERIFIED_OWNER_EMAIL',
            status: 'DENIED',
            module: 'auth',
            userId: uid,
            reason: 'Unverified Firebase email attempted to access a Super Admin profile.',
            details: { email },
          });
          return res.status(403).json({
            success: false,
            message: 'Please verify your email address before signing in.',
            errorCode: 'EMAIL_VERIFICATION_REQUIRED',
          });
        }
        let changed = false;
        if (mongoUser.inviteStatus === 'PENDING') {
          mongoUser.inviteStatus = 'ACTIVE';
          changed = true;
        }
        if (decodedToken.email_verified && !mongoUser.emailVerified) {
          mongoUser.emailVerified = true;
          changed = true;
        }
        if (changed) await mongoUser.save();
      }

      if (!mongoUser) {
        if (isOwnerEmail) {
          mongoUser = await User.create({
            firebaseUid: uid,
            email,
            fullName: decodedToken.name || 'Primary Owner',
            role: 'super_admin',
            isOwner: true,
            isActive: true,
            portalAccess: derivePortalAccess('super_admin', true),
            emailVerified: Boolean(decodedToken.email_verified),
            inviteStatus: 'ACTIVE',
          });
        } else {
          await recordSecurityEvent(req, {
            action: 'UNREGISTERED_USER_ACCESS',
            status: 'DENIED',
            module: 'auth',
            userId: uid,
            reason: 'Firebase identity has no approved MongoDB user profile.',
            details: { email },
          });
          return res.status(403).json({
            success: false,
            message: 'Account not registered or invited in the School Portal. Contact administrator.',
            errorCode: 'USER_NOT_PROVISIONED',
          });
        }
      }

      if (isOwnerEmail && (mongoUser.role !== 'super_admin' || !mongoUser.isOwner)) {
        mongoUser.role = 'super_admin';
        mongoUser.isOwner = true;
        mongoUser.portalAccess = derivePortalAccess('super_admin', true);
        await mongoUser.save();
      }

      const userData = mongoUser.toJSON();
      userData._id = mongoUser._id;

      if (userData.isActive === false) {
        await recordSecurityEvent(req, {
          action: 'SUSPENDED_USER_ACCESS',
          status: 'DENIED',
          module: 'auth',
          userId: uid,
          reason: 'Deactivated or suspended user attempted API access.',
          details: { email: userData.email },
        });
        return res.status(403).json({
          success: false,
          message: 'Your account has been deactivated. Please contact the administrator.',
          errorCode: 'ACCOUNT_DEACTIVATED',
        });
      }

      const effectiveRole = userData.isOwner || isOwnerEmail ? 'super_admin' : userData.role;
      const isOwner = Boolean(userData.isOwner || isOwnerEmail);

      req.user = {
        id: userData.id || uid,
        _id: userData._id || null,
        uid,
        firebaseUid: userData.firebaseUid || uid,
        email: userData.email,
        name: userData.fullName || userData.name || '',
        fullName: userData.fullName || userData.name || '',
        role: effectiveRole,
        isOwner,
        isActive: true,
        teacherId: userData.teacherId ? String(userData.teacherId) : null,
        studentId: userData.studentId ? String(userData.studentId) : null,
        portalAccess: derivePortalAccess(effectiveRole, isOwner, userData.portalAccess),
        permissions: userData.permissions || [],
      };

      return next();
  } catch (error) {
    console.error('[Auth Middleware Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal authentication error.',
      errorCode: 'AUTH_INTERNAL_ERROR',
    });
  }
}

module.exports = authenticate;
`;

fs.writeFileSync('E:\\\\schoolportal\\\\backend\\\\src\\\\middleware\\\\authMiddleware.js', content);
console.log('File written successfully');