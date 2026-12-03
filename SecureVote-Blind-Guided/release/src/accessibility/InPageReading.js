import BlindGuide,{useBlindPage,BlindLauncher} from './BlindGuide';
import React,{createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,forwardRef} from 'react';
import {AccessibilityInfo,Platform,Pressable,Text as NativeText,TextInput as NativeInput,View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {guideCopy} from './GuideCopy';
const Context=createContext(null),Region=createContext(null);
export function plainText(children){return React.Children.toArray(children).map(child=>typeof child==='string'||typeof child==='number'?String(child):React.isValidElement(child)?plainText(child.props.children):'').join('').replace(/\s+/g,' ').trim();}
export function isReadable(text){return !!text&&text!=='SecureVote'&&!/^[\s•●*·.\-]+$/.test(text)&&!/^[a-f\d]{24,}$/i.test(text)&&text.length<12000;}
function visible(item){
 if(Platform.OS!=='web')return true;
 const node=item.node?.();if(!node?.isConnected||!node.getClientRects?.().length)return false;
 const modal=typeof document!=='undefined'?document.querySelector?.('[aria-modal="true"]'):null;if(modal&&!modal.contains(node))return false;
 for(let el=node;el;el=el.parentElement){if(el.getAttribute?.('aria-hidden')==='true'||el.hasAttribute?.('inert'))return false;}return true;
}
function inOrder(a,b){const x=a[1].node?.(),y=b[1].node?.();if(x?.compareDocumentPosition&&y){const p=x.compareDocumentPosition(y);if(p&4)return -1;if(p&2)return 1;}return(a[1].order||0)-(b[1].order||0);}
export function chooseGuideStep(entries,finished=new Set()){return entries.filter(([id,item])=>item.kind==='step'&&!item.disabled&&!item.complete&&!finished.has(id)).sort(inOrder)[0]||null;}
const highlight=Platform.OS==='web'?{outlineWidth:3,outlineStyle:'solid',outlineColor:'#A45200',outlineOffset:4}:{borderWidth:3,borderColor:'#A45200'};
export function GuidedPage({children,navigation,hideNormalControls=false}){
 const {language}=useSecureVoteI18n();
 const {speakText,clearVoice,speechProgress,textScale,highContrast,voiceError,setPageReaderOwner,guideEnabled,setGuideEnabled,settingsOpen,openAccessibility,blind,speakGuide}=useAccessibility();
 const owner=useId(),items=useRef(new Map()),finished=useRef(new Set()),focused=useRef(!navigation?.isFocused||navigation.isFocused()),activeRef=useRef(null),timer=useRef(null),reconcileRef=useRef(()=>{}),typing=useRef(null),readPlan=useRef([]);
 const enabled=useRef(guideEnabled),settings=useRef(settingsOpen),[active,setActive]=useState(null),[screenReader,setScreenReader]=useState(false);
 const screenReaderRef=useRef(false);screenReaderRef.current=screenReader;enabled.current=guideEnabled;settings.current=settingsOpen;
 const copy=guideCopy(language);
 const [revision,setRevision]=useState(0);
 const say=useCallback(text=>{if(!screenReaderRef.current)void speakText(text,{force:true,inline:true});},[speakText]);
 const show=useCallback((entry,force=false)=>{
  if(!entry||!focused.current||settings.current)return;const [id,item]=entry;if(item.disabled||!visible(item))return;
  const text=item.prompt||item.text;if(!force&&activeRef.current?.id===id&&activeRef.current?.text===text)return;
  readPlan.current=[];activeRef.current={id,text};setActive({id,text});
  if(Platform.OS==='web')item.node?.()?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'auto'});
  if(text)say(text);
 },[say]);
 const schedule=useCallback(()=>{clearTimeout(timer.current);timer.current=setTimeout(()=>reconcileRef.current(),100);},[]);
 const register=useCallback((id,item)=>{items.current.set(id,item);setRevision(n=>n+1);schedule();return()=>{items.current.delete(id);setRevision(n=>n+1);if(readPlan.current.some(part=>part.id===id)){readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();}schedule();};},[schedule,clearVoice]);
 const ordered=useCallback(()=>Array.from(items.current.entries()).map(([id,v])=>[id,{...v,...v.meta?.()}]).filter(([,v])=>visible(v)).sort(inOrder),[]);
 const getItem=useCallback(id=>{const item=items.current.get(id);return item?{...item,...item.meta?.()}:null;},[]);
 const isFocused=useCallback(()=>focused.current,[]);
 const blindController=useBlindPage({entries:ordered,getItem,revision,focused:isFocused});
 reconcileRef.current=()=>{
  if(blind.state.current.enabled||blind.state.current.setup||!enabled.current||!focused.current||settings.current||typing.current||readPlan.current.length)return;
  const current=items.current.get(activeRef.current?.id);
  if(current?.kind==='step'&&!current.complete&&!current.disabled&&!finished.current.has(activeRef.current.id)&&visible(current))return;
  const step=chooseGuideStep(ordered(),finished.current);
  if(step)show(step);else if(activeRef.current){activeRef.current=null;setActive(null);clearVoice();}
 };
 const stop=useCallback(()=>{setGuideEnabled(false);enabled.current=false;clearTimeout(timer.current);readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();},[setGuideEnabled,clearVoice]);
 useEffect(()=>{
  const focus=()=>{focused.current=true;setPageReaderOwner(owner);schedule();};
  const blur=()=>{focused.current=false;typing.current=null;clearTimeout(timer.current);readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();setPageReaderOwner(value=>value===owner?null:value);};
  if(focused.current)focus();const a=navigation?.addListener?.('focus',focus),b=navigation?.addListener?.('blur',blur);
  return()=>{a?.();b?.();blur();};
 },[navigation,owner,setPageReaderOwner,clearVoice,schedule]);
 useEffect(()=>{
  let alive=true;if(Platform.OS!=='web'){
   AccessibilityInfo.isScreenReaderEnabled().then(v=>{if(alive)setScreenReader(v);}).catch(()=>{});
   const sub=AccessibilityInfo.addEventListener('screenReaderChanged',v=>{setScreenReader(v);if(v)clearVoice();});
   return()=>{alive=false;sub?.remove?.();};
  }
 },[clearVoice]);
 useEffect(()=>{activeRef.current=null;setActive(null);readPlan.current=[];clearVoice();schedule();},[language,settingsOpen,clearVoice,schedule]);
 useEffect(()=>{if(guideEnabled)schedule();},[guideEnabled,schedule]);
 const focusTarget=useCallback(id=>{const item=items.current.get(id);if(!item)return;if(item.input)typing.current=id;if(blind.state.current.enabled)blindController.focus(id);else if(enabled.current)show([id,item]);},[show,blindController.focus]);
 const leaveTarget=useCallback((id,complete)=>{if(typing.current===id)typing.current=null;if(complete)finished.current.add(id);schedule();},[schedule]);
 const changedTarget=useCallback(id=>{finished.current.delete(id);},[]);
 const begin=()=>{setGuideEnabled(true);enabled.current=true;finished.current.clear();readPlan.current=[];const step=chooseGuideStep(ordered());if(step)show(step,true);};
 const readRegion=useCallback(region=>{
  const parts=ordered().filter(([,item])=>item.kind==='text'&&item.region===region);if(!parts.length)return;
  clearVoice();let text='';const plan=[];parts.forEach(([id,item])=>{if(text)text+='. ';plan.push({id,start:text.length,end:text.length+item.text.length});text+=item.text;});
  readPlan.current=plan;activeRef.current={id:parts[0][0],text,reading:true};setActive(activeRef.current);if(blind.state.current.enabled)void speakGuide(text,{manual:true});else say(text);
 },[ordered,clearVoice,say,speakGuide]);
 const interacted=useCallback(()=>{readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();schedule();},[clearVoice,schedule]);
 const repeat=()=>{if(activeRef.current?.text)say(activeRef.current.text);else if(enabled.current)reconcileRef.current();};
 const announce=useCallback(text=>{if(blind.state.current.enabled){blind.vibrate('error');blindController.say(text);return;}if(enabled.current&&focused.current&&!settings.current&&text){readPlan.current=[{id:'announcement',start:0,end:text.length}];activeRef.current={id:null,text};setActive(activeRef.current);say(text);}},[say,blindController.say]);
 const value=useMemo(()=>({register,active,progress:speechProgress,plan:readPlan.current,focusTarget,leaveTarget,changedTarget,readRegion,announce,interacted,blindController,blindEnabled:blind.enabled,enabled:guideEnabled,screenReader}),[register,active,speechProgress,focusTarget,leaveTarget,changedTarget,readRegion,announce,interacted,guideEnabled,screenReader,blind.enabled,blindController.step,blindController.request,blindController.activate]);
 const ink=highContrast?'#000':'#102A43';
 return <Context.Provider value={value}><View nativeID={'securevote-guide-'+owner} style={{flex:1}}><BlindLauncher/>{children}{blind.enabled?<BlindGuide controller={blindController}/>:hideNormalControls?null:<View style={{padding:8,backgroundColor:'#FFF',borderTopWidth:1,borderColor:'#B6C5D6'}}>
  {voiceError?<NativeText accessibilityRole="alert" style={{color:'#B42318',fontSize:14*textScale}}>{voiceError}</NativeText>:null}
  <View style={{flexDirection:language==='ur'?'row-reverse':'row',flexWrap:'wrap',gap:8,justifyContent:'center'}}>
   {[{label:copy.start,action:begin,primary:true},{label:copy.repeat,action:repeat},{label:copy.stop,action:stop},{label:copy.settings,action:openAccessibility}].map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.action} style={{minHeight:44,minWidth:44,paddingHorizontal:14,paddingVertical:10,borderWidth:1,borderRadius:10,borderColor:item.primary?'#1769E8':ink,backgroundColor:item.primary?'#1769E8':'#FFF',justifyContent:'center'}}><NativeText style={{fontSize:14*textScale,color:item.primary?'#FFF':ink,fontWeight:'600'}}>{item.label}</NativeText></Pressable>)}
  </View></View>}</View></Context.Provider>;
}
export function usePageGuide(){return useContext(Context);}
// Existing alert semantics serve screen readers; the app narrator speaks errors in gesture mode.
export function BlindAnnouncement({text}) {
 const context=useContext(Context),{blind}=useAccessibility(),{language}=useSecureVoteI18n();
 const say=context?.blindController?.say;
 useEffect(()=>{
  if(!text||!blind.enabled||blind.setup||blind.reader||!say)return;
  const timer=setTimeout(()=>{blind.vibrate('error');say(String(text));},180);
  return()=>clearTimeout(timer);
 },[text,blind.enabled,blind.setup,blind.reader,language,say]);
 return null;
}
function useTarget({guideKey,guideLabel,guideComplete,guideDisabled,input=false,node,meta={}}){
 const context=useContext(Context),{language}=useSecureVoteI18n(),id=useId(),copy=guideCopy(language);
 const latestMeta=useRef(meta);latestMeta.current=meta;
 const prompt=guideKey?[guideLabel,copy[guideKey]||copy.tap].filter(Boolean).join('. '):guideLabel,register=context?.register;
 useEffect(()=>{if(!register||!prompt)return;return register(id,{kind:guideKey?'step':'control',prompt,node,input,guideKey,meta:()=>latestMeta.current,complete:!!guideComplete,disabled:!!guideDisabled});},[register,id,guideKey,prompt,node,input,guideComplete,guideDisabled,meta.checked,meta.confirmKey,meta.blindText]);
 return {context,id,prompt,selected:context?.active?.id===id};
}
function assignRef(ref,node){if(typeof ref==='function')ref(node);else if(ref)ref.current=node;}
export const GuidedPressable=forwardRef(function GuidedPressable({guideKey,guideLabel,guideComplete,blindText,blindSkip=false,blindPrimary=false,blindConfirmKey,children,style,onFocus,onPress,...props},forwardedRef){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),label=guideLabel??(plainText(children)||props.accessibilityLabel);
 const {language:blindLanguage}=useSecureVoteI18n();
 const pressRef=useRef(onPress);pressRef.current=onPress;
 const invoke=useCallback(()=>pressRef.current?.(),[]);
 const {context,id,prompt,selected}=useTarget({guideKey,guideLabel:label,guideComplete,guideDisabled:props.disabled,node,meta:{activate:onPress?invoke:undefined,blindPrimary,skipBlind:blindSkip,blindText,confirmKey:blindConfirmKey,role:props.accessibilityRole,checked:props.accessibilityState?.checked,disabled:!!props.disabled||props.accessibilityState?.disabled===true,prompt:[props.accessibilityLabel||label,guideKey?guideCopy(blindLanguage)[guideKey]:''].filter(Boolean).join('. ')}});
 return <Pressable {...props} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} accessibilityLabel={props.accessibilityLabel||label} accessibilityHint={props.accessibilityHint||(guideKey?prompt:undefined)} style={state=>[typeof style==='function'?style(state):style,(selected||context?.blindController?.step?.id===id)?highlight:null]} onFocus={event=>{onFocus?.(event);context?.focusTarget(id);}} onPress={event=>{if(!props.disabled){if(context?.blindEnabled&&guideKey==='castVote'){context.blindController.request(id);return;}context?.interacted();onPress?.(event);}}}><Region.Provider value={null}>{children}</Region.Provider></Pressable>;
});
export const ReadingInput=forwardRef(function ReadingInput({guideKey,guideComplete,guideLabel,onFocus,onBlur,onChangeText,style,...props},forwardedRef){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),actualKey=guideKey||(props.secureTextEntry?'secret':'enter');
 const {context,id,prompt,selected}=useTarget({guideKey:actualKey,guideLabel:guideLabel||props.accessibilityLabel,guideComplete:false,guideDisabled:props.editable===false,input:true,node,meta:{input:true}});
 return <NativeInput {...props} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} accessibilityHint={props.accessibilityHint||prompt} style={[style,(selected||context?.blindController?.step?.id===id)?highlight:null]} onChangeText={value=>{context?.changedTarget(id);onChangeText?.(value);}} onFocus={event=>{onFocus?.(event);context?.focusTarget(id);}} onBlur={event=>{onBlur?.(event);context?.leaveTarget(id,guideComplete??(actualKey==='optional'||!!String(props.value||'').trim()));}}/>;
});
export function GuideTarget({guideKey,guideLabel,guideComplete,blindText,children,style,...props}){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),{selected}=useTarget({guideKey,guideLabel,guideComplete,node,meta:{blindText}});
 return <View {...props} ref={ref} style={[style,selected?highlight:null]}>{children}</View>;
}
export function ReadingRegion({id,children,...props}){return <Region.Provider value={id}><View {...props}>{children}</View></Region.Provider>;}
export function ListenButton({target,selection=false,label}){
 const context=useContext(Context),{language}=useSecureVoteI18n(),{textScale}=useAccessibility(),copy=guideCopy(language);
 return <GuidedPressable blindPrimary accessibilityRole="button" accessibilityLabel={selection?copy.selection:[copy.listen,label].filter(Boolean).join(': ')} accessibilityHint={selection?copy.privateWarning:undefined} onPress={()=>context?.readRegion(target)} style={{minHeight:44,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:14,paddingVertical:8,borderWidth:1,borderColor:'#1769E8',borderRadius:9,marginVertical:6}}><NativeText style={{color:'#1769E8',fontWeight:'600',fontSize:14*textScale}}>{selection?copy.selection:copy.listen}</NativeText></GuidedPressable>;
}
export const ReadingText=forwardRef(function ReadingText({children,...props},forwardedRef){
 const context=useContext(Context),region=useContext(Region),id=useId(),ref=useRef(null),text=plainText(children),node=useCallback(()=>ref.current,[]),register=context?.register;
 const readable=isReadable(text)&&!props.selectable&&props.accessible!==false&&region;
 useEffect(()=>{if(!register||!readable)return;return register(id,{kind:'text',text,region,node});},[register,readable,id,text,region,node]);
 const part=context?.plan?.find(item=>item.id===id),progress=context?.progress;
 const speaking=part&&progress?.text===context?.active?.text&&progress.status==='speaking',start=part?progress?.start-part.start:-1,end=part?progress?.end-part.start:-1;
 const word=speaking&&progress.timing==='word'&&start>=0&&end>start&&end<=text.length,chunk=speaking&&progress.timing==='chunk'&&progress.start<part.end&&progress.end>part.start;
 return <NativeText {...props} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} style={[props.style,chunk?{backgroundColor:'#FFF0B3',color:'#102A43'}:null]}>{word?<>{text.slice(0,start)}<NativeText style={{backgroundColor:'#FFD23F',color:'#102A43',fontWeight:'900',textDecorationLine:'underline'}}>{text.slice(start,end)}</NativeText>{text.slice(end)}</>:children}</NativeText>;
});
