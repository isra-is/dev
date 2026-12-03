const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),http=require('http');
const {createRequire}=require('module'),{spawn}=require('child_process');
const deps=createRequire(path.join(process.env.SECUREVOTE_TEST_BACKEND || '/workspace/scratch/c25f3b531ab5/step2c-validation-src','package.json')),{ethers}=deps('ethers');
const root=path.resolve(__dirname,'..');
async function fixture(){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'securevote-proof-')),backend=path.join(folder,'backend'),chain=path.join(folder,'chain');
  fs.mkdirSync(backend);fs.writeFileSync(path.join(backend,'package.json'),'{}');
  fs.symlinkSync(path.resolve(path.dirname(deps.resolve('ethers')),'../..'),path.join(backend,'node_modules'),'dir');
  for(const file of ['blockchain_service.js','receipt_merkle.js'])fs.copyFileSync(path.join(root,'release/backend',file),path.join(backend,file));
  fs.copyFileSync(path.join(root,'release/tools/Verify-Receipt-Proof.cjs'),path.join(backend,'Verify-Receipt-Proof.cjs'));
  const authority='0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',address='0x5FbDB2315678afecb367f032d93F642f64180aa3';
  const deployTx='0x'+'a'.repeat(64),tx='0x'+'b'.repeat(64),blockHash='0x'+'c'.repeat(64),timestamp=1791244800;
  const abi=['function authority() view returns(address)','function verifyBallotBatch(uint256,bytes32) view returns(bool)',
    'function getAnchor(uint256,uint256) view returns(tuple(bytes32 merkleRoot,uint64 ballotCount,uint64 anchoredAt))',
    'event BallotBatchAnchored(uint256 indexed electionId,uint256 indexed batchIndex,bytes32 indexed merkleRoot,uint64 ballotCount,uint64 anchoredAt)'];
  const iface=new ethers.Interface(abi),merkle=require(path.join(backend,'receipt_merkle.js'));
  const ballotHash='d'.repeat(64),proof=merkle.createInclusionProof([ballotHash,'e'.repeat(64)],1,0),rootHash=proof.merkle_root;
  fs.mkdirSync(path.join(chain,'deployments'),{recursive:true});fs.mkdirSync(path.join(chain,'artifacts/contracts/SecureVoteBallotAnchor.sol'),{recursive:true});
  fs.writeFileSync(path.join(chain,'deployments/localhost.json'),JSON.stringify({network:'localhost',chainId:31337,contractName:'SecureVoteBallotAnchor',contractAddress:address,authority,deploymentTransactionHash:deployTx}));
  fs.writeFileSync(path.join(chain,'artifacts/contracts/SecureVoteBallotAnchor.sol/SecureVoteBallotAnchor.json'),JSON.stringify({contractName:'SecureVoteBallotAnchor',abi}));
  let mode='valid';const methods=[];
  function respond(call){
    methods.push(call.method);let result;
    switch(call.method){
      case 'eth_chainId':result='0x7a69';break;
      case 'eth_getCode':result='0x6000';break;
      case 'eth_blockNumber':result='0x2';break;
      case 'eth_getTransactionReceipt':{
        const deployment=call.params[0]===deployTx;
        if(!deployment && mode==='missing'){result=null;break;}
        const event=iface.encodeEventLog(iface.getEvent('BallotBatchAnchored'),[1,0,rootHash,mode==='event-count'?3:2,timestamp]);
        const log={address:mode==='event-address'?'0x'+'1'.repeat(40):address,topics:event.topics,data:event.data,blockHash,blockNumber:'0x2',transactionHash:tx,transactionIndex:'0x0',logIndex:'0x0',removed:false};
        result={transactionHash:deployment?deployTx:tx,blockHash,blockNumber:deployment?'0x1':'0x2',transactionIndex:'0x0',from:authority,to:deployment?null:address,contractAddress:deployment?address:null,cumulativeGasUsed:'0x5208',gasUsed:'0x5208',effectiveGasPrice:'0x1',logs:deployment||mode==='no-event'?[]:[log],logsBloom:'0x'+'0'.repeat(512),status:!deployment&&mode==='reverted'?'0x0':'0x1',type:'0x2'};break;
      }
      case 'eth_getBlockByNumber':result={hash:mode==='block-hash'?'0x'+'f'.repeat(64):blockHash,parentHash:'0x'+'0'.repeat(64),number:'0x2',timestamp:ethers.toQuantity(timestamp),nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x1c9c380',gasUsed:'0x5208',miner:authority,extraData:'0x',transactions:[],baseFeePerGas:'0x1'};break;
      case 'eth_call':{
        const parsed=iface.parseTransaction({data:call.params[0].data});
        if(parsed.name==='authority')result=iface.encodeFunctionResult(parsed.name,[authority]);
        if(parsed.name==='getAnchor')result=iface.encodeFunctionResult(parsed.name,[[rootHash,mode==='stored-count'?3:2,timestamp]]);
        if(parsed.name==='verifyBallotBatch')result=iface.encodeFunctionResult(parsed.name,[mode!=='unregistered']);
        break;
      }
      default:throw Error('Unexpected or writable RPC method: '+call.method);
    }
    return {jsonrpc:'2.0',id:call.id,result};
  }
  const server=http.createServer((req,res)=>{let data='';req.on('data',chunk=>data+=chunk);req.on('end',()=>{try{const calls=JSON.parse(data);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(Array.isArray(calls)?calls.map(respond):respond(calls)));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:e.message}));}});});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const previous={SECUREVOTE_BLOCKCHAIN_PATH:process.env.SECUREVOTE_BLOCKCHAIN_PATH,BLOCKCHAIN_RPC_URL:process.env.BLOCKCHAIN_RPC_URL};
  process.env.SECUREVOTE_BLOCKCHAIN_PATH=chain;process.env.BLOCKCHAIN_RPC_URL='http://127.0.0.1:'+server.address().port;
  const service=require(path.join(backend,'blockchain_service.js')).createBlockchainService({db:null});
  const anchor={election_id:1,deployment_id:service.getDeploymentInfo().deploymentId,chain_id:31337,contract_address:address,transaction_hash:tx,block_number:2,merkle_root:rootHash,ballot_count:2,batch_index:0,anchored_at:new Date(timestamp*1000).toISOString()};
  const document={format:merkle.FORMAT,receipt:{transaction_id:'00000000-0000-4000-8000-000000000001',election_id:1,ballot_hash:ballotHash},proof,anchor};
  async function cli(doc){const file=path.join(folder,'proof.json');fs.writeFileSync(file,JSON.stringify(doc));const child=spawn(process.execPath,[path.join(backend,'Verify-Receipt-Proof.cjs'),file,document.receipt.transaction_id,ballotHash,'1',backend],{env:process.env});let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);const code=await new Promise(resolve=>child.on('close',resolve));return{code,output};}
  return {service,anchor,document,cli,methods,setMode(value){mode=value;},async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}fs.rmSync(folder,{recursive:true,force:true});}};
}
test('RPC evidence must match the successful transaction, contract event, stored count, root and canonical block',async()=>{
  const f=await fixture();try{
    assert.equal((await f.service.verifyAnchorDetails(f.anchor)).verified,true);
    for(const mode of ['missing','event-count','event-address','no-event','reverted','block-hash','stored-count','unregistered']){f.setMode(mode);assert.equal((await f.service.verifyAnchorDetails(f.anchor)).verified,false,mode);}
    f.setMode('valid');
    for(const patch of [{deployment_id:'wrong'},{block_number:9},{ballot_count:7},{chain_id:1},{batch_index:1},{anchored_at:'wrong'}])assert.equal((await f.service.verifyAnchorDetails({...f.anchor,...patch})).verified,false,JSON.stringify(patch));
    assert.equal(f.methods.some(method=>/send|sign|unlock/i.test(method)),false);
  }finally{await f.close();}
});
test('standalone verifier passes with matching chain evidence, fails for tampering, and never sends a transaction',async()=>{
  const f=await fixture();try{
    let result=await f.cli(f.document);assert.equal(result.code,0,result.output);assert.match(result.output,/directly on local chain/);
    const bad=structuredClone(f.document);bad.proof.siblings[0].hash='0x'+'1'.repeat(64);result=await f.cli(bad);assert.equal(result.code,1);assert.match(result.output,/does not match/);
    f.setMode('missing');result=await f.cli(f.document);assert.equal(result.code,1);assert.match(result.output,/NOT VERIFIED/);
    assert.equal(f.methods.some(method=>/send|sign|unlock/i.test(method)),false);
  }finally{await f.close();}
});
