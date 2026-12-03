'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict'),{createRequire}=require('module');
const [project,stage]=process.argv.slice(2);
const back=createRequire(path.join(project,'backend/package.json')),front=createRequire(path.join(project,'voting-app/package.json'));
for(const name of ['ethers/hash','ethers/address','express','express-rate-limit'])back.resolve(name);
const parser=front('@babel/parser');
for(const item of JSON.parse(fs.readFileSync(path.join(stage,'files.json'),'utf8'))){
  if(!/\.(js|cjs)$/.test(item.path))continue;
  parser.parse(fs.readFileSync(path.join(stage,item.path),'utf8'),{sourceType:'unambiguous',plugins:['jsx']});
}
const source=fs.readFileSync(path.join(stage,'backend/receipt_merkle.js'),'utf8'),m={exports:{}};
vm.runInThisContext('(function(require,module,exports){\n'+source+'\n})',{filename:'receipt_merkle.js'})(back,m,m.exports);
const hashes=['a'.repeat(64),'b'.repeat(64),'c'.repeat(64)];
const expected=back('./blockchain_service.js').createBlockchainService({db:{prepare(){return{all:()=>hashes.map((ballot_hash,id)=>({id:id+1,ballot_hash}))};}}}).buildMerkleProof(1).merkleRoot;
for(let i=0;i<hashes.length;i++){const proof=m.exports.createInclusionProof(hashes,1,i);assert.equal(proof.merkle_root,expected);assert.equal(m.exports.verifyInclusionProof(proof),true);proof.ballot_hash='0x'+'d'.repeat(64);assert.equal(m.exports.verifyInclusionProof(proof),false);}
console.log('Source parsing and installed-dependency Merkle proof preflight passed. No database or chain changes made.');
