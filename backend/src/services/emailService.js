const nodemailer = require('nodemailer');
const config = require('../config/env');

let cachedTransporter = null;
let cachedConfigKey = '';
let initializationPromise = null;

/**
 * List of known placeholder/test email patterns that should never receive real emails.
 * These are commonly used in tests, documentation, and examples.
 */
const PLACEHOLDER_EMAIL_PATTERNS = [
  /^newuser@/i,
  /^test[-_]?user@/i,
  /^example@/i,
  /^placeholder@/i,
  /^dummy@/i,
  /^fake@/i,
  /^sample@/i,
  /^noreply@school\.edu$/i,
  /^no[-_]?reply@school\.edu$/i,
  /^admin@school\.edu$/i,
  /^user@school\.edu$/i,
  /^student@school\.edu$/i,
  /^teacher@school\.edu$/i,
];

/**
 * Checks if an email address is a known placeholder/test address.
 * Returns true if the email should not receive real emails.
 */
function isPlaceholderEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.toLowerCase().trim();
  return PLACEHOLDER_EMAIL_PATTERNS.some(pattern => pattern.test(normalized));
}

function getSmtpConfigStatus() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return { configured: true, mock: true, missing: [] };
  }

  const smtp = config.smtp || {};
  const missing = [];
  if (!smtp.host) missing.push('SMTP_HOST');
  if (!Number.isFinite(smtp.port) || smtp.port <= 0) missing.push('SMTP_PORT');
  if (!smtp.user) missing.push('SMTP_USER');
  if (!smtp.pass) missing.push('SMTP_PASS');

  return {
    configured: missing.length === 0,
    mock: false,
    missing,
  };
}

/**
 * Creates a new Nodemailer transporter with connection pooling and appropriate timeouts.
 * @returns {nodemailer.Transporter}
 */
function createTransporter() {
  const secure =
    typeof config.smtp.secure === 'boolean'
      ? config.smtp.secure
      : Number(config.smtp.port) === 465;

  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port || 587,
    secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
    // Connection pooling for concurrent requests
    pool: true,
    maxConnections: 5,           // Gmail allows up to 5 concurrent connections
    maxMessages: 100,            // Rotate connection after 100 messages
    // Rate limiting to prevent SMTP server blocks
    rateDelta: 1000,             // Min 1 second between messages
    rateLimit: 5,                // Max 5 messages per second
    // Timeouts for Gmail SMTP reliability
    connectionTimeout: 30000,    // 30s connection timeout
    greetingTimeout: 30000,      // 30s greeting timeout
    socketTimeout: 60000,        // 60s socket timeout
  });
}

/**
 * Creates or retrieves a cached transporter with connection pooling.
 * Uses a promise to prevent multiple simultaneous initializations.
 * @returns {Promise<nodemailer.Transporter>}
 */
function getTransporter() {
  // Test mock transport
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return Promise.resolve(global.__MOCK_EMAIL_TRANSPORT);
  }

  const status = getSmtpConfigStatus();
  if (!status.configured) {
    return Promise.resolve(null);
  }

  const secure =
    typeof config.smtp.secure === 'boolean'
      ? config.smtp.secure
      : Number(config.smtp.port) === 465;

  const configKey = `${config.smtp.host}:${config.smtp.port}:${secure}:${config.smtp.user}:${config.smtp.pass.length}`;

  // Return existing valid transporter
  if (cachedTransporter && cachedConfigKey === configKey) {
    return Promise.resolve(cachedTransporter);
  }

  // Prevent multiple simultaneous initializations using a cached promise
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    const transporter = createTransporter();

    // Verify connection on creation, not per-send
    try {
      await transporter.verify();
      console.log('[EmailService] SMTP connection pool established and verified');
    } catch (err) {
      console.error('[EmailService] Initial SMTP verification failed:', err.message);
      throw new Error(`SMTP_VERIFICATION_FAILED: ${err.message}`);
    }

    cachedTransporter = transporter;
    cachedConfigKey = configKey;
    initializationPromise = null;
    return transporter;
  })();

  return initializationPromise;
}

/**
 * Verify SMTP configuration and live transporter connectivity.
 * Does not call transporter.verify() on every call - only validates config.
 */
async function verifySmtpConnection() {
  const status = getSmtpConfigStatus();
  if (!status.configured) {
    return {
      success: false,
      ready: false,
      reason: 'SMTP_NOT_CONFIGURED',
      missing: status.missing,
    };
  }

  if (status.mock) {
    return { success: true, ready: true, mock: true };
  }

  try {
    // Just check if we can get a transporter (will initialize if needed)
    await getTransporter();
    return { success: true, ready: true, mock: false };
  } catch (err) {
    console.error('[EmailService] SMTP verification failed:', err.message);
    return { success: false, ready: false, reason: 'SMTP_VERIFICATION_FAILED', error: err.message };
  }
}

