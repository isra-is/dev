const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{createRequire}=require('module');
const req=createRequire(process.env.SECUREVOTE_TEST_PACKAGE||(fs.existsSync(path.join(__dirname,'../test-runtime/node_modules'))?path.join(__dirname,'../test-runtime/package.json'):path.resolve('face-upgrade/test-runtime/package.json')));
const React=req('react'),renderer=req('react-test-renderer'),babel=req('@babel/core'),{act}=renderer;
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'../release');
function evaluate(file,deps={}){const code=babel.transformSync(fs.readFileSync(path.join(root,file),'utf8'),{plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')],babelrc:false,configFile:false}).code;const m={exports:{}};new Function('require','module','exports',code)(name=>{if(!(name in deps))throw Error('Missing dependency '+name);return deps[name]},m,m.exports);return m.exports;}
const policy=evaluate('src/accessibility/VoterAssistancePolicy.js'),guide=evaluate('src/accessibility/GuideCopy.js');
const copy=evaluate('src/accessibility/VoterAssistanceCopy.js',{'./GuideCopy':guide});
const simple=evaluate('src/accessibility/SimpleHelpCopy.js',{'./GuideCopy':guide,'./VoterAssistanceCopy':copy}),narration=evaluate('src/accessibility/NarrationPlan.js');
const i18n={useSecureVoteI18n:()=>({language:'en',t:x=>x})};
const rn={Platform:{OS:'web'},AccessibilityInfo:{},findNodeHandle:x=>x,StyleSheet:{create:x=>x},Vibration:{vibrate:()=>{}}};
for(const name of ['View','Text','TextInput','Pressable','ScrollView','Switch'])rn[name]=name;
rn.Modal=({visible,children})=>visible?React.createElement('Modal',null,children):null;
function makeRuntime({stored=null,pending=false}={}){
 let context,resolveStored,notify;const calls=[],saved=[];
 const storage={getItem:key=>key.includes('assistance')&&pending?new Promise(r=>resolveStored=r):Promise.resolve(key.includes('assistance')?stored:null),setItem:async(k,v)=>saved.push([k,JSON.parse(v)])};
 const engine={createVoiceEngine:(_,callback)=>{notify=callback;return {stop:async()=>{calls.push(['stop']);notify({status:'idle'});},clear:async()=>{calls.push(['clear']);notify({status:'idle'});},speak:async(text)=>{calls.push(['speech',text]);notify({status:'speaking',text,start:0,end:text.length,timing:'chunk'});return true;}};},matchingVoices:()=>[]};
 const hook=evaluate('src/accessibility/useVoterAssistance.js',{react:React,'react-native':rn,'@react-native-async-storage/async-storage':{default:storage,__esModule:true},'./VoterAssistancePolicy':policy});
 const options={default:()=>null,__esModule:true};
 const voiceCopy={en:new Proxy({},{get:(_,key)=>String(key)})};
 const settings=evaluate('src/accessibility/AccessibilitySettings.js',{react:React,'react-native':rn,'@react-native-async-storage/async-storage':{default:storage,__esModule:true},'./useVoterAssistance':hook,'./SimpleHelpPanel':options,'./VoterAssistanceCopy':copy,'./VoterAssistancePolicy':policy,'./VoiceEngine':engine,'./VoiceCopy':{VOICE_COPY:voiceCopy},'@expo/vector-icons':{Ionicons:'Icon'},'expo-speech':{getAvailableVoicesAsync:async()=>[]},'../i18n/SecureVoteI18n':i18n});
 const page=evaluate('src/accessibility/InPageReading.js',{react:React,'react-native':rn,'./AccessibilitySettings':settings,'../i18n/SecureVoteI18n':i18n,'./GuideCopy':guide,'./VoterAssistanceCopy':copy,'./VoterAssistancePolicy':policy,'./SimpleHelpCopy':simple,'./NarrationPlan':narration});
 function Probe(){context=settings.useAccessibility();return null;}
 const nodes=[],focus=[];
 function createNodeMock(element){const node={label:element.props.accessibilityLabel,isConnected:true,getClientRects:()=>[1],getAttribute:()=>null,hasAttribute:()=>false,scrollIntoView:()=>{},compareDocumentPosition(other){return nodes.indexOf(this)<nodes.indexOf(other)?4:2;},focus(){focus.push(element.props.accessibilityLabel);element.props.onFocus?.({});}};nodes.push(node);return node;}
 let view;
 return {calls,saved,focus,nodes,page,settings,boundary:value=>act(async()=>notify(value)),get c(){return context},get view(){return view},resolve:value=>resolveStored(value),async open(children=null){await act(async()=>{view=renderer.create(React.createElement(settings.AccessibilityProvider,null,React.createElement(Probe),children),{createNodeMock});});return this;},async close(){await act(async()=>view.unmount());},async route(name){await act(async()=>context.setActiveRoute(name));},async mode(value){await act(async()=>context.setAssistanceMode(value));},press(label){const b=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel===label);assert.equal(b.length,1,'Button '+label);return act(async()=>b[0].props.onPress());}};
}
test('all seven languages contain complete assistance copy',()=>{for(const lang of ['en','hi','kn','ur','ml','ta','te']){const value=copy.voterAssistanceCopy(lang);assert.equal(Object.keys(value).length,Object.keys(copy.voterAssistanceCopy('en')).length);assert.ok(Object.values(value).every(x=>typeof x==='string'&&x.length));if(lang!=='en')assert.notEqual(value.helpText,copy.voterAssistanceCopy('en').helpText);}});
test('admin and unknown routes cannot speak, including forced requests',async()=>{const r=makeRuntime();await r.open();try{for(const route of [null,'AdminLogin','AdminDashboard','AdminAuditReports','AdminElectionManagement','AdminVoterVerification','AdminEligibleVoters','AdminBlockchain','Unknown']){await r.route(route);assert.equal(await r.c.speakText('private',{force:true}),false);await act(async()=>r.c.openAccessibility());assert.equal(r.c.settingsOpen,false);assert.equal(r.view.root.findAllByType('Modal').length,0);}assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);}finally{await r.close();}});
test('route transition stops speech immediately and clears repeat history',async()=>{const r=makeRuntime();await r.open();try{await r.route('Dashboard');await r.c.speakText('voter text',{force:true});r.calls.length=0;await act(async()=>{r.c.setActiveRoute('AdminLogin');assert.equal(await r.c.speakText('queued',{force:true}),false);});assert.ok(r.calls.some(x=>x[0]==='clear'));await r.route('Dashboard');await r.c.repeatVoice();assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);}finally{await r.close();}});
test('reader mode suppresses forced app speech and clears existing audio',async()=>{const r=makeRuntime();await r.open();try{await r.route('Login');await r.mode('voice');await r.c.speakText('ready',{force:true});r.calls.length=0;await r.mode('reader');assert.equal(await r.c.speakText('overlap',{force:true}),false);assert.ok(r.calls.some(x=>x[0]==='clear'));assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);assert.equal(r.c.guideEnabled,true);}finally{await r.close();}});
test('preference loading cannot overwrite a newer user choice',async()=>{const r=makeRuntime({pending:true});await r.open();try{await r.route('Login');await r.mode('reader');await act(async()=>r.resolve(JSON.stringify({mode:'voice',haptics:true})));assert.equal(r.c.assistanceMode,'reader');assert.equal(r.c.haptics,false);assert.ok(r.saved.some(([k,v])=>k.includes('assistance')&&v.mode==='reader'));assert.ok(r.saved.every(([,v])=>!('disability' in v)));}finally{await r.close();}});
test('invalid saved preferences fail to the off state',()=>{for(const value of ['not json','null',JSON.stringify({mode:'admin',haptics:'yes'})])assert.deepEqual(policy.parseAssistancePreferences(value),{mode:'off',haptics:false});});
test('next and previous skip disabled controls and never wrap at the end',()=>{const entries=[['a',{kind:'control'}],['b',{kind:'control',disabled:true}],['c',{kind:'text'}],['d',{kind:'step',skipNavigation:true}],['e',{kind:'control'}]];assert.equal(policy.adjacentTarget(entries,'a',1)[0],'e');assert.equal(policy.adjacentTarget(entries,'e',-1)[0],'a');assert.equal(policy.adjacentTarget(entries,'e',1),null);});

