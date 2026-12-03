import SpeechTranscript, {READ_ALONG_COPY} from './SpeechTranscript';
import React, {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, findNodeHandle, Platform, Pressable, Text, View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {ENTRY_GUIDE} from './EntryGuideCopy';

// This component only narrates fixed help. Form values are never accepted.
export default function EntryGuide({stage, navigation, error, errorId}) {
  const {language} = useSecureVoteI18n();
  const {speakText, clearVoice, stopVoice, textScale, highContrast, speechProgress} = useAccessibility();
  const heading = useRef(null);
  const [showText,setShowText]=useState(false);
  const copy = ENTRY_GUIDE[language] || ENTRY_GUIDE.en;
  const guide = copy[stage] || copy.login;
  const active = () => !navigation?.isFocused || navigation.isFocused();
  useEffect(() => {
    clearVoice();
    setShowText(false);
    const focus = () => {
      if(!active())return;
      if(Platform.OS==='web') heading.current?.focus?.();
      else { const handle=findNodeHandle(heading.current);if(handle)AccessibilityInfo.setAccessibilityFocus(handle); }
    };
    const timer=setTimeout(focus,50);
    const offFocus=navigation?.addListener?.('focus',focus);
    const offBlur=navigation?.addListener?.('blur',clearVoice);
    return()=>{clearTimeout(timer);offFocus?.();offBlur?.();clearVoice();};
  },[stage,language,navigation,clearVoice]);
  useEffect(()=>{
    if(!error || Platform.OS!=='web')return;
    const timer=setTimeout(()=>{if(active())document.getElementById(errorId)?.focus?.();},50);
    return()=>clearTimeout(timer);
  },[error,errorId]);
  useEffect(()=>{
    if(Platform.OS!=='web')return;
    const style=document.createElement('style');
    style.textContent='#securevote-login :focus-visible,#securevote-register :focus-visible { outline: 3px solid #102A43 !important; outline-offset: 3px !important; }';
    document.head.appendChild(style);return()=>style.remove();
  },[]);
  const ink=highContrast?'#000000':'#102A43';
  const textStyle={fontSize:16*textScale,lineHeight:25*textScale,color:ink,writingDirection:language==='ur'?'rtl':'ltr',textAlign:language==='ur'?'right':'left'};
  const read=()=>{void speakText(guide,{force:true,inline:true});};
  const normalized=guide.replace(/\s+/g,' ').trim();
  const reading=speechProgress?.text===normalized && ['loading','speaking'].includes(speechProgress.status);
  const labels=READ_ALONG_COPY[language] || READ_ALONG_COPY.en;
  return <View style={{marginVertical:10}}>
    <View style={{flexDirection:language==='ur'?'row-reverse':'row',flexWrap:'wrap',gap:8}}>
      {[{label:copy.listen,action:read},{label:copy.repeat,action:read},{label:copy.stop,action:stopVoice}].map((item,index)=><Pressable ref={index===0?heading:undefined} key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.action} style={{minHeight:44,minWidth:44,justifyContent:'center',paddingHorizontal:10,paddingVertical:8,borderWidth:1,borderColor:ink,borderRadius:8,backgroundColor:'#FFFFFF'}}><Text style={[textStyle,{fontSize:14*textScale,fontWeight:'600'}]}>{item.label}</Text></Pressable>)}
      <Pressable accessibilityRole="button" accessibilityState={{expanded:showText}} onPress={()=>setShowText(value=>!value)} style={{minHeight:44,justifyContent:'center',paddingHorizontal:8}}><Text style={[textStyle,{fontSize:14*textScale,textDecorationLine:'underline'}]}>{showText?labels.hide:labels.show}</Text></Pressable>
    </View>
    {reading ? <SpeechTranscript progress={speechProgress} language={language} textScale={textScale} /> : showText ? <Text style={[textStyle,{marginTop:12}]}>{guide}</Text> : null}
    {showText ? <Text style={[textStyle,{marginTop:10,fontSize:14*textScale}]}>{copy.keys}</Text> : null}
  </View>;
}
