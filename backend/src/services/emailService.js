const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { Resend } = require('resend');
const config = require('../config/env');

let cachedTransporter = null;
let cachedConfigKey = '';
let initializationPromise = null;

let cachedResendClient = null;
let cachedResendKey = '';
let verifiedResendCache = null;
let resendVerifyPromise = null;

const RESEND_VERIFY_CACHE_TTL_MS = 5 * 60 * 1000;
const CONSUMER_UNVERIFIED_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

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
  return PLACEHOLDER_EMAIL_PATTERNS.some((pattern) => pattern.test(normalized));
}

function hashValue(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex');
}

function extractSenderAddress(fromValue) {
  const raw = String(fromValue || '').trim();
  if (!raw) return '';
  const match = raw.match(/<([^<>]+)>/);
  return (match ? match[1] : raw).toLowerCase().trim();
}

function isValidEmailAddress(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function extractEmailDomain(email) {
  const clean = extractSenderAddress(email);
  const atIdx = clean.lastIndexOf('@');
  return atIdx > 0 ? clean.slice(atIdx + 1).toLowerCase() : '';
}

function isProductionRuntime() {
  return Boolean(config.isProduction || process.env.NODE_ENV === 'production');
}

function resolveEmailProvider() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return 'mock';
  }
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RESEND_CLIENT) {
    return 'resend';
  }
  // Production MUST strictly use Resend HTTPS API (Render Free blocks outbound SMTP ports 25/465/587).
  if (isProductionRuntime()) {
    return 'resend';
  }
  const explicit = String(config.email?.provider || '').trim().toLowerCase();
  if (explicit === 'resend') return 'resend';
  if (explicit === 'smtp') return 'smtp';
  if (config.email?.resendApiKey || config.email?.from) {
    return 'resend';
  }
  return 'smtp';
}

function getResendConfigStatus() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RESEND_CLIENT) {
    const emailCfg = config.email || {};
    const fromAddr = extractSenderAddress(emailCfg.from);
    if (!emailCfg.from || !isValidEmailAddress(fromAddr)) {
      return {
        provider: 'resend',
        configured: false,
        mock: false,
        missing: ['EMAIL_FROM'],
        reason: 'EMAIL_NOT_CONFIGURED',
      };
    }
    return { provider: 'resend', configured: true, mock: true, missing: [] };
  }

  const emailCfg = config.email || {};
  const missing = [];
  if (!emailCfg.resendApiKey) missing.push('RESEND_API_KEY');
  if (!emailCfg.from) missing.push('EMAIL_FROM');

  if (missing.length > 0) {
    return {
      provider: 'resend',
      configured: false,
      mock: false,
      missing,
      reason: 'EMAIL_NOT_CONFIGURED',
    };
  }

  const senderEmail = extractSenderAddress(emailCfg.from);
  if (!isValidEmailAddress(senderEmail)) {
    return {
      provider: 'resend',
      configured: false,
      mock: false,
      missing: [],
      reason: 'EMAIL_NOT_CONFIGURED',
      error: 'EMAIL_FROM must contain a valid email address.',
    };
  }

  const domain = extractEmailDomain(senderEmail);
  if (CONSUMER_UNVERIFIED_DOMAINS.has(domain)) {
    return {
      provider: 'resend',
      configured: false,
      mock: false,
      missing: [],
      reason: 'RESEND_UNVERIFIED_SENDER_DOMAIN',
      error: `Sender domain ${domain} cannot be verified for Resend. Configure EMAIL_FROM using your verified domain or onboarding@resend.dev.`,
    };
  }

  return {
    provider: 'resend',
    configured: true,
    mock: false,
    missing: [],
  };
}

function getSmtpConfigStatus() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return { provider: 'mock', configured: true, mock: true, missing: [] };
  }

  const smtp = config.smtp || {};
  const missing = [];
  if (!smtp.host) missing.push('SMTP_HOST');
  if (!Number.isFinite(smtp.port) || smtp.port <= 0) missing.push('SMTP_PORT');
  if (!smtp.user) missing.push('SMTP_USER');
  if (!smtp.pass) missing.push('SMTP_PASS');

  return {
    provider: 'smtp',
    configured: missing.length === 0,
    mock: false,
    missing,
  };
}

