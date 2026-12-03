const fs=require('fs'),path=require('path'),{createRequire}=require('module');
const requireApp=createRequire(path.join(process.argv[2],'package.json'));
const parser=requireApp('@babel/parser');
const manifest=require('./manifest.json');
for(const item of manifest) parser.parse(fs.readFileSync(path.join(__dirname,item.path),'utf8'),{sourceType:'unambiguous',plugins:['jsx']});
console.log('All replacement JavaScript files parsed successfully.');
