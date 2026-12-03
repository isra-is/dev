import React,{createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,forwardRef} from 'react';
import {AccessibilityInfo,findNodeHandle,Platform,Pressable,Text as NativeText,TextInput as NativeInput,View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {guideCopy} from './GuideCopy';
import {voterAssistanceCopy} from './VoterAssistanceCopy';
import {adjacentTarget,isPrivateRegion} from './VoterAssistancePolicy';
import {simpleHelpCopy} from './SimpleHelpCopy';
import {makeNarrationPlan,activeNarrationTarget} from './NarrationPlan';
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
export function GuidedPage({children,navigation}){
 const {language}=useSecureVoteI18n();
 const {speakText,clearVoice,speechProgress,textScale,highContrast,voiceError,setPageReaderOwner,guideEnabled,setGuideEnabled,settingsOpen,openAccessibility,assistanceMode,setAssistanceMode,screenReader,feedback,voterRoute}=useAccessibility();
 const owner=useId(),items=useRef(new Map()),finished=useRef(new Set()),focused=useRef(!navigation?.isFocused||navigation.isFocused()),activeRef=useRef(null),timer=useRef(null),reconcileRef=useRef(()=>{}),typing=useRef(null),readPlan=useRef([]);
 const enabled=useRef(guideEnabled),settings=useRef(settingsOpen),[active,setActive]=useState(null),[notice,setNotice]=useState('');
 const screenReaderRef=useRef(false);screenReaderRef.current=screenReader||assistanceMode==='reader';enabled.current=guideEnabled;settings.current=settingsOpen;
 const copy=guideCopy(language),assistCopy=voterAssistanceCopy(language),simple=simpleHelpCopy(language);
 const say=useCallback(text=>{if(!screenReaderRef.current)void speakText(text,{force:true,inline:true});},[speakText]);
 const show=useCallback((entry,force=false,moveFocus=false)=>{
  if(!entry||!focused.current||settings.current)return;const [id,item]=entry;if(item.disabled||!visible(item))return;
  const text=item.prompt||item.text;if(!force&&activeRef.current?.id===id&&activeRef.current?.text===text)return;
  setNotice('');readPlan.current=[];activeRef.current={id,text};setActive({id,text});
  if(Platform.OS==='web')item.node?.()?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'auto'});
  if(moveFocus){
   const node=item.node?.();
   if(Platform.OS==='web')node?.focus?.({preventScroll:true});
   else {node?.focus?.();const handle=node ? findNodeHandle(node) : null;if(handle&&screenReaderRef.current)AccessibilityInfo.setAccessibilityFocus(handle);}
   feedback('move');
  }
  if(text)say(text);
 },[say,feedback]);
 const schedule=useCallback(()=>{clearTimeout(timer.current);timer.current=setTimeout(()=>reconcileRef.current(),100);},[]);
 const register=useCallback((id,item)=>{items.current.set(id,item);schedule();return()=>{items.current.delete(id);if(readPlan.current.some(part=>part.id===id)){readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();}schedule();};},[schedule,clearVoice]);
 const ordered=useCallback(()=>Array.from(items.current.entries()).filter(([,v])=>visible(v)).sort(inOrder),[]);
 reconcileRef.current=()=>{
  if(!enabled.current||!focused.current||settings.current||typing.current||readPlan.current.length)return;
  const current=items.current.get(activeRef.current?.id);
  if(current&&!current.disabled&&visible(current)&&!finished.current.has(activeRef.current.id))return;
  const step=chooseGuideStep(ordered(),finished.current);
  if(step&&['welcomeLogin','welcomeRegister'].includes(step[1].guideKey)){
   const welcome=ordered().filter(([,item])=>['welcomeLogin','welcomeRegister'].includes(item.guideKey));
   const plan=makeNarrationPlan(welcome);readPlan.current=plan.ranges;
   activeRef.current={id:welcome[0][0],text:plan.text,narration:true};setActive(activeRef.current);say(plan.text);
  }else if(step)show(step);else if(activeRef.current){activeRef.current=null;setActive(null);clearVoice();}
 };
 const stop=useCallback(()=>{setAssistanceMode('off');setGuideEnabled(false);enabled.current=false;clearTimeout(timer.current);readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();},[setAssistanceMode,setGuideEnabled,clearVoice]);
 useEffect(()=>{
  const focus=()=>{focused.current=true;setPageReaderOwner(owner);schedule();};
  const blur=()=>{focused.current=false;typing.current=null;clearTimeout(timer.current);readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();setPageReaderOwner(value=>value===owner?null:value);};
  if(focused.current)focus();const a=navigation?.addListener?.('focus',focus),b=navigation?.addListener?.('blur',blur);
  return()=>{a?.();b?.();blur();};
 },[navigation,owner,setPageReaderOwner,clearVoice,schedule]);
 useEffect(()=>{activeRef.current=null;setActive(null);readPlan.current=[];clearVoice();schedule();},[language,settingsOpen,clearVoice,schedule]);
 useEffect(()=>{if(guideEnabled)schedule();},[guideEnabled,schedule]);
 const focusTarget=useCallback(id=>{const item=items.current.get(id);if(!item)return;if(item.input)typing.current=id;if(enabled.current)show([id,item]);},[show]);
 const leaveTarget=useCallback((id,complete)=>{if(typing.current===id)typing.current=null;if(complete)finished.current.add(id);schedule();},[schedule]);
 const changedTarget=useCallback(id=>{finished.current.delete(id);},[]);
 const begin=()=>{
  if(assistanceMode==='off')setAssistanceMode('voice');
  setGuideEnabled(true);enabled.current=true;readPlan.current=[];
  const entries=ordered(),welcome=entries.filter(([,item])=>['welcomeLogin','welcomeRegister'].includes(item.guideKey));
  if(welcome.length){
   const plan=makeNarrationPlan(welcome);readPlan.current=plan.ranges;
   activeRef.current={id:welcome[0][0],text:plan.text,narration:true};setActive(activeRef.current);say(plan.text);
  }else{const step=chooseGuideStep(entries,finished.current)||chooseGuideStep(entries);if(step)show(step,true);}
 };
 useEffect(()=>{
  if(!activeRef.current?.narration)return;
  const id=activeNarrationTarget(speechProgress,activeRef.current.text,readPlan.current);
  if(id&&id!==activeRef.current.id){activeRef.current={...activeRef.current,id};setActive(activeRef.current);items.current.get(id)?.node?.()?.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 },[speechProgress]);
 const readRegion=useCallback((region, options={})=>{
  if(isPrivateRegion(region)&&!options.privateConfirmed)return false;
  const parts=ordered().filter(([,item])=>item.kind==='text'&&item.region===region);if(!parts.length)return;
  clearVoice();let text='';const plan=[];parts.forEach(([id,item])=>{if(text)text+='. ';plan.push({id,start:text.length,end:text.length+item.text.length});text+=item.text;});
  readPlan.current=plan;activeRef.current={id:parts[0][0],text,reading:true};setActive(activeRef.current);
  if(screenReaderRef.current){if(Platform.OS==='web')parts[0][1].node?.()?.focus?.();else AccessibilityInfo.announceForAccessibility(text);}else say(text);
 },[ordered,clearVoice,say]);
 const move=direction=>{
  const entry=adjacentTarget(ordered(),activeRef.current?.id,direction);
  if(entry){if(assistanceMode==='off')setAssistanceMode('voice');setGuideEnabled(true);enabled.current=true;show(entry,true,true);}
  else {const message=direction<0?assistCopy.first:assistCopy.last;setNotice(message);say(message);if(Platform.OS==='ios'&&screenReaderRef.current)AccessibilityInfo.announceForAccessibility(message);}
 };
 const interacted=useCallback(()=>{readPlan.current=[];activeRef.current=null;setActive(null);clearVoice();schedule();},[clearVoice,schedule]);
 const repeat=()=>{if(activeRef.current?.text)say(activeRef.current.text);else if(enabled.current)reconcileRef.current();};
 const announce=useCallback(text=>{if(enabled.current&&focused.current&&!settings.current&&text){readPlan.current=[{id:'announcement',start:0,end:text.length}];activeRef.current={id:null,text};setActive(activeRef.current);if(Platform.OS==='ios'&&screenReaderRef.current)AccessibilityInfo.announceForAccessibility(text);else say(text);}},[say]);
 const value=useMemo(()=>({register,active,progress:speechProgress,plan:readPlan.current,focusTarget,leaveTarget,changedTarget,readRegion,announce,interacted,enabled:guideEnabled,screenReader}),[register,active,speechProgress,focusTarget,leaveTarget,changedTarget,readRegion,announce,interacted,guideEnabled,screenReader]);
 const ink=highContrast?'#000':'#102A43';
 return <Context.Provider value={value}><View nativeID={'securevote-guide-'+owner} style={{flex:1,minWidth:0,width:'100%'}}>
  {children}{voterRoute?<View style={{padding:10,backgroundColor:'#FFF',borderTopWidth:1,borderColor:'#D7E1ED'}}>
  {voiceError?<NativeText accessibilityRole="alert" style={{color:'#B42318',fontSize:14*textScale}}>{voiceError}</NativeText>:null}
  <View style={{flexDirection:language==='ur'?'row-reverse':'row',flexWrap:'wrap',gap:10,justifyContent:'center'}}>
   {(!screenReader && assistanceMode!=='reader' ? [{label:['speaking','loading'].includes(speechProgress?.status)?simple.stop:simple.listen,action:['speaking','loading'].includes(speechProgress?.status)?stop:begin,primary:true},{label:simple.help,action:openAccessibility}] : [{label:simple.help,action:openAccessibility}]).map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.action} style={{minHeight:48,paddingHorizontal:16,paddingVertical:12,borderWidth:1,borderRadius:12,borderColor:item.primary?'#1769E8':ink,backgroundColor:item.primary?'#1769E8':'#FFF',justifyContent:'center'}}><NativeText style={{fontSize:15*textScale,color:item.primary?'#FFF':ink,fontWeight:'600'}}>{item.label}</NativeText></Pressable>)}
  </View></View>:null}</View></Context.Provider>;
}
export function usePageGuide(){return useContext(Context);}
function useTarget({guideKey,guideLabel,guideComplete,guideDisabled,input=false,skipNavigation=false,node}){
 const context=useContext(Context),{language}=useSecureVoteI18n(),id=useId(),copy=guideCopy(language);
 const simple=simpleHelpCopy(language);
 const prompt=guideKey==='welcomeLogin'?simple.loginHelp:guideKey==='welcomeRegister'?simple.registerHelp:guideKey?[guideLabel,copy[guideKey]||copy.tap].filter(Boolean).join('. '):guideLabel,register=context?.register;
 useEffect(()=>{if(!register||!prompt)return;return register(id,{kind:guideKey?'step':'control',guideKey,prompt,node,input,skipNavigation,complete:!!guideComplete,disabled:!!guideDisabled});},[register,id,guideKey,prompt,node,input,skipNavigation,guideComplete,guideDisabled]);
 return {context,id,prompt,selected:context?.active?.id===id&&context?.progress?.status==='speaking'};
}
function assignRef(ref,node){if(typeof ref==='function')ref(node);else if(ref)ref.current=node;}
export const GuidedPressable=forwardRef(function GuidedPressable({guideKey,guideLabel,guideComplete,children,style,onFocus,onPress,...props},forwardedRef){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),label=guideLabel??(props.accessibilityLabel||plainText(children));
 const {context,id,prompt,selected}=useTarget({guideKey,guideLabel:label,guideComplete,guideDisabled:props.disabled,node});
 return <Pressable {...props} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} accessibilityLabel={props.accessibilityLabel||label} accessibilityHint={props.accessibilityHint||(guideKey?prompt:undefined)} style={state=>[typeof style==='function'?style(state):style,selected?highlight:null]} onFocus={event=>{onFocus?.(event);context?.focusTarget(id);}} onPress={event=>{if(!props.disabled){context?.interacted();onPress?.(event);}}}><Region.Provider value={null}>{children}</Region.Provider></Pressable>;
});
export const ReadingInput=forwardRef(function ReadingInput({guideKey,guideComplete,guideLabel,onFocus,onBlur,onChangeText,style,...props},forwardedRef){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),actualKey=guideKey||(props.secureTextEntry?'secret':'enter');
 const {context,id,prompt,selected}=useTarget({guideKey:actualKey,guideLabel:guideLabel||props.accessibilityLabel,guideComplete:false,guideDisabled:props.editable===false,input:true,node});
 return <NativeInput {...props} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} accessibilityHint={props.accessibilityHint||prompt} style={[style,selected?highlight:null]} onChangeText={value=>{context?.changedTarget(id);onChangeText?.(value);}} onFocus={event=>{onFocus?.(event);context?.focusTarget(id);}} onBlur={event=>{onBlur?.(event);context?.leaveTarget(id,guideComplete??(actualKey==='optional'||!!String(props.value||'').trim()));}}/>;
});
export function GuideTarget({guideKey,guideLabel,guideComplete,children,style,...props}){
 const ref=useRef(null),node=useCallback(()=>ref.current,[]),{selected}=useTarget({guideKey,guideLabel,guideComplete,skipNavigation:true,node});
 return <View {...props} ref={ref} style={[style,selected?highlight:null]}>{children}</View>;
}
export function ReadingRegion({id,children,...props}){return <Region.Provider value={id}><View {...props}>{children}</View></Region.Provider>;}
export function ListenButton({target,selection=false,label}){
 const context=useContext(Context),{language}=useSecureVoteI18n(),{textScale}=useAccessibility(),copy=guideCopy(language),assistCopy=voterAssistanceCopy(language);
 const [confirm,setConfirm]=useState(false);
 useEffect(()=>{setConfirm(false);},[target,language]);
 const privateChoice=selection||isPrivateRegion(target),title=privateChoice?copy.selection:[copy.listen,label].filter(Boolean).join(': ');
 const style={minHeight:44,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:14,paddingVertical:8,borderWidth:1,borderColor:'#1769E8',borderRadius:9,marginVertical:6};
 return <View>
  <GuidedPressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={privateChoice?copy.privateWarning:undefined} onPress={()=>privateChoice?setConfirm(true):context?.readRegion(target)} style={style}><NativeText style={{color:'#1769E8',fontWeight:'600',fontSize:14*textScale}}>{title}</NativeText></GuidedPressable>
  {confirm?<View style={{padding:10,borderWidth:1,borderColor:'#64748B',borderRadius:9}}>
   <NativeText accessibilityLiveRegion="polite" style={{fontSize:14*textScale,color:'#102A43'}}>{assistCopy.privacy}</NativeText>
   <GuidedPressable accessibilityRole="button" accessibilityLabel={assistCopy.readPrivate} onPress={()=>{setConfirm(false);context?.readRegion(target,{privateConfirmed:true});}} style={style}><NativeText>{assistCopy.readPrivate}</NativeText></GuidedPressable>
   <GuidedPressable accessibilityRole="button" accessibilityLabel={assistCopy.cancel} onPress={()=>setConfirm(false)} style={style}><NativeText>{assistCopy.cancel}</NativeText></GuidedPressable>
  </View>:null}
 </View>;
}
export const ReadingText=forwardRef(function ReadingText({children,...props},forwardedRef){
 const context=useContext(Context),region=useContext(Region),id=useId(),ref=useRef(null),text=plainText(children),node=useCallback(()=>ref.current,[]),register=context?.register;
 const readable=isReadable(text)&&!props.selectable&&props.accessible!==false&&region;
 useEffect(()=>{if(!register||!readable)return;return register(id,{kind:'text',text,region,node});},[register,readable,id,text,region,node]);
 const part=context?.plan?.find(item=>item.id===id),progress=context?.progress;
 const speaking=part&&progress?.text===context?.active?.text&&progress.status==='speaking',start=part?progress?.start-part.start:-1,end=part?progress?.end-part.start:-1;
 const word=speaking&&progress.timing==='word'&&start>=0&&end>start&&end<=text.length,chunk=speaking&&progress.timing==='chunk'&&progress.start<part.end&&progress.end>part.start;
 return <NativeText {...props} {...(readable&&Platform.OS==='web'?{tabIndex:-1}:{})} ref={value=>{ref.current=value;assignRef(forwardedRef,value);}} style={[props.style,chunk?{backgroundColor:'#FFF0B3',color:'#102A43'}:null]}>{word?<>{text.slice(0,start)}<NativeText style={{backgroundColor:'#FFD23F',color:'#102A43',fontWeight:'900',textDecorationLine:'underline'}}>{text.slice(start,end)}</NativeText>{text.slice(end)}</>:children}</NativeText>;
});
