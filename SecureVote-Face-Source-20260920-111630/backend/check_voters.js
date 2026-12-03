const { db } = require('./db');
const rows = db.prepare('SELECT id, full_name, email, state, constituency, created_at FROM voters ORDER BY id DESC').all();
console.log('Total voters:', rows.length);
console.log('---');
for (const r of rows) {
  console.log(`#${r.id}  ${r.email}  (${r.full_name})  [${r.state} / ${r.constituency}]  joined ${r.created_at}`);
}
