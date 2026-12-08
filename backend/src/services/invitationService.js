const { auth, isUsingLiveFirebase } = require('../config/firebase');
const config = require('../config/env');
const { sendAccountSetupEmail, sendFirebasePasswordResetEmail } = require('./emailService');

/**
 * Sends an account invitation so a newly provisioned user can set a password.
 *
 * Delivery order:
 *   1. Generate a Firebase password-reset link via the Admin SDK.
 *   2. If SMTP is configured, send our branded setup email with that link.
 *   3. Otherwise fall back to Firebase's hosted reset email.
 *
 * The reset link / OOB code is never returned to the caller or logged.
 */
async function sendInvitation({ email, name, role }) {
  if (!email) return { sent: false, linkGenerated: false, reason: 'MISSING_EMAIL' };
  if (!isUsingLiveFirebase()) {
    return { sent: false, linkGenerated: false, reason: 'FIREBASE_NOT_CONFIGURED' };
  }

  let resetLink = null;
  try {
    resetLink = await auth.generatePasswordResetLink(email, {
      url: `${config.appBaseUrl}/login`,
    });
  } catch (err) {
    // Retry without a custom continue URL if the configured domain is not
    // authorized in Firebase. The default Firebase action page still works.
    try {
      resetLink = await auth.generatePasswordResetLink(email);
    } catch (innerErr) {
      // Non-fatal: Firebase-hosted email may still work below.
    }
  }

  if (resetLink) {
    const emailResult = await sendAccountSetupEmail({ to: email, name, role, resetLink });
    if (emailResult.sent) {
      return { sent: true, provider: emailResult.provider || 'email', linkGenerated: true };
    }
  }

  const firebaseResult = await sendFirebasePasswordResetEmail({
    email,
    continueUrl: `${config.appBaseUrl}/login`,
  });
  if (firebaseResult.sent) {
    return { sent: true, provider: 'firebase', linkGenerated: Boolean(resetLink) };
  }

  return {
    sent: false,
    linkGenerated: Boolean(resetLink),
    reason: resetLink ? firebaseResult.reason : firebaseResult.reason || 'LINK_GENERATION_FAILED',
  };
}

module.exports = { sendInvitation };
