const { auth, db, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const config = require('../config/env');
const jwt = require('jsonwebtoken');
const { recordSecurityEvent } = require('../services/auditService');
const { isTokenRevoked } = require('../services/tokenRevocationService');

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
    let localGoogle = false;
    if (isUsingLiveFirebase()) {
      try {
        decodedToken = await auth.verifyIdToken(token, true);
      } catch (fbErr) {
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
        // The header only selects a verifier. Neither verifier trusts unsigned claims.
        if (config.nodeEnv === 'development' && isMongoConnected() &&
            jwt.decode(token,{complete:true})?.header?.alg === 'RS256') {
          decodedToken = await require('../services/googleIdentity').verifyLocal(token,req.path === '/session');
          localGoogle = true;
        } else {
          decodedToken = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
        }
      } catch (jwtErr) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired session token.',
          errorCode: 'AUTH_TOKEN_INVALID',
        });
      }
      if (isTokenRevoked(decodedToken, token)) {
        return res.status(401).json({
          success: false,
          message: 'This session has been revoked. Please sign in again.',
          errorCode: 'AUTH_TOKEN_REVOKED',
        });
      }
    }

    const firebaseIdentity = isUsingLiveFirebase() || localGoogle;
    const uid = decodedToken.uid || decodedToken.sub;
    if (typeof uid !== 'string' || !uid.trim() || !Number.isFinite(decodedToken.exp)) {
      return res.status(401).json({success:false,message:'Invalid session.',errorCode:'AUTH_TOKEN_INVALID'});
    }
    const email = (decodedToken.email || '').toLowerCase().trim();
    const isOwnerEmail = Boolean(
      email &&
        email === config.ownerEmail &&
        (!firebaseIdentity || decodedToken.email_verified === true)
    );

    let userData = null;

    if (isMongoConnected()) {
      // Linked accounts are read-only here. Keep hydrated documents for
      // owner upgrades and first-time email linking, both of which save.
      const linked = User.findOne({ firebaseUid: uid });
      let mongoUser = await (isOwnerEmail ? linked : linked.lean());
      if (localGoogle && mongoUser && mongoUser.email?.toLowerCase() !== email) {
        return res.status(403).json({success:false,message:'Use your linked school Google account.'});
      }
      if (!mongoUser && email) {
        // A verified Firebase identity may be linked by UID without changing
        // existing behavior. Email-based first-time linking is different:
        // never inherit an ERP role from an unverified email claim.
        if (isUsingLiveFirebase() && decodedToken.email_verified !== true) {
          await recordSecurityEvent(req, {
            action: 'UNVERIFIED_EMAIL_LINK_DENIED',
            status: 'DENIED',
            module: 'auth',
            userId: uid,
            reason: 'Blocked Firebase account linking with an unverified email.',
            details: { email },
          });
          return res.status(403).json({
            success: false,
            message: 'Verify your email address before signing in to this school account.',
            errorCode: 'EMAIL_NOT_VERIFIED',
          });
        }
        mongoUser = await User.findOne({ email });
      }

      if (mongoUser && !mongoUser.firebaseUid && isUsingLiveFirebase() && uid) {
        mongoUser.firebaseUid = uid;
        if (decodedToken.email_verified && !mongoUser.emailVerified) {
          mongoUser.emailVerified = true;
        }
        await mongoUser.save();
      }

      if (!mongoUser) {
        if (isOwnerEmail && !localGoogle) {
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
            reason: 'Identity has no approved MongoDB user profile.',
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

      userData = mongoUser.toJSON ? mongoUser.toJSON() : { ...mongoUser, id:String(mongoUser._id) };
      userData._id = mongoUser._id;
    } else if (config.nodeEnv === 'test' || config.nodeEnv === 'development') {
      // Local fallback for test and development when MongoDB is not connected
      // Uses the localDb (file-backed JSON store) which mirrors Firestore API
      let userSnap = await db.collection(COLLECTIONS.USERS).doc(uid).get();
      if (!userSnap.exists && uid) {
        const byUid = await db.collection(COLLECTIONS.USERS).where('uid', '==', uid).get();
        if (!byUid.empty) userSnap = byUid.docs[0];
      }
      if (!userSnap.exists && email) {
        if (isUsingLiveFirebase() && decodedToken.email_verified !== true) {
          await recordSecurityEvent(req, {
            action: 'UNVERIFIED_EMAIL_LINK_DENIED',
            status: 'DENIED',
            module: 'auth',
            userId: uid,
            reason: 'Blocked local-profile email linking with an unverified email.',
            details: { email },
          });
          return res.status(403).json({
            success: false,
            message: 'Verify your email address before signing in to this school account.',
            errorCode: 'EMAIL_NOT_VERIFIED',
          });
        }
        const byEmail = await db.collection(COLLECTIONS.USERS).where('email', '==', email).get();
        if (!byEmail.empty) {
          userSnap = byEmail.docs[0];
        } else {
          const allUsers = await db.collection(COLLECTIONS.USERS).get();
          const matchedDoc = allUsers.docs.find(
            (d) => String(d.data()?.email || '').toLowerCase().trim() === email
          );
          if (matchedDoc) userSnap = matchedDoc;
        }
      }
      if (!userSnap.exists) {
        return res.status(403).json({
          success: false,
          message: 'Account not registered or invited in the School Portal. Contact administrator.',
          errorCode: 'USER_NOT_PROVISIONED',
        });
      }
      userData = { id: userSnap.id, ...userSnap.data() };
    } else {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    if (firebaseIdentity && userData.firebaseUid && userData.firebaseUid !== uid) {
      return res.status(403).json({success:false,message:'Sign in with the linked school account.',errorCode:'ACCOUNT_LINK_MISMATCH'});
    }
    if (userData.isActive === false) {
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

    if (isMongoConnected() && req.user._id) {
      const active = await require('../services/deviceSessions').checkSession(req, decodedToken, token, firebaseIdentity);
      if (req.capacityFull) return require('../services/loginCapacity').maintenance(res);
      if (!active) return res.status(401).json({ success:false, message:'Session ended. Sign in again.' });
    }
    const adminFactor = require('../services/adminFactor');
    if (adminFactor.administrative(req.user) && config.mongodb?.uri && (!isMongoConnected() || !req.deviceSession)) {
      return res.status(503).json({success:false,message:'Admin session verification is temporarily unavailable.'});
    }
    if (await adminFactor.required(req)) {
      const endpoint = req.method+' '+req.baseUrl+req.path;
      if (endpoint==='GET /api/auth/me' || endpoint==='POST /api/auth/session') {
        return res.json({success:true,user:{...req.user,requiresAdminFactor:true}});
      }
      if (!['POST /api/auth/logout','POST /api/auth/admin-factor/verify'].includes(endpoint)) {
        return res.status(403).json({success:false,errorCode:'ADMIN_FACTOR_REQUIRED',message:'Complete admin verification.'});
      }
    }
    return next();
  } catch (error) {
    console.error('[Auth Middleware Error]', error.name);
    return res.status(500).json({
      success: false,
      message: 'Internal authentication error.',
      errorCode: 'AUTH_INTERNAL_ERROR',
    });
  }
}

module.exports = authenticate;
