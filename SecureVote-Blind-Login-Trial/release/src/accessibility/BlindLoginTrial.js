import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {usePageGuide} from './InPageReading';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {blindLoginTrialCopy} from './BlindLoginTrialCopy';

// Login presentation only. Existing controlled values and submitLogin remain authoritative.
// Never send typed values to speech, storage or any additional endpoint.
export default function BlindLoginTrial({navigation,phase,copy,identifier,password,otp,onIdentifier,onPassword,onOtp,onSubmit,submitting,error}){
 const a=useAccessibility(),guide=usePageGuide(),{language}=useSecureVoteI18n(),c=blindLoginTrialCopy(language);
 const [open,setOpen]=useState(false),[index,setIndex]=useState(0),[localProblem,setLocalProblem]=useState('');
 const session=useRef(false),savedGuide=useRef(false),entry=useRef(null),field=useRef(null),submit=useRef(null),intro=useRef(false);
 const submissionPending=useRef(false);
 const current=useRef(null),previousPhase=useRef(phase);
 const effectiveIndex=previousPhase.current===phase?index:0;
 const last=phase==='otp'?1:2,final=effectiveIndex===last;
 const fieldKey=phase==='otp'?'otp':effectiveIndex===0?'identifier':'password';
 const label=final?(phase==='otp'?copy.verifyContinue:copy.voterLogin):fieldKey==='identifier'?copy.identifier:fieldKey==='password'?copy.password:copy.otpLabel;
 const prompt=final?(phase==='otp'?c.verify:c.ready):c[fieldKey];
 const reader=!!(a.screenReader||guide?.screenReader||a.assistanceMode==='reader');
 current.current={a,reader,phase,prompt,c,submitting};
 const speak=useCallback(text=>{const value=current.current;if(session.current&&!value.reader&&text)void value.a.speakText(text,{force:true,inline:true});},[]);
 const finish=useCallback((update=true)=>{
  if(!session.current)return;session.current=false;
  current.current.a.clearVoice();current.current.a.setGuideEnabled(savedGuide.current);
  if(update){setOpen(false);setLocalProblem('');}
 },[]);
 const begin=()=>{
  if(submitting||phase==='reset')return;
  savedGuide.current=!!a.guideEnabled;session.current=true;intro.current=true;
  a.setGuideEnabled(false);a.clearVoice();setIndex(0);setLocalProblem('');setOpen(true);
 };
 useEffect(()=>{
  const remove=navigation?.addListener?.('blur',()=>finish());
  return()=>{remove?.();finish(false);};
 },[navigation,finish]);
 useEffect(()=>{
  if(previousPhase.current!==phase){previousPhase.current=phase;setIndex(0);setLocalProblem('');}
  if(phase==='reset'&&session.current)finish();
 },[phase,finish]);
 useEffect(()=>{
  if(!open||!session.current)return;
  if(a.settingsOpen){finish();return;}
  a.clearVoice();
  const prefix=intro.current?c.intro+' ':'';intro.current=false;
  speak(submitting?c.waiting:c[localProblem]||((error?c.problem+' ':'')+prefix+prompt));
  return()=>a.clearVoice();
 },[open,phase,effectiveIndex,language,submitting,error,localProblem,a.settingsOpen,a.clearVoice,prompt,c.intro,c.problem,c.waiting,speak,finish]);
 const focusCurrent=()=>{(final?submit:field).current?.focus?.();};
 useEffect(()=>{
  if(!open||submitting)return;
  const timer=setTimeout(focusCurrent,0);return()=>clearTimeout(timer);
 },[open,phase,effectiveIndex,submitting]);
 const close=()=>{finish();setTimeout(()=>entry.current?.focus?.(),0);};
 const next=()=>{
  if(submitting||final)return;
  const problem=fieldKey==='identifier'&&!identifier.trim()?'needIdentifier':fieldKey==='password'&&!password?'needPassword':fieldKey==='otp'&&!/^\d{6}$/.test(otp)?'needOtp':'';
  if(problem){if(localProblem===problem)speak(c[problem]);else setLocalProblem(problem);field.current?.focus?.();return;}
  setLocalProblem('');setIndex(i=>Math.min(i+1,last));
 };
 const repeat=()=>speak(submitting?c.waiting:c[localProblem]||((error?c.problem+' ':'')+prompt));
 const submitCurrent=()=>{
  if(submitting||submissionPending.current||!final||!session.current)return;
  submissionPending.current=true;a.clearVoice();
  const submittedPhase=phase;
  Promise.resolve().then(()=>{if(session.current&&current.current.phase===submittedPhase)return onSubmit();}).then(()=>{submissionPending.current=false;},()=>{submissionPending.current=false;if(session.current)setLocalProblem('problem');});
 };
 const scale=a.textScale||1,ink=a.highContrast?'#000':'#102A43';
 const text={fontSize:17*scale,lineHeight:26*scale,color:ink,writingDirection:language==='ur'?'rtl':'ltr'};
 const box={minHeight:54,borderWidth:1,borderColor:'#8C9FB4',borderRadius:12,padding:13,justifyContent:'center',alignItems:'center',backgroundColor:'#FFF'};
 const control=(title,action,disabled=false,primary=false)=><Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{disabled}} disabled={disabled} onPress={action} style={[box,{flex:1},primary&&{backgroundColor:'#1769E8',borderColor:'#1769E8'},disabled&&{opacity:.45}]}><Text style={[text,{fontWeight:'700',textAlign:'center'},primary&&{color:'#FFF'}]}>{title}</Text></Pressable>;
 if(phase==='reset')return null;
 return <>
  <Pressable ref={entry} accessibilityRole="button" accessibilityLabel={c.start} disabled={submitting} onPress={begin} style={[box,{alignSelf:'stretch',marginBottom:12}]}><Text style={[text,{fontWeight:'700'}]}>{c.start}</Text></Pressable>
  <Modal visible={open} animationType="none" onRequestClose={close} onShow={focusCurrent}>
   <KeyboardAvoidingView style={{flex:1,backgroundColor:'#F4F8FE'}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={{flex:1,width:'100%',maxWidth:580,alignSelf:'center',padding:16}}>
     <View style={{flexDirection:'row',alignItems:'center',gap:12,marginBottom:24}}>
      <Text accessibilityRole="header" style={[text,{fontWeight:'800',flex:1}]}>{c.start}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={c.close} onPress={close} style={box}><Text style={text}>{c.close}</Text></Pressable>
     </View>
     <ScrollView contentContainerStyle={{flexGrow:1,gap:16}} keyboardShouldPersistTaps="handled">
      <Text style={text}>{effectiveIndex+1} / {last+1}</Text>
      <Text accessibilityRole="header" style={[text,{fontSize:23*scale,fontWeight:'800'}]}>{label}</Text>
      {error?<Text accessibilityRole="alert" style={[text,{color:'#B42318'}]}>{error}</Text>:null}
      {localProblem?<Text accessibilityRole="alert" style={[text,{color:'#B42318'}]}>{c[localProblem]}</Text>:null}
      {!final?<TextInput key={phase+'-'+fieldKey} ref={field} accessibilityLabel={label} accessibilityHint={prompt} editable={!submitting} value={fieldKey==='identifier'?identifier:fieldKey==='password'?password:otp} onChangeText={value=>{setLocalProblem('');if(fieldKey==='identifier')onIdentifier(value);else if(fieldKey==='password')onPassword(value);else onOtp(value.replace(/\D/g,'').slice(0,6));}} secureTextEntry={fieldKey!=='identifier'} keyboardType={fieldKey==='otp'?'number-pad':'default'} autoCapitalize="none" autoCorrect={false} autoComplete={fieldKey==='identifier'?'username':fieldKey==='password'?'current-password':'sms-otp'} textContentType={fieldKey==='identifier'?'username':fieldKey==='password'?'password':'oneTimeCode'} maxLength={fieldKey==='otp'?6:undefined} returnKeyType="next" onSubmitEditing={next} style={[text,{borderWidth:2,borderColor:'#1769E8',borderRadius:12,minHeight:60,backgroundColor:'#FFF',padding:14}]} />:
       <Pressable ref={submit} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:submitting,busy:submitting}} disabled={submitting} onPress={submitCurrent} style={[box,{backgroundColor:'#1769E8',borderColor:'#1769E8',minHeight:64}]}>{submitting?<ActivityIndicator color="#FFF"/>:<Text style={[text,{color:'#FFF',fontWeight:'800'}]}>{label}</Text>}</Pressable>}
      {submitting?<Text accessibilityLiveRegion="polite" style={text}>{c.waiting}</Text>:null}
      {a.voiceError?<Text accessibilityRole="alert" style={[text,{color:'#B42318'}]}>{a.voiceError}</Text>:null}
     </ScrollView>
     {/* Fixed positions match the spoken orientation in every language. */}
     <View style={{flexDirection:'row',direction:'ltr',gap:8,paddingTop:16,paddingBottom:16}}>
      {control(c.back,()=>{setLocalProblem('');setIndex(i=>Math.max(0,i-1));},submitting||effectiveIndex===0)}
      {control(c.repeat,repeat)}
      {control(c.next,next,submitting||final,true)}
     </View>
    </View>
   </KeyboardAvoidingView>
  </Modal>
 </>;
}
