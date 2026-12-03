import {useSecureVoteI18n} from '../i18n/SecureVoteI18n';
import {usePageGuide} from './InPageReading';
import {useEffect} from 'react';
import {Platform} from 'react-native';
// Guidance now lives on the original page text. Keep existing form-error focus handling.
export default function EntryGuide({navigation,error,errorId}){
 const {t}=useSecureVoteI18n();
 const guide=usePageGuide();
 const announce=guide?.announce;
 useEffect(()=>{if(error)announce?.(t(String(error)));},[error,announce,t]);
 useEffect(()=>{
  if(!error||!errorId||Platform.OS!=='web')return;
  const timer=setTimeout(()=>{
   if(!navigation?.isFocused||navigation.isFocused())document.getElementById(errorId)?.focus?.();
  },50);
  return()=>clearTimeout(timer);
 },[error,errorId,navigation]);
 return null;
}