function getEmailConfigStatus() {
  const provider = resolveEmailProvider();
  if (provider === 'mock') {
    return { provider: 'mock', configured: true, mock: true, missing: [] };
  }
  if (provider === 'resend') {
    return getResendConfigStatus();
  }
  return getSmtpConfigStatus();
}

function getConfiguredFromAddress() {
  const provider = resolveEmailProvider();
  if (provider === 'resend') {
    return (config.email && config.email.from) || '';
  }
  return (config.smtp && config.smtp.from) || (config.email && config.email.from) || 'no-reply@schoolportal.local';
}

function clearEmailVerificationCache() {
  verifiedResendCache = null;
  resendVerifyPromise = null;
  cachedResendClient = null;
  cachedResendKey = '';
}

function getResendClient() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RESEND_CLIENT) {
    return global.__MOCK_RESEND_CLIENT;
  }

  const status = getResendConfigStatus();
  if (!status.configured) {
    return null;
  }

  const apiKey = config.email.resendApiKey;
  const baseUrl = config.email.resendBaseUrl || '';
  const clientKey = `${hashValue(apiKey)}|${baseUrl}`;

  if (cachedResendClient && cachedResendKey === clientKey) {
    return cachedResendClient;
  }

  cachedResendClient = new Resend(apiKey, baseUrl ? { baseUrl } : undefined);
  cachedResendKey = clientKey;
  return cachedResendClient;
}

