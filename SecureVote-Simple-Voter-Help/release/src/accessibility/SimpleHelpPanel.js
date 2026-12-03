import React,{useEffect,useRef,useState} from 'react';
import {Modal,Platform,Pressable,ScrollView,Switch,Text,View} from 'react-native';
import {simpleHelpCopy,tutorialSteps} from './SimpleHelpCopy';
import SecureVoteLanguageSelector from '../i18n/SecureVoteLanguageSelector';

// The practice flow has no account, candidate data, navigation or API access.
export default function SimpleHelpPanel({open,onClose,language,settings}) {
 const c=simpleHelpCopy(language),steps=tutorialSteps(language);
 const [page,setPage]=useState('home'),[step,setStep]=useState(0),[choice,setChoice]=useState(null),[review,setReview]=useState(false),[finished,setFinished]=useState(false);
 const [videoPlaying,setVideoPlaying]=useState(false),[videoError,setVideoError]=useState(false);
 const heading=useRef(null),video=useRef(null),returnFocus=useRef(null),wasOpen=useRef(false),practiceResult=useRef(null);
 const {clearVoice,speakText,speechStatus,speechProgress,assistanceMode,setAssistanceMode,screenReader,textScale,highContrast,haptics,setHaptics,hapticsAvailable,feedback,changeSize,setHighContrast,speechRate,changeRate,voices,voiceId,chooseVoice,refreshVoices,voiceError}=settings;
 const reader=screenReader||assistanceMode==='reader',speaking=['speaking','loading'].includes(speechStatus),ink=highContrast?'#000':'#102A43';
 const font={fontSize:16*textScale,lineHeight:25*textScale,color:ink,writingDirection:language==='ur'?'rtl':'ltr'};
 const buttonStyle={minHeight:48,padding:13,borderWidth:1,borderColor:'#9EADC0',borderRadius:12,justifyContent:'center',backgroundColor:'#FFF'};
 useEffect(()=>{
  if(open&&!wasOpen.current){returnFocus.current=Platform.OS==='web'?document.activeElement:null;setPage('home');setStep(0);setChoice(null);setReview(false);setFinished(false);}
  if(!open&&wasOpen.current){clearVoice();video.current?.pause?.();const node=returnFocus.current;setTimeout(()=>node?.isConnected&&node.focus?.(),0);}
  wasOpen.current=open;
 },[open,clearVoice]);
 useEffect(()=>{if(!open)return;clearVoice();video.current?.pause?.();setVideoPlaying(false);setVideoError(false);const timer=setTimeout(()=>heading.current?.focus?.(),0);return()=>clearTimeout(timer);},[open,page,step,language,clearVoice]);
 useEffect(()=>{if(open&&page==='practice'&&(review||finished))practiceResult.current?.focus?.();},[open,page,review,finished]);
 const change=next=>{clearVoice();video.current?.pause?.();setPage(next);};
 const close=()=>{clearVoice();video.current?.pause?.();onClose();};
 const say=text=>{if(!reader)void speakText(text,{force:true,inline:true});};
 const button=(label,action,{primary=false,disabled=false,...rest}={})=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={action} style={[buttonStyle,primary&&{backgroundColor:'#1769E8',borderColor:'#1769E8'},disabled&&{opacity:.5}]} {...rest}><Text style={[font,{fontWeight:'700',color:primary?'#FFF':ink}]}>{label}</Text></Pressable>;
 const toggle=(label,value,onValueChange,disabled=false)=><View style={{flexDirection:language==='ur'?'row-reverse':'row',gap:12,alignItems:'center',minHeight:56}}><Text style={[font,{flex:1}]}>{label}</Text><Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} disabled={disabled}/></View>;
 const title=page==='home'?c.help:page==='demo'?c.watch:page==='blind'?c.blind:page==='practice'?c.practice:c.settings;
 const caption=text=>{
  const p=speechProgress,word=p?.status==='speaking'&&p.text===text&&p.timing==='word'&&Number.isInteger(p.start)&&p.start>=0&&p.end<=text.length;
  return <Text style={font}>{word?<>{text.slice(0,p.start)}<Text style={{backgroundColor:'#FFD23F',color:'#102A43',fontWeight:'800'}}>{text.slice(p.start,p.end)}</Text>{text.slice(p.end)}</>:text}</Text>;
 };
 return <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
  <View style={{flex:1,backgroundColor:'rgba(16,42,67,.48)',justifyContent:'center',padding:12}}>
   <View style={{width:'100%',maxWidth:600,maxHeight:'96%',alignSelf:'center',backgroundColor:'#FFF',borderRadius:20,overflow:'hidden'}}>
    <View style={{padding:16,borderBottomWidth:1,borderColor:'#DFE7F0',flexDirection:language==='ur'?'row-reverse':'row',alignItems:'center',gap:10,flexWrap:'wrap'}}>
     <Text ref={heading} {...(Platform.OS==='web'?{tabIndex:-1}:{})} accessibilityRole="header" style={[font,{fontSize:22*textScale,fontWeight:'800',flex:1}]}>{title}</Text>
     {button('×',close,{accessibilityLabel:c.done})}
    </View>
    <ScrollView contentContainerStyle={{padding:18,gap:14}} keyboardShouldPersistTaps="handled">
     {page==='home'?<>
      <SecureVoteLanguageSelector/>
      {button('▶ '+c.watch,()=>change('demo'),{primary:true})}
      {button(c.blind,()=>change('blind'))}
      {button(c.settings,()=>change('settings'))}
     </>:null}
     {page==='demo'?<>
      <Text style={[font,{color:'#52657B'}]}>{c.demoOnly}</Text>
      <Text accessibilityRole="header" style={[font,{fontWeight:'800'}]}>{step+1} / {steps.length} · {steps[step].title}</Text>
      {Platform.OS==='web'?React.createElement('video',{key:steps[step].id,ref:video,src:'/tutorial/'+steps[step].id+'.mp4',muted:true,playsInline:true,preload:'metadata','aria-label':steps[step].title,style:{width:'100%',maxHeight:380,background:'#EDF3FB',borderRadius:12,objectFit:'contain'},onPlay:()=>setVideoPlaying(true),onPause:()=>setVideoPlaying(false),onEnded:()=>setVideoPlaying(false),onError:()=>{setVideoPlaying(false);setVideoError(true);} }):null}
      {videoError?<Text accessibilityRole="alert" style={font}>{c.videoUnavailable}</Text>:null}
      {caption(steps[step].text)}
      {button(speaking||videoPlaying?c.stop:reader?c.watch:c.play,()=>{if(speaking||videoPlaying){clearVoice();video.current?.pause?.();setVideoPlaying(false);}else{if(video.current){setVideoError(false);video.current.currentTime=0;void video.current.play().catch(()=>setVideoError(true));}say(steps[step].text);}},{primary:true})}
      <View style={{flexDirection:language==='ur'?'row-reverse':'row',gap:10,flexWrap:'wrap'}}>
       {step>0?button(c.back,()=>{clearVoice();setStep(step-1);}):null}
       {button(step===steps.length-1?c.done:c.next,()=>{clearVoice();step===steps.length-1?change('home'):setStep(step+1);})}
      </View>
     </>:null}
     {page==='blind'?<>
      <Text style={font}>{c.readerHelp}</Text>
      {toggle(c.reader,reader,value=>setAssistanceMode(value?'reader':'off'),screenReader)}
      {screenReader?<Text style={font}>{c.readerDetected}</Text>:null}
      {toggle(c.vibration,haptics,setHaptics,!hapticsAvailable)}
      {!hapticsAvailable?<Text style={font}>{c.vibrationUnavailable}</Text>:null}
      {button(c.practice,()=>{setChoice(null);setReview(false);setFinished(false);change('practice');},{primary:true})}
     </>:null}
     {page==='practice'?<>
      <Text style={[font,{fontWeight:'700'}]}>{c.demoOnly}</Text>
      {finished?<Text ref={practiceResult} {...(Platform.OS==='web'?{tabIndex:-1}:{})} accessibilityLiveRegion="polite" style={font}>{c.practiceDone}</Text>:review?<>
       <Text ref={practiceResult} {...(Platform.OS==='web'?{tabIndex:-1}:{})} accessibilityRole="header" style={font}>{c.review}: {c.Candidates} {choice}</Text>
       {button(c.confirmPractice,()=>{setFinished(true);feedback('move');},{primary:true})}
       {button(c.back,()=>setReview(false))}
      </>:<>
       <Text style={font}>{c.practiceHelp}</Text>
       <View accessibilityRole="radiogroup" accessibilityLabel={c.Candidates} style={{gap:12}}>
        {['A','B'].map(name=><Pressable key={name} accessibilityRole="radio" accessibilityLabel={c.Candidates+' '+name} accessibilityState={{checked:choice===name}} onPress={()=>{setChoice(name);feedback('move');}} style={[buttonStyle,{borderWidth:choice===name?3:1,borderColor:choice===name?'#1769E8':'#9EADC0'}]}><Text style={font}>{choice===name?'●':'○'} {c.Candidates} {name}</Text></Pressable>)}
       </View>
       {button(c.review,()=>setReview(true),{primary:true,disabled:!choice})}
      </>}
      {!reader?button(speaking?c.stop:c.listen,()=>speaking?clearVoice():say(finished?c.practiceDone:c.practiceHelp)):null}
     </>:null}
     {page==='settings'?<>
      {toggle(c.larger,textScale>1,value=>changeSize(value?1.3:1))}
      {toggle(c.contrast,highContrast,setHighContrast)}
      {!reader?<>
       <Text style={[font,{fontWeight:'700'}]}>{c.settings}</Text>
       <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{[[.75,'slow'],[.9,'normal'],[1,'fast']].map(([rate,key])=>button(settings.voiceCopy[key],()=>changeRate(rate),{accessibilityRole:'radio',accessibilityState:{checked:speechRate===rate}}))}</View>
       {Platform.OS==='web'?React.createElement('select',{'aria-label':settings.voiceCopy.voice,value:voiceId||'',onChange:e=>chooseVoice(e.target.value),style:{width:'100%',minHeight:48,fontSize:16,borderRadius:10,padding:8}},React.createElement('option',{value:''},settings.voiceCopy.automatic),...voices.map(v=>React.createElement('option',{key:v.identifier,value:v.identifier},v.name||v.identifier))):null}
       {!voices.length?<Text style={font}>{c.voiceUnavailable}</Text>:null}
       {button(settings.voiceCopy.refresh,refreshVoices)}
       {button(speaking?c.stop:c.listen,()=>speaking?clearVoice():say(c.loginHelp),{primary:true})}
      </>:null}
     </>:null}
     {voiceError?<Text accessibilityRole="alert" style={[font,{color:'#B42318'}]}>{voiceError}</Text>:null}
    </ScrollView>
    <View style={{padding:14,borderTopWidth:1,borderColor:'#DFE7F0'}}>{button(page==='home'?c.done:c.back,page==='home'?close:()=>change('home'))}</View>
   </View>
  </View>
 </Modal>;
}