test('private selection needs confirmation and a changed choice cannot replay stale text',async()=>{
 const r=makeRuntime(),P=r.page;let change;
 function Choice(){const [name,setName]=React.useState('Candidate A');change=setName;return React.createElement(P.GuidedPage,null,React.createElement(P.ReadingRegion,{id:'selected-candidate'},React.createElement(P.ReadingText,null,name)),React.createElement(P.ListenButton,{target:'selected-candidate',selection:true}));}
 await r.open(React.createElement(Choice));try{
  await r.route('ReviewVote');await r.press(guide.guideCopy('en').selection);assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);
  await r.press(copy.voterAssistanceCopy('en').cancel);assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);
  await r.press(guide.guideCopy('en').selection);await r.press(copy.voterAssistanceCopy('en').readPrivate);assert.ok(r.calls.some(x=>x[1]==='Candidate A'));
  r.calls.length=0;await act(async()=>change('Candidate B'));await r.c.repeatVoice();assert.equal(r.calls.filter(x=>x[0]==='speech').length,0);
  await r.press(guide.guideCopy('en').selection);await r.press(copy.voterAssistanceCopy('en').readPrivate);assert.ok(r.calls.some(x=>x[1]==='Candidate B'));assert.ok(!r.calls.some(x=>x[1]==='Candidate A'));
 }finally{await r.close();}
});
test('feedback is opt-in and never runs on admin routes',async()=>{const before=Object.getOwnPropertyDescriptor(global,'navigator'),vibrations=[];Object.defineProperty(global,'navigator',{configurable:true,value:{vibrate:p=>{vibrations.push(p);return true;}}});const r=makeRuntime();await r.open();try{await r.route('Dashboard');assert.equal(r.c.feedback('move'),false);await act(async()=>r.c.setHaptics(true));assert.equal(r.c.feedback('move'),true);assert.deepEqual(vibrations,[[35]]);await r.route('AdminDashboard');assert.equal(r.c.feedback('error'),false);assert.equal(vibrations.length,1);}finally{await r.close();if(before)Object.defineProperty(global,'navigator',before);else delete global.navigator;}});
test('speech highlighting accepts actual engine start/end word boundaries',()=>{assert.deepEqual(policy.speechRange({start:6,end:10}),{start:6,end:10});});

