'use strict';
// Local backend-operator command. Never expose this script through an HTTP endpoint.
require('dotenv').config({quiet:true});
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const readline=require('node:readline/promises');
const {db}=require('./db');
const {createAdminSecurity,initAdminSecurity,defaultKeyPath,readKey,appendLocalAudit}=require('./admin_security_service');
async function main() {
  const args=process.argv.slice(2);
  const reset=args.includes('--reset');
  let email=args.find(value=>!value.startsWith('--'));
  const prompt=readline.createInterface({input:process.stdin,output:process.stdout});
  try {
    if(!email) email=await prompt.question('Administrator email: ');
    email=email.trim().toLowerCase();
    const admin=db.prepare('SELECT id,is_active FROM administrators WHERE email=?').get(email);
    if(!admin || admin.is_active!==1) throw new Error('An active administrator with this email was not found.');
    initAdminSecurity(db);
    const existing=db.prepare('SELECT state FROM administrator_mfa WHERE administrator_id=?').get(admin.id);
    if(existing && !reset) throw new Error('Setup already exists. To replace a lost authenticator, run this command with --reset.');
    if(reset) {
      const reply=await prompt.question('This replaces the authenticator and revokes every session and recovery code for this administrator. Type RESET to continue: ');
      if(reply!=='RESET') throw new Error('Reset cancelled.');
    }
    const keyPath=defaultKeyPath();
    if(!fs.existsSync(keyPath)) {
      const count=db.prepare('SELECT COUNT(*) AS n FROM administrator_mfa').get().n;
      if(count>0) throw new Error('MFA encryption key is missing. Restore it from your private backup; do not generate a replacement.');
      fs.mkdirSync(path.dirname(keyPath),{recursive:true,mode:0o700});
      fs.writeFileSync(keyPath,crypto.randomBytes(32),{flag:'wx',mode:0o600});
    }
    const service=createAdminSecurity({db,audit:entry=>appendLocalAudit(db,entry),keyProvider:()=>readKey(keyPath)});
    const result=service.prepareEnrollment({email,reset});
    console.log('\nAdd an account in your authenticator app using a SETUP KEY.');
    console.log('Account name: SecureVote administrator');
    console.log('Key type: Time based (TOTP), 6 digits, 30 seconds, SHA-1.');
    console.log('Private setup key (do not upload or share):\n'+result.secret);
    console.log('\nWithin 30 minutes, sign in on the SecureVote admin page with your password, then enter the six-digit code.');
    console.log('The page will show eight recovery codes once. Save them privately before continuing.');
    console.log('Keep a private backup of the MFA key file and database: '+keyPath);
    console.log('Close this terminal after setup. No password-only admin access is enabled.');
  } finally { prompt.close(); db.close(); }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
