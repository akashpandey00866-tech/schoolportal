// Frontend Configuration Loader
// Loads configuration from app.json and merges with environment variables

import appConfig from './app.json';

// Environment variable overrides
const envOverrides = {
  appName: import.meta.env.VITE_APP_NAME,
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL,
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  },
  razorpay: {
    keyId: import.meta.env.VITE_RAZORPAY_KEY_ID,
  },
  features: {
    enableRazorpay: import.meta.env.VITE_ENABLE_RAZORPAY === 'true',
    enableEmailNotifications: import.meta.env.VITE_ENABLE_EMAIL_NOTIFICATIONS === 'true',
    enablePWA: import.meta.env.VITE_ENABLE_PWA === 'true',
  },
  theme: {
    primaryColor: import.meta.env.VITE_PRIMARY_COLOR,
    secondaryColor: import.meta.env.VITE_SECONDARY_COLOR,
  },
};

function mergeConfig(base, overrides) {
  const result = { ...base };
  for (const key of Object.keys(overrides)) {
    const value = overrides[key];
    if (value === undefined || value === '') continue;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      result[key] = mergeConfig(result[key] || {}, value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export const config = mergeConfig(appConfig, envOverrides);

// Helper functions
export function getApiBaseUrl() {
  // Explicit production URL via env var (highest priority)
  if (config.apiBaseUrl) return config.apiBaseUrl;
  // In production (HTTPS), use relative URL to avoid mixed content; in dev, use localhost
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return '/api';
  }
  return 'http://localhost:5000/api';
}

export function getFirebaseConfig() {
  return config.firebase;
}

export function isFeatureEnabled(feature) {
  return config.features?.[feature] === true;
}

export function getThemeConfig() {
  return config.theme;
}

export function getPortalConfig(portal) {
  return config.portals?.[portal];
}

export function getValidationRules() {
  return config.validation;
}

export function getCurrencyConfig() {
  return config.currency;
}

export function formatCurrency(amount) {
  const { code, symbol, locale } = getCurrencyConfig();
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(date, options = {}) {
  const { dateFormat = 'DD/MM/YYYY' } = config;
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  
  return dateFormat
    .replace('DD', day)
    .replace('MM', month)
    .replace('YYYY', year);
}

export function formatDateTime(date) {
  const { dateTimeFormat = 'DD/MM/YYYY HH:mm' } = config;
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  
  return dateTimeFormat
    .replace('DD', day)
    .replace('MM', month)
    .replace('YYYY', year)
    .replace('HH', hours)
    .replace('mm', minutes);
}

export default config;