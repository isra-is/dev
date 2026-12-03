'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const expectedSources = {"ballot_integrity.js":"db347c7039ec0c36307791dc3ce9826524f6341180f485173d0bc5410b6d2cbc","blockchain_service.js":"a49f5f7672430a5f1562572588634e025e6a26f5dd0c0205a1562daee5f38adc"};
const columns = ['id','election_id','candidate_id','ballot_nonce','previous_hash','ballot_hash','transaction_id','created_at'];
const ballotQuery = 'SELECT '+columns.join(', ')+' FROM ballots ORDER BY id';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const canonical = text => text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd();

function makeCopy(Database, rows) {
  // A ballot-only projection in RAM: no voter, contact, password or face tables.
  const copy = new Database(':memory:');
  copy.exec(`CREATE TABLE ballots (
    id INTEGER PRIMARY KEY, election_id INTEGER NOT NULL, candidate_id INTEGER NOT NULL,
    ballot_nonce TEXT NOT NULL, previous_hash TEXT, ballot_hash TEXT NOT NULL,
    transaction_id TEXT NOT NULL, created_at TEXT NOT NULL
  )`);
  const insert = copy.prepare('INSERT INTO ballots VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  copy.transaction(() => {
    for(const row of rows) insert.run(...columns.map(name=>row[name]));
  })();
  return copy;
}

function rehashAll(copy, calculateBallotHash) {
  let previous = null;
  const update = copy.prepare('UPDATE ballots SET previous_hash = ?, ballot_hash = ? WHERE id = ?');
  copy.transaction(() => {
    for(const row of copy.prepare(ballotQuery).all()) {
      row.previous_hash = previous;
      previous = calculateBallotHash(row);
      update.run(row.previous_hash, previous, row.id);
    }
  })();
}

async function runScenarios({Database, rows, electionId, integrity, createService, verifyOnChain}) {
  const results = [];
  let baseline;
  const target = rows.filter(row=>row.election_id===electionId).at(-1);
  if(!target) throw new Error('Selected election has no ballots. No tamper tests were run.');
  const scenarios = [
    {name:'Original snapshot', mutate(){}},
    {name:'Edit ballot data; retain stored hashes', mutate(copy) {
      copy.prepare('UPDATE ballots SET ballot_nonce = ? WHERE id = ?').run(crypto.randomUUID(),target.id);
    }},
    {name:'Edit ballot data and rebuild the hash chain', mutate(copy) {
      copy.prepare('UPDATE ballots SET ballot_nonce = ? WHERE id = ?').run(crypto.randomUUID(),target.id);
      rehashAll(copy,integrity.calculateBallotHash);
    }},
    {name:'Delete a ballot and rebuild the remaining chain', mutate(copy) {
      copy.prepare('DELETE FROM ballots WHERE id = ?').run(target.id);
      rehashAll(copy,integrity.calculateBallotHash);
    }},
  ];
  for(let index=0;index<scenarios.length;index++) {
    const scenario=scenarios[index];
    const copy=makeCopy(Database,rows);
    try {
      scenario.mutate(copy);
      const chain=integrity.verifyBallotChain(copy);
      const proof=createService({db:copy}).buildMerkleProof(electionId);
      const rootOnChain=proof.merkleRoot ? await verifyOnChain(electionId,proof.merkleRoot) : false;
      if(index===0) {
        if(!chain.valid) throw new Error('Original ballot chain fails integrity verification. Stop and investigate; do not re-anchor.');
        if(!rootOnChain) throw new Error('Original snapshot is not verified on the running chain. Keep this chain running and verify the anchor first.');
        baseline=proof;
      }
      const matchesBaseline=proof.merkleRoot===baseline.merkleRoot && proof.ballotCount===baseline.ballotCount;
      // Compare to this fixed, already anchored snapshot, not just any old root.
      const accepted=chain.valid && rootOnChain && matchesBaseline;
      assert.equal(accepted,index===0,'Unexpected acceptance result for '+scenario.name);
      if(index===1) {
        assert.equal(chain.valid,false);
        assert.equal(chain.reason,'BALLOT_HASH_MISMATCH');
        assert.equal(matchesBaseline,true);
        assert.equal(rootOnChain,true);
      }
      if(index>=2) {
        assert.equal(chain.valid,true);
        assert.equal(matchesBaseline,false);
      }
      results.push({scenario:scenario.name,ballotCount:proof.ballotCount,chainValid:chain.valid,
        chainFailure:chain.reason,merkleRoot:proof.merkleRoot,rootExistsOnChain:rootOnChain,
        matchesFixedBaseline:matchesBaseline,accepted,expectedOutcomeConfirmed:true});
      console.log('PASS: '+scenario.name);
      console.log('  Hash chain valid: '+chain.valid+' | Root exists on-chain: '+rootOnChain+
        ' | Matches original snapshot: '+matchesBaseline+' | '+(accepted?'ACCEPTED':'TAMPERING DETECTED'));
    } finally {copy.close();}
  }
  return {baseline,results};
}