function verifySendMailResult(info, recipient, isMock = false) {
  if (!info || typeof info !== 'object') {
    return { ok: false, reason: 'EMPTY_SEND_RESULT' };
  }
  const cleanRecipient = String(recipient || '').toLowerCase().trim();

  if (Array.isArray(info.rejected) && info.rejected.some((r) => String(r).toLowerCase().trim() === cleanRecipient)) {
    return { ok: false, reason: 'RECIPIENT_REJECTED' };
  }

  if (Array.isArray(info.accepted)) {
    if (info.accepted.length === 0) {
      return { ok: false, reason: 'NO_ACCEPTED_RECIPIENTS' };
    }
    return { ok: true };
  }

  if (isMock && info.messageId) {
    return { ok: true };
  }

  return { ok: false, reason: 'UNCONFIRMED_DELIVERY_STATUS' };
}

async function sendVerifiedMail(mailOptions) {
  const transporter = await getTransporter();
  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const info = await transporter.sendMail(mailOptions);
    const check = verifySendMailResult(info, mailOptions.to, false);
    if (!check.ok) {
      console.error('[EmailService] Mail server did not accept recipient:', check.reason);
      return { sent: false, reason: 'SMTP_SEND_FAILED', error: check.reason };
    }
    return {
      sent: true,
      messageId: info.messageId || null,
      accepted: info.accepted || [mailOptions.to],
    };
  } catch (err) {
    // Check for connection-related errors that indicate transporter is unhealthy
    if (err.code === 'ECONNECTION' || err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || 
        err.message?.includes('connection') || err.message?.includes('timeout') ||
        err.message?.includes('socket') || err.message?.includes('ECONNRESET')) {
      console.error('[EmailService] SMTP connection error, invalidating transporter:', err.message);
      cachedTransporter = null;
      cachedConfigKey = '';
      initializationPromise = null;
    }
    console.error('[EmailService] SMTP sendMail failed:', err.message);
    return { sent: false, reason: 'SMTP_SEND_FAILED', error: err.message };
  }
}

function verifySendMailResult(info, recipient, isMock = false) {
  if (!info || typeof info !== 'object') {
    return { ok: false, reason: 'EMPTY_SEND_RESULT' };
  }
  const cleanRecipient = String(recipient || '').toLowerCase().trim();

  if (Array.isArray(info.rejected) && info.rejected.some((r) => String(r).toLowerCase().trim() === cleanRecipient)) {
    return { ok: false, reason: 'RECIPIENT_REJECTED' };
  }

  if (Array.isArray(info.accepted)) {
    if (info.accepted.length === 0) {
      return { ok: false, reason: 'NO_ACCEPTED_RECIPIENTS' };
    }
    return { ok: true };
  }

  if (isMock && info.messageId) {
    return { ok: true };
  }

  return { ok: false, reason: 'UNCONFIRMED_DELIVERY_STATUS' };
}

async function sendVerifiedMail(mailOptions) {
  const transporter = await getTransporter();
  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const info = await transporter.sendMail(mailOptions);
    const check = verifySendMailResult(info, mailOptions.to, false);
    if (!check.ok) {
      console.error('[EmailService] Mail server did not accept recipient:', check.reason);
      return { sent: false, reason: 'SMTP_SEND_FAILED', error: check.reason };
    }
    return {
      sent: true,
      messageId: info.messageId || null,
      accepted: info.accepted || [mailOptions.to],
    };
  } catch (err) {
    // Check for connection-related errors that indicate transporter is unhealthy
    if (err.code === 'ECONNECTION' || err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || 
        err.message?.includes('connection') || err.message?.includes('timeout') ||
        err.message?.includes('socket') || err.message?.includes('ECONNRESET')) {
      console.error('[EmailService] SMTP connection error, invalidating transporter:', err.message);
      cachedTransporter = null;
      cachedConfigKey = '';
      initializationPromise = null;
    }
    console.error('[EmailService] SMTP sendMail failed:', err.message);
    return { sent: false, reason: 'SMTP_SEND_FAILED', error: err.message };
  }
}

/**
 * Sends an account setup / password-reset email to a newly created user.
 * Never logs or exposes the raw reset link in error responses.
 */
