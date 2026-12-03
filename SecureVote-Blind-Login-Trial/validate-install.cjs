const fs=require('fs'),path=require('path'),{createRequire}=require('module');
const [project,update]=process.argv.slice(2),req=createRequire(path.join(project,'package.json'));
const parser=req('@babel/parser'),manifest=JSON.parse(fs.readFileSync(path.join(update,'manifest.json'),'utf8'));
for(const item of manifest.files){
 if(!item.path.endsWith('.js'))continue;
 const file=path.join(update,'release',item.path),ast=parser.parse(fs.readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']});
 for(const node of ast.program.body)if(node.type==='ImportDeclaration'&&node.source.value.startsWith('.')){
  const relative=path.join(path.dirname(item.path),node.source.value+'.js');
  if(!fs.existsSync(path.join(update,'release',relative))&&!fs.existsSync(path.join(project,relative)))throw Error('Missing dependency: '+relative);
 }
}
console.log('Voter assistance files parse successfully and their local imports are present.');
