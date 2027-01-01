const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const cli = path.resolve(__dirname, '../../scripts/encrypted-backup.js');
const state = { mode:'Not configured', verified:null };
const status = () => ({ ...state });
async function run(command,file) {
  await execute(process.execPath, [cli,command,file], {
    windowsHide:true, timeout:3600000, maxBuffer:65536,
  });
}

// Use a private, durable directory off the application tree. One archive per UTC day.
// Exclusivity of the encrypted writer also protects concurrent server starts.
async function daily(dir, invoke = run, now = new Date()) {
  const root = await fs.realpath(dir);
  const project = await fs.realpath(path.resolve(__dirname,'../../..'));
  const relative = path.relative(project,root);
  if (!(relative.startsWith('..'+path.sep) || path.isAbsolute(relative))) throw Error('Unsafe directory');
  const st = await fs.stat(root);
  if (!st.isDirectory() || (process.platform !== 'win32' && (st.mode & 0o077))) throw Error('Private directory required');
  const file = path.join(root, 'school-'+now.toISOString().slice(0,10)+'.sch');
  const exists = await fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (exists && !exists.isFile()) throw Error('Invalid backup path');
  if (!exists) await invoke('backup',file);
  await invoke('verify',file);
  return now.toISOString();
}
let timer;
function start() {
  const dir = process.env.SCHOOL_BACKUP_DIR;
  if (timer || !dir || !path.isAbsolute(dir) || !process.env.MONGODUMP_CONFIG ||
      !(process.env.BACKUP_PASSPHRASE?.length >= 16)) return;
  const tick = async () => {
    state.mode = 'Checking';
    try {
      state.verified = await daily(dir);
      state.mode = 'Verified';
    } catch {
      state.mode = 'Check failed';
      console.error('[Backup] Check prerequisites and archive integrity.');
    }
    const wait = state.mode === 'Verified' ? 86400000 - Date.now()%86400000 + 5000 : 3600000;
    timer = setTimeout(tick,wait);
    timer.unref();
  };
  timer = setTimeout(tick,1000);
  timer.unref();
}
module.exports = { daily, start, status };
