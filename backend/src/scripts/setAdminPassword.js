const readline = require('readline');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { db, COLLECTIONS } = require('../config/firebase');
const { connectMongoDB, disconnectMongoDB, isMongoConnected } = require('../config/database');
const { getDbFilePath } = require('../config/localDb');
const { User } = require('../models/User');

function validatePasswordStrength(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { valid: false, message: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { valid: false, message: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, message: 'Password must include at least one number.' };
  }
  return { valid: true };
}

/**
 * Create a single hidden-input prompter shared by all questions.
 *
 * A single readline interface is important: closing and recreating one per
 * question can pause stdin, so the second prompt never receives input when the
 * command is not attached to an interactive TTY. That previously made the CLI
 * exit with code 0 without writing anything, which looked like success.
 */
function createHiddenPrompter() {
  const input = process.stdin;
  const output = process.stdout;
  const rl = readline.createInterface({
    input,
    output,
    terminal: Boolean(input.isTTY),
  });

  let muted = false;
  let closed = false;
  const buffered = [];
  let pending = null;

  rl._writeToOutput = (str) => {
    if (!muted) output.write(str);
  };

  rl.on('line', (line) => {
    const value = String(line || '').replace(/[\r\n]+$/g, '');
    if (pending) {
      const current = pending;
      pending = null;
      muted = false;
      current.resolve(value);
    } else {
      buffered.push(value);
    }
  });

  rl.on('close', () => {
    closed = true;
    if (pending) {
      const current = pending;
      pending = null;
      muted = false;
      current.reject(
        new Error(
          'Input stream closed before a password was entered. Run this command in an interactive terminal.'
        )
      );
    }
  });

  const ask = (questionText) =>
    new Promise((resolve, reject) => {
      if (buffered.length > 0) {
        output.write(questionText);
        resolve(buffered.shift());
        return;
      }
      if (closed) {
        reject(
          new Error(
            'Input stream closed before a password was entered. Run this command in an interactive terminal.'
          )
        );
        return;
      }
      muted = true;
      output.write(questionText);
      pending = { resolve, reject };
    });

  return {
    ask,
    close: () => {
      if (!closed) rl.close();
    },
  };
}

function safeBcryptRounds(passwordHash) {
  if (!passwordHash) return null;
  try {
    return bcrypt.getRounds(passwordHash);
  } catch {
    return null;
  }
}

function findLocalUser(usersDocs, cleanEmail) {
  return usersDocs.find(
    (doc) => String(doc.data()?.email || '').toLowerCase().trim() === cleanEmail
  );
}

async function updateAdminPassword({ email = config.ownerEmail, newPassword }) {
  const cleanEmail = String(email || config.ownerEmail).toLowerCase().trim();
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    throw new Error(strength.message);
  }

  const salt = await bcrypt.genSalt(12);
  const passwordHash = await bcrypt.hash(newPassword, salt);
  const now = new Date().toISOString();

  if (config.mongodb.uri) {
    await connectMongoDB();
  }

  if (isMongoConnected()) {
    const mongoUser = await User.findOne({ email: cleanEmail }).select('+passwordHash');
    if (!mongoUser) {
      throw new Error(`Owner admin account (${cleanEmail}) not found in MongoDB.`);
    }
    mongoUser.passwordHash = passwordHash;
    await mongoUser.save();

    const reloaded = await User.findById(mongoUser._id).select('+passwordHash');
    const verified = Boolean(reloaded?.passwordHash && (await bcrypt.compare(newPassword, reloaded.passwordHash)));
    if (!verified) {
      throw new Error('Post-write password verification failed in MongoDB.');
    }
    return { store: 'mongodb', uid: mongoUser._id.toString(), email: cleanEmail, verified: true };
  }

  // LocalDb lookup (case-insensitive) without creating duplicate admin accounts
  const usersSnap = await db.collection(COLLECTIONS.USERS).get();
  const matched = findLocalUser(usersSnap.docs, cleanEmail);
  if (!matched) {
    throw new Error(`Owner admin account (${cleanEmail}) not found in localDb (${getDbFilePath()}).`);
  }

  await db.collection(COLLECTIONS.USERS).doc(matched.id).update({
    passwordHash,
    updatedAt: now,
  });

  // Read back from disk and verify bcrypt.compare() before reporting success
  const reloadedSnap = await db.collection(COLLECTIONS.USERS).doc(matched.id).get();
  const savedHash = reloadedSnap.exists ? reloadedSnap.data()?.passwordHash : null;
  const verified = Boolean(savedHash && (await bcrypt.compare(newPassword, savedHash)));
  if (!verified) {
    throw new Error('Post-write password verification failed in localDb.');
  }

  return { store: 'localDb', dbPath: getDbFilePath(), uid: matched.id, email: cleanEmail, verified: true };
}

