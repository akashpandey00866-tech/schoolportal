import {inboxLogin} from './inbox.mjs';
import {report,messageFor,currentRequest} from './reliability.mjs';
import axios from 'axios';
import { getApiBaseUrl } from '../config';
import { attachStoredToken, assertApiOrigin } from './authHeader.mjs';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 30000,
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
  (response) => {
    if(response.status!==204 && response.config.method!=='head' &&
       (!response.config.responseType || response.config.responseType==='json') &&
       (response.data===null || typeof response.data!=='object')) {
      const error=new Error('Invalid server response.');
      error.reference=report('schema');
      throw error;
    }
    return response;
  },
  (error) => {
    if(axios.isCancel(error)) return Promise.reject(error);
    const status=error.response?.status;
    const current=currentRequest(error.config,localStorage.getItem('token'));
    if(!status || status>=500) {
      error.reference=report('request',status,error.response?.data?.reference);
      error.message=messageFor(status);
      if(status) {
        const code=error.response.data?.errorCode;
        error.response.data={success:false,message:status===503 && code==='LOGIN_LIMIT_REACHED'?'Website is under maintenance. Please try again later.':error.message,
          errorCode:typeof code==='string' && /^[A-Z_]{2,64}$/.test(code)?code:undefined};
      }
    }
    if (current && error.response?.data?.errorCode === 'ADMIN_FACTOR_REQUIRED') {
      window.dispatchEvent(new Event('admin-factor-required'));
    }
    if (current && status === 401) {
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
        // Expiry preserves scoped tab drafts. Explicit logout still clears them.
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('active_portal');
        window.location.replace(inboxLogin(window.location));
      }
    }
    return Promise.reject(error);
  }
);

export default api;
