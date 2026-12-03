'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');

async function runChecks(stage, backendRoot, parserRoot) {
  const backendRequire = createRequire(path.join(backendRoot, 'package.json'));
  const parserRequire = createRequire(path.join(parserRoot, 'package.json'));
  const parser = parserRequire('@babel/parser');
  const source = fs.readFileSync(path.join(stage, 'FaceEnrollmentScreen.js'), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const Database = backendRequire('better-sqlite3');
  const db = new Database(':memory:');
  const savedKey = process.env.FACE_TEMPLATE_ENCRYPTION_KEY;
  const savedThreshold = process.env.IDENTITY_REFERENCE_MATCH_THRESHOLD;
  process.env.FACE_TEMPLATE_ENCRYPTION_KEY = '1'.repeat(64);
  delete process.env.IDENTITY_REFERENCE_MATCH_THRESHOLD;
  const checks = [];
  const pass = name => { checks.push(name); console.log('PASS: ' + name); };
  try {
    const { createIdentityReferenceMatcher } = require(path.join(stage, 'identity_reference_match_service.js'));
    const { FACE_MODEL_ID, createFaceEnrollmentService } = require(path.join(stage, 'face_enrollment_service.js'));
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE voters(id INTEGER PRIMARY KEY, verification_status TEXT);
      CREATE TABLE voter_verifications(voter_id INTEGER PRIMARY KEY REFERENCES voters(id), status TEXT);
      CREATE TABLE eligible_voters(id INTEGER PRIMARY KEY, claimed_by_voter_id INTEGER UNIQUE REFERENCES voters(id),
        eligibility_status TEXT, identity_reference_status TEXT);
      CREATE TABLE eligible_voter_identity_references(eligible_voter_id INTEGER PRIMARY KEY REFERENCES eligible_voters(id),
        model_id TEXT, embedding_dimensions INTEGER, encrypted_template TEXT, template_iv TEXT,
        template_auth_tag TEXT, template_digest TEXT, updated_at TEXT);
      CREATE TABLE voter_face_enrollments(voter_id INTEGER PRIMARY KEY REFERENCES voters(id), model_id TEXT,
        embedding_dimensions INTEGER, encrypted_template TEXT, template_iv TEXT, template_auth_tag TEXT,
        template_digest TEXT, enrolled_at TEXT);
      INSERT INTO voters VALUES (1, 'VERIFIED');
      INSERT INTO voter_verifications VALUES (1, 'VERIFIED');
      INSERT INTO eligible_voters VALUES (1, 1, 'ELIGIBLE', 'NOT_UPLOADED');
    `);
    const matcher = createIdentityReferenceMatcher({ db });
    const service = createFaceEnrollmentService({ db, identityReferenceMatcher: matcher });
    const vector = Array(1024).fill(0); vector[0] = 1;
    const other = Array(1024).fill(0); other[1] = 1;
    const enroll = embedding => service.enrollFaceTemplate({ voterId: 1, modelId: FACE_MODEL_ID, embedding });
    assert.equal(matcher.getStatusForVoter(1).identity_reference_ready, false);
    assert.throws(() => enroll(vector), e => e.statusCode === 409);
    pass('Missing approved reference blocks enrolment');

    const key = Buffer.from(process.env.FACE_TEMPLATE_ENCRYPTION_KEY, 'hex');
    const plain = Buffer.from(JSON.stringify({version:1, model_id:FACE_MODEL_ID, embedding:vector}));
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('securevote:identity-reference:v1:eligible-voter:1'));
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    db.prepare('INSERT INTO eligible_voter_identity_references VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      1, FACE_MODEL_ID, 1024, ciphertext.toString('base64'), iv.toString('base64'),
      cipher.getAuthTag().toString('base64'), crypto.createHmac('sha256',key).update(plain).digest('hex'), 'test');
    db.exec("UPDATE eligible_voters SET identity_reference_status = 'VERIFIED'");
    for (const status of ['SUSPENDED', 'REVOKED']) {
      db.prepare('UPDATE eligible_voters SET eligibility_status = ?').run(status);
      assert.equal(matcher.getStatusForVoter(1).identity_reference_ready, false);
      assert.throws(() => enroll(vector), e => e.statusCode === 403);
      assert.equal(db.prepare('SELECT count(*) AS n FROM voter_face_enrollments').get().n, 0);
      pass(status + ' registry record blocks enrolment without inserting a template');
    }
    db.exec("UPDATE eligible_voters SET eligibility_status = 'ELIGIBLE'");
    assert.throws(() => enroll(other), e => e.statusCode === 403);
    assert.equal(db.prepare('SELECT count(*) AS n FROM voter_face_enrollments').get().n, 0);
    pass('Nonmatching synthetic descriptor blocks enrolment');
    const originalTag = cipher.getAuthTag().toString('base64');
    db.prepare('UPDATE eligible_voter_identity_references SET template_auth_tag = ?').run(Buffer.alloc(16).toString('base64'));
    assert.throws(() => enroll(vector));
    assert.equal(db.prepare('SELECT count(*) AS n FROM voter_face_enrollments').get().n, 0);
    db.prepare('UPDATE eligible_voter_identity_references SET template_auth_tag = ?').run(originalTag);
    pass('Damaged encrypted reference fails closed');
    assert.equal(enroll(vector).enrolled, true);
    const templateBefore = db.prepare('SELECT * FROM voter_face_enrollments').get();
    assert.throws(() => enroll(vector), e => e.statusCode === 409);
    assert.deepEqual(db.prepare('SELECT * FROM voter_face_enrollments').get(), templateBefore);
    pass('Matching synthetic descriptor enrols once; retry preserves the existing record');

    const names = ['getFaceMetrics','faceIsWellPositioned','faceIsNeutralCandidate',
      'captureCenteredFace','readFaceResponse','resolveEnrollmentResponse'];
    const declarations = ast.program.body.filter(n => n.type === 'FunctionDeclaration' && names.includes(n.id.name));
    assert.equal(declarations.length, names.length);
    let latestFrame;
    const document = { createElement: name => {
      assert.equal(name, 'canvas');
      latestFrame = {width:0,height:0,getContext:()=>({drawImage(){}})};
      return latestFrame;
    }};
    const context = vm.createContext({document});
    const neutralLimit = ast.program.body.find(n => n.type === 'VariableDeclaration' && n.declarations.some(d => d.id.name === 'NEUTRAL_YAW_LIMIT'));
    vm.runInContext(source.slice(neutralLimit.start,neutralLimit.end) + '\n' +
      declarations.map(n => source.slice(n.start,n.end)).join('\n'), context);
    const landmarks = Array.from({length:455},()=>({x:0.5,y:0.5}));
    landmarks[0] = {x:0.35,y:0.3}; landmarks[2] = {x:0.65,y:0.7};
    landmarks[234] = {x:0.35,y:0.5}; landmarks[454] = {x:0.65,y:0.5};
    const video = {readyState:2,videoWidth:640,videoHeight:480};
    let detectedFrame;
    const capture = faces => context.captureCenteredFace({video,timestamp:100,
      landmarker:{detectForVideo(frame){detectedFrame=frame; return {faceLandmarks:faces};}}});
    const validFrame = capture([landmarks]);
    assert.equal(validFrame, detectedFrame);
    assert.equal(validFrame.width,640);
    pass('Centred pose validation uses the same snapshot returned for descriptor extraction');
    for (const faces of [[],[landmarks,landmarks]]) {
      assert.throws(() => capture(faces)); assert.equal(latestFrame.width,0);
    }
    landmarks[1] = {x:0.58,y:0.5};
    assert.throws(() => capture([landmarks]), /Return to the centre/);
    assert.equal(latestFrame.width,0);
    pass('No face, multiple faces and turned pose reject capture and clear the canvas');
    const response = (status,data) => ({status,ok:status>=200&&status<300,json:async()=>data});
    await assert.rejects(() => context.resolveEnrollmentResponse(response(409,{error:'Missing reference'}),async()=>({enrolled:false})), /Missing reference/);
    pass('409 missing reference is not shown as successful enrolment');
    const duplicate = await context.resolveEnrollmentResponse(response(409,{}),async()=>({enrolled:true}));
    assert.equal(duplicate.already,true);
    pass('409 existing enrolment requires confirmation from status endpoint');
    await assert.rejects(() => context.resolveEnrollmentResponse(response(409,{}),async()=>{throw new Error('Offline');}),/Offline/);
    await assert.rejects(() => context.resolveEnrollmentResponse(response(201,{}),async()=>({})),/not confirmed/);
    pass('Failed status lookup and malformed success never report enrolled');
    await assert.rejects(() => context.readFaceResponse(response(401,{})),e=>e.status===401);
    assert.equal((await context.resolveEnrollmentResponse(response(201,{enrolled:true}),async()=>({}))).data.enrolled,true);
    pass('Expired session and successful creation are distinguished');
    pass('Complete React JSX screen parsed successfully');
    return checks;
  } finally {
    db.close();
    if (savedKey === undefined) delete process.env.FACE_TEMPLATE_ENCRYPTION_KEY;
    else process.env.FACE_TEMPLATE_ENCRYPTION_KEY = savedKey;
    if (savedThreshold === undefined) delete process.env.IDENTITY_REFERENCE_MATCH_THRESHOLD;
    else process.env.IDENTITY_REFERENCE_MATCH_THRESHOLD = savedThreshold;
  }
}
module.exports = {runChecks};
if (require.main === module) runChecks(...process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1;});
