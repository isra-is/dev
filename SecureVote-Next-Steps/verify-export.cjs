const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {exportSource,redact}=require('./export-source.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'securevote-review-test-'));let checks=0;
function put(rel,text){const file=path.join(temp,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);}
function check(name,fn){fn();checks++;console.log('PASS '+name);}
try{
 put('dev/voting-app/App.js','export default 1;\n');put('dev/voting-app/src/data/candidateProfiles.js','export default {};\n');
 put('dev/voting-app/src/screen.js','export default 2;\n');put('dev/voting-app/node_modules/pkg/index.js','ignored');
 put('dev/backend/server.js','const JWT_SECRET = "demo-literal-secret";\n');put('dev/backend/package.json','{}');
 put('dev/backend/.env','PRIVATE_KEY=do-not-share');put('dev/backend/voters.db','private records');
 put('dev/backend/uploads/private.js','private-upload');put('dev/backend/routes/a.js','module.exports = {};\n');
 put('dev/backend/routes/a.js.backup','private backup');
 fs.symlinkSync(path.join(temp,'dev/backend/.env'),path.join(temp,'dev/backend/routes/link.js'));
 const source=fs.readFileSync(path.join(temp,'dev/backend/server.js'),'utf8');
 const m=exportSource(path.join(temp,'dev'),path.join(temp,'out'));
 check('Copies frontend profiles and backend routes',()=>{assert(fs.existsSync(path.join(temp,'out/voting-app/src/data/candidateProfiles.js')));assert(fs.existsSync(path.join(temp,'out/backend/routes/a.js')));});
 check('Excludes databases, env, uploads, backup files and dependencies',()=>{for(const x of ['backend/.env','backend/voters.db','backend/uploads/private.js','backend/routes/a.js.backup','voting-app/node_modules/pkg/index.js'])assert(!fs.existsSync(path.join(temp,'out',x)));});
 check('Does not follow symbolic links',()=>assert(!fs.existsSync(path.join(temp,'out/backend/routes/link.js'))));
 check('Redacts recognised credentials only in review copies',()=>{assert.equal(fs.readFileSync(path.join(temp,'dev/backend/server.js'),'utf8'),source);assert(!fs.readFileSync(path.join(temp,'out/backend/server.js'),'utf8').includes('demo-literal-secret'));assert.equal(m.redacted.length,1);});
 check('Keeps unmodified source bytes and records hashes',()=>{assert.equal(fs.readFileSync(path.join(temp,'out/voting-app/App.js'),'utf8'),'export default 1;\n');assert(m.files.every(f=>f.original_sha256.length===64&&f.export_sha256.length===64));});
 check('Rejects exporting into live application directory',()=>assert.throws(()=>exportSource(path.join(temp,'dev'),path.join(temp,'dev/backend/export-test'))));
 check('Refuses to overwrite an existing output directory',()=>assert.throws(()=>exportSource(path.join(temp,'dev'),path.join(temp,'out'))));
 check('Missing required project stops before output is created',()=>{assert.throws(()=>exportSource(path.join(temp,'absent'),path.join(temp,'missing-out')));assert(!fs.existsSync(path.join(temp,'missing-out')));});
 check('Redacts private-key blocks and credentials in database URLs',()=>{const s='-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\npostgres://alice:secret@host/db';const clean=redact(s);assert(!clean.text.includes('alice:secret'));assert(!clean.text.includes('\nabc\n'));assert.equal(clean.reasons.length,2);});
 console.log(checks+' checks passed. PowerShell and Windows compression require a local run.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