async function withTimeoutSignal(fn, timeoutMs) {
  const effectiveTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;
  const controller = new AbortController();
  let timedOut = false;
  let timer = null;

  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      const err = new Error(`Email API request timed out after ${effectiveTimeout}ms`);
      err.code = 'ETIMEDOUT';
      err.isTimeout = true;
      try {
        controller.abort(err);
      } catch (_) {}
      reject(err);
    }, effectiveTimeout);
  });

  try {
    const result = await Promise.race([fn(controller.signal), timeoutPromise]);
    if (timedOut) {
      const err = new Error(`Email API request timed out after ${effectiveTimeout}ms`);
      err.code = 'ETIMEDOUT';
      err.isTimeout = true;
      throw err;
    }
    return result;
  } catch (err) {
    if (timedOut || controller.signal.aborted) {
      const timeoutErr = new Error(`Email API request timed out after ${effectiveTimeout}ms`);
      timeoutErr.code = 'ETIMEDOUT';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function verifyResendConnection() {
  const status = getResendConfigStatus();
  if (!status.configured) {
    return {
      success: false,
      ready: false,
      provider: 'resend',
      reason: status.reason || 'EMAIL_NOT_CONFIGURED',
      missing: status.missing,
      ...(status.error ? { error: status.error } : {}),
    };
  }

  if (process.env.NODE_ENV === 'test' && global.__MOCK_RESEND_CLIENT) {
    if (typeof global.__MOCK_RESEND_CLIENT.verify === 'function') {
      try {
        const res = await withTimeoutSignal(
          (signal) => global.__MOCK_RESEND_CLIENT.verify({ signal }),
          config.email?.timeoutMs
        );
        if (res && res.ready === false) {
          return {
            success: false,
            ready: false,
            provider: 'resend',
            reason: res.reason || 'RESEND_VERIFICATION_FAILED',
            error: res.error || 'Resend verification failed.',
          };
        }
      } catch (err) {
        const reason = err?.isTimeout || err?.code === 'ETIMEDOUT' ? 'RESEND_TIMEOUT' : 'RESEND_VERIFICATION_FAILED';
        return { success: false, ready: false, provider: 'resend', reason, error: err.message };
      }
    }
    return { success: true, ready: true, provider: 'resend', mock: true };
  }

  const cacheKey = `${hashValue(config.email.resendApiKey)}|${config.email.from}|${config.email.resendBaseUrl || ''}`;
  if (verifiedResendCache && verifiedResendCache.key === cacheKey && Date.now() < verifiedResendCache.expiresAt) {
    return {
      success: true,
      ready: true,
      provider: 'resend',
      scope: verifiedResendCache.scope,
      cached: true,
    };
  }

  if (resendVerifyPromise) {
    return resendVerifyPromise;
  }

  resendVerifyPromise = (async () => {
    try {
      const client = getResendClient();
      if (!client) {
        return {
          success: false,
          ready: false,
          provider: 'resend',
          reason: 'EMAIL_NOT_CONFIGURED',
        };
      }

      const response = await withTimeoutSignal(
        (signal) => client.domains.list({}, { signal }),
        config.email?.timeoutMs
      );

      if (response?.error) {
        const errName = String(response.error.name || '').toLowerCase();
        const statusCode = response.error.statusCode ?? null;
        const message = String(response.error.message || 'Resend API verification failed.');

        // A sending_access key cannot call GET /domains and Resend explicitly returns restricted_api_key
        // after validating the Bearer token; sending validation still enforces domain rules per email.
        if (errName === 'restricted_api_key') {
          verifiedResendCache = {
            key: cacheKey,
            scope: 'sending_only',
            expiresAt: Date.now() + RESEND_VERIFY_CACHE_TTL_MS,
          };
          console.log('[EmailService] Resend sending-only API key verified');
          return { success: true, ready: true, provider: 'resend', scope: 'sending_only' };
        }

        if (
          errName === 'invalid_api_key' ||
          errName === 'missing_api_key' ||
          statusCode === 401
        ) {
          console.error('[EmailService] Resend authentication verification failed:', { statusCode, errName });
          return {
            success: false,
            ready: false,
            provider: 'resend',
            reason: 'RESEND_AUTH_FAILED',
            error: 'Invalid or revoked Resend API key.',
          };
        }

        const reason = statusCode === null ? 'RESEND_UNAVAILABLE' : 'RESEND_VERIFICATION_FAILED';
        console.error('[EmailService] Resend verification error:', { reason, statusCode, message });
        return { success: false, ready: false, provider: 'resend', reason, error: message };
      }

      const domains = Array.isArray(response?.data?.data)
        ? response.data.data
        : Array.isArray(response?.data)
          ? response.data
          : null;

      const senderDomain = extractEmailDomain(config.email.from);
      if (senderDomain !== 'resend.dev' && Array.isArray(domains)) {
        const matched = domains.find((d) => {
          const domName = String(d?.name || '').toLowerCase().trim();
          return domName && (senderDomain === domName || senderDomain.endsWith(`.${domName}`));
        });
        if (!matched) {
          return {
            success: false,
            ready: false,
            provider: 'resend',
            reason: 'RESEND_DOMAIN_NOT_FOUND',
            error: `Sender domain ${senderDomain} is not registered in Resend.`,
          };
        }
        if (String(matched.status || '').toLowerCase() !== 'verified') {
          return {
            success: false,
            ready: false,
            provider: 'resend',
            reason: 'RESEND_DOMAIN_UNVERIFIED',
            error: `Sender domain ${senderDomain} is not verified in Resend (status: ${matched.status}).`,
          };
        }
      }

      verifiedResendCache = {
        key: cacheKey,
        scope: 'full_access',
        expiresAt: Date.now() + RESEND_VERIFY_CACHE_TTL_MS,
      };
      console.log('[EmailService] Resend HTTPS API verified and ready');
      return { success: true, ready: true, provider: 'resend', scope: 'full_access' };
    } catch (err) {
      const isTimeout = Boolean(err?.isTimeout || err?.code === 'ETIMEDOUT');
      const reason = isTimeout ? 'RESEND_TIMEOUT' : 'RESEND_UNAVAILABLE';
      console.error('[EmailService] Resend verification exception:', { reason, message: err.message });
      return { success: false, ready: false, provider: 'resend', reason, error: err.message };
    } finally {
      resendVerifyPromise = null;
    }
  })();

  return resendVerifyPromise;
}

async function sendViaResend(mailOptions) {
  const status = getResendConfigStatus();
  if (!status.configured) {
    return {
      sent: false,
      provider: 'resend',
      reason: status.reason || 'EMAIL_NOT_CONFIGURED',
      ...(status.error ? { error: status.error } : {}),
    };
  }

  const client = getResendClient();
  if (!client) {
    return { sent: false, provider: 'resend', reason: 'EMAIL_NOT_CONFIGURED' };
  }

  const fromAddress = mailOptions.from || getConfiguredFromAddress();
  const recipient = String(mailOptions.to || '').trim();
  if (!fromAddress || !recipient) {
    return { sent: false, provider: 'resend', reason: 'MISSING_PARAMETERS' };
  }

  try {
    const response = await withTimeoutSignal(
      (signal) =>
        client.emails.send(
          {
            from: fromAddress,
            to: [recipient],
            subject: mailOptions.subject,
            text: mailOptions.text,
            html: mailOptions.html,
          },
          { signal }
        ),
      config.email?.timeoutMs
    );

    if (response?.error) {
      const errName = String(response.error.name || '').toLowerCase();
      const statusCode = response.error.statusCode ?? null;
      const errMessage = String(response.error.message || 'Resend rejected email request.');

      if (statusCode === 401 || statusCode === 403 || errName === 'invalid_api_key') {
        verifiedResendCache = null;
      }

      let reason = 'RESEND_SEND_FAILED';
      if (errName === 'invalid_api_key' || errName === 'missing_api_key' || statusCode === 401) {
        reason = 'RESEND_AUTH_FAILED';
      } else if (
        errName === 'validation_error' ||
        errName === 'invalid_parameter' ||
        errName === 'missing_required_field' ||
        statusCode === 403 ||
        statusCode === 422
      ) {
        reason = 'RESEND_VALIDATION_ERROR';
      } else if (errName === 'rate_limit_exceeded' || errName === 'daily_quota_exceeded' || statusCode === 429) {
        reason = 'RESEND_RATE_LIMITED';
      } else if (statusCode === null) {
        reason = 'RESEND_NETWORK_ERROR';
      }

      console.error('[EmailService] Resend rejected email delivery:', {
        reason,
        statusCode,
        errName,
        message: errMessage,
      });

      return {
        sent: false,
        provider: 'resend',
        reason,
        statusCode,
        error: errMessage,
      };
    }

    const messageId = response?.data?.id;
    if (typeof messageId !== 'string' || messageId.trim() === '') {
      console.error('[EmailService] Resend response missing message ID');
      return {
        sent: false,
        provider: 'resend',
        reason: 'UNCONFIRMED_DELIVERY_STATUS',
        error: 'Resend API did not confirm delivery with a message ID.',
      };
    }

    console.log('[EmailService] Resend email accepted:', { messageId });
    return {
      sent: true,
      provider: 'resend',
      messageId,
      accepted: [recipient],
    };
  } catch (err) {
    const isTimeout = Boolean(err?.isTimeout || err?.code === 'ETIMEDOUT');
    const reason = isTimeout ? 'RESEND_TIMEOUT' : 'RESEND_NETWORK_ERROR';
    console.error('[EmailService] Resend request failed:', { reason, message: err.message });
    return {
      sent: false,
      provider: 'resend',
      reason,
      error: err.message,
    };
  }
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
      cachedTransporter = transporter;
      cachedConfigKey = configKey;
      return transporter;
    } catch (err) {
      if (typeof transporter.close === 'function') {
        try {
          transporter.close();
        } catch (_) {}
      }
      cachedTransporter = null;
      cachedConfigKey = '';
      console.error('[EmailService] Initial SMTP verification failed:', err.message);
      throw new Error(`SMTP_VERIFICATION_FAILED: ${err.message}`);
    } finally {
      initializationPromise = null;
    }
  })();

  return initializationPromise;
}