/**
 * Report which store and account the CLI will use, without reading or printing
 * any password material. Useful when a login works in one terminal but not
 * another (different database file or MongoDB instance).
 */
async function getAdminPasswordStatus({ email = config.ownerEmail } = {}) {
  const cleanEmail = String(email || config.ownerEmail).toLowerCase().trim();

  if (config.mongodb.uri) {
    await connectMongoDB();
  }

  if (isMongoConnected()) {
    const mongoUser = await User.findOne({ email: cleanEmail }).select('+passwordHash');
    if (!mongoUser) {
      throw new Error(`Owner admin account (${cleanEmail}) not found in MongoDB.`);
    }
    return {
      store: 'mongodb',
      dbPath: null,
      email: cleanEmail,
      uid: mongoUser._id.toString(),
      isActive: mongoUser.isActive !== false,
      hasPasswordHash: Boolean(mongoUser.passwordHash),
      bcryptRounds: safeBcryptRounds(mongoUser.passwordHash),
      updatedAt: mongoUser.updatedAt || null,
    };
  }

  const usersSnap = await db.collection(COLLECTIONS.USERS).get();
  const matched = findLocalUser(usersSnap.docs, cleanEmail);
  if (!matched) {
    throw new Error(`Owner admin account (${cleanEmail}) not found in localDb (${getDbFilePath()}).`);
  }

  const data = matched.data() || {};

  return {
    store: 'localDb',
    dbPath: getDbFilePath(),
    email: cleanEmail,
    uid: matched.id,
    isActive: data.isActive !== false,
    hasPasswordHash: Boolean(data.passwordHash),
    bcryptRounds: safeBcryptRounds(data.passwordHash),
    updatedAt: data.updatedAt || null,
  };
}

/**
 * Verify the current password without changing it. Never prints the hash.
 */
async function verifyAdminPassword({ email = config.ownerEmail, password }) {
  const cleanEmail = String(email || config.ownerEmail).toLowerCase().trim();
  if (!password) {
    throw new Error('A password is required for verification.');
  }

  if (config.mongodb.uri) {
    await connectMongoDB();
  }

  if (isMongoConnected()) {
    const mongoUser = await User.findOne({ email: cleanEmail }).select('+passwordHash');
    if (!mongoUser) {
      throw new Error(`Owner admin account (${cleanEmail}) not found in MongoDB.`);
    }
    return {
      store: 'mongodb',
      email: cleanEmail,
      uid: mongoUser._id.toString(),
      matched: Boolean(mongoUser.passwordHash && (await bcrypt.compare(password, mongoUser.passwordHash))),
    };
  }

  const usersSnap = await db.collection(COLLECTIONS.USERS).get();
  const matched = findLocalUser(usersSnap.docs, cleanEmail);
  if (!matched) {
    throw new Error(`Owner admin account (${cleanEmail}) not found in localDb (${getDbFilePath()}).`);
  }

  const savedHash = matched.data()?.passwordHash;
  return {
    store: 'localDb',
    dbPath: getDbFilePath(),
    email: cleanEmail,
    uid: matched.id,
    matched: Boolean(savedHash && (await bcrypt.compare(password, savedHash))),
  };
}

