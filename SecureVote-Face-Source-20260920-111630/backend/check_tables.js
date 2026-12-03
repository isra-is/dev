  const Database = require('better-sqlite3');
  const db = new Database('./voting.db');
  const sql = "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name";
  const tables = db.prepare(sql).all();
  console.log('Tables in voting.db:');
  tables.forEach(function (t) { console.log('  -', t.name); });
  db.close();