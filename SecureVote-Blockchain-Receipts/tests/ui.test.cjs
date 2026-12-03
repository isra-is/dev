const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{createRequire}=require('module');
const ui=createRequire(path.resolve(process.env.SECUREVOTE_TEST_FRONTEND || 'face-upgrade/test-runtime','package.json')),React=ui('react'),renderer=ui('react-test-renderer'),babel=ui('@babel/core');
const {act}=renderer;global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'../release');
function evaluate(file,imports){const source=fs.readFileSync(path.join(root,file),'utf8');const code=babel.transformSync(source,{plugins:[ui.resolve('@babel/plugin-transform-react-jsx'),ui.resolve('@babel/plugin-transform-modules-commonjs')],babelrc:false,configFile:false}).code;const m={exports:{}};new Function('require','module','exports',code)(name=>{if(!(name in imports))throw Error('Unexpected import '+name);return imports[name];},m,m.exports);return m.exports;}
const {PROOF_COPY}=evaluate('voting-app/src/blockchain/ProofCopy.js',{});
const original={transaction_id:'00000000-0000-4000-8000-000000000001',election_id:1,ballot_hash:'a'.repeat(64)};
function text(node){if(node===null||node===undefined)return '';if(Array.isArray(node))return node.map(text).join(' ');if(typeof node==='string')return node;return text(node.children);}
async function fixture({language='en',reply,token='test-token',checkProof=()=>true}={}){
  const saved={fetch:global.fetch,window:global.window};const calls=[];
  global.window={SecureVoteProof:{verifyReceiptDocument:(doc,receipt)=>{calls.push(['local-proof',doc,receipt]);return checkProof(doc,receipt);}},location:{origin:'https://app.test'}};
  global.fetch=async(url,options)=>{calls.push(['fetch',url,options]);return reply?await reply():{ok:true,status:200,json:async()=>({status:'pending',verified:false})};};
  const Screen=evaluate('voting-app/src/blockchain/ReceiptBlockchainProof.js',{
    react:React,'react-native':{ActivityIndicator:'Spinner',Platform:{OS:'web'},Pressable:'Pressable',StyleSheet:{create:s=>s},Text:'Text',View:'View'},
    '@react-native-async-storage/async-storage':{getItem:async()=>token},'../i18n/SecureVoteI18n':{useSecureVoteI18n:()=>({language})},
    '../accessibility/AccessibilitySettings':{useAccessibility:()=>({textScale:1.6,highContrast:true})},'../config/api':{API:'https://api.test'},'./ProofCopy':{PROOF_COPY},
  }).default;
  let view;await act(async()=>{view=renderer.create(React.createElement(Screen,{receipt:original}));});
  const button=()=>view.root.findAllByType('Pressable').find(node=>node.props.accessibilityLabel===PROOF_COPY[language].check);
  return{view,calls,button,read:()=>text(view.toJSON()),async click(){await act(async()=>{await button().props.onPress();});},async update(receipt){await act(async()=>view.update(React.createElement(Screen,{receipt})));},async close(){await act(async()=>view.unmount());global.fetch=saved.fetch;global.window=saved.window;}};
}
const reply=body=>async()=>({ok:true,status:200,json:async()=>body});
test('every supported language renders and checking waits for an explicit click',async()=>{
  assert.deepEqual(Object.keys(PROOF_COPY).sort(),['en','hi','kn','ml','ta','te','ur']);
  for(const language of Object.keys(PROOF_COPY)){const f=await fixture({language});try{assert.ok(f.read().includes(PROOF_COPY[language].title));assert.equal(f.calls.length,0);assert.equal(f.button().props.accessibilityRole,'button');await f.click();assert.ok(f.read().includes(PROOF_COPY[language].pending));}finally{await f.close();}}
});
test('a claimed verified result is checked against the original receipt before download becomes available',async()=>{
  for(const valid of [true,false]){const f=await fixture({reply:reply({status:'verified',verified:true,document:{test:'proof'}}),checkProof:(doc,r)=>{assert.deepEqual(r,original);assert.deepEqual(doc,{test:'proof'});return valid;}});try{await f.click();assert.ok(f.read().includes(valid?PROOF_COPY.en.verified:PROOF_COPY.en.mismatch));assert.equal(f.read().includes(PROOF_COPY.en.save),valid);assert.equal(f.calls.filter(row=>row[0]==='local-proof').length,1);}finally{await f.close();}}
});
test('offline, missing session and mismatch never appear as successful blockchain verification',async()=>{
  for(const options of [{reply:async()=>{throw Error('offline');}},{token:null},{reply:reply({status:'mismatch',verified:false})}]){const f=await fixture(options);try{await f.click();assert.equal(f.read().includes(PROOF_COPY.en.verified),false);assert.equal(f.read().includes(PROOF_COPY.en.save),false);if(options.token===null){assert.equal(f.calls.length,0);assert.ok(f.read().includes(PROOF_COPY.en.signIn));}}finally{await f.close();}}
});
test('a delayed response for a previous receipt cannot mark the new receipt verified',async()=>{
  let resolve;const pending=new Promise(r=>resolve=r);const f=await fixture({reply:()=>pending});try{
    let check;await act(async()=>{check=f.button().props.onPress();});assert.equal(f.button().props.disabled,true);
    await f.update({...original,transaction_id:'00000000-0000-4000-8000-000000000002'});
    await act(async()=>{resolve({ok:true,status:200,json:async()=>({status:'verified',verified:true,document:{}})});await check;});
    assert.equal(f.read().includes(PROOF_COPY.en.verified),false);assert.equal(f.calls.filter(row=>row[0]==='local-proof').length,0);
  }finally{await f.close();}
});
