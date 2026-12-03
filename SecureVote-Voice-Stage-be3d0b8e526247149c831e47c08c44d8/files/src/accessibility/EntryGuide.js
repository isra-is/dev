import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo, findNodeHandle, Platform, Pressable, Text, View} from 'react-native';
import {useAccessibility} from './AccessibilitySettings';
import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {ENTRY_GUIDE} from './EntryGuideCopy';

// This component only narrates fixed help. Form values are never accepted.
export default function EntryGuide({stage, navigation, error, errorId}) {
  const {language} = useSecureVoteI18n();
  const {speakText, clearVoice, stopVoice, textScale, highContrast} = useAccessibility();
  const heading = useRef(null);
  const copy = ENTRY_GUIDE[language] || ENTRY_GUIDE.en;
  const guide = copy[stage] || copy.login;
  const active = () => !navigation?.isFocused || navigation.isFocused();
  useEffect(() => {
    clearVoice();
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
  const read=()=>{void speakText(guide,{force:true});};
  return <View style={{borderWidth:1,borderColor:highContrast?'#000000':'#B7CEF4',borderRadius:12,padding:16,marginVertical:16,backgroundColor:'#FFFFFF'}}>
    <Text ref={heading} accessibilityRole="header" {...(Platform.OS==='web'?{tabIndex:-1}:{accessible:true})} style={[textStyle,{fontWeight:'700',marginBottom:8}]}>{copy.help}</Text>
    <Text style={textStyle}>{guide}</Text>
    <View style={{flexDirection:language==='ur'?'row-reverse':'row',flexWrap:'wrap',gap:8,marginTop:12}}>
      {[{label:copy.listen,action:read},{label:copy.repeat,action:read},{label:copy.stop,action:stopVoice}].map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.action} style={{minHeight:48,minWidth:48,justifyContent:'center',paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderColor:ink,borderRadius:8}}><Text style={[textStyle,{fontWeight:'600'}]}>{item.label}</Text></Pressable>)}
    </View>
    <Text style={[textStyle,{marginTop:12,fontSize:14*textScale}]}>{copy.keys}</Text>
  </View>;
}
