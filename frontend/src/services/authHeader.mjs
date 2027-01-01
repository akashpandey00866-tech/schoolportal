// Explicit credentials belong to the current request (for example, a newly
// obtained Firebase identity); never replace them with a cached identity.
export function attachStoredToken(config, token) {
  const existing = config.headers?.get
    ? config.headers.get('Authorization')
    : Object.entries(config.headers || {}).find(([key]) => key.toLowerCase() === 'authorization')?.[1];
  if (token && existing == null) {
    config.headers ||= {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}

// The shared client only sends school credentials to its configured API.
export function assertApiOrigin(requestUrl, baseURL, pageUrl) {
  const allowed = new URL(baseURL || '/', pageUrl);
  const target = new URL(requestUrl || '', pageUrl);
  if (!['http:', 'https:'].includes(target.protocol) || target.origin !== allowed.origin ||
      target.username || target.password) {
    throw new Error('Unexpected API destination.');
  }
}
