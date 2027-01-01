import { clearDayDraft } from '../attendance/utils/dayDraft.mjs';
import axios from 'axios';
import { getApiBaseUrl } from '../config';
import { attachStoredToken, assertApiOrigin } from './authHeader.mjs';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach bearer token
api.interceptors.request.use((config) => {
  assertApiOrigin(api.getUri(config), api.defaults.baseURL, window.location.href);
  return attachStoredToken(config, localStorage.getItem('token'));
}, (error) => Promise.reject(error));

// Response interceptor: handle 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // If unauthorized and on protected route, clear session
      const currentPath = window.location.pathname;
      // The public landing page must remain public even when a stale token is
      // cleared during the background session check.
      const isAuthPage =
        currentPath === '/' ||
        currentPath.includes('/login') ||
        currentPath.includes('/reset-password') ||
        currentPath.includes('/setup-owner');
      if (!isAuthPage) {
        clearDayDraft();
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('active_portal');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
