const mongoose = require('mongoose');
const { performance } = require('node:perf_hooks');
const { sharePendingRead } = require('../middleware/responseCacheMiddleware');

// Fixed windows, no URLs, client identifiers, documents or query parameters.
const requests = [];
const queries = [];
const memory = [];
function push(list, value, bound = 500) {
  if (list.length >= bound) list.shift();
  list.push(value);
}
function measure(req, res, next) {
  const start = performance.now();
  res.once('finish', () => push(requests, { ms: performance.now()-start, status:res.statusCode }));
  next();
}
const started = Symbol('queryStart');
mongoose.plugin(schema => {
  for (const op of ['find','findOne','countDocuments','aggregate','updateOne','findOneAndUpdate']) {
    schema.pre(op, function() { this[started] = performance.now(); });
    schema.post(op, function() {
      if (this[started] !== undefined) push(queries, { ms:performance.now()-this[started], op });
    });
  }
});
let lastCpu = process.cpuUsage();
let lastTime = performance.now();
let cpu = 0;
const mb = bytes => Math.round(bytes/1048576*10)/10;
function sample() {
  const now = performance.now();
  const used = process.cpuUsage(lastCpu);
  cpu = Math.round((used.user + used.system) / Math.max(1,now-lastTime) / 10);
  lastCpu = process.cpuUsage();
  lastTime = now;
  push(memory, mb(process.memoryUsage().heapUsed), 60);
}
setInterval(sample, 10000).unref();
function p95(rows) {
  const times = rows.map(r=>r.ms).sort((a,b)=>a-b);
  return Math.round(times[Math.ceil(times.length*.95)-1] || 0);
}
let cached;
async function storage() {
  if (mongoose.connection.readyState !== 1) return null;
  if (cached && cached.db === mongoose.connection.db && cached.until > Date.now()) return cached.value;
  return sharePendingRead('db-size', async () => {
    const db = mongoose.connection.db;
    const stats = await db.command({ dbStats:1, scale:1, maxTimeMS:4000 });
    const value = { data:mb(stats.dataSize), indexes:mb(stats.indexSize),
      physical:mb(stats.storageSize), collections:stats.collections, documents:stats.objects };
    cached = { db, value, until:Date.now()+60000 };
    return value;
  });
}
async function health(req,res) {
  const mem = process.memoryUsage();
  const summary = {
    cpu, ram:mb(mem.rss), heap:mb(mem.heapUsed), memory:memory.slice(), uptime:Math.floor(process.uptime()),
    requests:requests.length, latency:p95(requests), errors:requests.filter(r=>r.status>=500).length,
    limited:requests.filter(r=>r.status===429).length,
    queries:queries.length, queryTime:p95(queries), slow:queries.filter(r=>r.ms>=250).length,
    slowest:queries.reduce((worst,q)=>q.ms > (worst?.ms || 0) ? { op:q.op, ms:Math.round(q.ms) } : worst,null),
    storage:await storage().catch(()=>null),
    backup:require('./scheduledBackup').status(),
  };
  return res.set('Cache-Control','no-store').json({success:true,data:summary});
}
module.exports = { measure, health };
