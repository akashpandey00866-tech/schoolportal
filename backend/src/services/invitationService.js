const { auth, isUsingLiveFirebase } = require('../config/firebase');
const config = require('../config/env');
const { sendAccountSetupEmail, sendFirebasePasswordResetEmail } = require('./emailService');
const { recordAudit } = require('./auditService');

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
async function sendInvitation({ email, name, role, requestContext = {} }) {
  if (!email) return { sent: false, linkGenerated: false, reason: 'MISSING_EMAIL' };
  if (!isUsingLiveFirebase()) {
    return { sent: false, linkGenerated: false, reason: 'FIREBASE_NOT_CONFIGURED' };
  }

  let resetLink = null;
  let linkGenerationError = null;
  try {
    resetLink = await auth.generatePasswordResetLink(email, {
      url: `${config.appBaseUrl}/login`,
    });
  } catch (err) {
    linkGenerationError = err.message;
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
      // Log successful invitation email
      console.log('[InvitationService] Account setup email sent', {
        action: 'INVITATION_EMAIL_SENT',
        recipient: email.replace(/(.{2}).*(@.*)/, '$1***$2'),
        role,
        provider: emailResult.provider,
        messageId: emailResult.messageId,
        ...requestContext
      });
      return { sent: true, provider: emailResult.provider || 'email', linkGenerated: true };
    } else {
      // Log email delivery failure
      console.error('[InvitationService] Account setup email delivery failed', {
        action: 'INVITATION_EMAIL_FAILED',
        recipient: email.replace(/(.{2}).*(@.*)/, '$1***$2'),
        role,
        reason: emailResult.reason,
        error: emailResult.error,
        linkGenerationError,
        ...requestContext
      });
    }
  } else {
    console.error('[InvitationService] Failed to generate password reset link', {
      action: 'INVITATION_LINK_GENERATION_FAILED',
      recipient: email.replace(/(.{2}).*(@.*)/, '$1***$2'),
      role,
      error: linkGenerationError,
      ...requestContext
    });
  }

  // Fallback to Firebase's hosted reset email
  const firebaseResult = await sendFirebasePasswordResetEmail({
    email,
    continueUrl: `${config.appBaseUrl}/login`,
  });
  if (firebaseResult.sent) {
    console.log('[InvitationService] Firebase fallback email sent', {
      action: 'INVITATION_FIREBASE_FALLBACK_SENT',
      recipient: email.replace(/(.{2}).*(@.*)/, '$1***$2'),
      role,
      linkGenerated: Boolean(resetLink),
      ...requestContext
    });
    return { sent: true, provider: 'firebase', linkGenerated: Boolean(resetLink) };
  }

  console.error('[InvitationService] All email delivery methods failed', {
    action: 'INVITATION_ALL_FAILED',
    recipient: email.replace(/(.{2}).*(@.*)/, '$1***$2'),
    role,
    linkGenerationError,
    emailError: resetLink ? 'SEND_FAILED' : 'LINK_GENERATION_FAILED',
    firebaseError: firebaseResult.reason,
    ...requestContext
  });

  return {
    sent: false,
    linkGenerated: Boolean(resetLink),
    reason: resetLink ? firebaseResult.reason : firebaseResult.reason || 'LINK_GENERATION_FAILED',
    linkGenerationError,
  };
}

module.exports = { sendInvitation };
