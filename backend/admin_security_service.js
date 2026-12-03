'use strict';
// RFC 6238 / RFC 4226 TOTP, with database-backed replay and session controls.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const SESSION_MS = 15 * 60 * 1000;
const IDLE_MS = 10 * 60 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');
class AdminSecurityError extends Error {
  constructor(status, message, code = 'ADMIN_AUTH_FAILED') { super(message); this.status = status; this.code = code; }
}
function encodeBase32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0, output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; output += alphabet[(value >>> bits) & 31]; }
  }
  if (bits) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}
function decodeBase32(text) {
  if (!/^[A-Z2-7]{16,128}$/.test(text)) throw new Error('Invalid authenticator key.');
  let value = 0, bits = 0; const result = [];
  for (const char of text) {
    value = (value << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char); bits += 5;
    if (bits >= 8) { bits -= 8; result.push((value >>> bits) & 255); }
  }
  return Buffer.from(result);
}
function totp(secret, counter, digits = 6) {
  if (!Number.isSafeInteger(counter) || counter < 0 || ![6, 8].includes(digits)) throw new Error('Invalid TOTP parameters.');
  const input = Buffer.alloc(8); input.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', decodeBase32(secret)).update(input).digest();
  const offset = hmac[hmac.length - 1] & 15;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % (10 ** digits)).padStart(digits, '0');
}
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function matchCounter(secret, code, now, lastCounter) {
  const current = Math.floor(now / 30000); let matched = -1;
  for (const offset of [-1, 0, 1]) {
    const counter = current + offset;
    if (counter >= 0 && same(totp(secret, counter), code) && counter > lastCounter) matched = counter;
  }
  return matched;
}
function defaultKeyPath() {
  return process.env.ADMIN_MFA_KEY_PATH || (process.platform==='win32' && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA,'SecureVote','Security','admin-mfa.key')
    : path.resolve(__dirname, '..', 'SecureVote-Private', 'admin-mfa.key'));
}
function readKey(file = defaultKeyPath()) {
  const value = fs.readFileSync(file);
  if (value.length !== 32) throw new Error('The administrator MFA encryption key is invalid.');
  return value;
}
function seal(secret, adminId, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`securevote-admin-mfa-v1:${adminId}`));
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return JSON.stringify({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:ciphertext.toString('base64')});
}
function unseal(value, adminId, key) {
  const p = JSON.parse(value);
  if (p.v !== 1) throw new Error('Unsupported MFA record.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(p.iv, 'base64'));
  decipher.setAAD(Buffer.from(`securevote-admin-mfa-v1:${adminId}`));
  decipher.setAuthTag(Buffer.from(p.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(p.data, 'base64')), decipher.final()]).toString('utf8');
}
function initAdminSecurity(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS administrator_mfa (
      administrator_id INTEGER PRIMARY KEY REFERENCES administrators(id),
      secret_encrypted TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('PENDING','ACTIVE')),
      version INTEGER NOT NULL DEFAULT 1,
      last_counter INTEGER NOT NULL DEFAULT -1,
      recovery_hashes TEXT NOT NULL DEFAULT '[]',
      failures INTEGER NOT NULL DEFAULT 0,
      blocked_until INTEGER NOT NULL DEFAULT 0,
      setup_expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS administrator_auth_challenges (
      digest TEXT PRIMARY KEY,
      administrator_id INTEGER NOT NULL REFERENCES administrators(id),
      role TEXT NOT NULL,
      password_fingerprint TEXT NOT NULL,
      credential_version INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS administrator_sessions (
      digest TEXT PRIMARY KEY,
      administrator_id INTEGER NOT NULL REFERENCES administrators(id),
      role TEXT NOT NULL,
      password_fingerprint TEXT NOT NULL,
      credential_version INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS administrator_sessions_account ON administrator_sessions(administrator_id);
    CREATE INDEX IF NOT EXISTS administrator_challenges_account ON administrator_auth_challenges(administrator_id);
  `);
}
function createAdminSecurity({db, audit = () => {}, keyProvider = () => readKey()}) {
  initAdminSecurity(db);
  const account = id => db.prepare('SELECT * FROM administrators WHERE id = ?').get(id);
  const credential = id => db.prepare('SELECT * FROM administrator_mfa WHERE administrator_id = ?').get(id);
  const validAccount = a => a && a.is_active === 1 && ['ELECTION_ADMIN','AUDITOR'].includes(a.role);
  function event(admin, action, outcome = 'SUCCESS', details = {}) {
    audit({adminId:admin.id,adminRole:admin.role,action,resourceType:'AUTHENTICATION',outcome,details});
  }
  function prepareEnrollment({email, reset = false, now = Date.now()}) {
    return db.transaction(() => {
      const admin = db.prepare('SELECT * FROM administrators WHERE email = ? COLLATE NOCASE').get(email);
      if (!validAccount(admin)) throw new AdminSecurityError(404, 'Active administrator not found.');
      const old = credential(admin.id);
      if (old && !reset) throw new AdminSecurityError(409, 'Authenticator setup already exists. Use the explicit reset command if recovery is required.');
      const secret = encodeBase32(crypto.randomBytes(20));
      const encrypted = seal(secret, admin.id, keyProvider());
      db.prepare(`INSERT INTO administrator_mfa(administrator_id,secret_encrypted,state,version,setup_expires_at,updated_at)
        VALUES(?,?,'PENDING',?,?,?) ON CONFLICT(administrator_id) DO UPDATE SET
        secret_encrypted=excluded.secret_encrypted,state='PENDING',version=excluded.version,last_counter=-1,
        recovery_hashes='[]',failures=0,blocked_until=0,setup_expires_at=excluded.setup_expires_at,updated_at=excluded.updated_at`)
        .run(admin.id,encrypted,(old?.version || 0)+1,now+30*60*1000,now);
      db.prepare('UPDATE administrator_sessions SET revoked_at=? WHERE administrator_id=? AND revoked_at IS NULL').run(now,admin.id);
      db.prepare('UPDATE administrator_auth_challenges SET used_at=? WHERE administrator_id=? AND used_at IS NULL').run(now,admin.id);
      event(admin,old?'ADMIN_MFA_RESET_PREPARED':'ADMIN_MFA_SETUP_PREPARED');
      return {secret,email:admin.email,expiresAt:now+30*60*1000};
    }).immediate();
  }
  function begin(adminId, now = Date.now()) {
    return db.transaction(() => {
      const admin=account(adminId), cred=credential(adminId);
      if (!validAccount(admin)) throw new AdminSecurityError(401,'Administrator account is unavailable.');
      if (!cred || (cred.state==='PENDING' && cred.setup_expires_at<=now)) {
        throw new AdminSecurityError(403,'Authenticator setup is required. Ask the backend operator to run the local administrator setup command.','ADMIN_MFA_SETUP_REQUIRED');
      }
      if (cred.blocked_until>now) throw new AdminSecurityError(429,'Too many incorrect codes. Wait five minutes before trying again.');
      db.prepare('DELETE FROM administrator_auth_challenges WHERE expires_at < ?').run(now-86400000);
      db.prepare('DELETE FROM administrator_sessions WHERE expires_at < ?').run(now-86400000);
      db.prepare('UPDATE administrator_auth_challenges SET used_at=? WHERE administrator_id=? AND used_at IS NULL').run(now,adminId);
      const challenge=crypto.randomBytes(32).toString('base64url');
      db.prepare(`INSERT INTO administrator_auth_challenges(digest,administrator_id,role,password_fingerprint,credential_version,expires_at)
        VALUES(?,?,?,?,?,?)`).run(digest(challenge),adminId,admin.role,digest(admin.password_hash),cred.version,now+CHALLENGE_MS);
      return {challenge_id:challenge,requires_mfa:true,setup_pending:cred.state==='PENDING',expires_in_seconds:CHALLENGE_MS/1000};
    }).immediate();
  }
  function complete({challengeId, code, recovery = false, now = Date.now()}) {
    if (!TOKEN_PATTERN.test(challengeId || '') || typeof code!=='string' || code.length>80) throw new AdminSecurityError(401,'Invalid or expired verification request. Sign in again.');
    // Failed attempts must commit; do not throw until after this transaction.
    const result=db.transaction(() => {
      const challenge=db.prepare('SELECT * FROM administrator_auth_challenges WHERE digest=?').get(digest(challengeId));
      const admin=challenge && account(challenge.administrator_id);
      const cred=admin && credential(admin.id);
      const fail=(status,message) => ({error:new AdminSecurityError(status,message)});
      if (!challenge || challenge.used_at!==null || challenge.expires_at<=now || challenge.attempts>=5 || !validAccount(admin) || !cred ||
          challenge.role!==admin.role || challenge.password_fingerprint!==digest(admin.password_hash) || challenge.credential_version!==cred.version) {
        return fail(401,'Invalid or expired verification request. Sign in again.');
      }
      if (cred.blocked_until>now) return fail(429,'Too many incorrect codes. Wait five minutes before trying again.');
      if (cred.state==='PENDING' && cred.setup_expires_at<=now) return fail(401,'Authenticator setup expired. Contact the backend operator.');
      let counter=-1, codes=JSON.parse(cred.recovery_hashes), index=-1;
      const clean=code.replace(/[\s-]/g,'').toUpperCase();
      if (recovery && cred.state==='ACTIVE' && /^[A-F0-9]{32}$/.test(clean)) {
        const supplied=digest(clean);
        index=codes.findIndex(value=>same(value,supplied));
      } else if (!recovery && /^\d{6}$/.test(clean)) {
        counter=matchCounter(unseal(cred.secret_encrypted,admin.id,keyProvider()),clean,now,cred.last_counter);
      }
      if (counter<0 && index<0) {
        const failures=(cred.blocked_until && cred.blocked_until<=now ? 0 : cred.failures)+1;
        db.prepare('UPDATE administrator_mfa SET failures=?,blocked_until=? WHERE administrator_id=?').run(failures,failures>=5?now+300000:0,admin.id);
        db.prepare('UPDATE administrator_auth_challenges SET attempts=attempts+1 WHERE digest=?').run(challenge.digest);
        event(admin,'ADMIN_MFA_FAILED','DENIED',{reason:'invalid_or_reused_code'});
        return fail(failures>=5?429:401,failures>=5?'Too many incorrect codes. Wait five minutes, then sign in again.':'Code not accepted. Use a new authenticator code, or an unused recovery code.');
      }
      let recoveryCodes;
      if (cred.state==='PENDING') {
        recoveryCodes=Array.from({length:8},()=>crypto.randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g).join('-'));
        codes=recoveryCodes.map(value=>digest(value.replace(/-/g,'')));
        event(admin,'ADMIN_MFA_ENABLED');
      } else if (index>=0) {
        codes.splice(index,1);
        // Recovery use revokes all existing sessions; an old stolen session cannot survive it.
        db.prepare('UPDATE administrator_sessions SET revoked_at=? WHERE administrator_id=? AND revoked_at IS NULL').run(now,admin.id);
        event(admin,'ADMIN_RECOVERY_CODE_USED');
      }
      db.prepare(`UPDATE administrator_mfa SET state='ACTIVE',last_counter=?,recovery_hashes=?,failures=0,blocked_until=0,updated_at=? WHERE administrator_id=?`)
        .run(counter>=0?counter:cred.last_counter,JSON.stringify(codes),now,admin.id);
      db.prepare('UPDATE administrator_auth_challenges SET used_at=? WHERE administrator_id=? AND used_at IS NULL').run(now,admin.id);
      const sessionId=crypto.randomBytes(32).toString('base64url');
      db.prepare(`INSERT INTO administrator_sessions(digest,administrator_id,role,password_fingerprint,credential_version,created_at,last_seen_at,expires_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(digest(sessionId),admin.id,admin.role,digest(admin.password_hash),cred.version,now,now,now+SESSION_MS);
      event(admin,'ADMIN_LOGIN_SUCCEEDED','SUCCESS',{authentication_method:recovery?'password_and_recovery_code':'password_and_totp'});
      return {sessionId,administrator:{id:admin.id,email:admin.email,role:admin.role},recoveryCodes};
    }).immediate();
    if (result.error) throw result.error;
    return result;
  }
  function revoke(sessionId, adminId, all = false, now = Date.now()) {
    return db.transaction(() => {
      const admin=account(adminId);
      if (!validAccount(admin)) throw new AdminSecurityError(401,'Administrator account is unavailable.');
      if (all) db.prepare('UPDATE administrator_sessions SET revoked_at=? WHERE administrator_id=? AND revoked_at IS NULL').run(now,adminId);
      else db.prepare('UPDATE administrator_sessions SET revoked_at=? WHERE administrator_id=? AND digest=? AND revoked_at IS NULL').run(now,adminId,digest(sessionId));
      event(admin,all?'ADMIN_ALL_SESSIONS_REVOKED':'ADMIN_LOGGED_OUT');
    }).immediate();
  }
  return {begin,complete,prepareEnrollment,revoke};
}
function validateAdminSession(db, decoded, now = Date.now()) {
  if (!TOKEN_PATTERN.test(decoded.sid || '')) return false;
  const row=db.prepare(`SELECT s.*,a.password_hash,a.role AS current_role,a.is_active,m.version AS current_version,m.state
    FROM administrator_sessions s JOIN administrators a ON a.id=s.administrator_id
    JOIN administrator_mfa m ON m.administrator_id=a.id WHERE s.digest=?`).get(digest(decoded.sid));
  if (!row || row.administrator_id!==Number(decoded.sub) || row.role!==decoded.role || row.current_role!==decoded.role ||
      row.is_active!==1 || row.state!=='ACTIVE' || row.credential_version!==row.current_version ||
      row.password_fingerprint!==digest(row.password_hash) || row.revoked_at!==null || row.expires_at<=now ||
      row.last_seen_at+IDLE_MS<=now || row.created_at>now) return false;
  db.prepare('UPDATE administrator_sessions SET last_seen_at=? WHERE digest=?').run(now,digest(decoded.sid));
  return true;
}
function appendLocalAudit(db, entry) {
  const previous=db.prepare('SELECT entry_hash FROM administrator_audit_log ORDER BY id DESC LIMIT 1').get();
  const canonical={request_id:crypto.randomUUID(),administrator_id:entry.adminId,administrator_role:entry.adminRole,
    action:entry.action,resource_type:entry.resourceType,resource_id:null,outcome:entry.outcome,
    details_json:JSON.stringify(entry.details || {}),created_at:new Date().toISOString(),previous_hash:previous?.entry_hash || null};
  const hash=digest(JSON.stringify(canonical));
  db.prepare(`INSERT INTO administrator_audit_log(request_id,administrator_id,administrator_role,action,resource_type,resource_id,outcome,details_json,created_at,previous_hash,entry_hash)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(...Object.values(canonical),hash);
}
module.exports={appendLocalAudit,AdminSecurityError,SESSION_MS,IDLE_MS,encodeBase32,decodeBase32,totp,matchCounter,digest,defaultKeyPath,readKey,initAdminSecurity,createAdminSecurity,validateAdminSession};
