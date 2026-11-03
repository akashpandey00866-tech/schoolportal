const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  ownerEmail: (process.env.OWNER_EMAIL || 'akashpandey00866@gmail.com').toLowerCase().trim(),
  jwtSecret: process.env.JWT_SECRET || 'schoolportal-dev-secret-super-safe-key-2026',
  
  // Firebase configuration
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: process.env.FIREBASE_PRIVATE_KEY 
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      : '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    databaseUrl: process.env.FIREBASE_DATABASE_URL || '',
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST || '',
  },
  corsOrigin: process.env.CORS_ORIGIN || '*'
};

module.exports = config;
