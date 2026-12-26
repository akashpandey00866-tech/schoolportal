const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const tempDir = fs.mkdtempSync(path.join(__dirname, '..', '.attendance-mongo-test-'));
  process.env.TMP = tempDir;
  process.env.TEMP = tempDir;
  process.env.TMPDIR = tempDir;
  let mongo;
  try {
    fs.mkdirSync(path.join(tempDir, 'database'));
    const razorpay = process.argv.includes('--razorpay');
    mongo = razorpay
      ? await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' }, instanceOpts: [{ ip: '127.0.0.1', dbPath: path.join(tempDir, 'database') }] })
      : await MongoMemoryServer.create({ instance: { ip: '127.0.0.1', dbPath: path.join(tempDir, 'database') } });
    const all = process.argv.includes('--all');
    const ci = process.argv.includes('--ci');
    const tests = razorpay ? ['tests/razorpay_mongo.test.js'] : process.argv.includes('--student-history') ? ['tests/student_history_mongo.test.js'] : all || ci
      ? require('../package.json').scripts[ci ? 'test:ci-mongo' : 'test'].replace(/^node --test(?:\s+--test-concurrency=1)?\s+/, '').split(/\s+/)
      : ['tests/attendance_classid.test.js', 'tests/sections_marks_rbac.test.js', 'tests/attendance_safety.test.js'];
    const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...tests], {
      cwd: require('node:path').resolve(__dirname, '..'),
      env: { ...process.env, NODE_ENV: 'test', MONGODB_URI: mongo.getUri(), LOCAL_DB_FILE: path.join(tempDir, 'local.json') },
      stdio: 'inherit',
    });
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', value => resolve(value ?? 1));
    });
    process.exitCode = code;
  } finally {
    if (mongo) await mongo.stop();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error('Isolated MongoDB tests could not start:', error.message); process.exitCode = 1; });
