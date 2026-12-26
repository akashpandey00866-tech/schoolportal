#!/usr/bin/env node
'use strict';

// Encrypted MongoDB archives. The mongodump config is supplied separately so
// database credentials never need to be passed in process arguments here.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');

const MAGIC = Buffer.from('SCHBACK1');
const HEADER_SIZE = 8 + 16 + 12;
const TAG_SIZE = 16;

function keyFor(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length < 16) {
    throw new Error('BACKUP_PASSPHRASE must contain at least 16 characters.');
  }
  return crypto.scryptSync(passphrase, salt, 32);
}

async function encryptStream(input, outputPath, passphrase, sourceFinished = Promise.resolve()) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = keyFor(passphrase, salt);
  const handle = await fs.promises.open(outputPath, 'wx', 0o600);
  let complete = false;
  try {
    await handle.writeFile(Buffer.concat([MAGIC, salt, iv]));
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    await pipeline(input, cipher, fs.createWriteStream(null, { fd: handle.fd, start: HEADER_SIZE, autoClose: false }));
    await sourceFinished;
    const tag = cipher.getAuthTag();
    const { size } = await handle.stat();
    await handle.write(tag, 0, tag.length, size);
    complete = true;
  } finally {
    key.fill(0);
    await handle.close();
    if (!complete) await fs.promises.unlink(outputPath).catch(() => {});
  }
}

async function verifyArchive(filePath, passphrase, outputPath) {
  // Authenticate before creating a plaintext file. The second pass authenticates
  // again while decrypting in case the archive changes between passes.
  if (outputPath) await verifyArchive(filePath, passphrase);
  const handle = await fs.promises.open(filePath, 'r');
  let key;
  let output;
  let complete = false;
  try {
    const { size } = await handle.stat();
    if (size <= HEADER_SIZE + TAG_SIZE) throw new Error('Invalid backup file.');
    const header = Buffer.alloc(HEADER_SIZE);
    const tag = Buffer.alloc(TAG_SIZE);
    await handle.read(header, 0, HEADER_SIZE, 0);
    await handle.read(tag, 0, TAG_SIZE, size - TAG_SIZE);
    if (!header.subarray(0, 8).equals(MAGIC)) throw new Error('Invalid backup format.');
    key = keyFor(passphrase, header.subarray(8, 24));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(24, 36));
    decipher.setAuthTag(tag);
    const input = fs.createReadStream(null, { fd: handle.fd, start: HEADER_SIZE, end: size - TAG_SIZE - 1, autoClose: false });
    if (outputPath) output = await fs.promises.open(outputPath, 'wx', 0o600);
    const sink = output
      ? fs.createWriteStream(null, { fd: output.fd, autoClose: false })
      : new Writable({ write(_chunk, _encoding, cb) { cb(); } });
    await pipeline(input, decipher, sink);
    complete = true;
  } finally {
    if (key) key.fill(0);
    if (output) {
      try {
        await output.close();
      } finally {
        if (!complete) await fs.promises.unlink(outputPath).catch(() => {});
      }
    }
    await handle.close();
  }
}

async function main() {
  const [command, file, output] = process.argv.slice(2);
  if (!['backup', 'verify', 'decrypt'].includes(command) || !file || (command === 'decrypt' && !output)) {
    throw new Error('Usage: node scripts/encrypted-backup.js backup|verify <archive-path> OR decrypt <archive-path> <output-path>');
  }
  const passphrase = process.env.BACKUP_PASSPHRASE;
  // Validate before launching mongodump.
  keyFor(passphrase, Buffer.alloc(16)).fill(0);
  if (command === 'verify') {
    await verifyArchive(file, passphrase);
    console.log('Backup authentication verified. A restore test is still required.');
    return;
  }
  if (command === 'decrypt') {
    await verifyArchive(file, passphrase, output);
    console.log('Archive decrypted. Protect the plaintext file and restore only to the intended database.');
    return;
  }
  const config = process.env.MONGODUMP_CONFIG;
  if (!config) throw new Error('Set MONGODUMP_CONFIG to a protected mongodump config file.');
  const child = spawn('mongodump', ['--config', config, '--archive', '--gzip'], {
    stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
  });
  const childResult = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('mongodump failed; check its installation and configuration.')));
  });
  childResult.catch(() => {});
  try {
    await encryptStream(child.stdout, file, passphrase, childResult);
    console.log('Encrypted backup created. Verify it and store a copy separately.');
  } catch (error) {
    child.kill();
    throw error;
  }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { encryptStream, verifyArchive };
