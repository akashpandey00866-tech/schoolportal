const net = require('net');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const backendDir = path.resolve(__dirname, '..');
const filePath = path.join(backendDir, '.env');
const fileEnv = fs.existsSync(filePath) ? dotenv.parse(fs.readFileSync(filePath)) : {};
const port = Number(process.env.PORT || fileEnv.PORT || 5000);
const childEnv = { ...process.env };

// A stale inherited test credential must not override an explicitly configured
// live .env. This affects the child process only, never system settings.
if (fileEnv.RAZORPAY_MODE === 'live' && fileEnv.RAZORPAY_KEY_ID?.startsWith('rzp_live_') && fileEnv.RAZORPAY_KEY_SECRET && childEnv.RAZORPAY_KEY_ID?.startsWith('rzp_test_')) {
  delete childEnv.RAZORPAY_MODE;
  delete childEnv.RAZORPAY_KEY_ID;
  delete childEnv.RAZORPAY_KEY_SECRET;
  console.log('[Dev] Ignoring inherited test credentials for this process; .env remains unchanged.');
}

const socket = net.createConnection({ host: '127.0.0.1', port });
socket.once('connect', () => {
  socket.destroy();
  console.log(`[Dev] Port ${port} is already in use. The existing server is still running; stop it before starting another backend.`);
});
socket.once('error', (error) => {
  if (error.code !== 'ECONNREFUSED') {
    console.error(`[Dev] Could not check port ${port}: ${error.code || 'unknown error'}`);
    process.exitCode = 1;
    return;
  }
  const nodemon = require.resolve('nodemon/bin/nodemon.js');
  const child = spawn(process.execPath, [nodemon, 'src/server.js'], { cwd: backendDir, env: childEnv, stdio: 'inherit' });
  child.on('error', error => { console.error('[Dev] Could not start nodemon:', error.message); process.exitCode = 1; });
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
});
