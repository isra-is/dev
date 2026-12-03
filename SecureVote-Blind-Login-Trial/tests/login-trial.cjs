const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{createRequire}=require('module');
const req=createRequire(process.env.SECUREVOTE_TEST_PACKAGE||(fs.existsSync(path.join(__dirname,'../test-runtime/node_modules'))?path.join(__dirname,'../test-runtime/package.json'):path.resolve('face-upgrade/test-runtime/package.json')));
const React=req('react'),renderer=req('react-test-renderer'),{act}=renderer,babel=req('@babel/core');global.IS_REACT_ACT_ENVIRONMENT=true;
const release=path.join(__dirname,'../release');
function evaluate(file,deps={}){const js=babel.transformSync(fs.readFileSync(path.join(release,file),'utf8'),{plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')],babelrc:false,configFile:false}).code;const m={exports:{}};new Function('require','module','exports',js)(name=>{assert.ok(name in deps,'Unexpected import '+name);return deps[name]},m,m.exports);return m.exports;}
const copy=evaluate('src/accessibility/BlindLoginTrialCopy.js');
const rn={Platform:{OS:'web'}};for(const n of ['ActivityIndicator','KeyboardAvoidingView','Pressable','ScrollView','Text','TextInput','View'])rn[n]=n;
rn.Modal=({visible,children,...props})=>visible?React.createElement('Modal',props,children):null;
const labels={identifier:'Mobile number or email',password:'Password',otpLabel:'Verification code',voterLogin:'Voter Login',verifyContinue:'Verify and Continue'};
async function harness(options={}){
 let env={language:'en',phase:'credentials',identifier:'',password:'',otp:'',submitting:false,error:'',reader:false,settingsOpen:false,...options},view,refresh,blur;
 const spoken=[],stops=[],guides=[],focus=[],submits=[];const api={guideEnabled:options.guideEnabled??true,textScale:1,speakText:(text,config)=>{spoken.push(text);assert.deepEqual(config,{force:true,inline:true});},clearVoice:()=>stops.push('stop'),setGuideEnabled:value=>{api.guideEnabled=value;guides.push(value);}};
 const navigation={addListener:(name,fn)=>{if(name==='blur')blur=fn;return()=>{blur=null}}};
 const Trial=evaluate('src/accessibility/BlindLoginTrial.js',{react:React,'react-native':rn,'./AccessibilitySettings':{useAccessibility:()=>({...api,settingsOpen:env.settingsOpen,screenReader:env.reader})},'./InPageReading':{usePageGuide:()=>({screenReader:env.reader})},'../i18n/SecureVoteI18n':{useSecureVoteI18n:()=>({language:env.language})},'./BlindLoginTrialCopy':copy}).default;
 function App(){const [,update]=React.useState(0);refresh=()=>update(n=>n+1);const change=key=>value=>{env[key]=value;refresh();};return React.createElement(Trial,{navigation,copy:labels,phase:env.phase,identifier:env.identifier,password:env.password,otp:env.otp,submitting:env.submitting,error:env.error,onIdentifier:change('identifier'),onPassword:change('password'),onOtp:change('otp'),onSubmit:()=>{submits.push(env.phase);return options.onSubmit?.();}});}
 await act(async()=>{view=renderer.create(React.createElement(App),{createNodeMock:element=>({focus:()=>focus.push(element.props.accessibilityLabel)})});});
 const button=label=>{const a=view.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel===label);assert.equal(a.length,1,label);return a[0];};
 return {env,view,spoken,stops,guides,focus,submits,button,async press(label){const b=button(label);assert.notEqual(b.props.disabled,true,label+' disabled');await act(async()=>b.props.onPress());},async input(value){await act(async()=>view.root.findByType('TextInput').props.onChangeText(value));},async update(data){await act(async()=>{Object.assign(env,data);refresh();});},async blur(){await act(async()=>blur());},async close(){await act(async()=>view.unmount());}};
}
test('inactive trial leaves ordinary guidance untouched; closing restores it',async()=>{
 const r=await harness();try{assert.equal(r.view.root.findAllByType('Modal').length,0);assert.deepEqual(r.spoken,[]);assert.deepEqual(r.guides,[]);await r.press('Help for blind users');assert.equal(r.guides.at(-1),false);assert.ok(r.spoken.at(-1).includes('bottom right'));await r.press('Close help');assert.equal(r.guides.at(-1),true);assert.equal(r.view.root.findAllByType('Modal').length,0);}finally{await r.close();}
});
test('Next and keyboard enter only navigate; secrets never enter app speech',async()=>{
 const r=await harness();try{await r.press('Help for blind users');await r.press('Next');assert.equal(r.view.root.findByType('TextInput').props.accessibilityLabel,labels.identifier);await r.input('demo@example.com');await r.press('Next');let input=r.view.root.findByType('TextInput');assert.equal(input.props.secureTextEntry,true);await r.input('PRIVATE-PASSWORD');await act(async()=>input.props.onSubmitEditing());assert.equal(r.view.root.findAllByType('TextInput').length,0);assert.deepEqual(r.submits,[]);await r.press('Repeat');await r.press('Back');assert.equal(r.view.root.findByType('TextInput').props.value,'PRIVATE-PASSWORD');assert.ok(!r.spoken.join(' ').includes('PRIVATE-PASSWORD'));assert.ok(!r.spoken.join(' ').includes('demo@example.com'));assert.deepEqual(r.submits,[]);}finally{await r.close();}
});
test('only explicit Login calls existing submission, with duplicate activation blocked',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve);const r=await harness({identifier:'sample',password:'SECRET',onSubmit:()=>pending});try{await r.press('Help for blind users');await r.press('Next');await r.press('Next');const submit=r.button('Voter Login');await act(async()=>{submit.props.onPress();submit.props.onPress();});assert.deepEqual(r.submits,['credentials']);await act(async()=>release());}finally{await r.close();}
});
test('OTP starts at the code field, validates length, stays masked and is never spoken',async()=>{
 const r=await harness({identifier:'sample',password:'SECRET'});try{await r.press('Help for blind users');await r.press('Next');await r.press('Next');await r.update({phase:'otp',password:''});let input=r.view.root.findByType('TextInput');assert.equal(input.props.accessibilityLabel,labels.otpLabel);assert.equal(input.props.secureTextEntry,true);await r.input('12a');await r.press('Next');assert.equal(r.env.otp,'12');assert.equal(r.view.root.findAllByType('TextInput').length,1);await r.input('987654extra');await r.press('Next');await r.press('Repeat');assert.equal(r.submits.length,0);assert.ok(!r.spoken.join(' ').includes('987654'));await r.press('Verify and Continue');assert.deepEqual(r.submits,['otp']);}finally{await r.close();}
});
test('screen-reader users receive focusable controls without a competing app voice',async()=>{
 const r=await harness({reader:true});try{await r.press('Help for blind users');await r.press('Repeat');assert.deepEqual(r.spoken,[]);await act(async()=>r.view.root.findByType('Modal').props.onShow());assert.ok(r.focus.includes(labels.identifier));assert.equal(r.view.root.findAllByType('TextInput').length,1);}finally{await r.close();}
});
test('navigation blur stops narration, closes trial and restores previous off preference',async()=>{
 const r=await harness({guideEnabled:false});try{await r.press('Help for blind users');const count=r.stops.length;await r.blur();assert.ok(r.stops.length>count);assert.equal(r.guides.at(-1),false);assert.equal(r.view.root.findAllByType('Modal').length,0);}finally{await r.close();}
});
test('request in progress disables movement and never causes automatic submission',async()=>{
 const r=await harness();try{await r.press('Help for blind users');await r.update({submitting:true});assert.equal(r.button('Next').props.disabled,true);assert.equal(r.view.root.findByType('TextInput').props.editable,false);await r.press('Repeat');assert.equal(r.spoken.at(-1),copy.blindLoginTrialCopy('en').waiting);assert.deepEqual(r.submits,[]);}finally{await r.close();}
});
test('errors use fixed spoken help and typed input survives close/reopen',async()=>{
 const r=await harness({identifier:'sample'});try{await r.press('Help for blind users');await r.update({error:'Unexpected server text SECRET'});assert.ok(!r.spoken.join(' ').includes('SECRET'));assert.ok(r.spoken.at(-1).includes('could not continue'));await r.press('Close help');await r.press('Help for blind users');assert.equal(r.view.root.findByType('TextInput').props.value,'sample');await r.update({settingsOpen:true});assert.equal(r.view.root.findAllByType('Modal').length,0);}finally{await r.close();}
});
test('all seven languages include complete non-English guidance and no screen-reader setup demand',()=>{
 for(const lang of ['en','hi','kn','ur','ml','ta','te']){const c=copy.blindLoginTrialCopy(lang);assert.equal(Object.keys(c).length,16);assert.ok(Object.values(c).every(x=>typeof x==='string'&&x.length>0));assert.ok(!JSON.stringify(c).includes('VoiceOver'));if(lang!=='en')assert.notEqual(c.identifier,copy.blindLoginTrialCopy('en').identifier);}
});
test('login integration is strictly additive: original authentication and UI source preserved',()=>{
 const source=fs.readFileSync(path.join(release,'src/screens/LoginScreen.js'),'utf8');
 const clean=source.replace("import BlindLoginTrial from '../accessibility/BlindLoginTrial';\n",'').replace(/            <BlindLoginTrial[^\n]+\/>\n\n/,'');
 const hash=require('node:crypto').createHash('sha256').update(clean).digest('hex');
 assert.equal(hash,'1d6f1f59f98ea19ce44c9dc00e8d712a8ade01b4a342d3bddb55b966eb0d205d');
 const component=fs.readFileSync(path.join(release,'src/accessibility/BlindLoginTrial.js'),'utf8');assert.doesNotMatch(component,/\bfetch\s*\(|AsyncStorage|setVoiceGuidanceEnabled|setAssistanceMode/);
});