function renderReport(report) {
  const escape=value=>String(value??'none').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>SecureVote isolated tamper demonstration</title><style>
  body{font:16px/1.55 system-ui,sans-serif;background:#f4f7fb;color:#132b46;margin:0;padding:32px}
  main{max-width:1120px;margin:auto}section{background:white;border:1px solid #d2ddec;border-radius:12px;padding:22px;margin:20px 0}
  h1{font-size:28px}h2{font-size:21px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:13px;text-align:left;border-bottom:1px solid #d2ddec}
  .table{overflow-x:auto}.good{color:#086f3e;font-weight:bold}.note{background:#fff6df}code{overflow-wrap:anywhere}p{max-width:95ch}
  @media print{body{background:white;padding:0}section{break-inside:avoid}}
  </style><main><h1>SecureVote: isolated tamper demonstration</h1>
  <p>Election ${escape(report.electionId)} · ${escape(report.checkedAt)} · Local development chain ${escape(report.connection.chainId)}</p>
  <section><h2 class="good">All four expected outcomes confirmed</h2><p>Only temporary, ballot-only databases in memory were modified.
  The live database was opened read-only. No blockchain transaction was submitted by this test.</p>
  <p>Live database and WAL content unchanged: <strong>${escape(report.liveContentUnchanged)}</strong>.</p></section>
  <section><div class="table"><table><thead><tr><th>Scenario</th><th>Chain valid</th><th>Root on-chain</th><th>Matches fixed snapshot</th><th>Combined result</th></tr></thead><tbody>
  ${report.results.map(r=>`<tr><td>${escape(r.scenario)}</td><td>${r.chainValid?'Yes':'No'}</td><td>${r.rootExistsOnChain?'Yes':'No'}</td><td>${r.matchesFixedBaseline?'Yes':'No'}</td><td class="good">${r.accepted?'Original accepted':'Tampering detected'}</td></tr>`).join('')}
  </tbody></table></div></section>
  <section class="note"><h2>Why both checks are necessary</h2><p>Changing ballot data without updating its stored hash leaves the stored Merkle root unchanged.
  The hash-chain check detects this. Rebuilding all the local hashes can make the local chain consistent again, but the root no longer matches the previously anchored baseline.</p>
  <p>An older, smaller snapshot may legitimately exist on-chain. This test therefore compares against the fixed original snapshot and its count, rather than accepting any historical root.</p>
  <p>The combined check shown here is in the demonstration. This script does not update the application's existing verification endpoint.</p></section>
  <section><h2>Evidence</h2><p>Original ballot count: <strong>${escape(report.baseline.ballotCount)}</strong></p>
  <p>Original Merkle root: <code>${escape(report.baseline.merkleRoot)}</code></p><p>Contract: <code>${escape(report.connection.contractAddress)}</code></p>
  <p>Deployment ID: <code>${escape(report.connection.deploymentId)}</code></p></section>
  <section><h2>Demonstration limits</h2><p>This is a local Hardhat test, not proof that an entire election is secure. It checks changes relative to an already anchored snapshot.
  It does not establish original vote legitimacy, prevent every attack, recover deleted data, or provide independent protection if one attacker controls the whole laptop.</p>
  <p>The copied schema deliberately permits modifications to simulate direct database tampering. No production triggers or protections were removed.</p>
  <p>Voter identities, contact details, credentials, face templates and candidate choices are not included in this report.</p></section></main></html>`;
}

async function main() {
  const [backendArg,blockchainArg,reportArg,electionArg='1']=process.argv.slice(2);
  const backend=path.resolve(backendArg), blockchain=path.resolve(blockchainArg), output=path.resolve(reportArg);
  const electionId=Number(electionArg);
  if(!Number.isSafeInteger(electionId)||electionId<1)throw new Error('Election ID must be a positive integer.');
  const requireBackend=createRequire(path.join(backend,'package.json'));
  for(const [name,expected] of Object.entries(expectedSources)) {
    if(digest(canonical(fs.readFileSync(path.join(backend,name),'utf8')))!==expected)
      throw new Error(name+' differs from the supplied reviewed source. No test mutations performed. Send its current version.');
  }
  process.env.SECUREVOTE_BLOCKCHAIN_PATH=blockchain;
  process.env.BLOCKCHAIN_RPC_URL='http://127.0.0.1:8545';
  process.env.BLOCKCHAIN_CHAIN_ID='31337';
  const Database=requireBackend('better-sqlite3');
  const integrity=requireBackend('./ballot_integrity.js');
  const {createBlockchainService}=requireBackend('./blockchain_service.js');
  const databasePath=path.join(backend,'voting.db');
  const protectedFiles=[databasePath,databasePath+'-wal',...Object.keys(expectedSources).map(n=>path.join(backend,n)),
    path.join(blockchain,'deployments','localhost.json')];
  const snapshot=()=>Object.fromEntries(protectedFiles.map(file=>{
    if(!fs.existsSync(file))return [file,null];
    const bytes=fs.readFileSync(file);
    return [file,file.endsWith('-wal')&&bytes.length===0 ? null : digest(bytes)];
  }));
  const before=snapshot();
  let live;
  let outcome;
  let connection;
  try {
    live=new Database(databasePath,{readonly:true,fileMustExist:true});
    live.pragma('query_only = ON');
    const rows=live.transaction(()=>live.prepare(ballotQuery).all())();
    live.close();live=null;
    const rpcService=createBlockchainService({db:null});
    connection=await rpcService.getConnectionStatus();
    outcome=await runScenarios({Database,rows,electionId,integrity,createService:createBlockchainService,
      verifyOnChain:(id,root)=>rpcService.verifyProof(id,root)});
    const finalConnection=await rpcService.getConnectionStatus();
    assert.equal(finalConnection.deploymentId,connection.deploymentId,'Deployment changed during the test.');
    assert.equal(await rpcService.verifyProof(electionId,outcome.baseline.merkleRoot),true,'Original on-chain anchor disappeared during the test.');
  } finally {
    if(live)live.close();
    assert.deepEqual(snapshot(),before,'Live database/WAL or reviewed source changed during the test. Do not report a passing run.');
  }
  const report={checkedAt:new Date().toISOString(),electionId,connection,...outcome,
    liveOpenedReadOnly:true,liveContentUnchanged:true,testDatabases:'ballot-only SQLite databases in memory',
    blockchainTransactionsSubmitted:0,scope:'Demonstration only; application verification endpoint unchanged'};
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});
  fs.writeFileSync(path.join(output,'SecureVote-Tamper-Demo.html'),renderReport(report),{flag:'wx'});
  console.log('\nSECUREVOTE ISOLATED BLOCKCHAIN TAMPER DEMO PASSED.');
  console.log('Original anchored snapshot accepted: True');
  console.log('Edited, rehashed and deleted ballot scenarios detected: True');
  console.log('Live database/WAL content unchanged: True');
  console.log('Blockchain transactions submitted by this test: 0');
  console.log('Screenshot-ready report: '+path.join(output,'SecureVote-Tamper-Demo.html'));
}
module.exports={makeCopy,rehashAll,runScenarios,renderReport};
if(require.main===module) main().catch(error=>{console.error('TEST STOPPED: '+error.message);process.exitCode=1;});
