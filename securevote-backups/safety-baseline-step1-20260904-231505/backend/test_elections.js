// test_elections.js - quick check for /api/elections
  const http = require('http');
  http.get('http://localhost:4000/api/elections', (res) => {
    let d = '';
    res.on('data', (c) => (d += c));
    res.on('end', () => console.log('ELECTIONS:', res.statusCode, d));
  });