async function sendAccountSetupEmail({ to, name, role, resetLink }) {
  if (!to || !resetLink) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  // Block placeholder/test emails to prevent accidental real sends unless mock transport is active
  if (isPlaceholderEmail(to) && !(process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT)) {
    console.warn('[EmailService] Blocked email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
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

  return sendVerifiedMail(mailOptions);
}

/**
 * Sends a Firebase-hosted password reset / invitation email using the public
 * Identity Toolkit web API key. Used when SMTP is not configured.
 * The raw reset link is never returned to the caller.
 */
async function sendFirebasePasswordResetEmail({ email, continueUrl }) {
  if (!email) return { sent: false, reason: 'MISSING_EMAIL' };

  // Block placeholder/test emails to prevent accidental real sends
  if (isPlaceholderEmail(email)) {
    console.warn('[EmailService] Blocked Firebase email to placeholder address:', email);
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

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

/**
 * Sends a 6-digit OTP email for password reset.
 * Uses the existing SMTP transporter.
 * Returns detailed result for proper error handling.
 */
async function sendOtpEmail({ to, otp, schoolName, expiryMinutes = 5 }) {
  if (!to || !otp) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  // Block placeholder/test emails to prevent accidental real sends unless mock transport is active
  if (isPlaceholderEmail(to) && !(process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT)) {
    console.warn('[EmailService] Blocked OTP email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

  const fromAddress = (config.smtp && config.smtp.from) || 'no-reply@schoolportal.local';
  const safeSchoolName = schoolName || 'School Management Portal';

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Password Reset OTP - ${safeSchoolName}`,
    text: [
      `Hello,`,
      ``,
      `You have requested a password reset for your ${safeSchoolName} account.`,
      ``,
      `Your One-Time Password (OTP) is: ${otp}`,
      ``,
      `This OTP is valid for ${expiryMinutes} minutes and can be used only once.`,
      `Do not share this OTP with anyone.`,
      ``,
      `If you did not request this password reset, please ignore this email or contact your school administrator.`,
      ``,
      `— ${safeSchoolName} Security Team`,
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 30px 20px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">${safeSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 14px;">Password Reset Verification</p>
        </div>
        <div style="background: #ffffff; padding: 30px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
          <p style="font-size: 16px; margin: 0 0 16px;">Hello,</p>
          <p style="font-size: 15px; margin: 0 0 24px;">You have requested a password reset for your <strong>${safeSchoolName}</strong> account.</p>
          
          <div style="background: #f8fafc; border: 2px solid #2563eb; border-radius: 8px; padding: 24px; text-align: center; margin: 24px 0;">
            <p style="font-size: 13px; color: #64748b; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 1px;">Your One-Time Password</p>
            <div style="font-family: 'Courier New', monospace; font-size: 36px; font-weight: 700; color: #1e293b; letter-spacing: 8px; user-select: all;">
              ${otp}
            </div>
          </div>
          
          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 16px; margin: 24px 0;">
            <p style="font-size: 13px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> This OTP expires in <strong>${expiryMinutes} minutes</strong> and can be used <strong>only once</strong>. 
              Do not share this code with anyone. Our team will never ask for your OTP.
            </p>
          </div>
          
          <p style="font-size: 13px; color: #64748b; margin: 24px 0 0;">
            If you did not request this password reset, please ignore this email or contact your school administrator immediately.
          </p>
        </div>
        <div style="text-align: center; padding: 16px; color: #94a3b8; font-size: 12px;">
          <p style="margin: 0;">${safeSchoolName} Security Team</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  return sendVerifiedMail(mailOptions);
}

/**
 * Sends a password reset link email using SMTP.
 * Creates a secure reset link that expires in 1 hour.
 */
async function sendResetLinkEmail({ to, resetLink, schoolName, expiryHours = 1 }) {
  if (!to || !resetLink) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  // Block placeholder/test emails to prevent accidental real sends unless mock transport is active
  if (isPlaceholderEmail(to) && !(process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT)) {
    console.warn('[EmailService] Blocked reset link email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

  const fromAddress = (config.smtp && config.smtp.from) || 'no-reply@schoolportal.local';
  const safeSchoolName = schoolName || 'School Management Portal';

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Password Reset Link - ${safeSchoolName}`,
    text: [
      `Hello,`,
      ``,
      `You have requested a password reset for your ${safeSchoolName} account.`,
      ``,
      `Click the link below to reset your password:`,
      resetLink,
      ``,
      `This link is valid for ${expiryHours} hour(s) and can be used only once.`,
      `If you did not request this password reset, please ignore this email or contact your school administrator.`,
      ``,
      `— ${safeSchoolName} Security Team`,
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 30px 20px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">${safeSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 14px;">Password Reset Request</p>
        </div>
        <div style="background: #ffffff; padding: 30px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
          <p style="font-size: 16px; margin: 0 0 16px;">Hello,</p>
          <p style="font-size: 15px; margin: 0 0 24px;">You have requested a password reset for your <strong>${safeSchoolName}</strong> account.</p>
          
          <div style="text-align: center; margin: 32px 0;">
            <a href="${resetLink}" style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: #ffffff; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 16px; display: inline-block;">
              Reset Your Password
            </a>
          </div>
          
          <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">
            Or copy and paste this link into your browser:<br>
            <span style="font-family: monospace; font-size: 12px; color: #2563eb; word-break: break-all;">${resetLink}</span>
          </p>
          
          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 16px; margin: 24px 0;">
            <p style="font-size: 13px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> This link expires in <strong>${expiryHours} hour(s)</strong> and can be used <strong>only once</strong>. 
              Do not share this link with anyone. Our team will never ask for your reset link.
            </p>
          </div>
          
          <p style="font-size: 13px; color: #64748b; margin: 24px 0 0;">
            If you did not request this password reset, please ignore this email or contact your school administrator immediately.
          </p>
        </div>
        <div style="text-align: center; padding: 16px; color: #94a3b8; font-size: 12px;">
          <p style="margin: 0;">${safeSchoolName} Security Team</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  return sendVerifiedMail(mailOptions);
}

module.exports = {
  sendAccountSetupEmail,
  sendFirebasePasswordResetEmail,
  sendOtpEmail,
  sendResetLinkEmail,
  getTransporter,
  getSmtpConfigStatus,
  verifySmtpConnection,
};