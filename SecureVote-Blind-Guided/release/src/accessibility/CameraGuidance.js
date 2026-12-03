import {blindCopy} from './BlindCopy';
import {usePageGuide} from './InPageReading';
import React,{useEffect,useRef,useState} from 'react';
import {Platform,Pressable,Text,View,Vibration} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {guideCopy} from './GuideCopy';
// Uses the raw, unmirrored front-camera landmarks. Directions refer to the voter's own sides.
// These are assistance cues only. They do not grant identity or liveness approval.
export function faceBounds(points){
 if(!points?.length)return null;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 return {width:maxX-minX,height:maxY-minY,centerX:(minX+maxX)/2,centerY:(minY+maxY)/2};
}
export function cameraDirection(metrics,count,phase='position'){
 if(count>1)return 'multiple';if(count!==1||!metrics)return 'noFace';
 const {width,height,centerX,centerY}=metrics;
 if(![width,height,centerX,centerY].every(Number.isFinite))return 'noFace';
 if(width>.68||height>.86)return 'farther';
 if(width<.20||height<.26)return 'closer';
 const neutral=phase==='position'||phase==='complete';
 if(centerX<(neutral?.37:.32))return 'left';if(centerX>(neutral?.63:.68))return 'right';
 if(centerY<(neutral?.27:.22))return 'down';if(centerY>(neutral?.73:.78))return 'up';
 if(neutral&&Math.abs(metrics.yawProxy||0)>.045)return 'straight';
 return {position:'hold',blink:'blink',turnOne:'turnOne',returnCenter:'center',turnOpposite:'turnOpposite',complete:'complete'}[phase]||'hold';
}
export function useCameraGuidance(cue,active=true){
 const pageGuide=usePageGuide(),announce=pageGuide?.announce;
 const {language}=useSecureVoteI18n(),{guideEnabled,settingsOpen,speakText,clearVoice,speechStatus,blind,speakGuide}=useAccessibility();
 const [stable,setStable]=useState(cue),last=useRef({key:'',at:0}),busy=useRef(speechStatus),revision=useRef(0);
 busy.current=speechStatus;
 useEffect(()=>{const timer=setTimeout(()=>setStable(cue),450);return()=>clearTimeout(timer);},[cue]);
 useEffect(()=>{last.current={key:'',at:0};},[language,guideEnabled,active,blind.enabled]);
 useEffect(()=>{
  const token=++revision.current;if(!active||(!guideEnabled&&!blind.enabled)||settingsOpen||blind.setup)return;
  let timer;const attempt=()=>{
   if(revision.current!==token)return;
   const key=language+':'+stable;if(last.current.key===key)return;
   if(busy.current==='speaking'||busy.current==='loading'||Date.now()-last.current.at<2200){timer=setTimeout(attempt,300);return;}
   last.current={key,at:Date.now()};const text=guideCopy(language)[stable]||guideCopy(language).failure;if(blind.enabled){blind.vibrate(stable==='hold'?'position':['multiple','failure','noFace'].includes(stable)?'error':'move');void speakGuide((stable==='hold'?blindCopy(language).positionReady+'. ':'')+text);}else if(announce)announce(text);else void speakText(text,{force:true,inline:true});
  };timer=setTimeout(attempt,200);return()=>{revision.current++;clearTimeout(timer);};
 },[stable,language,guideEnabled,active,settingsOpen,speakText,announce,blind.enabled,blind.setup,speakGuide]);
 useEffect(()=>{if(!active)clearVoice();return()=>{revision.current++;clearVoice();};},[active,clearVoice]);
 return {cue:stable,text:guideCopy(language)[stable]||guideCopy(language).failure};
}
export function CameraCue({cue,text}){
 const {language}=useSecureVoteI18n(),{textScale,speechProgress,guideEnabled}=useAccessibility(),[haptics,setHaptics]=useState(false),previous=useRef(cue);
 const available=Platform.OS!=='web'||typeof navigator!=='undefined'&&typeof navigator.vibrate==='function';
 useEffect(()=>{
  if(haptics&&guideEnabled&&cue!==previous.current&&['hold','blink','turnOne','center','turnOpposite','verified'].includes(cue)){
   if(Platform.OS==='web')navigator.vibrate?.(70);else Vibration.vibrate(70);
  }previous.current=cue;
 },[cue,haptics,guideEnabled]);
 const word=speechProgress?.status==='speaking'&&speechProgress.text===text&&speechProgress.timing==='word'&&speechProgress.start>=0&&speechProgress.end<=text.length;
 const spoken=word?<>{text.slice(0,speechProgress.start)}<Text style={{backgroundColor:'#FFD23F',fontWeight:'900',textDecorationLine:'underline'}}>{text.slice(speechProgress.start,speechProgress.end)}</Text>{text.slice(speechProgress.end)}</>:text;
 const arrow={left:'←',right:'→',up:'↑',down:'↓',closer:'＋',farther:'−'}[cue]||'●';
 return <View style={{flex:1,gap:8}}><View style={{flexDirection:language==='ur'?'row-reverse':'row',alignItems:'center',gap:10}}>
  <Text accessible={false} style={{fontSize:28,color:'#1769E8',fontWeight:'800'}}>{arrow}</Text>
  <Text accessibilityLiveRegion="polite" style={{flex:1,fontSize:16*textScale,lineHeight:24*textScale,color:'#102A43',writingDirection:language==='ur'?'rtl':'ltr'}}>{spoken}</Text>
 </View>{available?<Pressable accessibilityRole="switch" accessibilityState={{checked:haptics}} accessibilityLabel={guideCopy(language).vibration} onPress={()=>setHaptics(v=>!v)} style={{minHeight:44,alignSelf:'flex-start',padding:10,borderWidth:1,borderColor:'#1769E8',borderRadius:8}}><Text style={{color:'#1769E8',fontSize:14*textScale}}>{haptics?'✓ ':''}{guideCopy(language).vibration}</Text></Pressable>:null}</View>;
}
