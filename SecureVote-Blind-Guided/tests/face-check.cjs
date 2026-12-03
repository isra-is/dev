const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),{createRequire}=require('module');
const req=createRequire(process.env.SECUREVOTE_TEST_PACKAGE || (fs.existsSync(path.join(__dirname,'../test-runtime/node_modules')) ? path.join(__dirname,'../test-runtime/package.json') : path.resolve('face-upgrade/test-runtime/package.json')));
const React=req('react'),renderer=req('react-test-renderer'),babel=req('@babel/core'),{act}=renderer;
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'../release');
function evaluate(relative,deps={}) {
 let source=fs.readFileSync(path.join(root,relative),'utf8').replace(/return import\([\s\S]*?\);/, "return Promise.resolve(require('test-vision'));");
 const code=babel.transformSync(source,{plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')],babelrc:false,configFile:false}).code;
 const module={exports:{}};new Function('require','module','exports',code)(name=>{if(!(name in deps))throw Error('Missing dependency '+name);return deps[name]},module,module.exports);return module.exports;
}
const policy=evaluate('src/security/FaceCheckPolicy.js');
const guide=evaluate('src/accessibility/GuideCopy.js');
const copy=evaluate('src/accessibility/FaceCheckCopy.js',{'./GuideCopy':guide});
const directionSource=fs.readFileSync(path.join(__dirname,'fixtures/CameraGuidance.js'),'utf8');
const direction=new Function(directionSource.slice(directionSource.indexOf('export function cameraDirection'),directionSource.indexOf('export function useCameraGuidance')).replace('export ','')+';return cameraDirection;')();
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};}
function points(yaw=0){const p=Array.from({length:478},()=>({x:.5,y:.5}));p[0]={x:.3,y:.2};p[2]={x:.7,y:.8};p[234]={x:.35,y:.5};p[454]={x:.65,y:.5};p[1]={x:.5+yaw*.3,y:.5};return p;}
async function fixture({postOtp=false,enrolled=true,denied=false}={}){
 let now=100,frame=0,faces=1,blink=0,yaw=0,brightness=120,props,calls=[],reply=true,pending=null,node,latestSignal;
 const rafs=new Map(),intervals=new Map(),listeners={},navEvents={};let ids=0;
 const restore={};for(const key of ['performance','document','navigator','window','fetch','requestAnimationFrame','cancelAnimationFrame','setInterval','clearInterval'])restore[key]=Object.getOwnPropertyDescriptor(global,key);
 const set=(key,value)=>Object.defineProperty(global,key,{configurable:true,writable:true,value});
 set('performance',{now:()=>now});
 const canvas=()=>({width:640,height:480,getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(4096).fill(brightness)})})});
 set('document',{hidden:false,createElement:canvas,addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:k=>delete listeners[k]});
 set('window',{location:{origin:'https://test.invalid'}});
 const track={readyState:'live',enabled:true,muted:false,stop(){this.readyState='ended'},getSettings:()=>({})};
 const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
 const video={currentTime:0,videoWidth:640,videoHeight:480,readyState:4,paused:false,ended:false,srcObject:null,play:async()=>{}};
 set('navigator',{mediaDevices:{getUserMedia:async()=>{if(denied)throw Object.assign(Error('Denied'),{name:'NotAllowedError'});track.readyState='live';return stream},enumerateDevices:async()=>[]}});
 set('requestAnimationFrame',fn=>{const id=++ids;rafs.set(id,fn);return id});set('cancelAnimationFrame',id=>rafs.delete(id));
 set('setInterval',fn=>{const id=++ids;intervals.set(id,fn);return id});set('clearInterval',id=>intervals.delete(id));
 const status=()=>({verified_voter:true,enrolled,identity_reference_ready:true});
 const json=data=>({ok:true,status:200,json:async()=>data});
 set('fetch',async(url,options={})=>{
  if(!options.method)return json(status());
  calls.push({url,body:JSON.parse(options.body)}); latestSignal=options.signal;
  if(pending)return await pending.promise;
  if(url.endsWith('/face-enrollment')){enrolled=true;return json(status())}
  return json({face_signal_match:reply,similarity:reply?.81:.4,threshold:.72});
 });
 const navigation={isFocused:()=>true,addListener:(key,fn)=>{navEvents[key]=fn;return()=>delete navEvents[key]},reset:value=>calls.push({navigation:value}),goBack:()=>calls.push({back:true}),replace:(...args)=>calls.push({replace:args})};
 function View(p){props=p;return React.createElement('video',{ref:p.videoRef})}
 const sample=()=>Array.from({length:1024},(_,i)=>i===0?1:0);
 const Screen=evaluate('src/screens/FaceEnrollmentScreen.js',{
  react:React,'react-native':{Platform:{OS:'web'}},'../accessibility/CameraGuidance':{cameraDirection:direction},'../accessibility/GuidedFaceCheck':{default:View,__esModule:true},'../security/FaceCheckPolicy':policy,
  '@react-native-async-storage/async-storage':{default:{getItem:async()=> 'session',removeItem:async()=>{}},__esModule:true},'../config/api':{API:'https://test.invalid'},
  '../security/FaceCaptureV2':{createFaceEngine:async()=>({}),extractFaceImage:async()=>sample(),clearFaceSamples:s=>s?.forEach(a=>a.fill(0)),captureFaceSamples:async options=>{assert.equal(options.isCancelled(),false);options.onProgress('Clear capture 3 of 3.');return[sample(),sample(),sample()]}},
  'test-vision':{FilesetResolver:{forVisionTasks:async()=>({})},FaceLandmarker:{createFromOptions:async()=>({close(){},detectForVideo:()=>({faceLandmarks:Array.from({length:faces},()=>points(yaw)),faceBlendshapes:[{categories:[{categoryName:'eyeBlinkLeft',score:blink},{categoryName:'eyeBlinkRight',score:blink}]}]})})}},
 }).default;
 await act(async()=>{node=renderer.create(React.createElement(Screen,{navigation,route:{params:{postOtpVerification:postOtp}}}),{createNodeMock:n=>n.type==='video'?video:{}})});
 const tick=async(options={})=>{faces=options.faces??faces;blink=options.blink??blink;yaw=options.yaw??yaw;brightness=options.brightness??brightness;now+=options.advance??200;if(options.fresh!==false)video.currentTime=++frame;
 await act(async()=>{const current=[...rafs.values()];rafs.clear();current.forEach(fn=>fn(now));[...intervals.values()].forEach(fn=>fn())});};
 const times=async(n,args)=>{for(let i=0;i<n;i++)await tick(args)};
 const start=async()=>{assert.ok(props.action, JSON.stringify({cue:props.cue,details:props.details,ready:props.ready}));await act(async()=>props.action())};
 const sequence=async()=>{await start();await times(11,{yaw:0,blink:0});await times(3,{blink:0});await times(2,{blink:.8});await times(2,{blink:0});await times(4,{yaw:.1});await times(4,{yaw:0});await times(4,{yaw:-.1});};
 return{get view(){return props},calls,video,track,tick,times,start,sequence,json,setReply:value=>reply=value,setPending:()=>{pending=deferred();return pending},signal:()=>latestSignal,
  async press(){await act(async()=>{void props.action?.()})},async cancel(){await act(async()=>props.onCancel?.())},async resolve(d,data){await act(async()=>d.resolve(json(data)))},
  async hidden(){await act(async()=>{document.hidden=true;listeners.visibilitychange()})},async blur(){await act(async()=>navEvents.blur())},
  async close(){await act(async()=>node.unmount());for(const[key,desc]of Object.entries(restore)){if(desc)Object.defineProperty(global,key,desc);else delete global[key]}}};
}