test('native screen-reader detection silences app speech without disabling assistance',async()=>{rn.Platform.OS='ios';let changed;rn.AccessibilityInfo={isScreenReaderEnabled:async()=>true,addEventListener:(_,fn)=>{changed=fn;return{remove(){}};},announceForAccessibility(){}};const r=makeRuntime();try{await r.open();await r.route('Login');await r.mode('voice');assert.equal(r.c.screenReader,true);assert.equal(await r.c.speakText('should be silent',{force:true}),false);await act(async()=>changed(false));assert.equal(await r.c.speakText('user can listen now',{force:true}),true);}finally{await r.close();rn.Platform.OS='web';rn.AccessibilityInfo={};}});

test('landing changes the highlighted control at the spoken registration phrase without activating it',async()=>{
 const r=makeRuntime(),P=r.page;let clicks=0;
 await r.open(React.createElement(P.GuidedPage,null,
  React.createElement(P.GuidedPressable,{accessibilityLabel:'Voter Login',guideKey:'welcomeLogin',onPress:()=>clicks++},'Voter Login'),
  React.createElement(P.GuidedPressable,{accessibilityLabel:'New Voter Registration',guideKey:'welcomeRegister',onPress:()=>clicks++},'New Voter Registration')));
 try{await r.route('Landing');await r.press('Listen to instructions');const text=r.calls.filter(x=>x[0]==='speech').at(-1)[1];
 assert.match(text,/Already registered/);assert.match(text,/New here/);
 const index=text.indexOf('New here');await r.boundary({status:'speaking',text,start:index,end:index+3,timing:'word'});
 const register=r.view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel==='New Voter Registration')[0];
 assert.ok(register.props.style({}).some(x=>x?.outlineWidth===3));assert.equal(clicks,0);assert.equal(r.focus.length,0);
 await r.press('Stop');assert.equal(r.c.assistanceMode,'off');assert.equal(r.c.guideEnabled,false);
 assert.ok(r.view.root.findAll(x=>x.type==='Pressable').every(x=>!['Guide me','Repeat','Voice settings','Next control'].includes(x.props.accessibilityLabel)));
 }finally{await r.close();}
});
test('field help never reads typed passwords or codes and cannot submit the form',async()=>{
 const r=makeRuntime(),P=r.page;let submitted=0;
 await r.open(React.createElement(P.GuidedPage,null,React.createElement(P.ReadingInput,{accessibilityLabel:'Password',guideKey:'secret',value:'PrivatePassword123'}),React.createElement(P.ReadingInput,{accessibilityLabel:'OTP',guideKey:'otp',value:'987654'}),React.createElement(P.GuidedPressable,{guideKey:'tap',onPress:()=>submitted++},'Submit')));
 try{await r.route('Register');await r.press('Listen to instructions');const inputs=r.view.root.findAllByType('TextInput');await act(async()=>inputs[1].props.onFocus({}));assert.ok(!JSON.stringify(r.calls).includes('PrivatePassword123'));assert.ok(!JSON.stringify(r.calls).includes('987654'));assert.equal(submitted,0);}finally{await r.close();}
});
test('all seven languages have complete simple controls and tutorial steps',()=>{
 for(const lang of ['en','hi','kn','ur','ml','ta','te']){
  const c=simple.simpleHelpCopy(lang),steps=simple.tutorialSteps(lang);
  for(const key of ['listen','watch','blind','settings','readerHelp','practiceHelp'])assert.ok(typeof c[key]==='string'&&c[key].length);
  assert.equal(steps.length,7);for(const step of steps){assert.ok(step.title);assert.ok(step.text);assert.ok(!step.text.includes('undefined'));}
 }
});
test('speech spans reject stale, stopped and invalid boundaries',()=>{
 const plan=narration.makeNarrationPlan([['a',{prompt:'Login.'}],['b',{prompt:'Register.'}]]);
 assert.equal(narration.activeNarrationTarget({status:'speaking',text:plan.text,start:7},plan.text,plan.ranges),'b');
 assert.equal(narration.activeNarrationTarget({status:'idle',text:plan.text,start:7},plan.text,plan.ranges),null);
 assert.equal(narration.activeNarrationTarget({status:'speaking',text:'old',start:7},plan.text,plan.ranges),null);
});
test('Urdu full stops split the narration into actual speech phrases',()=>{
 const engine=evaluate('src/accessibility/VoiceEngine.js');
 assert.deepEqual(engine.splitSpeech('پہلا جملہ۔ دوسرا جملہ۔'),['پہلا جملہ۔','دوسرا جملہ۔']);
});
test('simple Help keeps practice isolated and requires a separate review and confirmation',async()=>{
 const help=evaluate('src/accessibility/SimpleHelpPanel.js',{react:React,'react-native':rn,'./SimpleHelpCopy':simple,'../i18n/SecureVoteLanguageSelector':{default:()=>null,__esModule:true}}).default;
 const calls=[];const settings={clearVoice:()=>calls.push('stop'),speakText:text=>calls.push(text),speechStatus:'idle',speechProgress:{status:'idle'},assistanceMode:'reader',setAssistanceMode:()=>{},screenReader:false,textScale:1,highContrast:false,haptics:false,setHaptics:()=>{},hapticsAvailable:false,feedback:()=>{},voices:[],voiceCopy:{}};
 const previous=global.document;global.document={activeElement:null};let view;
 try{
  await act(async()=>{view=renderer.create(React.createElement(help,{open:true,onClose:()=>{},language:'en',settings}));});
  const press=async label=>{const b=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel===label);assert.equal(b.length,1,label);assert.notEqual(b[0].props.disabled,true);await act(async()=>b[0].props.onPress());};
  await press('Help for blind users');await press('Try a practice vote');
  let review=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel==='Review choice')[0];assert.equal(review.props.disabled,true);
  await press('Candidates A');review=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel==='Review choice')[0];assert.equal(review.props.disabled,false);
  assert.equal(view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel==='Confirm practice choice').length,0);
  await press('Review choice');await press('Confirm practice choice');
  assert.ok(JSON.stringify(view.toJSON()).includes('Practice finished. No real vote was submitted.'));
  assert.ok(calls.every(x=>x==='stop'));
 }finally{if(view)await act(async()=>view.unmount());global.document=previous;}
});
test('face instruction highlights the real current word and rejects old text',()=>{
 const face=evaluate('src/accessibility/GuidedFaceCheck.js',{react:React,'react-native':rn,'@expo/vector-icons':{},'../i18n/SecureVoteI18n':i18n,'../i18n/SecureVoteLanguageSelector':{},'./AccessibilitySettings':{},'./SimpleHelpCopy':simple,'./VoterAssistancePolicy':policy,'./VoterAssistanceCopy':copy,'./FaceCheckCopy':{}});
 assert.deepEqual(face.spokenParts('Hold still.',{text:'Hold still.',status:'speaking',timing:'word',start:5,end:10}),['Hold ','still','.']);
 assert.equal(face.spokenParts('Hold still.',{text:'old',status:'speaking',timing:'word',start:5,end:10}),null);
});
test('tutorial playback can stop in reader mode and reports a failed video',async()=>{
 const Help=evaluate('src/accessibility/SimpleHelpPanel.js',{react:React,'react-native':rn,'./SimpleHelpCopy':simple,'../i18n/SecureVoteLanguageSelector':{default:()=>null,__esModule:true}}).default;
 const calls=[];const settings={clearVoice:()=>{},speakText:text=>calls.push(text),speechStatus:'idle',speechProgress:{status:'idle'},assistanceMode:'reader',screenReader:false,textScale:1,highContrast:false,voices:[],voiceCopy:{}};
 const previous=global.document;global.document={activeElement:null};let view;
 try{
  await act(async()=>{view=renderer.create(React.createElement(Help,{open:true,onClose:()=>{},language:'en',settings}));});
  const press=async label=>{const b=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel===label);assert.equal(b.length,1);await act(async()=>b[0].props.onPress());};
  await press('▶ Watch a demo');await press('Watch a demo');assert.equal(calls.length,0);
  await act(async()=>view.root.findByType('video').props.onPlay());
  assert.equal(view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel==='Stop').length,1);
  await press('Stop');await act(async()=>view.root.findByType('video').props.onError());
  assert.ok(JSON.stringify(view.toJSON()).includes('The video could not play.'));
 }finally{if(view)await act(async()=>view.unmount());global.document=previous;}
});
