import React,{useCallback,useEffect,useRef,useState} from 'react';
import { AccessibilityInfo,findNodeHandle,Modal,Platform,ScrollView,Text,View } from 'react-native';
import { useAccessibility } from './AccessibilitySettings';
import { useSecureVoteI18n } from '../i18n/SecureVoteI18n';
import { blindCopy } from './BlindCopy';
import { createConfirmationGate,navigable,nextEntry,stepDescription } from './BlindPolicy';
import BlindGestureArea from './BlindGestureArea';
import { BlindButton } from './BlindModeSetup';

export function useBlindPage({entries,getItem,revision,focused}) {
 const {blind,speakGuide,clearVoice}=useAccessibility(),{language}=useSecureVoteI18n(),copy=blindCopy(language);
 const current=useRef(null),gate=useRef(createConfirmationGate()),latest=useRef({});
 const [step,setStep]=useState(null),[confirmation,setConfirmation]=useState(null),[twoButtons,setTwoButtons]=useState(false),[prepared,setPrepared]=useState(false);
 latest.current={entries,getItem,focused,blind,copy,speakGuide};
 const live=()=>{const l=latest.current;return l.blind.state.current.enabled&&!l.blind.state.current.setup&&l.focused()&&!(Platform.OS==='web'&&globalThis.document?.hidden);};
 const say=useCallback((text,manual=false)=>{if(live())void latest.current.speakGuide(text,{manual});},[]);
 const show=useCallback((entry,manual=false)=>{
  if(!entry||!live())return;const [id,item]=entry,text=stepDescription(item,latest.current.copy);
  current.current={id,text};setStep({id,text});
  if(Platform.OS==='web')item.node?.()?.scrollIntoView?.({block:'nearest',behavior:'auto'});
  if(manual&&item.input)item.node?.()?.focus?.();
  say(text,manual);if(manual)latest.current.blind.vibrate('move');
 },[say]);
 const close=useCallback(()=>{gate.current.cancel();setConfirmation(null);setPrepared(false);clearVoice();},[clearVoice]);
 const request=useCallback(id=>{
  if(!live())return false;const item=latest.current.getItem(id);if(!item||item.disabled)return false;
  const key=id+':'+String(item.confirmKey||'');gate.current.open(key);setPrepared(false);setTwoButtons(latest.current.blind.reader);
  const review=latest.current.entries().filter(([,i])=>i.kind==='text'&&i.region==='selected-candidate').map(([,i])=>i.text).join('. ');
  const text=[latest.current.copy.finalTitle,review,latest.current.copy.finalWarning,latest.current.blind.reader?latest.current.copy.alternative:latest.current.copy.hold].join('. ');
  setConfirmation({id,key,text});say(text,true);return true;
 },[say]);
 const isCurrent=c=>{if(!c||!live())return false;const item=latest.current.getItem(c.id);return !!item&&!item.disabled&&c.key===c.id+':'+String(item.confirmKey||'');};
 const commit=()=>{
  const c=confirmation,valid=isCurrent(c),item=c?latest.current.getItem(c.id):null;
  if(!gate.current.consume(c?.key,valid)){close();say(copy.unavailable,true);return;}
  setConfirmation(null);setPrepared(false);clearVoice();
  // Existing callback still obtains and rechecks a fresh server voting permission.
  item.activate?.();
 };
 const activate=useCallback(id=>{
  if(!live())return;const item=latest.current.getItem(id||current.current?.id);
  if(!item||item.disabled){say(latest.current.copy.unavailable,true);return;}
  if(item.guideKey==='castVote'){request(id||current.current?.id);return;}
  if(item.input){const node=item.node?.();node?.focus?.();if(Platform.OS!=='web'&&latest.current.blind.reader){const tag=node?findNodeHandle(node):null;if(tag)AccessibilityInfo.setAccessibilityFocus(tag);}return;}
  if(item.activate){clearVoice();item.activate();latest.current.blind.vibrate(item.role==='radio'||item.role==='checkbox'?'selected':'move');}
  else show([id||current.current.id,item],true);
 },[request,say,show,clearVoice]);
 const move=direction=>{if(confirmation||!live())return;const next=nextEntry(entries(),current.current?.id,direction);if(next)show(next,true);else say(direction<0?copy.first:copy.last,true);};
 useEffect(()=>{current.current=null;setStep(null);close();},[blind.enabled,blind.epoch,language,close]);
 useEffect(()=>{
  if(!blind.enabled||!focused()||blind.setup)return;
  if(confirmation){if(!isCurrent(confirmation)){close();say(copy.unavailable,true);}return;}
  const timer=setTimeout(()=>{
   if(!live())return;const list=navigable(entries()),previous=current.current;
   const found=list.find(([id])=>id===previous?.id);
   if(!found){if(list[0])show(list[0]);else{current.current=null;setStep(null);}}
   else if(stepDescription(found[1],copy)!==previous.text)show(found);
  },100);return()=>clearTimeout(timer);
 },[revision,blind.enabled,blind.setup,blind.epoch,language,confirmation,entries,show]);
 const focus=useCallback(id=>{if(!live())return;const item=latest.current.getItem(id);if(item&&!item.disabled&&id!==current.current?.id)show([id,item]);},[show]);
 return {step,request,activate,move,focus,say,confirmation,close,commit,twoButtons,setTwoButtons,prepared,setPrepared,isCurrent,
  repeat:()=>say(confirmation?.text||latest.current.blind.caption||current.current?.text||copy.empty,true)};
}

