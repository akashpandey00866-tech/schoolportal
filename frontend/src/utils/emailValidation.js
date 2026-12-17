/**
 * Email Validation Utility
 * Centralized email validation for frontend and backend consistency
 */

// RFC 5322 compliant email regex (simplified but robust)
// Allows: local-part@domain where domain has valid structure
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// Domains that are known to be invalid or reserved
const INVALID_DOMAINS = new Set([
  'localhost',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.org',
  'test.net',
  'invalid.com',
  'invalid.org',
  'invalid.net',
  'fake.com',
  'fake.org',
  'fake.net',
  'dummy.com',
  'dummy.org',
  'dummy.net',
  'placeholder.com',
  'placeholder.org',
  'placeholder.net',
]);

// Known disposable/temporary email domains (subset)
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'guerrillamail.com',
  '10minutemail.com',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
  'getnada.com',
  'maildrop.cc',
  'sharklasers.com',
]);

/**
 * Normalizes an email address
 * @param {string} email - Raw email input
 * @returns {string} - Normalized email (lowercase, trimmed)
 */
export function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/**
 * Validates email format using RFC 5322 compliant regex
 * @param {string} email - Email to validate
 * @returns {boolean} - True if format is valid
 */
export function isValidEmailFormat(email) {
  if (!email || typeof email !== 'string') return false;
  const normalized = normalizeEmail(email);
  if (normalized.length > 254) return false; // RFC 5321 limit
  return EMAIL_REGEX.test(normalized);
}

/**
 * Validates email domain structure
 * @param {string} email - Email to validate
 * @returns {boolean} - True if domain structure is valid
 */
export function isValidEmailDomain(email) {
  const normalized = normalizeEmail(email);
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1) return false;

  const domain = normalized.slice(atIndex + 1);

  // Check for invalid patterns
  if (domain.startsWith('.') || domain.endsWith('.')) return false;
  if (domain.includes('..')) return false; // Double dots
  if (domain.startsWith('-') || domain.endsWith('-')) return false;

  // Check each label
  const labels = domain.split('.');
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return false;
    if (label.startsWith('-') || label.endsWith('-')) return false;
    if (!/^[a-zA-Z0-9-]+$/.test(label)) return false;
  }

  // Must have at least 2 labels (domain.tld)
  if (labels.length < 2) return false;

  // TLD must be at least 2 characters
  const tld = labels[labels.length - 1];
  if (tld.length < 2) return false;

  return true;
}

/**
 * Checks if email domain is in invalid/reserved list
 * @param {string} email - Email to check
 * @returns {boolean} - True if domain is invalid/reserved
 */
export function isInvalidDomain(email) {
  const normalized = normalizeEmail(email);
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1) return true;
  const domain = normalized.slice(atIndex + 1);
  return INVALID_DOMAINS.has(domain);
}

/**
 * Checks if email domain is a known disposable/temporary email provider
 * @param {string} email - Email to check
 * @returns {boolean} - True if domain is disposable
 */
export function isDisposableDomain(email) {
  const normalized = normalizeEmail(email);
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = normalized.slice(atIndex + 1);
  return DISPOSABLE_DOMAINS.has(domain);
}

/**
 * Comprehensive email validation
 * @param {string} email - Email to validate
 * @param {Object} options - Validation options
 * @param {boolean} options.allowDisposable - Allow disposable emails (default: false)
 * @param {boolean} options.checkDomain - Check domain structure (default: true)
 * @returns {Object} - { valid: boolean, error?: string, normalized?: string }
 */
export function validateEmail(email, options = {}) {
  const { allowDisposable = false, checkDomain = true } = options;

  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email is required' };
  }

  const normalized = normalizeEmail(email);

  if (!normalized) {
    return { valid: false, error: 'Email is required' };
  }

  if (normalized.length > 254) {
    return { valid: false, error: 'Email address is too long' };
  }

  if (!isValidEmailFormat(normalized)) {
    return { valid: false, error: 'Invalid email format' };
  }

  if (checkDomain && !isValidEmailDomain(normalized)) {
    return { valid: false, error: 'Invalid email domain' };
  }

  if (isInvalidDomain(normalized)) {
    return { valid: false, error: 'Email domain is not allowed' };
  }

  if (!allowDisposable && isDisposableDomain(normalized)) {
    return { valid: false, error: 'Disposable email addresses are not allowed' };
  }

  return { valid: true, normalized };
}

export default {
  normalizeEmail,
  isValidEmailFormat,
  isValidEmailDomain,
  isInvalidDomain,
  isDisposableDomain,
  validateEmail,
};