test('ring counts accepted checks; movement completion alone is not identity success',async()=>{const f=await fixture();try{assert.equal(f.view.progress,0);await f.sequence();assert.equal(f.view.progress,5);assert.equal(f.view.matched,false);assert.equal(f.view.actionKey,'compare');await f.press();assert.equal(f.view.progress,6);assert.equal(f.view.matched,true);assert.equal(f.calls[0].body.embeddings.length,3);assert.equal('candidate_id'in f.calls[0].body,false)}finally{await f.close()}});
test('server mismatch has retry, no Continue or fallback approval',async()=>{const f=await fixture({postOtp:true});try{f.setReply(false);await f.sequence();assert.equal(f.view.matched,false);assert.equal(f.view.cue,'mismatch');assert.equal(f.view.actionKey,'retry');assert.equal(f.calls.some(x=>x.navigation),false)}finally{await f.close()}});
test('truthy nonboolean server result cannot approve a face',async()=>{const f=await fixture();try{await f.sequence();f.setReply('true');await f.press();assert.equal(f.view.matched,false)}finally{await f.close()}});
test('two faces during a pending match discard late success and reset progress',async()=>{const f=await fixture();try{await f.sequence();const d=f.setPending();await f.press();await f.tick({faces:2});assert.equal(f.view.progress,0);assert.equal(f.view.cue,'multiple');assert.equal(f.signal().aborted,true);await f.resolve(d,{face_signal_match:true});await f.tick({faces:1});assert.equal(f.view.matched,false);assert.equal(f.view.actionKey,'retry')}finally{await f.close()}});
test('cancelled enrollment does not apply late server enrollment response',async()=>{const f=await fixture({enrolled:false});try{await f.sequence();assert.equal(f.view.actionKey,'enroll');const d=f.setPending();await f.press();await f.cancel();await f.resolve(d,{enrolled:true,verified_voter:true,identity_reference_ready:true});assert.equal(f.view.matched,false);assert.equal(f.view.progress,0);assert.equal(f.view.actionKey,'retry')}finally{await f.close()}});
test('backgrounding revokes a displayed match',async()=>{const f=await fixture({postOtp:true});try{await f.sequence();assert.equal(f.view.matched,true);await f.hidden();assert.equal(f.view.matched,false);assert.equal(f.view.progress,0)}finally{await f.close()}});
test('frozen video and ended camera require a new attempt',async()=>{const f=await fixture();try{await f.start();await f.tick();await f.tick({fresh:false,advance:1901});assert.equal(f.view.cue,'interrupted');await f.start();f.track.readyState='ended';await f.tick();assert.equal(f.view.progress,0);assert.equal(f.view.matched,false)}finally{await f.close()}});
test('dark capture gets specific guidance and cannot advance calibration',async()=>{const f=await fixture();try{await f.start();await f.times(14,{brightness:2});assert.equal(f.view.cue,'dark');assert.equal(f.view.progress,0);await f.times(13,{brightness:120});assert.equal(f.view.progress,1)}finally{await f.close()}});
test('camera permission denial offers retry without a start action',async()=>{const f=await fixture({denied:true});try{assert.equal(f.view.cue,'permission');assert.ok(f.view.onRetryCamera);assert.equal(f.view.action,null)}finally{await f.close()}});
test('navigation away stops the camera and invalidates the attempt',async()=>{const f=await fixture();try{await f.start();await f.blur();assert.equal(f.track.readyState,'ended');assert.equal(f.view.progress,0)}finally{await f.close()}});
test('all seven languages provide complete face actions, recovery and directions',()=>{for(const language of ['en','hi','kn','ur','ml','ta','te']){const c=copy.faceCopy(language);for(const key of ['title','intro','privacy','recovery','retry','blink','multiple','capturing','permission','interrupted'])assert.ok(c[key]);if(language!=='en')assert.notEqual(c.title,copy.faceCopy('en').title)}});
test('light measurement handles dark, overexposed, normal and missing pixels',()=>{assert.equal(policy.lightCueFromPixels([0,0,0,255]),'dark');assert.equal(policy.lightCueFromPixels([255,255,255,255]),'bright');assert.equal(policy.lightCueFromPixels([100,100,100,255]),null);assert.equal(policy.lightCueFromPixels([]),null)});
test('attempt generation cannot reuse approvals across interruptions',()=>{const a=policy.createFaceAttempt();const s=a.start(0);a.observe(1,10);assert.equal(a.current(s),true);a.observe(2,20);a.start(30);assert.equal(a.current(s),false);assert.equal(a.healthy(2000,true),false)});

