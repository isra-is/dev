const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm'), { createRequire } = require('module');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname,'..'), code = root + '/release/backend';
const deps = createRequire(path.join(process.env.SECUREVOTE_TEST_BACKEND || '/workspace/scratch/c25f3b531ab5/step2c-validation-src','package.json'));
// The tested source uses the same ethers/Express versions as the project.
const Module = require('module');
const load = Module._load;
const libraries=Object.fromEntries(['ethers','ethers/hash','ethers/address','express','express-rate-limit'].map(name=>[name,deps(name)]));
Module._load = function(name, parent, main) { if (libraries[name]) return libraries[name]; return load.call(this, name, parent, main); };
const merkle = require(code + '/receipt_merkle');
const { createBlockchainService } = require(code + '/blockchain_service');
const { createReceiptBlockchainRouter } = require(code + '/receipt_blockchain_routes');
const integrity = require(path.resolve(process.env.SECUREVOTE_TEST_BACKEND || 'review-oct04-source/backend','ballot_integrity.js'));
const { ethers } = deps('ethers');
const hash = index => require('crypto').createHash('sha256').update('test-ballot-' + index).digest('hex');
const receiptId = index => '00000000-0000-4000-8000-' + String(index).padStart(12, '0');

test('new proofs reproduce the existing Merkle roots for singleton, odd and even batches', () => {
  for (const count of [1,2,3,4,5,16,31]) {
    const hashes = Array.from({length: count}, (_, i) => hash(i));
    const legacy = createBlockchainService({ db: { prepare() { return { all: () => hashes.map((ballot_hash,i) => ({id:i+1,ballot_hash})) }; } } }).buildMerkleProof(1).merkleRoot;
    for (let index = 0; index < count; index++) {
      const proof = merkle.createInclusionProof(hashes, 1, index);
      assert.equal(proof.merkle_root, legacy); assert.equal(merkle.verifyInclusionProof(proof), true);
    }
  }
});
test('changed leaf, election, root, index, sibling and truncated or extra path are rejected', () => {
  const proof = merkle.createInclusionProof([hash(1),hash(2),hash(3)],1,2);
  const changes = [p=>p.ballot_hash='0x'+hash(8),p=>p.election_id=2,p=>p.merkle_root='0x'+hash(9),p=>p.leaf_index=1,p=>p.leaf_count=0,
    p=>p.siblings[0].hash='0x'+hash(10),p=>p.siblings[0].side='left',p=>p.siblings.pop(),p=>p.siblings.push(p.siblings[0])];
  for (const change of changes) { const bad=structuredClone(proof);change(bad);assert.equal(merkle.verifyInclusionProof(bad),false); }
});
function documentFor(proof) { return { format: merkle.FORMAT, receipt:{transaction_id:receiptId(1),election_id:1,ballot_hash:proof.ballot_hash.slice(2)}, proof,
  anchor:{election_id:1,merkle_root:proof.merkle_root,ballot_count:proof.leaf_count,chain_id:31337,contract_address:'0x'+'1'.repeat(40),transaction_hash:'0x'+'2'.repeat(64),block_number:3} }; }
test('receipt binding rejects another receipt, another ballot, another batch count and wrong chain', () => {
  const document = documentFor(merkle.createInclusionProof([hash(1),hash(2)],1,0));
  assert.equal(merkle.verifyReceiptDocument(document,document.receipt),true);
  for(const field of ['transaction_id','ballot_hash','election_id']){const other={...document.receipt,[field]:field==='election_id'?2:field==='ballot_hash'?hash(3):receiptId(2)};assert.equal(merkle.verifyReceiptDocument(document,other),false);}
  let bad=structuredClone(document);bad.anchor.ballot_count++;assert.equal(merkle.verifyReceiptDocument(bad,document.receipt),false);
  bad=structuredClone(document);bad.anchor.chain_id=1;assert.equal(merkle.verifyReceiptDocument(bad,document.receipt),false);
});
test('the shipped browser bundle checks the proof without an API call', () => {
  const context=vm.createContext({ TextEncoder,TextDecoder,Uint8Array,Uint32Array,Int32Array,DataView,ArrayBuffer,BigInt,console,setTimeout,clearTimeout });
  context.window=context; context.self=context;
  vm.runInContext(fs.readFileSync(root+'/release/voting-app/public/securevote-proof/verifier.js','utf8'),context);
  const document=documentFor(merkle.createInclusionProof([hash(1),hash(2),hash(3)],1,0));
  assert.equal(context.SecureVoteProof.verifyReceiptDocument(document,document.receipt),true);
  document.proof.siblings[0].hash='0x'+hash(9);assert.equal(context.SecureVoteProof.verifyReceiptDocument(document,document.receipt),false);
});