/**
 * Verify active email transport configuration and live connectivity.
 * In production, uses Resend HTTPS API only; locally falls back to SMTP only if Resend is not configured.
 */
async function verifyEmailConnection() {
  const provider = resolveEmailProvider();

  if (provider === 'mock') {
    if (typeof global.__MOCK_EMAIL_TRANSPORT?.verify === 'function') {
      try {
        await global.__MOCK_EMAIL_TRANSPORT.verify();
      } catch (err) {
        return { success: false, ready: false, provider: 'mock', reason: 'SMTP_VERIFICATION_FAILED', error: err.message };
      }
    }
    return { success: true, ready: true, provider: 'mock', mock: true };
  }

  if (provider === 'resend') {
    return verifyResendConnection();
  }

  const status = getSmtpConfigStatus();
  if (!status.configured) {
    return {
      success: false,
      ready: false,
      provider: 'smtp',
      reason: 'SMTP_NOT_CONFIGURED',
      missing: status.missing,
    };
  }

  try {
    await getTransporter();
    return { success: true, ready: true, provider: 'smtp', mock: false };
  } catch (err) {
    console.error('[EmailService] SMTP verification failed:', err.message);
    return { success: false, ready: false, provider: 'smtp', reason: 'SMTP_VERIFICATION_FAILED', error: err.message };
  }
}

