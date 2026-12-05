const admin = require('firebase-admin');
const config = require('./src/config/env');

async function createFirebaseUser() {
  try {
    // Initialize Firebase Admin if not already initialized
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: config.firebase.projectId,
          clientEmail: config.firebase.clientEmail,
          privateKey: config.firebase.privateKey,
        }),
        projectId: config.firebase.projectId,
      });
    }

    const auth = admin.auth();

    // Check if user already exists
    try {
      const userRecord = await admin.auth().getUserByEmail('akashpandey00866@gmail.com');
      console.log('User already exists in Firebase Auth:', userRecord.uid);
      return;
    } catch (err) {
      if (err.code !== 'auth/user-not-found') {
        throw err;
      }
    }

    // Create the user
    const userRecord = await admin.auth().createUser({
      email: 'akashpandey00866@gmail.com',
      password: 'password123',
      displayName: 'Akash Pandey',
      emailVerified: true,
    });

    console.log('Successfully created Firebase Auth user:', userRecord.uid);
    console.log('Email: akashpandey00866@gmail.com');
    console.log('Password: password123');
  } catch (error) {
    console.error('Error creating Firebase user:', error);
  }
}

createFirebaseUser();