const http = require('http');

function makeRequest() {
  return new Promise((resolve) => {
    const postData = JSON.stringify({ username: 'nonexistent_test_user' });
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/resend-otp',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, body: data });
      });
    });

    req.on('error', (err) => {
      resolve({ error: err.message });
    });

    req.write(postData);
    req.end();
  });
}

async function runTest() {
  console.log("Starting rate limiter validation...");
  for (let i = 1; i <= 6; i++) {
    const res = await makeRequest();
    console.log(`Request ${i}: Status Code = ${res.status}, Response = ${res.body}`);
  }
}

runTest();
