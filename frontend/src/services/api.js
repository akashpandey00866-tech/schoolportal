import axios from 'axios';
import { getApiBaseUrl } from '../config';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach bearer token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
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
