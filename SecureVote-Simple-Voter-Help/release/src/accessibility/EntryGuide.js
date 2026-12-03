import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {usePageGuide} from './InPageReading';
import {useEffect} from 'react';
import {useAccessibility} from './AccessibilitySettings';
import {Platform} from 'react-native';
// Guidance now lives on the original page text. Keep existing form-error focus handling.
export default function EntryGuide({navigation,error,errorId}){
 const {t}=useSecureVoteI18n();
 const guide=usePageGuide(),{feedback}=useAccessibility();
 const announce=guide?.announce;
 useEffect(()=>{if(error){feedback('error');announce?.(t(String(error)));}},[error,announce,t,feedback]);
 useEffect(()=>{
  if(!error||!errorId||Platform.OS!=='web')return;
  const timer=setTimeout(()=>{
   if(!navigation?.isFocused||navigation.isFocused())document.getElementById(errorId)?.focus?.();
  },50);
  return()=>clearTimeout(timer);
 },[error,errorId,navigation]);
 return null;
}
