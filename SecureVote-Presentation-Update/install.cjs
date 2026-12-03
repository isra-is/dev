'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function safe(root,relative){
 if(typeof relative!=='string'||! /^(backend|voting-app)\/[A-Za-z0-9_./-]+$/.test(relative)||relative.split('/').includes('..'))throw Error('Invalid package path.');
 const target=path.resolve(root,relative);if(!target.startsWith(root+path.sep))throw Error('Path is outside the project root.');
 let parent=path.dirname(target);while(!fs.existsSync(parent))parent=path.dirname(parent);
 const real=fs.realpathSync(parent), realRoot=fs.realpathSync(root);
 if(real!==realRoot&&!real.startsWith(realRoot+path.sep))throw Error('Project path points outside the selected root: '+relative);
 if(fs.existsSync(target)&&fs.lstatSync(target).isSymbolicLink())throw Error('Refusing to replace a linked file: '+relative);
 return target;
}
async function portOpen(port){return new Promise(resolve=>{const socket=net.connect({port,host:'127.0.0.1'});let ended=false;const done=value=>{if(!ended){ended=true;socket.destroy();resolve(value)}};socket.once('connect',()=>done(true));socket.once('error',()=>done(false));socket.setTimeout(700,()=>done(false));});}
async function stopped(){for(const port of [4000,8081])if(await portOpen(port))throw Error('Port '+port+' is still running. Stop backend and Expo with Ctrl+C, then run the installer again.');}
function writeAtomic(target,source){
 fs.mkdirSync(path.dirname(target),{recursive:true});const tmp=target+'.sv-'+crypto.randomBytes(6).toString('hex')+'.tmp';
 try{fs.copyFileSync(source,tmp);fs.renameSync(tmp,target);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
async function install(root){
 root=path.resolve(root);if(!fs.existsSync(root))throw Error('Project root not found: '+root);
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'manifest.json'),'utf8'));
 for(const f of manifest.files){
  const target=safe(root,f.path),source=safe(path.join(__dirname,'payload'),f.path);
  if(hash(source)!==f.after)throw Error('Package file is damaged: '+f.path);
  if(f.before===null){if(fs.existsSync(target))throw Error('A new update file already exists: '+f.path+'. Stop and send this message.');}
  else if(!fs.existsSync(target)||hash(target)!==f.before)throw Error('Source differs from the reviewed ZIP: '+f.path+'. Nothing was changed. Send this message; do not force installation.');
 }
 for(const f of manifest.guards){const target=safe(root,f.path);if(!fs.existsSync(target)||hash(target)!==f.hash)throw Error('A required source file has changed: '+f.path+'. Nothing was changed.');}
 await stopped();
 const dbFile=safe(root,'backend/voting.db');if(!fs.existsSync(dbFile))throw Error('backend/voting.db was not found. Stop and send this message.');
 const Database=require(path.join(root,'backend','node_modules','better-sqlite3'));
 const backup=path.join(root,'SecureVote-Backups','Presentation-Update-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex'));
 fs.mkdirSync(backup,{recursive:true});
 const connection=new Database(dbFile,{readonly:true,fileMustExist:true});
 try{await connection.backup(path.join(backup,'voting-before.db'));}finally{connection.close();}
 for(const f of manifest.files)if(f.before!==null){const dst=path.join(backup,'source',f.path);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(safe(root,f.path),dst);}
 const metadata={root,created_at:new Date().toISOString(),files:manifest.files};
 fs.writeFileSync(path.join(backup,'restore.json'),JSON.stringify(metadata,null,2));
 fs.copyFileSync(__filename,path.join(backup,'install.cjs'));
 fs.writeFileSync(path.join(backup,'Restore.ps1'),"$ErrorActionPreference = 'Stop'\r\n& node (Join-Path $PSScriptRoot 'install.cjs') restore $PSScriptRoot\r\nif ($LASTEXITCODE -ne 0) { throw 'Restore stopped. Send the message above.' }\r\n");
 try{
  // Recheck after the backup, before replacing any source file.
  for(const f of manifest.files){const dst=safe(root,f.path);if(f.before===null?fs.existsSync(dst):hash(dst)!==f.before)throw Error('Files changed during backup. Stop and retry.');}
  const applied=[];
  try{
   for(const f of manifest.files){const target=safe(root,f.path);writeAtomic(target,safe(path.join(__dirname,'payload'),f.path));applied.push(f);if(hash(target)!==f.after)throw Error('Installed file verification failed: '+f.path);}
  }catch(error){for(const f of applied.reverse()){const target=safe(root,f.path);if(f.before===null)fs.unlinkSync(target);else writeAtomic(target,path.join(backup,'source',f.path));}throw error;}
 }catch(error){throw Error(error.message+' Backup: '+backup);}
 console.log('UPDATE INSTALLED AND FILE HASHES VERIFIED.');
 console.log('Backup: '+backup);
 console.log('Database and private settings were preserved. The backend adds a state column and profile table on restart.');
 console.log('Restart backend and Expo. Open Admin > Election Management. Set the existing election state, or create a new class demo election.');
 console.log('Rollback source if needed: powershell -NoProfile -ExecutionPolicy Bypass -File "'+path.join(backup,'Restore.ps1')+'"');
 return backup;
}
async function restore(backup){
 backup=path.resolve(backup);const m=JSON.parse(fs.readFileSync(path.join(backup,'restore.json'),'utf8'));const root=path.resolve(m.root);await stopped();
 for(const f of m.files){const dst=safe(root,f.path);if(!fs.existsSync(dst)||hash(dst)!==f.after)throw Error('Restore refused because source changed after installation: '+f.path);if(f.before!==null&&hash(path.join(backup,'source',f.path))!==f.before)throw Error('Backup is damaged: '+f.path);}
 // Keep a second source snapshot so a failed restore can be rolled back too.
 const recovery=path.join(backup,'installed-source');for(const f of m.files){const dst=path.join(recovery,f.path);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(safe(root,f.path),dst);}
 const applied=[];try{for(const f of [...m.files].reverse()){const dst=safe(root,f.path);if(f.before===null)fs.unlinkSync(dst);else writeAtomic(dst,path.join(backup,'source',f.path));applied.push(f);}}catch(error){for(const f of applied)writeAtomic(safe(root,f.path),path.join(recovery,f.path));throw error;}
 for(const f of m.files){const dst=safe(root,f.path);if(f.before===null?fs.existsSync(dst):hash(dst)!==f.before)throw Error('Restore verification failed: '+f.path);}
 console.log('Previous source restored. Database and all votes were preserved. Additive state/profile data remains in the database.');
 console.log('The previous source does not enforce the new state rule. Stop using the demo and report the issue before continuing.');
}
if(require.main===module){const [action,value]=process.argv.slice(2);(action==='install'?install(value||'C:\\dev'):action==='restore'?restore(value):Promise.reject(Error('Use: node install.cjs install C:\\dev'))).catch(error=>{console.error('STOP: '+error.message);process.exitCode=1;});}
module.exports={install,restore};
