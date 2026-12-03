
  // seed_election.js - inserts a sample election and 3 candidates
  // Safe to run multiple times - deletes any existing demo data first.

  const { db } = require('./db');

  console.log('Clearing any existing demo data...');
  db.exec('DELETE FROM candidates; DELETE FROM elections;');

  console.log('Inserting one election...');
  const election = db.prepare('INSERT INTO elections (title, constituency, status) VALUES (?, ?, ?)').run('General Election 2026', 'Mumbai North', 'ACTIVE');
  const electionId = election.lastInsertRowid;
  console.log('   Election id:', electionId);

  console.log('Inserting 3 candidates...');
  const candidates = [
    { name: 'Aarav Sharma',   party: 'Progressive Party' },
    { name: 'Priya Iyer',     party: 'Reform Alliance' },
    { name: 'Rohan Deshmukh', party: 'Independent' },
  ];
  const ins = db.prepare(
    'INSERT INTO candidates (election_id, name, party) VALUES (?, ?, ?)'
  );
  for (const c of candidates) {
    const r = ins.run(electionId, c.name, c.party);
    console.log('   candidate id:', r.lastInsertRowid, '-', c.name, '(' +
  c.party + ')');
  }

  console.log('\nDone. You can now call GET /api/elections to see the election.');