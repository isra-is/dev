'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sourceExtensions=new Set(['.js','.jsx','.ts','.tsx','.cjs','.mjs','.json','.sql','.sol','.md','.ps1','.css','.html']);
const skipDir=/(^\.|node_modules|vendor|uploads?|downloads?|backups?|\.backup|\.installing|exports?|coverage|dist|build|cache|artifacts|deployments|models|face[-_]?templates|credentials|secrets|logs|storage|\.expo)/i;
const skipFile=/(^\.|\.env|\.bak$|\.backup$|\.before[-.]|\.map$|secret|credential|recovery[-_]?codes|token[-_]?dump|private[-_]?key|admin[-_]?mfa\.key)/i;
const roots=[
 {name:'voting-app',required:true,dirs:['src','app','components','hooks'],files:['App.js','App.tsx','index.js','index.ts','app.json','package.json','package-lock.json','yarn.lock','pnpm-lock.yaml','babel.config.js','metro.config.js','tsconfig.json','README.md','AGENTS.md','SECURITY.md'],rootCode:false},
 {name:'backend',required:true,dirs:['src','routes','middleware','services','lib','utils','scripts','tests','test','migrations','schema','config'],files:['package.json','package-lock.json','yarn.lock','pnpm-lock.yaml','README.md','AGENTS.md','SECURITY.md'],rootCode:true},
 {name:'securevote-blockchain',required:false,dirs:['contracts','scripts','test','tests','ignition'],files:['package.json','package-lock.json','yarn.lock','pnpm-lock.yaml','tsconfig.json','README.md','AGENTS.md','SECURITY.md'],rootCode:true}
];
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function redact(text){let reasons=[];
 function replace(rx,why,replacer){text=text.replace(rx,(...args)=>{reasons.push(why);return replacer(...args);});}
 replace(/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g,'embedded private key',()=>'[REDACTED PRIVATE KEY]');
 replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{25,}|sk-(?:proj-)?[A-Za-z0-9_-]{25,}|xox[baprs]-[A-Za-z0-9-]{15,})\b/g,'recognisable API token',()=>'REDACTED_TOKEN');
 replace(/((?:JWT_SECRET|ADMIN_PASSWORD|ADMIN_MFA_KEY|API_KEY|PRIVATE_KEY|CLIENT_SECRET|DATABASE_PASSWORD|DB_PASSWORD|AUTH_TOKEN)["']?\s*(?:=|:)\s*)(["'`])([^"'`\r\n]{6,})\2/gi,'literal credential assignment',(m,prefix,quote)=>prefix+quote+'REDACTED_FOR_REVIEW'+quote);
 replace(/\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/)[^\s"'`:@/]+:[^\s"'`@/]+@/gi,'database URL credentials',(m,prefix)=>prefix+'REDACTED:REDACTED@');
 replace(/(\bBearer\s+)[A-Za-z0-9_=-]{15,}\.[A-Za-z0-9_=-]+\.[A-Za-z0-9_=-]+/g,'literal bearer JWT',(m,prefix)=>prefix+'REDACTED_TOKEN');
 return {text,reasons:[...new Set(reasons)]};
}
function exportSource(devRoot,out){
 devRoot=path.resolve(devRoot);out=path.resolve(out);
 if(fs.existsSync(out))throw new Error('The export folder already exists; choose a new destination.');
 for(const root of roots){const dir=path.join(devRoot,root.name);if(out===dir||out.startsWith(dir+path.sep))throw new Error('Export destination must be outside project folders.');if(root.required&&(!fs.existsSync(dir)||!fs.statSync(dir).isDirectory()))throw new Error('Project folder not found: '+root.name+'. Specify the correct DevRoot.');}
 const manifest={created_at:new Date().toISOString(),purpose:'Source review only; not an installer or complete backup.',files:[],excluded:[],missing_projects:[],redacted:[],limits:'No databases, .env files, uploaded images, face models/templates, node_modules, build output or Git history. Pattern checks are not a guarantee that source contains no embedded sensitive information. Review before sharing.'};
 fs.mkdirSync(out,{recursive:false});
 function copy(dir,rel,project,explicit=false){const abs=path.join(dir,rel),logical=project+'/'+rel.split(path.sep).join('/');if(!fs.existsSync(abs))return;const st=fs.lstatSync(abs);
  if(st.isSymbolicLink()){manifest.excluded.push({path:logical,reason:'symbolic link'});return;}
  if(st.isDirectory()){if(skipDir.test(path.basename(abs))){manifest.excluded.push({path:logical,reason:'excluded folder'});return;}for(const name of fs.readdirSync(abs).sort())copy(dir,path.join(rel,name),project);return;}
  if(!st.isFile())return;
  if(skipFile.test(path.basename(abs))||(!explicit&&!sourceExtensions.has(path.extname(abs).toLowerCase()))){manifest.excluded.push({path:logical,reason:'not review source or potentially sensitive filename'});return;}
  if(st.size>2*1024*1024){manifest.excluded.push({path:logical,reason:'larger than 2 MB'});return;}
  const buf=fs.readFileSync(abs);if(buf.includes(0)){manifest.excluded.push({path:logical,reason:'binary content'});return;}
  const cleaned=redact(buf.toString('utf8')),dest=path.join(out,project,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,cleaned.text);
  const item={path:logical,original_sha256:digest(buf),export_sha256:digest(Buffer.from(cleaned.text)),bytes:Buffer.byteLength(cleaned.text),redacted:cleaned.reasons.length>0};manifest.files.push(item);if(cleaned.reasons.length)manifest.redacted.push({path:logical,reasons:cleaned.reasons});
 }
 for(const root of roots){const dir=path.join(devRoot,root.name);if(!fs.existsSync(dir)){manifest.missing_projects.push(root.name);continue;}if(fs.lstatSync(dir).isSymbolicLink())throw new Error('Project root is a symbolic link. Use the real project location.');
  for(const name of root.files)copy(dir,name,root.name,true);
  if(root.rootCode)for(const name of fs.readdirSync(dir).sort()){if(root.files.includes(name))continue;if(['.js','.cjs','.mjs','.ts','.sol','.ps1','.sql'].includes(path.extname(name).toLowerCase()))copy(dir,name,root.name);}
  for(const name of root.dirs)copy(dir,name,root.name);
 }
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
 fs.writeFileSync(path.join(out,'EXPORT-NOTES.txt'),[
 'SecureVote source review export. Original project files were not changed.',
 'This folder is NOT an installer and cannot restore your application or database.',
 manifest.limits,
 'Some credential-like strings may be replaced in exported copies only. See manifest.json.',
 'Review exported code before uploading. Remove any hardcoded personal or secret values missed by pattern matching.',
 'Database schema is reviewed from source/migrations. No actual voter records are included from databases.',
 'A separate local Git-history secret scan is still needed; Git history is not included.',
 'Source files: '+manifest.files.length,
 'Files with redactions: '+manifest.redacted.length,
 'Missing optional projects: '+(manifest.missing_projects.join(', ')||'none'),''
 ].join('\n'));
 return manifest;
}
module.exports={exportSource,redact};
if(require.main===module){try{const [devRoot,out]=process.argv.slice(2);if(!devRoot||!out)throw new Error('Usage: node export-source.cjs DEV_ROOT NEW_OUTPUT_FOLDER');const m=exportSource(devRoot,out);console.log('Source files exported: '+m.files.length);console.log('Files with redactions: '+m.redacted.length);if(m.missing_projects.length)console.log('Optional projects missing: '+m.missing_projects.join(', '));}catch(e){console.error('Export stopped: '+e.message);process.exitCode=1;}}
