const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { encryptStream, verifyArchive } = require('../scripts/encrypted-backup');

test('encrypted archive verifies, rejects tampering and never overwrites', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'school-backup-test-'));
  const file = path.join(dir, 'backup.enc');
  const password = 'a long test passphrase';
  try {
    await encryptStream(Readable.from(['private school data']), file, password);
    await verifyArchive(file, password);
    const restored = path.join(dir, 'restored.archive');
    await verifyArchive(file, password, restored);
    assert.equal(await fs.readFile(restored, 'utf8'), 'private school data');
    await assert.rejects(verifyArchive(file, password, restored), { code: 'EEXIST' });
    await assert.rejects(verifyArchive(file, 'wrong test passphrase'));
    await assert.rejects(encryptStream(Readable.from(['other']), file, password), { code: 'EEXIST' });
    const content = await fs.readFile(file);
    assert.equal(content.includes(Buffer.from('private school data')), false);
    content[36] ^= 1;
    await fs.writeFile(file, content);
    await assert.rejects(verifyArchive(file, password));
    const failedOutput = path.join(dir, 'invalid.archive');
    await assert.rejects(verifyArchive(file, password, failedOutput));
    await assert.rejects(fs.stat(failedOutput), { code: 'ENOENT' });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('failed dump leaves no archive', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'school-backup-test-'));
  const file = path.join(dir, 'failed.enc');
  try {
    const failed = Promise.reject(new Error('dump failed'));
    failed.catch(() => {});
    await assert.rejects(encryptStream(Readable.from(['incomplete']), file, 'a long test passphrase', failed));
    await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