function printHelp() {
  console.log(
    [
      'Usage:',
      '  npm run admin:set-password                 Prompt for a new password (hidden input).',
      '  npm run admin:verify-password              Prompt for the current password and verify it.',
      '  node src/scripts/setAdminPassword.js --check   Show the store/account without a password.',
      '',
      'Environment-variable mode (optional, for terminals that cannot keep an',
      'interactive prompt open). The value is never printed:',
      '  ADMIN_NEW_PASSWORD=... npm run admin:set-password',
      '  ADMIN_PASSWORD=... npm run admin:verify-password',
      '',
      'Password rules: at least 8 characters, one uppercase letter, one lowercase',
      'letter, and one number.',
    ].join('\n')
  );
}

async function main() {
  const args = process.argv.slice(2);
  const verifyOnly = args.includes('--verify');
  const checkOnly = args.includes('--check');

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  let prompts = null;

  try {
    if (checkOnly) {
      const status = await getAdminPasswordStatus({ email: config.ownerEmail });
      console.log(
        [
          `Owner admin: ${status.email}`,
          `Store: ${status.store}`,
          status.dbPath ? `Database file: ${status.dbPath}` : null,
          `Account uid: ${status.uid}`,
          `Active: ${status.isActive}`,
          `Password hash present: ${status.hasPasswordHash}`,
          `bcrypt rounds: ${status.bcryptRounds ?? 'n/a'}`,
          `Last updated: ${status.updatedAt || 'unknown'}`,
        ]
          .filter(Boolean)
          .join('\n')
      );
      process.exitCode = 0;
      return;
    }

    const envPassword = verifyOnly
      ? process.env.ADMIN_PASSWORD
      : process.env.ADMIN_NEW_PASSWORD;
    const usingEnvPassword = typeof envPassword === 'string' && envPassword.length > 0;

    if (!usingEnvPassword) {
      prompts = createHiddenPrompter();
    }

    console.log(`Configuring password for owner admin: ${config.ownerEmail}`);
    if (usingEnvPassword) {
      console.log(
        `Reading password from ${verifyOnly ? 'ADMIN_PASSWORD' : 'ADMIN_NEW_PASSWORD'} (value is not printed).`
      );
    }

    if (verifyOnly) {
      const password = usingEnvPassword
        ? envPassword
        : await prompts.ask('Enter current admin password to verify (hidden): ');
      const result = await verifyAdminPassword({ email: config.ownerEmail, password });
      if (result.matched) {
        console.log(`Password verification succeeded for ${result.email} (store: ${result.store}).`);
        process.exitCode = 0;
      } else {
        console.error(`Password verification FAILED for ${result.email} (store: ${result.store}).`);
        process.exitCode = 1;
      }
      return;
    }

    let newPassword;
    if (usingEnvPassword) {
      newPassword = envPassword;
    } else {
      newPassword = await prompts.ask('Enter new admin password (hidden): ');
      const confirmPassword = await prompts.ask('Confirm new admin password (hidden): ');
      if (newPassword !== confirmPassword) {
        console.error('Error: Passwords do not match. No changes were made.');
        process.exitCode = 1;
        return;
      }
    }

    const result = await updateAdminPassword({ email: config.ownerEmail, newPassword });
    console.log(
      `Admin password updated successfully for ${result.email} (uid: ${result.uid}, store: ${result.store}${
        result.dbPath ? `, db: ${result.dbPath}` : ''
      }).`
    );
    process.exitCode = 0;
  } catch (err) {
    console.error('Failed to update admin password:', err.message);
    process.exitCode = 1;
  } finally {
    if (prompts) prompts.close();
    if (isMongoConnected()) {
      await disconnectMongoDB().catch(() => {});
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  validatePasswordStrength,
  updateAdminPassword,
  verifyAdminPassword,
  getAdminPasswordStatus,
};
