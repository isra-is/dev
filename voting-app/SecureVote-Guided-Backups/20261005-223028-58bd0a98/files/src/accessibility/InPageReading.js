import React,{createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,forwardRef} from 'react';
import {Platform,Pressable,Text as NativeText,TextInput as NativeInput,View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
const Context=createContext(null);
const labels={
 en:['Listen on this page','Previous','Next','Repeat','Stop'],
 kn:['ಈ ಪುಟದಲ್ಲಿ ಕೇಳಿ','ಹಿಂದಿನದು','ಮುಂದಿನದು','ಮತ್ತೆ ಕೇಳಿ','ನಿಲ್ಲಿಸಿ'],
 hi:['इस पेज पर सुनें','पिछला','अगला','फिर सुनें','रोकें'],
 ur:['اس صفحے پر سنیں','پچھلا','اگلا','دوبارہ سنیں','روکیں'],
 ml:['ഈ പേജിൽ കേൾക്കുക','മുമ്പത്തേത്','അടുത്തത്','വീണ്ടും കേൾക്കുക','നിർത്തുക'],
 ta:['இந்தப் பக்கத்தில் கேளுங்கள்','முந்தையது','அடுத்தது','மீண்டும் கேள்','நிறுத்து'],
 te:['ఈ పేజీలో వినండి','మునుపటిది','తదుపరిది','మళ్లీ వినండి','ఆపండి']
};
export function plainText(children){return React.Children.toArray(children).map(child=>typeof child==='string'||typeof child==='number'?String(child):React.isValidElement(child)?plainText(child.props.children):'').join('').replace(/\s+/g,' ').trim();}
export function isReadable(text){return !!text && text!=='SecureVote' && !/^[\s•●*·.\-]+$/.test(text) && !/^[a-f\d]{24,}$/i.test(text) && text.length<2000;}
function visible(item){
 if(Platform.OS!=='web')return true;
 const node=item.node?.();
 if(!node?.isConnected || !node.getClientRects?.().length)return false;
 for(let el=node;el;el=el.parentElement){if(el.getAttribute?.('aria-hidden')==='true'||el.hasAttribute?.('inert'))return false;}
 return true;
}
export function GuidedPage({children,navigation}){
 const {language}=useSecureVoteI18n();
 const {speakText,clearVoice,speechProgress,textScale,highContrast,voiceError,setPageReaderOwner}=useAccessibility();
 const owner=useId(),items=useRef(new Map()),activeRef=useRef(null),enabled=useRef(false);
 const [active,setActive]=useState(null),[started,setStarted]=useState(false);
 const register=useCallback((id,item)=>{items.current.set(id,item);return()=>{items.current.delete(id);};},[]);
 const stop=useCallback(()=>{enabled.current=false;setStarted(false);activeRef.current=null;setActive(null);clearVoice();},[clearVoice]);
 useEffect(()=>{
  const focus=()=>{setPageReaderOwner(owner);stop();};
  const blur=()=>{stop();setPageReaderOwner(value=>value===owner?null:value);};
  if(!navigation?.isFocused||navigation.isFocused())focus();
  const offFocus=navigation?.addListener?.('focus',focus),offBlur=navigation?.addListener?.('blur',blur);
  return()=>{offFocus?.();offBlur?.();blur();};
 },[navigation,owner,setPageReaderOwner,stop]);
 useEffect(()=>{stop();},[language,stop]);
 useEffect(()=>{
  if(Platform.OS!=='web')return;
  const style=document.createElement('style');
  style.textContent='[id^="securevote-guided-"] :focus-visible {outline:3px solid #102A43 !important;outline-offset:3px !important;}';
  document.head.appendChild(style);return()=>style.remove();
 },[]);
 const ordered=useCallback(()=>Array.from(items.current.entries()).filter(([,v])=>visible(v)).sort((a,b)=>{
  const x=a[1].node?.(),y=b[1].node?.();if(!x?.compareDocumentPosition||!y)return 0;
  const relation=x.compareDocumentPosition(y);return relation&4?-1:relation&2?1:0;
 }),[]);
 const read=useCallback((entry)=>{
  if(!entry)return;
  const [id,item]=entry;enabled.current=true;setStarted(true);activeRef.current={id,text:item.text};setActive({id,text:item.text});
  // Scroll the visible label/card into view without moving keyboard focus or activating it.
  if(Platform.OS==='web')item.node?.()?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'auto'});
  void speakText(item.text,{force:true,inline:true});
 },[speakText]);
 const move=useCallback(delta=>{
  const list=ordered();if(!list.length)return;
  const index=list.findIndex(([id])=>id===activeRef.current?.id);
  read(list[index<0?0:Math.max(0,Math.min(list.length-1,index+delta))]);
 },[ordered,read]);
 const readLabel=useCallback(label=>{
  if(!enabled.current||!label)return;
  const entry=ordered().find(([,v])=>v.text===String(label).trim());if(entry)read(entry);
 },[ordered,read]);
 const invalidate=useCallback(id=>{if(activeRef.current?.id===id)stop();},[stop]);
 const value=useMemo(()=>({register,active,progress:speechProgress,readLabel,invalidate}),[register,active,speechProgress,readLabel,invalidate]);
 const copy=labels[language]||labels.en;
 const ink=highContrast?'#000':'#102A43';
 return <Context.Provider value={value}><View nativeID={"securevote-guided-"+owner} style={{flex:1}}>{children}
  <View style={{padding:8,backgroundColor:'#FFF',borderTopWidth:1,borderColor:'#B6C5D6'}}>
   {voiceError?<NativeText accessibilityRole="alert" style={{color:'#B42318',fontSize:14*textScale}}>{voiceError}</NativeText>:null}
   <View style={{flexDirection:language==='ur'?'row-reverse':'row',flexWrap:'wrap',gap:6,justifyContent:'center'}}>
   {[{label:copy[0],action:()=>read(ordered()[0])},{label:copy[1],action:()=>move(-1),disabled:!started},{label:copy[2],action:()=>move(1),disabled:!started},{label:copy[3],action:()=>read(ordered().find(([id])=>id===activeRef.current?.id)),disabled:!started},{label:copy[4],action:stop}].map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} accessibilityState={{disabled:!!item.disabled}} disabled={item.disabled} onPress={item.action} style={{minHeight:44,minWidth:44,padding:10,borderWidth:1,borderRadius:8,borderColor:ink,opacity:item.disabled?.5:1,justifyContent:'center'}}><NativeText style={{fontSize:13*textScale,color:ink}}>{item.label}</NativeText></Pressable>)}
   </View>
  </View>
 </View></Context.Provider>;
}
export const ReadingText=forwardRef(function ReadingText({children,...props},forwardedRef){
 const context=useContext(Context),id=useId(),ref=useRef(null),text=plainText(children);
 const register=context?.register,invalidate=context?.invalidate;
 // Selectable technical receipts and masked values are not included in guided speech.
 const readable=isReadable(text)&&!props.selectable&&props.accessible!==false;
 useEffect(()=>{
  if(!register||!readable)return;
  const remove=register(id,{text,node:()=>ref.current});
  return()=>{remove();invalidate?.(id);};
 },[register,invalidate,id,text,readable]);
 const selected=context?.active?.id===id && context.active.text===text;
 const progress=context?.progress;
 const speaking=selected&&progress?.text===text&&progress.status==='speaking';
 const word=speaking&&progress.timing==='word'&&progress.start>=0&&progress.end>progress.start&&progress.end<=text.length;
 const setRef=node=>{ref.current=node;if(typeof forwardedRef==='function')forwardedRef(node);else if(forwardedRef)forwardedRef.current=node;};
 return <NativeText {...props} ref={setRef} accessibilityLabel={props.accessibilityLabel||(selected?text:undefined)} numberOfLines={selected?undefined:props.numberOfLines} style={[props.style,selected?{backgroundColor:'#FFF0B3',color:'#102A43'}:null]}>
  {word?<>{text.slice(0,progress.start)}<NativeText style={{backgroundColor:'#FFD23F',color:'#102A43',fontWeight:'900',textDecorationLine:'underline'}}>{text.slice(progress.start,progress.end)}</NativeText>{text.slice(progress.end)}</>:children}
 </NativeText>;
});
export const ReadingInput=forwardRef(function ReadingInput(props,ref){
 const context=useContext(Context);
 return <NativeInput {...props} ref={ref} onFocus={event=>{props.onFocus?.(event);context?.readLabel(props.accessibilityLabel);}}/>;
});
