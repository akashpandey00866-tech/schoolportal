const admin = require('firebase-admin');
const config = require('./src/config/env');

async function resetFirebasePassword() {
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

    // Get the user by email
    const userRecord = await admin.auth().getUserByEmail('akashpandey00866@gmail.com');
    console.log('Found user:', userRecord.uid);
    console.log('Email:', userRecord.email);
    console.log('Disabled:', userRecord.disabled);
    console.log('Email verified:', userRecord.emailVerified);
    console.log('Password hash:', userRecord.passwordHash ? 'SET' : 'NOT SET');
    console.log('Password salt:', userRecord.passwordSalt ? 'SET' : 'NOT SET');

    // Update the password
    const userRecord2 = await admin.auth().updateUser(userRecord.uid, {
      password: 'password123',
    });
    console.log('\nPassword reset successfully!');
    console.log('New password: password123');
  } catch (error) {
    console.error('Error:', error);
  }
}

resetFirebasePassword();