'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');

async function runChecks(stage, backend, frontend) {
  const parser=createRequire(path.join(frontend,'package.json'))('@babel/parser');
  const checks=[];
  const pass=name=>{checks.push(name);console.log('PASS: '+name);};
  function loadFunctions(filename,names) {
    const source=fs.readFileSync(path.join(stage,filename),'utf8');
    const ast=parser.parse(source,{sourceType:'module',plugins:['jsx']});
    const found=[];
    function visit(node) {
      if(!node||typeof node!=='object')return;
      if(node.type==='FunctionDeclaration'&&names.includes(node.id.name)) found.push(source.slice(node.start,node.end));
      for(const [key,value] of Object.entries(node)) {
        if(['loc','start','end','extra','comments','tokens'].includes(key))continue;
        if(Array.isArray(value)) value.forEach(visit);
        else if(value&&typeof value==='object')visit(value);
      }
    }
    visit(ast.program);
    assert.equal(found.length,names.length);
    pass(filename+' JSX parsed');
    return found.join('\n');
  }
  const voterFunctions=loadFunctions('FaceEnrollmentScreen.js',[
    'copyFaceDescriptor','readFaceResponse','resolveEnrollmentResponse','ensureHumanFaceRes',
    'enrollEncryptedFaceTemplate','verifyFaceAgainstEncryptedTemplate']);
  const adminFunctions=loadFunctions('AdminEligibleVotersScreen.js',['loadIdentityHuman','storeIdentityReference']);
  function environment() {
    const retained=[]; const calls=[]; let computes=0; let configuration;
    class Human {
      constructor(config){configuration=config;this.config=config;this.previous=null;}
      async load(){}
      async detect(input){
        // Emulate a model that caches results for unchanged frames.
        const fresh=this.config.cacheSensitivity===0 &&
          this.config.face.detector.skipFrames===0 && this.config.face.detector.skipTime===0 &&
          this.config.face.description.skipFrames===0 && this.config.face.description.skipTime===0;
        if(!fresh&&this.previous)return this.previous;
        computes++;
        const embedding=Array(1024).fill(0);embedding[0]=1;embedding[1]=computes/100;
        retained.push(embedding);
        return this.previous={face:[{embedding}]};
      }
    }
    const context={
      window:{location:{origin:'http://localhost'},Human},
      FACE_EMBEDDING_DIMENSIONS:1024,FACE_MODEL_ID:'SECUREVOTE_HUMAN_FACERES_V1',
      API:'http://backend.invalid',Platform:{OS:'web'},
      AsyncStorage:{getItem:async()=>'synthetic-token',removeItem:async()=>{}},
      navigation:{reset(){throw new Error('Unexpected navigation');}},
      humanRef:{current:null},videoRef:{current:{readyState:2}},faceLandmarkerRef:{current:{}},
      lastProcessAtRef:{current:0},performance:{now:()=>100},
      verificationInFlightRef:{current:false},enrollmentInFlightRef:{current:false},completed:true,
      enrollmentStatus:{enrolled:true,verified_voter:true,identity_reference_ready:true},
      captureCenteredFace:()=>({width:640,height:480}),
      loadHumanBrowserBundle:async()=>Human,getHumanConstructor:x=>x,
      loadBrowserImage:async()=>({}),identityHumanPromise:null,
      referenceVoter:{id:1,full_name:'Synthetic Test'},referenceFile:{},referencePreviewUrl:'blob:synthetic',referenceBusy:false,
      loadRegistry:async()=>{},discardReferencePhoto:()=>{},
    };
    for(const name of ['EnrollmentState','EnrollmentMessage','VerificationState','VerificationMessage',
      'VerificationResult','ReferenceNotice','ReferenceError','ReferenceBusy']) {
      context['set'+name]=value=>{context[name]=value;};
    }
    context.setEnrollmentStatus=value=>{context.enrollmentStatus=value;};
    const submit=(uri,options)=>{
      const data=JSON.parse(options.body);assert.deepEqual(Object.keys(data).sort(),['embedding','model_id']);
      assert.equal(data.embedding.length,1024);assert.equal(data.embedding[0],1);
      calls.push({uri,data});
      return uri.endsWith('/verify')?{face_signal_match:true,similarity:0.9,threshold:0.72}:{enrolled:true,message:'Saved'};
    };
    context.fetch=async(uri,options)=>({ok:true,status:201,json:async()=>submit(uri,options)});
    context.authorizedRequest=async(uri,options)=>submit(uri,options);
    vm.createContext(context);
    return {context,retained,calls,computes:()=>computes,configuration:()=>configuration};
  }
  const voter=environment();vm.runInContext(voterFunctions,voter.context);
  await voter.context.verifyFaceAgainstEncryptedTemplate();
  await voter.context.verifyFaceAgainstEncryptedTemplate();
  assert.equal(voter.context.VerificationState,'match');
  assert.equal(voter.computes(),2);assert.equal(voter.calls.length,2);
  assert.notEqual(voter.calls[0].data.embedding[1],voter.calls[1].data.embedding[1]);
  assert.ok(voter.retained.every(a=>a[0]===1));
  assert.equal(voter.configuration().cacheModels,true);
  pass('Consecutive voter comparisons request fresh descriptors while retaining model-download caching');
  pass('Voter cleanup does not erase model-owned descriptors');
  voter.context.enrollmentStatus={enrolled:false,verified_voter:true,identity_reference_ready:true};
  await voter.context.enrollEncryptedFaceTemplate();
  assert.equal(voter.context.EnrollmentState,'success');assert.equal(voter.computes(),3);
  assert.ok(voter.retained.every(a=>a[0]===1));
  pass('First enrolment uses fresh extraction and preserves model-owned arrays');
  const owned=voter.context.copyFaceDescriptor(voter.retained[0]);owned.fill(0);
  assert.equal(voter.retained[0][0],1);
  assert.throws(()=>voter.context.copyFaceDescriptor(Array(1024).fill(0)),/invalid/);
  assert.throws(()=>voter.context.copyFaceDescriptor([1]),/complete/);
  const invalid=Array(1024).fill(0);invalid[0]=NaN;
  assert.throws(()=>voter.context.copyFaceDescriptor(invalid),/invalid/);
  pass('Owned buffers are independent; empty and malformed descriptors are rejected');

  const admin=environment();vm.runInContext(adminFunctions,admin.context);
  await admin.context.storeIdentityReference();await admin.context.storeIdentityReference();
  assert.equal(admin.context.ReferenceError,'');assert.equal(admin.computes(),2);assert.equal(admin.calls.length,2);
  assert.ok(admin.retained.every(a=>a[0]===1));
  pass('Consecutive administrator photographs use fresh extraction and preserve model-owned arrays');
  pass('Requests contain only model ID and descriptor, not photograph bytes');

  const conflict={status:409,ok:false,json:async()=>({error:'Missing reference'})};
  await assert.rejects(()=>voter.context.resolveEnrollmentResponse(conflict,async()=>({enrolled:false})),/Missing reference/);
  pass('Previous missing-reference conflict guard remains effective');
  // Real photo/lighting/head-covering accuracy requires consented local tests.
  return checks;
}
module.exports={runChecks};
if(require.main===module)runChecks(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
