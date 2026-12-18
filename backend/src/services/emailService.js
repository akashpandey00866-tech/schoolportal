const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { Resend } = require('resend');
const config = require('../config/env');
const { recordAudit } = require('./auditService');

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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

function sanitizeHeaderValue(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function extractSenderAddress(fromValue) {
  const raw = String(fromValue || '').trim();
  if (!raw) return '';
  const match = raw.match(/<([^<>]+)>/);
  return (match ? match[1] : raw).toLowerCase().trim();
}

/**
 * Validates email address format (RFC 5322 compliant)
 * Used for both sender and recipient validation
 */
function isValidEmailAddress(email) {
  if (!email || typeof email !== 'string') return false;
  const normalized = String(email).trim().toLowerCase();
  if (normalized.length > 254) return false;
  // RFC 5322 compliant regex (simplified but robust)
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  if (!emailRegex.test(normalized)) return false;

  // Additional domain validation
  const atIndex = normalized.lastIndexOf('@');
  const domain = normalized.slice(atIndex + 1);
  if (domain.startsWith('.') || domain.endsWith('.')) return false;
  if (domain.includes('..')) return false;
  if (domain.startsWith('-') || domain.endsWith('-')) return false;

  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return false;
    if (label.startsWith('-') || label.endsWith('-')) return false;
    if (!/^[a-zA-Z0-9-]+$/.test(label)) return false;
  }
  if (labels[labels.length - 1].length < 2) return false;

  return true;
}

/**
 * Validates recipient email address for sending
 * More strict than sender validation - rejects placeholder/test emails
 */
function isValidRecipientEmail(email) {
  if (!isValidEmailAddress(email)) return false;
  const normalized = String(email).trim().toLowerCase();

  // Block placeholder/test emails
  const PLACEHOLDER_PATTERNS = [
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

  return !PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(normalized));
}

function extractEmailDomain(email) {
  const clean = extractSenderAddress(email);
  const atIdx = clean.lastIndexOf('@');
  return atIdx > 0 ? clean.slice(atIdx + 1).toLowerCase() : '';
}

/**
 * Safely logs email delivery attempts without exposing sensitive data
 * @param {string} action - The action being performed (e.g., 'OTP_SEND', 'RESET_LINK_SEND')
 * @param {string} recipient - The recipient email (will be masked)
 * @param {Object} result - The email send result
 * @param {Object} context - Additional context (requestId, userId, etc.)
 */
function logEmailDelivery(action, recipient, result, context = {}) {
  const maskedEmail = recipient ? recipient.replace(/(.{2}).*(@.*)/, '$1***$2') : 'unknown';
  const logData = {
    action,
    recipient: maskedEmail,
    success: result.sent,
    provider: result.provider,
    reason: result.reason,
    messageId: result.messageId,
    error: result.error,
    ...context
  };

  if (result.sent) {
    console.log(`[EmailService] ${action} delivered successfully`, logData);
  } else {
    console.error(`[EmailService] ${action} delivery failed`, logData);
  }
}

function isProductionRuntime() {
  return Boolean(config.isProduction || process.env.NODE_ENV === 'production');
}

function hasCompleteSmtpConfig() {
  const smtp = config.smtp || {};
  return Boolean(
    smtp.host &&
      smtp.user &&
      smtp.pass &&
      Number.isFinite(smtp.port) &&
      smtp.port > 0
  );
}

/**
 * Selects the provider used for email verification and delivery.
 *
 * Production MUST use the Resend HTTPS API: Render Free blocks outbound SMTP
 * ports 25/465/587. Ignore stale SMTP_* environment values in production so
 * verification and delivery always agree on the same transport.
 *
 * Local development keeps its existing behavior: explicit EMAIL_PROVIDER
 * override, then a complete SMTP_* configuration, then Resend when configured,
 * otherwise SMTP.
 */