let a11y,lang='en';const no=()=>{};
const uiDeps={react:React,'react-native':{View:'View',Text:'Text',Pressable:'Pressable',SafeAreaView:'SafeAreaView',ScrollView:'ScrollView',ActivityIndicator:'Spinner',Platform:{OS:'web'},StyleSheet:{create:x=>x}},'@expo/vector-icons':{Ionicons:'Icon'},'../i18n/SecureVoteI18n':{useSecureVoteI18n:()=>({language:lang})},'../i18n/SecureVoteLanguageSelector':{default:()=>null,__esModule:true},'./AccessibilitySettings':{useAccessibility:()=>a11y},'./FaceCheckCopy':copy};
uiDeps['./InPageReading']={GuidedPage:({children})=>children,GuidedPressable:'Pressable'};
uiDeps['./BlindCopy']=evaluate('src/accessibility/BlindCopy.js',{'./GuideCopy':guide});
const ui=evaluate('src/accessibility/GuidedFaceCheck.js',uiDeps);
test('word highlight uses actual offsets, rejects stale timing and supports Unicode',()=>{const text='ನಿಮ್ಮ ಮುಖ ನೋಡಿ';const start=text.indexOf('ಮುಖ'),end=start+'ಮುಖ'.length;assert.deepEqual(ui.spokenParts(text,{text,status:'speaking',timing:'word',start:start,end:end}),['ನಿಮ್ಮ ','ಮುಖ',' ನೋಡಿ']);assert.equal(ui.spokenParts(text,{text:'old',status:'speaking',timing:'word',start:0,end:2}),null);assert.equal(ui.spokenParts(text,{text,status:'speaking',timing:'estimated',start:0,end:2}),null)});
test('rendered UI has one instruction, real progress and working listen/stop/help controls',async()=>{const calls=[];a11y={blind:{enabled:false,setup:false,vibrate:no},speakGuide:no,feedback:no,assistanceMode:'voice',setAssistanceMode:no,textScale:2,highContrast:true,guideEnabled:false,setGuideEnabled:x=>calls.push(['enabled',x]),settingsOpen:false,openAccessibility:()=>calls.push(['settings']),speakText:x=>calls.push(['speak',x]),clearVoice:no,setPageReaderOwner:no,speechProgress:{},voiceError:null};let view;
try{await act(async()=>{view=renderer.create(React.createElement(ui.default,{navigation:{goBack:no},videoRef:{current:null},cue:'blink',progress:1,ready:true,action:no,actionKey:'start'}))});
 assert.equal(view.root.findAllByProps({testID:'face-instruction'}).length,1);assert.equal(view.root.findByProps({accessibilityRole:'progressbar'}).props.accessibilityValue.now,1);
 await act(async()=>view.root.findByProps({testID:'face-listen'}).props.onPress());assert.ok(calls.some(x=>x[0]==='speak'&&x[1]===copy.faceCopy('en').blink));
 await act(async()=>view.root.findByProps({testID:'face-stop'}).props.onPress());assert.ok(calls.some(x=>x[0]==='enabled'&&x[1]===false));
 const primary=view.root.findByProps({testID:'face-primary'});assert.equal(primary.props.accessibilityRole,'button');
 for(const language of ['hi','kn','ur','ml','ta','te']){lang=language;await act(async()=>view.update(React.createElement(ui.default,{navigation:{goBack:no},videoRef:{current:null},cue:'dark',progress:0,ready:false})));assert.ok(JSON.stringify(view.toJSON()).includes(copy.faceCopy(language).dark));}
}finally{lang='en';await act(async()=>view?.unmount())}});
const {compareBatch}=require(path.join(__dirname,'fixtures/face_sample_policy.cjs'));
test('unchanged backend rejects unrelated and mixed synthetic face descriptors',()=>{const a=Array(1024).fill(0),b=Array(1024).fill(0);a[0]=1;b[1]=1;assert.equal(compareBatch([a,a,a],[a],.72).face_signal_match,true);assert.equal(compareBatch([b,b,b],[a],.72).face_signal_match,false);assert.equal(compareBatch([a,a,b],[a],.72).face_signal_match,false)});
test('unchanged matching threshold rejects synthetic score below 0.72',()=>{const a=Array(1024).fill(0),near=Array(1024).fill(0);a[0]=1;near[0]=.69;near[1]=Math.sqrt(1-.69**2);assert.equal(compareBatch([near,near,near],[a],.72).face_signal_match,false)});
test('first enrollment retains explicit consent and then runs the post-login comparison',async()=>{const f=await fixture({enrolled:false,postOtp:true});try{await f.sequence();assert.equal(f.view.actionKey,'enroll');assert.equal(f.calls.length,0);await f.press();assert.equal(f.calls.length,2);assert.ok(f.calls[0].url.endsWith('/face-enrollment'));assert.ok(f.calls[1].url.endsWith('/verify'));assert.equal(f.view.matched,true);assert.equal(f.view.actionKey,'continue')}finally{await f.close()}});
test('separate mode speaks positioning even with normal guidance off and never calls the normal narrator',async()=>{const spoken=[],vibrations=[];a11y={blind:{enabled:true,setup:false,vibrate:kind=>vibrations.push(kind)},speakGuide:text=>spoken.push(text),textScale:1,highContrast:false,guideEnabled:false,setGuideEnabled:no,settingsOpen:false,openAccessibility:no,speakText:()=>assert.fail('normal narrator must stay silent in separate mode'),clearVoice:no,setPageReaderOwner:no,speechProgress:{}};let view;try{await act(async()=>{view=renderer.create(React.createElement(ui.default,{navigation:{goBack:no},videoRef:{current:null},cue:'hold',progress:0,ready:true,action:no,actionKey:'start'}))});await act(async()=>new Promise(resolve=>setTimeout(resolve,370)));assert.equal(vibrations.at(-1),'position');assert.ok(spoken.at(-1).includes('Identity verification is still required'));assert.equal(view.root.findAllByProps({testID:'face-listen'}).length,0);}finally{await act(async()=>view?.unmount())}});
