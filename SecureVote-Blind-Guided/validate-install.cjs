const fs=require('fs'),path=require('path'),{createRequire}=require('module'),crypto=require('crypto');
const [project,update]=process.argv.slice(2),req=createRequire(path.join(project,'package.json'));
const parser=req('@babel/parser'),manifest=JSON.parse(fs.readFileSync(path.join(update,'manifest.json'),'utf8'));
for(const item of manifest.files){
 const before=fs.existsSync(path.join(project,item.path))?crypto.createHash('sha256').update(fs.readFileSync(path.join(project,item.path))).digest('hex'):null;
 for(const version of item.variants||[item]){
  const file=path.join(update,version.payload),ast=parser.parse(fs.readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']});
  if(item.variants&&![version.old,version.new].includes(before))continue;
  for(const node of ast.program.body)if(node.type==='ImportDeclaration'&&node.source.value.startsWith('.')){
   let relative=path.join(path.dirname(item.path),node.source.value);if(!path.extname(relative))relative+='.js';
   if(!fs.existsSync(path.join(update,'release',relative))&&!fs.existsSync(path.join(project,relative)))throw Error('Missing dependency: '+relative);
  }
 }
}
console.log('All files and receipt variants parse successfully; dependencies for the selected receipt version are present.');