function resolveDeliveryEmailProvider() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_EMAIL_TRANSPORT) {
    return 'mock';
  }
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RESEND_CLIENT) {
    return 'resend';
  }

  const explicit = String(config.email?.provider || '').trim().toLowerCase();
  const brevoApiKey = String(config.email?.brevoApiKey || process.env.BREVO_API_KEY || '').trim();

  if (isProductionRuntime()) {
    if (explicit === 'brevo' && brevoApiKey) {
      return 'brevo';
    }
    return 'resend';
  }

  if (explicit === 'brevo') return 'brevo';
  if (explicit === 'resend') return 'resend';
  if (explicit === 'smtp') return 'smtp';

  // Keep existing local/development SMTP setups working when SMTP_* is complete.
  if (hasCompleteSmtpConfig()) {
    return 'smtp';
  }

  if (brevoApiKey && config.email?.from) {
    return 'brevo';
  }
  if (config.email?.resendApiKey && config.email?.from) {
    return 'resend';
  }
  return 'smtp';
}

function resolveEmailProvider() {
  return resolveDeliveryEmailProvider();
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

function getBrevoConfigStatus() {
  const emailCfg = config.email || {};
  const brevoApiKey = String(emailCfg.brevoApiKey || process.env.BREVO_API_KEY || '').trim();
  const missing = [];
  if (!brevoApiKey) missing.push('BREVO_API_KEY');
  if (!emailCfg.from) missing.push('EMAIL_FROM');

  if (missing.length > 0) {
    return {
      provider: 'brevo',
      configured: false,
      mock: false,
      missing,
      reason: 'EMAIL_NOT_CONFIGURED',
    };
  }

  const senderEmail = extractSenderAddress(emailCfg.from);
  if (!isValidEmailAddress(senderEmail)) {
    return {
      provider: 'brevo',
      configured: false,
      mock: false,
      missing: ['EMAIL_FROM'],
      reason: 'INVALID_EMAIL_FROM',
    };
  }

  return {
    provider: 'brevo',
    configured: true,
    mock: false,
    missing: [],
  };
}

function getEmailConfigStatus() {
  const provider = resolveDeliveryEmailProvider();
  if (provider === 'mock') {
    return { provider: 'mock', configured: true, mock: true, missing: [] };
  }
  if (provider === 'brevo') {
    return getBrevoConfigStatus();
  }
  if (provider === 'resend') {
    return getResendConfigStatus();
  }
  return getSmtpConfigStatus();
}

function getConfiguredFromAddress() {
  const provider = resolveDeliveryEmailProvider();
  if (provider === 'brevo' || provider === 'resend') {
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

  // Check if API key appears to be a test key (starts with re_ but not re_live_)
  const apiKey = config.email?.resendApiKey || '';
  const isTestKey = apiKey.startsWith('re_') && !apiKey.startsWith('re_live_');
  if (isTestKey) {
    console.warn('[EmailService] Resend API key appears to be a TEST key (not re_live_). Test keys can only send to verified email addresses in your Resend account.');
  }

  // Verify sender domain is registered and verified in Resend
  const senderDomain = extractEmailDomain(fromAddress);
  const verification = await verifyResendConnection();
  if (verification.ready && verification.scope === 'full_access') {
    if (senderDomain !== 'resend.dev') {
      const domainsResponse = await client.domains.list({}).catch(() => null);
      const domains = Array.isArray(domainsResponse?.data?.data)
        ? domainsResponse.data.data
        : Array.isArray(domainsResponse?.data)
          ? domainsResponse.data
          : [];
      const matched = domains.find((d) => {
        const domName = String(d?.name || '').toLowerCase().trim();
        return domName && (senderDomain === domName || senderDomain.endsWith(`.${domName}`));
      });
      if (!matched) {
        console.warn('[EmailService] Sender domain not registered in Resend:', { senderDomain });
      } else if (String(matched.status || '').toLowerCase() !== 'verified') {
        console.warn('[EmailService] Sender domain not verified in Resend:', { senderDomain, status: matched.status });
      }
    }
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

    // Log full Resend response for debugging (excluding sensitive data)
    console.debug('[EmailService] Resend API response:', {
      status: response?.error ? 'error' : 'success',
      statusCode: response?.error?.statusCode ?? null,
      errorName: response?.error?.name ?? null,
      messageId: response?.data?.id ?? null,
      errorMessage: response?.error?.message ?? null,
    });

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
        recipient: recipient.replace(/(.{2}).*(@.*)/, '$1***$2'),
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

    console.log('[EmailService] Resend email accepted for delivery:', {
      messageId,
      recipient: recipient.replace(/(.{2}).*(@.*)/, '$1***$2'),
      note: 'Email accepted by Resend for delivery. Actual inbox delivery is asynchronous and not guaranteed.'
    });
    return {
      sent: true,
      provider: 'resend',
      messageId,
      accepted: [recipient],
      note: 'Email accepted by provider for delivery. Inbox delivery is asynchronous.',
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

function sanitizeSmtpErrorMessage(error) {
  let message = String(error?.message || error?.response || 'Unknown SMTP error');
  const smtpPass = String(config.smtp?.pass || '');
  if (smtpPass) {
    message = message.split(smtpPass).join('[REDACTED]');
    const encodedPass = encodeURIComponent(smtpPass);
    if (encodedPass && encodedPass !== smtpPass) {
      message = message.split(encodedPass).join('[REDACTED]');
    }
  }
  return message.replace(/[\r\n]+/g, ' ').slice(0, 500);
}

function classifySmtpError(error, fallbackReason = 'SMTP_SEND_FAILED') {
  const code = String(error?.code || '').trim().toUpperCase();
  const responseCode = Number(error?.responseCode || 0);
  const rawMessage = String(error?.message || error?.response || '').toLowerCase();
  const safeMessage = sanitizeSmtpErrorMessage(error);

  const isAuthError =
    code === 'EAUTH' ||
    code === 'EAUTHEN' ||
    responseCode === 530 ||
    responseCode === 534 ||
    responseCode === 535 ||
    /username and password|invalid credentials|authentication failed|auth failed|5\.7\.8|5\.7\.9|5\.7\.14/.test(
      rawMessage
    );
  if (isAuthError) {
    return { reason: 'SMTP_AUTH_FAILED', error: safeMessage, code: code || null, responseCode: responseCode || null };
  }

  const connectionCodes = new Set([
    'ECONNECTION',
    'ETIMEDOUT',
    'ECONNREFUSED',
    'ECONNRESET',
    'ESOCKET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
    'ENOTFOUND',
  ]);
  if (
    connectionCodes.has(code) ||
    responseCode === 421 ||
    /connection|connect|timeout|timed out|socket|greeting|network|getaddrinfo|econnrefused|econnreset/.test(
      rawMessage
    )
  ) {
    return { reason: 'SMTP_CONNECTION_FAILED', error: safeMessage, code: code || null, responseCode: responseCode || null };
  }

  return { reason: fallbackReason, error: safeMessage, code: code || null, responseCode: responseCode || null };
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
      const failure = classifySmtpError(err, 'SMTP_VERIFICATION_FAILED');
      console.error('[EmailService] Initial SMTP verification failed:', {
        reason: failure.reason,
        code: failure.code,
        responseCode: failure.responseCode,
        message: failure.error,
      });
      throw err;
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
function parseSenderIdentity(fromValue) {
  const raw = String(fromValue || '').trim();
  const match = raw.match(/^\s*"?([^"<>]+?)"?\s*<([^<>]+)>\s*$/);
  if (match) {
    return {
      name: sanitizeHeaderValue(match[1]) || 'School Portal',
      email: String(match[2]).trim().toLowerCase(),
    };
  }
  const email = extractSenderAddress(raw);
  return {
    name: 'School Portal',
    email,
  };
}

function getBrevoErrorReason(statusCode, errorCode) {
  const code = String(errorCode || '').toLowerCase();
  if (statusCode === 401 || statusCode === 403 || code === 'unauthorized' || code === 'invalid_api_key') {
    return 'BREVO_AUTH_FAILED';
  }
  if (statusCode === 400 || statusCode === 404 || statusCode === 422 || code === 'invalid_parameter' || code === 'missing_parameter') {
    return 'BREVO_VALIDATION_ERROR';
  }
  if (statusCode === 429 || code === 'too_many_requests') {
    return 'BREVO_RATE_LIMITED';
  }
  if (statusCode >= 500) {
    return 'BREVO_SERVER_ERROR';
  }
  return 'BREVO_SEND_FAILED';
}

async function verifyBrevoConnection() {
  const status = getBrevoConfigStatus();
  if (!status.configured) {
    return {
      success: false,
      ready: false,
      provider: 'brevo',
      reason: status.reason || 'EMAIL_NOT_CONFIGURED',
      missing: status.missing,
    };
  }
  return {
    success: true,
    ready: true,
    provider: 'brevo',
    mock: false,
  };
}

async function sendViaBrevo(mailOptions) {
  const status = getBrevoConfigStatus();
  if (!status.configured) {
    return {
      sent: false,
      provider: 'brevo',
      reason: status.reason || 'EMAIL_NOT_CONFIGURED',
      missing: status.missing,
      error: status.missing?.length
        ? `Missing Brevo configuration: ${status.missing.join(', ')}`
        : 'Brevo email delivery is not configured.',
    };
  }

  const fromAddress = mailOptions.from || getConfiguredFromAddress();
  const recipient = String(mailOptions.to || '').trim();
  if (!fromAddress || !recipient) {
    return { sent: false, provider: 'brevo', reason: 'MISSING_PARAMETERS' };
  }

  const sender = parseSenderIdentity(fromAddress);
  const apiKey = String(config.email?.brevoApiKey || process.env.BREVO_API_KEY || '').trim();
  const baseUrl = String(process.env.BREVO_BASE_URL || 'https://api.brevo.com').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/v3/smtp/email`;
  const timeoutMs = Number(config.email?.timeoutMs || 15000);

  const payload = {
    sender: {
      name: sender.name,
      email: sender.email,
    },
    to: [{ email: recipient }],
    subject: String(mailOptions.subject || ''),
    htmlContent: mailOptions.html ? String(mailOptions.html) : undefined,
    textContent: mailOptions.text ? String(mailOptions.text) : undefined,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = getBrevoErrorReason(response.status, data?.code);
      const errMessage = String(data?.message || `Brevo API error (HTTP ${response.status})`);
      console.error('[EmailService] Brevo rejected email delivery:', {
        reason,
        statusCode: response.status,
        code: data?.code || null,
        message: errMessage,
      });
      return {
        sent: false,
        provider: 'brevo',
        reason,
        statusCode: response.status,
        error: errMessage,
      };
    }

    return {
      sent: true,
      provider: 'brevo',
      messageId: data?.messageId || null,
    };
  } catch (err) {
    const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(String(err?.message || ''));
    const reason = isAbort ? 'BREVO_TIMEOUT' : 'BREVO_NETWORK_ERROR';
    console.error('[EmailService] Brevo request failed:', {
      reason,
      message: err?.message || 'Unknown error',
    });
    return {
      sent: false,
      provider: 'brevo',
      reason,
      error: isAbort ? `Brevo request timed out after ${timeoutMs}ms` : (err?.message || 'Brevo network error'),
    };
  } finally {
    clearTimeout(timer);
  }
}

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

  if (provider === 'brevo') {
    return verifyBrevoConnection();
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
    const failure = classifySmtpError(err, 'SMTP_VERIFICATION_FAILED');
    console.error('[EmailService] SMTP verification failed:', {
      reason: failure.reason,
      code: failure.code,
      responseCode: failure.responseCode,
      message: failure.error,
    });
    return {
      success: false,
      ready: false,
      provider: 'smtp',
      reason: 'SMTP_VERIFICATION_FAILED',
      smtpReason: failure.reason,
      error: failure.error,
    };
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
  const provider = resolveDeliveryEmailProvider();
  if (provider === 'brevo') {
    return sendViaBrevo(mailOptions);
  }
  if (provider === 'resend') {
    return sendViaResend(mailOptions);
  }

  let transporter = null;
  try {
    transporter = await getTransporter();
  } catch (err) {
    const failure = classifySmtpError(err, 'SMTP_VERIFICATION_FAILED');
    return {
      sent: false,
      provider: 'smtp',
      reason: failure.reason,
      error: failure.error,
    };
  }

  if (!transporter) {
    const status = getSmtpConfigStatus();
    const missing = Array.isArray(status.missing) ? status.missing : [];
    console.error('[EmailService] SMTP delivery is not configured:', { missing });
    return {
      sent: false,
      provider: 'smtp',
      reason: 'SMTP_NOT_CONFIGURED',
      missing,
      error: missing.length > 0 ? `Missing SMTP configuration: ${missing.join(', ')}` : 'SMTP is not configured.',
    };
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
    const failure = classifySmtpError(err, 'SMTP_SEND_FAILED');
    // Connection failures invalidate the cached transporter so the next attempt
    // establishes a fresh connection with the current SMTP settings.
    if (failure.reason === 'SMTP_CONNECTION_FAILED') {
      if (typeof cachedTransporter?.close === 'function') {
        try {
          cachedTransporter.close();
        } catch (_) {}
      }
      cachedTransporter = null;
      cachedConfigKey = '';
      initializationPromise = null;
    }
    console.error('[EmailService] SMTP sendMail failed:', {
      reason: failure.reason,
      code: failure.code,
      responseCode: failure.responseCode,
      message: failure.error,
    });
    return {
      sent: false,
      provider: isMock ? 'mock' : 'smtp',
      reason: isMock ? 'SMTP_SEND_FAILED' : failure.reason,
      error: failure.error,
    };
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
  const htmlName = escapeHtml(safeName);
  const htmlRole = escapeHtml(displayRole);
  const htmlResetLink = escapeHtml(resetLink);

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
        <p>Hello <strong>${htmlName}</strong>,</p>
        <p>An administrator has created your account with the role: <strong>${htmlRole}</strong>.</p>
        <p>Please click the button below to set your password and activate your account:</p>
        <p style="margin: 24px 0;">
          <a href="${htmlResetLink}" style="background-color: #2563eb; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold;">
            Set Your Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">
          If you did not expect this email, please contact your school administrator.
        </p>
      </div>
    `,
  };

  const result = await sendVerifiedMail(mailOptions);
  logEmailDelivery('ACCOUNT_SETUP_EMAIL', to, result, { role });
  return result;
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
    const result = { sent: true, provider: 'firebase' };
    logEmailDelivery('FIREBASE_PASSWORD_RESET', email, result);
    return result;
  } catch (err) {
    const result = { sent: false, reason: 'FIREBASE_EMAIL_SEND_FAILED', error: err.message };
    logEmailDelivery('FIREBASE_PASSWORD_RESET', email, result);
    return result;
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
    const result = { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    logEmailDelivery('OTP_SEND', to, result);
    return result;
  }
  const safeSchoolName = schoolName || 'School Management Portal';
  const htmlSchoolName = escapeHtml(safeSchoolName);
  const htmlOtp = escapeHtml(otp);
  const htmlExpiryMinutes = escapeHtml(expiryMinutes);

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Password Reset OTP - ${sanitizeHeaderValue(safeSchoolName)}`,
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
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">${htmlSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 14px;">Password Reset Verification</p>
        </div>
        <div style="background: #ffffff; padding: 30px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
          <p style="font-size: 16px; margin: 0 0 16px;">Hello,</p>
          <p style="font-size: 15px; margin: 0 0 24px;">You have requested a password reset for your <strong>${htmlSchoolName}</strong> account.</p>

          <div style="background: #f8fafc; border: 2px solid #2563eb; border-radius: 8px; padding: 24px; text-align: center; margin: 24px 0;">
            <p style="font-size: 13px; color: #64748b; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 1px;">Your One-Time Password</p>
            <div style="font-family: 'Courier New', monospace; font-size: 36px; font-weight: 700; color: #1e293b; letter-spacing: 8px; user-select: all;">
              ${htmlOtp}
            </div>
          </div>

          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 16px; margin: 24px 0;">
            <p style="font-size: 13px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> This OTP expires in <strong>${htmlExpiryMinutes} minutes</strong> and can be used <strong>only once</strong>.
              Do not share this code with anyone. Our team will never ask for your OTP.
            </p>
          </div>

          <p style="font-size: 13px; color: #64748b; margin: 24px 0 0;">
            If you did not request this password reset, please ignore this email or contact your school administrator immediately.
          </p>
        </div>
        <div style="text-align: center; padding: 16px; color: #94a3b8; font-size: 12px;">
          <p style="margin: 0;">${htmlSchoolName} Security Team</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  const result = await sendVerifiedMail(mailOptions);
  logEmailDelivery('OTP_SEND', to, result);
  return result;
}

/**
 * Sends an administrator-triggered password reset / account setup email with
 * a backend-issued, single-use reset link. Never includes plaintext passwords.
 */
async function sendAdminPasswordResetEmail({
  to,
  name,
  role,
  referenceId,
  resetLink,
  schoolName,
  expiryHours = 1,
}) {
  if (!to || !resetLink) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  // Block placeholder/test emails to prevent accidental real sends unless mock transport is active
  if (shouldBlockPlaceholderRecipient(to)) {
    console.warn('[EmailService] Blocked admin password reset email to placeholder address');
    const result = { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
    logEmailDelivery('ADMIN_PASSWORD_RESET_EMAIL', to, result);
    return result;
  }

  const fromAddress = getConfiguredFromAddress();
  if (!fromAddress) {
    const result = { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    logEmailDelivery('ADMIN_PASSWORD_RESET_EMAIL', to, result);
    return result;
  }

  const safeSchoolName = schoolName || 'School Management Portal';
  const htmlSchoolName = escapeHtml(safeSchoolName);
  const htmlResetLink = escapeHtml(resetLink);
  const htmlExpiryHours = escapeHtml(expiryHours);
  const safeName = name || 'Student/Teacher';
  const htmlName = escapeHtml(safeName);
  const htmlRole = escapeHtml(
    role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : String(role || 'User').replace(/_/g, ' ')
  );
  const safeReferenceId = referenceId ? String(referenceId).trim() : '';
  const htmlReferenceId = escapeHtml(safeReferenceId);
  const htmlRecipient = escapeHtml(to);

  const textReferenceLines = [
    `Registered email: ${to}`,
    ...(safeReferenceId ? [`Enrollment / Employee ID: ${safeReferenceId}`] : []),
    `Account role: ${role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : String(role || 'User').replace(/_/g, ' ')}`,
  ];

  const htmlReferenceRows = [
    `<tr><td style="padding: 4px 0; color: #64748b;">Registered email</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a; word-break: break-all;">${htmlRecipient}</td></tr>`,
    ...(safeReferenceId
      ? [
          `<tr><td style="padding: 4px 0; color: #64748b;">Enrollment / Employee ID</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${htmlReferenceId}</td></tr>`,
        ]
      : []),
    `<tr><td style="padding: 4px 0; color: #64748b;">Account role</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${htmlRole}</td></tr>`,
  ].join('');

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Set / Reset Your Password - ${sanitizeHeaderValue(safeSchoolName)}`,
    text: [
      `Hello ${safeName},`,
      '',
      `An administrator has requested a password reset / setup link for your ${safeSchoolName} account.`,
      '',
      ...textReferenceLines,
      '',
      'Click the link below to set a new password:',
      resetLink,
      '',
      `This link is valid for ${expiryHours} hour(s) and can be used only once.`,
      'If you did not expect this email, please contact your school administrator.',
      '',
      `— ${safeSchoolName} Administration`,
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; width: 100%; margin: 0 auto; padding: 12px; box-sizing: border-box;">
        <div style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 24px 18px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 21px; font-weight: 700;">${htmlSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 13px;">Password Reset / Account Setup</p>
        </div>
        <div style="background: #ffffff; padding: 22px 18px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px; box-sizing: border-box;">
          <p style="font-size: 15px; margin: 0 0 14px;">Hello <strong>${htmlName}</strong>,</p>
          <p style="font-size: 14px; margin: 0 0 18px;">An administrator has requested a password reset / setup link for your <strong>${htmlSchoolName}</strong> account.</p>

          <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 13px; margin: 0 0 20px;">
            ${htmlReferenceRows}
          </table>

          <div style="text-align: center; margin: 26px 0;">
            <a href="${htmlResetLink}" style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: #ffffff; padding: 14px 26px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 15px; display: inline-block;">
              Set / Reset Your Password
            </a>
          </div>

          <p style="font-size: 13px; color: #64748b; margin: 20px 0 0; word-break: break-word;">
            Or copy and paste this link into your browser:<br>
            <span style="font-family: monospace; font-size: 12px; color: #2563eb; word-break: break-all;">${htmlResetLink}</span>
          </p>

          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 14px; margin: 20px 0;">
            <p style="font-size: 12px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> This link expires in <strong>${htmlExpiryHours} hour(s)</strong> and can be used <strong>only once</strong>.
              Do not share this link with anyone. School staff will never ask for your password or reset link.
            </p>
          </div>

          <p style="font-size: 12px; color: #64748b; margin: 0;">
            If you did not expect this email, please contact your school administrator.
          </p>
        </div>
        <div style="text-align: center; padding: 14px 8px; color: #94a3b8; font-size: 11px;">
          <p style="margin: 0;">${htmlSchoolName} Administration</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  const result = await sendVerifiedMail(mailOptions);
  logEmailDelivery('ADMIN_PASSWORD_RESET_EMAIL', to, result, { role });
  return result;
}

/**
 * Sends an administrator-triggered email containing a unique, randomly
 * generated password for a Teacher/Student account. Never logs the password.
 */
async function sendAdminUniquePasswordEmail({
  to,
  name,
  role,
  referenceId,
  password,
  schoolName,
}) {
  if (!to || !password) {
    return { sent: false, reason: 'MISSING_PARAMETERS' };
  }

  if (shouldBlockPlaceholderRecipient(to)) {
    console.warn('[EmailService] Blocked admin unique password email to placeholder address');
    const result = { sent: false, reason: 'PLACEHOLDER_EMAIL_BLOCKED' };
    logEmailDelivery('ADMIN_UNIQUE_PASSWORD_EMAIL', to, result, { role });
    return result;
  }

  const fromAddress = getConfiguredFromAddress();
  if (!fromAddress) {
    const result = { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    logEmailDelivery('ADMIN_UNIQUE_PASSWORD_EMAIL', to, result, { role });
    return result;
  }

  const safeSchoolName = schoolName || 'School Management Portal';
  const htmlSchoolName = escapeHtml(safeSchoolName);
  const safeName = name || 'Student/Teacher';
  const htmlName = escapeHtml(safeName);
  const roleLabel =
    role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : String(role || 'User').replace(/_/g, ' ');
  const htmlRole = escapeHtml(roleLabel);
  const safeReferenceId = referenceId ? String(referenceId).trim() : '';
  const htmlReferenceId = escapeHtml(safeReferenceId);
  const htmlRecipient = escapeHtml(to);
  const htmlPassword = escapeHtml(password);

  const textReferenceLines = [
    `Registered email: ${to}`,
    ...(safeReferenceId ? [`Enrollment / Employee ID: ${safeReferenceId}`] : []),
    `Account role: ${roleLabel}`,
  ];

  const htmlReferenceRows = [
    `<tr><td style="padding: 4px 0; color: #64748b;">Registered email</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a; word-break: break-all;">${htmlRecipient}</td></tr>`,
    ...(safeReferenceId
      ? [
          `<tr><td style="padding: 4px 0; color: #64748b;">Enrollment / Employee ID</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${htmlReferenceId}</td></tr>`,
        ]
      : []),
    `<tr><td style="padding: 4px 0; color: #64748b;">Account role</td><td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${htmlRole}</td></tr>`,
  ].join('');

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Your New Unique Password - ${sanitizeHeaderValue(safeSchoolName)}`,
    text: [
      `Hello ${safeName},`,
      '',
      `An administrator has generated a new unique password for your ${safeSchoolName} account.`,
      '',
      ...textReferenceLines,
      '',
      `Unique Password: ${password}`,
      '',
      'Sign in with this password. After signing in, please change your password from your account settings.',
      'If you did not expect this email, please contact your school administrator immediately.',
      '',
      `— ${safeSchoolName} Administration`,
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; width: 100%; margin: 0 auto; padding: 12px; box-sizing: border-box;">
        <div style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 24px 18px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 21px; font-weight: 700;">${htmlSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 13px;">Your New Unique Password</p>
        </div>
        <div style="background: #ffffff; padding: 22px 18px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px; box-sizing: border-box;">
          <p style="font-size: 15px; margin: 0 0 14px;">Hello <strong>${htmlName}</strong>,</p>
          <p style="font-size: 14px; margin: 0 0 18px;">An administrator has generated a new unique password for your <strong>${htmlSchoolName}</strong> account.</p>

          <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 13px; margin: 0 0 20px;">
            ${htmlReferenceRows}
          </table>

          <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 16px; margin: 0 0 20px; text-align: center;">
            <p style="font-size: 12px; color: #1e40af; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.04em; font-weight: 700;">Unique Password</p>
            <p style="font-family: 'Courier New', monospace; font-size: 18px; font-weight: 700; color: #0f172a; margin: 0; word-break: break-all;">${htmlPassword}</p>
          </div>

          <p style="font-size: 13px; color: #475569; margin: 0 0 12px;">
            Sign in with this password. After signing in, please change your password from your account settings.
          </p>

          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 14px; margin: 20px 0;">
            <p style="font-size: 12px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> Do not share this password with anyone. School staff will never ask for your password.
            </p>
          </div>

          <p style="font-size: 12px; color: #64748b; margin: 0;">
            If you did not expect this email, please contact your school administrator immediately.
          </p>
        </div>
        <div style="text-align: center; padding: 14px 8px; color: #94a3b8; font-size: 11px;">
          <p style="margin: 0;">${htmlSchoolName} Administration</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  const result = await sendVerifiedMail(mailOptions);
  logEmailDelivery('ADMIN_UNIQUE_PASSWORD_EMAIL', to, result, { role });
  return result;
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
    const result = { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    logEmailDelivery('RESET_LINK_SEND', to, result);
    return result;
  }
  const safeSchoolName = schoolName || 'School Management Portal';
  const htmlSchoolName = escapeHtml(safeSchoolName);
  const htmlResetLink = escapeHtml(resetLink);
  const htmlExpiryHours = escapeHtml(expiryHours);

  const mailOptions = {
    from: fromAddress,
    to,
    subject: `Password Reset Link - ${sanitizeHeaderValue(safeSchoolName)}`,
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
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700;">${htmlSchoolName}</h1>
          <p style="color: #bfdbfe; margin: 8px 0 0; font-size: 14px;">Password Reset Request</p>
        </div>
        <div style="background: #ffffff; padding: 30px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
          <p style="font-size: 16px; margin: 0 0 16px;">Hello,</p>
          <p style="font-size: 15px; margin: 0 0 24px;">You have requested a password reset for your <strong>${htmlSchoolName}</strong> account.</p>

          <div style="text-align: center; margin: 32px 0;">
            <a href="${htmlResetLink}" style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: #ffffff; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 16px; display: inline-block;">
              Reset Your Password
            </a>
          </div>

          <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">
            Or copy and paste this link into your browser:<br>
            <span style="font-family: monospace; font-size: 12px; color: #2563eb; word-break: break-all;">${htmlResetLink}</span>
          </p>

          <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 16px; margin: 24px 0;">
            <p style="font-size: 13px; color: #92400e; margin: 0;">
              <strong>Security Notice:</strong> This link expires in <strong>${htmlExpiryHours} hour(s)</strong> and can be used <strong>only once</strong>.
              Do not share this link with anyone. Our team will never ask for your reset link.
            </p>
          </div>

          <p style="font-size: 13px; color: #64748b; margin: 24px 0 0;">
            If you did not request this password reset, please ignore this email or contact your school administrator immediately.
          </p>
        </div>
        <div style="text-align: center; padding: 16px; color: #94a3b8; font-size: 12px;">
          <p style="margin: 0;">${htmlSchoolName} Security Team</p>
          <p style="margin: 4px 0 0;">This is an automated message. Please do not reply.</p>
        </div>
      </div>
    `,
  };

  const result = await sendVerifiedMail(mailOptions);
  logEmailDelivery('RESET_LINK_SEND', to, result);
  return result;
}

module.exports = {
  sendAccountSetupEmail,
  sendAdminPasswordResetEmail,
  sendAdminUniquePasswordEmail,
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
  isValidEmailAddress,
  isValidRecipientEmail,
  escapeHtml,
};