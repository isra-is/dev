// test_me.js - quick end-to-end test for /api/me
  const http = require('http');

  function post(path, body) {
    return new Promise((resolve) => {
      const data = JSON.stringify(body);
      const req = http.request(
        { host: 'localhost', port: 4000, path, method: 'POST',
          headers: { 'Content-Type': 'application/json',
                     'Content-Length': Buffer.byteLength(data) } },
        (res) => {
          let d = '';
          res.on('data', (c) => (d += c));
          res.on('end', () => resolve({ status: res.statusCode, body: d }));
        }
      );
      req.write(data);
      req.end();
    });
  }

  function get(path, token) {
    return new Promise((resolve) => {
      const req = http.request(
        { host: 'localhost', port: 4000, path, method: 'GET',
          headers: { Authorization: 'Bearer ' + token } },
        (res) => {
          let d = '';
          res.on('data', (c) => (d += c));
          res.on('end', () => resolve({ status: res.statusCode, body: d }));
        }
      );
      req.end();
    });
  }

  (async () => {
    console.log('1) Logging in as testuser@example.com...');
    const login = await post('/api/login',
      { email: 'testuser@example.com', password: 'testpass123' });
    console.log('   LOGIN:', login.status, login.body);

    if (login.status !== 200) {
      console.log('Login failed - cannot continue.');
      return;
    }

    const token = JSON.parse(login.body).token;
    console.log('   Token:', token);

    console.log('2) Calling /api/me with that token...');
    const me = await get('/api/me', token);
    console.log('   ME:', me.status, me.body);

    console.log('3) Calling /api/me with NO token (should be 401)...');
    const noTok = await get('/api/me', '');
    console.log('   ME (no token):', noTok.status, noTok.body);

    console.log('4) Calling /api/me with a BAD token (should be 401)...');
    const badTok = await get('/api/me', 'garbage');
    console.log('   ME (bad token):', badTok.status, badTok.body);
  })();