export function BlindLauncher(){const {blind}=useAccessibility(),{language}=useSecureVoteI18n();return !blind.enabled?<View style={{padding:8,alignSelf:'flex-start'}}><BlindButton label={blindCopy(language).title} onPress={blind.open}/></View>:null;}

export default function BlindGuide({controller}) {
 const {blind,voiceError,textScale}=useAccessibility(),{language}=useSecureVoteI18n(),copy=blindCopy(language),c=controller;
 if(!blind.enabled)return null;
 const textStyle={fontSize:16*textScale,lineHeight:24*textScale,color:'#102A43',writingDirection:language==='ur'?'rtl':'ltr'};
 return <View style={{borderTopWidth:2,borderColor:'#1769E8',backgroundColor:'#FFF',maxHeight:'52%'}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:10,gap:8}}>
  <Text accessibilityRole="header" style={[textStyle,{fontWeight:'800'}]}>{copy.title}</Text>
  <Text accessibilityLiveRegion={blind.reader?'polite':'off'} style={textStyle}>{blind.caption||c.step?.text||copy.empty}</Text>
  {!blind.reader?<BlindGestureArea label={copy.pad} resetKey={[c.step?.id,blind.epoch,blind.setup].join(':')} disabled={blind.setup||!!c.confirmation}
   onGesture={action=>action==='next'?c.move(1):action==='previous'?c.move(-1):c.activate()}/>:null}
  <View style={{flexDirection:language==='ur'?'row-reverse':'row',gap:8,flexWrap:'wrap'}}>
   <BlindButton label={copy.previous} onPress={()=>c.move(-1)}/><BlindButton label={copy.next} onPress={()=>c.move(1)}/>
   <BlindButton label={copy.activate} primary onPress={()=>c.activate()} disabled={!c.step}/>
   <BlindButton label={copy.repeat} onPress={c.repeat}/><BlindButton label={copy.stop} onPress={blind.stop}/>
   <BlindButton label={copy.settings} onPress={blind.open}/><BlindButton label={copy.exit} onPress={blind.exit}/>
  </View>
  {voiceError&&!blind.reader?<Text accessibilityRole="alert" style={{color:'#B42318'}}>{voiceError}</Text>:null}
  </ScrollView><Modal visible={!!c.confirmation} transparent animationType="fade" onRequestClose={()=>{c.close();c.say(copy.cancelled,true);}}>
   <View style={{flex:1,padding:16,justifyContent:'center',backgroundColor:'rgba(16,42,67,.65)'}}>
    <ScrollView style={{alignSelf:'center',width:'100%',maxWidth:560,maxHeight:'90%',borderRadius:18,backgroundColor:'#FFF'}} contentContainerStyle={{padding:20,gap:14}}>
     <Text accessibilityRole="header" style={[textStyle,{fontSize:24,fontWeight:'800'}]}>{copy.finalTitle}</Text>
     <Text accessibilityLiveRegion={blind.reader?'polite':'off'} style={textStyle}>{c.confirmation?.text}</Text>
     {!c.twoButtons&&!blind.reader?<>
      <BlindGestureArea label={copy.hold} hold disabled={!c.isCurrent(c.confirmation)} resetKey={blind.epoch+':'+c.confirmation?.key}
       onReady={()=>{blind.vibrate('position');c.say(copy.ready,true);}} onCancel={()=>c.say(copy.cancelled,true)} onGesture={c.commit}/>
      <BlindButton label={copy.alternative} onPress={()=>{c.setTwoButtons(true);c.say(copy.prepare,true);}}/>
     </>:<><BlindButton label={copy.prepare} onPress={()=>{if(c.isCurrent(c.confirmation)){c.setPrepared(true);c.say(copy.submit,true);}}}/>
      {c.prepared?<BlindButton label={copy.submit} primary onPress={c.commit}/>:null}</>}
     <BlindButton label={copy.repeat} onPress={c.repeat}/>
     <BlindButton label={copy.cancel||copy.stop} onPress={()=>{c.close();c.say(copy.cancelled,true);}}/>
    </ScrollView>
   </View>
  </Modal>
 </View>;
}