async function fixture({count=3,anchored=2,chain=true,onCheck}={}) {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE ballots(id INTEGER PRIMARY KEY,election_id INTEGER,candidate_id INTEGER,ballot_nonce TEXT,previous_hash TEXT,ballot_hash TEXT,transaction_id TEXT,created_at TEXT);CREATE TABLE voter_election_participation(voter_id INTEGER,election_id INTEGER);CREATE TABLE blockchain_ballot_anchors(id INTEGER PRIMARY KEY,deployment_id TEXT,election_id INTEGER,merkle_root TEXT,ballot_count INTEGER,chain_id INTEGER,contract_address TEXT,transaction_hash TEXT,block_number INTEGER);');
  let previous=null;
  function add(id){const ballot={election_id:1,candidate_id:42,ballot_nonce:'private-nonce-'+id,previous_hash:previous,transaction_id:receiptId(id),created_at:'2026-10-06T00:00:00.000Z'};const digest=integrity.calculateBallotHash(ballot);db.prepare('INSERT INTO ballots VALUES (?,?,?,?,?,?,?,?)').run(id,1,42,ballot.ballot_nonce,previous,digest,ballot.transaction_id,ballot.created_at);db.prepare('INSERT INTO voter_election_participation VALUES (?,1)').run(id);previous=digest;}
  for(let id=1;id<=count;id++)add(id);
  if(anchored){const hashes=db.prepare('SELECT ballot_hash FROM ballots ORDER BY id LIMIT ?').all(anchored).map(b=>b.ballot_hash);const proof=merkle.createInclusionProof(hashes,1,0);db.prepare('INSERT INTO blockchain_ballot_anchors VALUES (1,?,?,?,?,?,?,?,?)').run('deployment',1,proof.merkle_root,anchored,31337,'0x'+'1'.repeat(40),'0x'+'2'.repeat(64),3);}
  let calls=0;
  const service={getDeploymentInfo:()=>({deploymentId:'deployment'}),verifyAnchorDetails:async()=>{calls++;if(onCheck)await onCheck({db,add});if(chain instanceof Error)throw chain;return {verified:chain,batchIndex:0,anchoredAt:'2026-10-06T00:00:00.000Z'};}};
  const express=deps('express'),app=express();app.use('/api/receipts',createReceiptBlockchainRouter({db,authenticateVoter:(req,res,next)=>req.headers.authorization==='Bearer demo-voter'?next():res.status(401).json({error:'Authentication required'}),verifyBallotChain:integrity.verifyBallotChain,blockchainService:service}));
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  return {db,add,calls:()=>calls,async request(id=1,auth=true){const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/receipts/'+(typeof id==='number'?receiptId(id):id)+'/blockchain-proof',{headers:auth?{Authorization:'Bearer demo-voter'}:{}});return{status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};},async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();}};
}
test('anchored receipt verifies, newer receipt stays pending, and no candidate/identity data is exported',async()=>{
  const f=await fixture();try{const a=await f.request(1);assert.equal(a.status,200);assert.equal(a.body.status,'verified');assert.equal(a.body.newer_ballots_pending,true);assert.equal(a.cache,'no-store');assert.equal(merkle.verifyReceiptDocument(a.body.document,a.body.document.receipt),true);
    assert.doesNotMatch(JSON.stringify(a.body),/candidate_id|voter_id|ballot_nonce|private-nonce|email|phone|Bearer/);
    const b=await f.request(3);assert.equal(b.body.status,'pending');assert.equal(b.body.verified,false);assert.equal(f.calls(),1);
  }finally{await f.close();}
});
test('missing anchor is pending; chain outage is unavailable; missing or forged chain record never verifies',async()=>{
  for(const options of [{anchored:0},{chain:new Error('offline')},{chain:false}]){const f=await fixture(options);try{const r=await f.request();assert.equal(r.body.status,options.anchored===0?'pending':options.chain===false?'mismatch':'unavailable');assert.equal(r.body.verified,false);}finally{await f.close();}}
});
test('authentication and malformed or missing receipts are rejected',async()=>{const f=await fixture();try{assert.equal((await f.request(1,false)).status,401);assert.equal((await f.request('bad')).status,400);assert.equal((await f.request(99)).status,404);assert.equal(f.calls(),0);}finally{await f.close();}});
test('ballot edits, count mismatch, and deletion of an anchored tail cannot be hidden by an older prefix',async()=>{
  for(const mutate of [db=>db.exec('UPDATE ballots SET candidate_id=99 WHERE id=1'),db=>db.exec('DELETE FROM voter_election_participation WHERE voter_id=3'),db=>db.exec('DELETE FROM ballots WHERE id>1;DELETE FROM voter_election_participation WHERE voter_id>1')]){
    const f=await fixture();try{mutate(f.db);const r=await f.request();assert.equal(r.status,409);assert.equal(r.body.verified,false);assert.equal(f.calls(),0);}finally{await f.close();}
  }
});
test('rewriting a valid local hash chain still fails against the anchored root',async()=>{
  const f=await fixture();try{let previous=null;for(const row of f.db.prepare('SELECT * FROM ballots ORDER BY id').all()){row.candidate_id=99;row.previous_hash=previous;row.ballot_hash=integrity.calculateBallotHash(row);f.db.prepare('UPDATE ballots SET candidate_id=?,previous_hash=?,ballot_hash=? WHERE id=?').run(row.candidate_id,previous,row.ballot_hash,row.id);previous=row.ballot_hash;}
    assert.equal(integrity.verifyBallotChain(f.db).valid,true);assert.equal((await f.request()).body.code,'ANCHOR_ROOT_MISMATCH');
  }finally{await f.close();}
});
test('a change during RPC checking fails; legitimate new ballots do not invalidate an already anchored receipt',async()=>{
  let f=await fixture({onCheck:({db})=>db.exec('UPDATE ballots SET candidate_id=99 WHERE id=1')});try{assert.equal((await f.request()).status,409);}finally{await f.close();}
  f=await fixture({onCheck:({add})=>add(4)});try{const result=await f.request();assert.equal(result.body.verified,true);assert.equal(result.body.current_ballot_count,4);}finally{await f.close();}
});
