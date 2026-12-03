const nodemailer = require('nodemailer');
const config = require('../config/env');

let cachedTransporter = null;

function getTransporter() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return global.__MOCK_EMAIL_TRANSPORT;
  }

  if (!config.smtp || !config.smtp.host) {
    return null;
  }

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port || 587,
      secure: Number(config.smtp.port) === 465,
      auth:
        config.smtp.user && config.smtp.pass
          ? {
              user: config.smtp.user,
              pass: config.smtp.pass,
            }
          : undefined,
    });
  }

  return cachedTransporter;
}

/**
 * Sends an account setup / password-reset email to a newly created user.
 * Never logs or exposes the raw reset link in error responses.
 */
async function sendAccountSetupEmail({ to, name, role, resetLink }) {
  if (!to || !resetLink) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const fromAddress = (config.smtp && config.smtp.from) || 'no-reply@schoolportal.local';
  const displayRole = String(role || 'user').replace(/_/g, ' ');
  const safeName = name || 'User';

  const mailOptions = {
    from: fromAddress,
    to,
    subject: 'School Portal Account Created - Set Your Password',
    text: [
      `Hello ${safeName},`,
      '',
      `An administrator has created your School Management Portal account with the role: ${displayRole}.`,
      '',
      'Please use the secure link below to set your password and activate your account:',
      resetLink,
      '',
      'If you did not expect this email, please contact your school administrator.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b;">
        <h2 style="color: #0f172a;">Welcome to School Management Portal</h2>
        <p>Hello <strong>${safeName}</strong>,</p>
        <p>An administrator has created your account with the role: <strong>${displayRole}</strong>.</p>
        <p>Please click the button below to set your password and activate your account:</p>
        <p style="margin: 24px 0;">
          <a href="${resetLink}" style="background-color: #2563eb; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold;">
            Set Your Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">
          If you did not expect this email, please contact your school administrator.
        </p>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: 'SMTP_SEND_FAILED', error: err.message };
  }
}

/**
 * Sends a Firebase-hosted password reset / invitation email using the public
 * Identity Toolkit web API key. Used when SMTP is not configured.
 * The raw reset link is never returned to the caller.
 */
async function sendFirebasePasswordResetEmail({ email, continueUrl }) {
  if (!email) return { sent: false, reason: 'MISSING_EMAIL' };
  if (!config.firebase || !config.firebase.webApiKey) {
    return { sent: false, reason: 'FIREBASE_WEB_API_KEY_NOT_CONFIGURED' };
  }

  const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(
    config.firebase.webApiKey
  )}`;

  const payload = { requestType: 'PASSWORD_RESET', email };
  if (continueUrl) payload.continueUrl = continueUrl;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const reason = (data && data.error && data.error.message) || `HTTP_${response.status}`;
      // If the configured continue URL domain is not authorized, retry using
      // Firebase's default action handler instead of failing the invitation.
      if (
        continueUrl &&
        (reason.includes('UNAUTHORIZED_DOMAIN') ||
          reason.includes('INVALID_CONTINUE_URI') ||
          reason.includes('unauthorized-continue-uri'))
      ) {
        return sendFirebasePasswordResetEmail({ email });
      }
      return { sent: false, reason };
    }
    return { sent: true, provider: 'firebase' };
  } catch (err) {
    return { sent: false, reason: 'FIREBASE_EMAIL_SEND_FAILED', error: err.message };
  }
}

module.exports = {
  sendAccountSetupEmail,
  sendFirebasePasswordResetEmail,
};
