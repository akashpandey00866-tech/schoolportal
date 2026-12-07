const http = require('http');

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const options = {
      hostname: 'localhost',
      port: 5000,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on('error', reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

async function test() {
  try {
    console.log('Testing /api/auth/forgot-password/send-otp...');
    const res1 = await post('/api/auth/forgot-password/send-otp', { email: 'test@example.com' });
    console.log('send-otp:', res1.status, res1.data);

    console.log('\nTesting /api/auth/forgot-password/send-link...');
    const res2 = await post('/api/auth/forgot-password/send-link', { email: 'test@example.com' });
    console.log('send-link:', res2.status, res2.data);

    console.log('\nTesting /api/health...');
    const health = await new Promise((resolve) => {
      http.get('http://localhost:5000/api/health', (res) => {
        let data = '';
        res.on('data', d => data += d);
        res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(data) }));
      });
    });
    console.log('health:', health);
  } catch (e) {
    console.error('Error:', e.message);
  }
}

test();