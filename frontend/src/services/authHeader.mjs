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
