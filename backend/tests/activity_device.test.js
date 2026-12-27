const { test } = require('node:test');
const assert = require('node:assert/strict');
const { activityDevice } = require('../src/utils/activityDevice');

test('device labels use browser signals and avoid guessing on ambiguous touch devices', () => {
  assert.equal(activityDevice('Mozilla/5.0 (iPhone; CPU iPhone OS) Mobile'), 'mobile');
  assert.equal(activityDevice('Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit Mobile'), 'mobile');
  assert.equal(activityDevice('Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit'), 'tablet');
  assert.equal(activityDevice('Mozilla/5.0 (iPad; CPU OS) Mobile'), 'tablet');
  assert.equal(activityDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  assert.equal(activityDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', undefined, 'touch'), 'unknown');
  assert.equal(activityDevice('Mozilla/5.0 (Linux x86_64)', '?1'), 'mobile');
  assert.equal(activityDevice('Mozilla/5.0 (Linux x86_64)', undefined, 'mobile'), 'mobile');
  assert.equal(activityDevice('Mozilla/5.0 (Mystery Browser)'), 'unknown');
  assert.equal(activityDevice('curl/8.0', '?1', 'mobile'), 'unknown');
});
