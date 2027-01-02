// Local MongoDB portals may use password JWTs without Firebase Admin credentials.
// Pin Google's token verifier to the school's installed project, never to token input.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const config = require('../config/env');

function projectForLocalClient(firebase, client) {
  if (!firebase.webApiKey || firebase.webApiKey !== client.VITE_FIREBASE_API_KEY) return '';
  const id = client.VITE_FIREBASE_PROJECT_ID;
  if (!id || (firebase.projectId && firebase.projectId !== id)) return '';
  return id;
}
let verifier;
function getVerifier() {
  if (config.nodeEnv !== 'development' || config.isProduction || process.env.FIREBASE_AUTH_EMULATOR_HOST) return null;
  if (verifier) return verifier;
  const file = path.resolve(__dirname,'../../../frontend/.env');
  const client = require('dotenv').parse(readFileSync(file));
  const projectId = projectForLocalClient(config.firebase,client);
  if (!projectId) return null;
  verifier = getAuth(initializeApp({ projectId },'school-local-google'));
  return verifier;
}

// The Admin SDK checks signature, issuer, audience and expiry. Account lookup
// additionally checks disabled accounts and the provider's revocation time.
async function verifyGoogle(token, auth, webKey, request) {
  const claims = await auth.verifyIdToken(token);
  if (!claims.uid || claims.firebase?.sign_in_provider !== 'google.com' || claims.firebase.tenant ||
      !claims.email || claims.email_verified !== true || !Number.isFinite(claims.auth_time)) throw Error('Invalid Google identity');
  const response = await request('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(webKey),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('Account verification failed');
  const account = (await response.json()).users?.[0];
  if (!account || account.disabled || !account.emailVerified || account.localId !== claims.uid ||
      account.email?.toLowerCase() !== claims.email.toLowerCase() ||
      !account.providerUserInfo?.some(row=>row.providerId==='google.com') ||
      Number(account.validSince || 0) > claims.auth_time) throw Error('Google account unavailable');
  return claims;
}
const verified = new Map();
async function verifyLocal(token, exchange) {
  const verifier = getVerifier();
  if (!verifier) throw Error('Google verification unavailable');
  const digest = createHash('sha256').update(token).digest('hex');
  const previous = verified.get(digest);
  if (!exchange && previous?.until > Date.now()) return previous.claims;
  const claims = await verifyGoogle(token, verifier, config.firebase.webApiKey, fetch);
  if (verified.size >= 512) verified.delete(verified.keys().next().value);
  verified.set(digest,{claims,until:Math.min(claims.exp*1000,Date.now()+60000)});
  return claims;
}
module.exports = { verifyLocal, projectForLocalClient, verifyGoogle };