async function verifySmtpConnection() {
  return verifyEmailConnection();
}

function shouldBlockPlaceholderRecipient(email) {
  if (!isPlaceholderEmail(email)) return false;
  if (process.env.NODE_ENV === 'test' && (global.__MOCK_EMAIL_TRANSPORT || global.__MOCK_RESEND_CLIENT)) {
    return false;
  }
  return true;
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
  const provider = resolveEmailProvider();
  if (provider === 'resend') {
    return sendViaResend(mailOptions);
  }

  let transporter = null;
  try {
    transporter = await getTransporter();
  } catch (err) {
    return { sent: false, reason: 'SMTP_VERIFICATION_FAILED', error: err.message };
  }

  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const isMock = Boolean(process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT);
  try {
    const info = await transporter.sendMail(mailOptions);
    const check = verifySendMailResult(info, mailOptions.to, isMock);
    if (!check.ok) {
      console.error('[EmailService] Mail server did not accept recipient:', check.reason);
      return { sent: false, provider: isMock ? 'mock' : 'smtp', reason: 'SMTP_SEND_FAILED', error: check.reason };
    }
    return {
      sent: true,
      provider: isMock ? 'mock' : 'smtp',
      messageId: info.messageId || null,
      accepted: info.accepted || [mailOptions.to],
    };
  } catch (err) {
    // Check for connection-related errors that indicate transporter is unhealthy
    if (
      err.code === 'ECONNECTION' ||
      err.code === 'ETIMEDOUT' ||
      err.code === 'ECONNREFUSED' ||
      err.message?.includes('connection') ||
      err.message?.includes('timeout') ||
      err.message?.includes('socket') ||
      err.message?.includes('ECONNRESET')
    ) {
      console.error('[EmailService] SMTP connection error, invalidating transporter:', err.message);
      if (typeof cachedTransporter?.close === 'function') {
        try {
          cachedTransporter.close();
        } catch (_) {}
      }
      cachedTransporter = null;
      cachedConfigKey = '';
      initializationPromise = null;
    }
    console.error('[EmailService] SMTP sendMail failed:', err.message);
    return { sent: false, provider: isMock ? 'mock' : 'smtp', reason: 'SMTP_SEND_FAILED', error: err.message };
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
  if (shouldBlockPlaceholderRecipient(to)) {
    console.warn('[EmailService] Blocked email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

  const fromAddress = getConfiguredFromAddress();
  if (!fromAddress) {
    return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }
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
  if (shouldBlockPlaceholderRecipient(to)) {
    console.warn('[EmailService] Blocked OTP email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

  const fromAddress = getConfiguredFromAddress();
  if (!fromAddress) {
    return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }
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
  if (shouldBlockPlaceholderRecipient(to)) {
    console.warn('[EmailService] Blocked reset link email to placeholder address');
    return { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
  }

  const fromAddress = getConfiguredFromAddress();
  if (!fromAddress) {
    return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }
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
  getResendClient,
  getSmtpConfigStatus,
  getResendConfigStatus,
  getEmailConfigStatus,
  verifyEmailConnection,
  verifySmtpConnection,
  clearEmailVerificationCache,
};