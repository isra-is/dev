import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { voterRoute } from './BlindPolicy';
export default function useBlindMode(clearVoice) {
 const [route,setRoute]=useState(null),[enabled,setEnabled]=useState(false),[setup,setSetup]=useState(false);
 const [reader,setReader]=useState(false),[nativeReader,setNativeReader]=useState(false),[haptics,setHaptics]=useState(false);
 const [caption,setCaption]=useState(''),[paused,setPaused]=useState(false),[epoch,setEpoch]=useState(0);
 const [ready,setReady]=useState(false),[storageError,setStorageError]=useState(false),edited=useRef(false);
 const state=useRef({route:null,enabled:false,setup:false,reader:false,haptics:false,paused:false});
 const effectiveReader=reader||nativeReader;
 Object.assign(state.current,{route,enabled,setup,reader:effectiveReader,haptics,paused});
 const setActiveRoute=useCallback(value=>{if(state.current.route===value)return;state.current.route=value;clearVoice();setCaption('');setRoute(value);setEpoch(n=>n+1);if(!voterRoute(value)){state.current.enabled=false;state.current.setup=false;setEnabled(false);setSetup(false);}},[clearVoice]);
 const exit=useCallback(()=>{state.current.enabled=false;state.current.setup=false;clearVoice();setEnabled(false);setSetup(false);setCaption('');setEpoch(n=>n+1);},[clearVoice]);
 const open=useCallback(()=>{if(!voterRoute(state.current.route))return;clearVoice();setSetup(true);state.current.setup=true;},[clearVoice]);
 const start=useCallback(()=>{if(!voterRoute(state.current.route))return;clearVoice();Object.assign(state.current,{enabled:true,setup:false,paused:false});setEnabled(true);setSetup(false);setPaused(false);setCaption('');setEpoch(n=>n+1);},[clearVoice]);
 const stop=useCallback(()=>{state.current.paused=true;setPaused(true);clearVoice();},[clearVoice]);
 const resume=useCallback(()=>{state.current.paused=false;setPaused(false);},[]);
 const changeReader=useCallback(value=>{edited.current=true;state.current.reader=value||nativeReader;setReader(value);clearVoice();setEpoch(n=>n+1);},[nativeReader,clearVoice]);
 const changeHaptics=useCallback(value=>{edited.current=true;state.current.haptics=value;setHaptics(value);},[]);
 const vibrate=useCallback((kind='move',test=false)=>{
  const s=state.current;if(!voterRoute(s.route)||!s.haptics||(!test&&!s.enabled))return false;
  const pattern=kind==='error'?[70,60,70,60,70]:kind==='selected'?[40,50,40]:kind==='position'?[120]:[35];
  try{if(Platform.OS==='web')return globalThis.navigator?.vibrate?.(pattern)===true;Vibration.vibrate([0,...pattern]);return true;}catch{return false;}
 },[]);
 useEffect(()=>{
  let alive=true;
  AsyncStorage.getItem('securevote_blind_preferences_v1').then(raw=>{if(!alive||edited.current||!raw)return;const v=JSON.parse(raw);setReader(v.reader===true);setHaptics(v.haptics===true);}).catch(()=>{if(alive)setStorageError(true);}).finally(()=>{if(alive)setReady(true);});
  const interrupt=()=>{clearVoice();setCaption('');setEpoch(n=>n+1);};
  let sub,app;
  if(Platform.OS!=='web'){
   const changed=value=>{if(!alive)return;setNativeReader(value);if(value){state.current.reader=true;clearVoice();}setEpoch(n=>n+1);};
   AccessibilityInfo.isScreenReaderEnabled().then(changed).catch(()=>{});
   sub=AccessibilityInfo.addEventListener('screenReaderChanged',changed);
   app=AppState.addEventListener('change',status=>{if(status!=='active')interrupt();});
  }else{globalThis.document?.addEventListener('visibilitychange',interrupt);globalThis.window?.addEventListener('blur',interrupt);}
  return()=>{alive=false;sub?.remove?.();app?.remove?.();globalThis.document?.removeEventListener?.('visibilitychange',interrupt);globalThis.window?.removeEventListener?.('blur',interrupt);};
 },[clearVoice]);
 useEffect(()=>{if(ready)AsyncStorage.setItem('securevote_blind_preferences_v1',JSON.stringify({reader,haptics})).catch(()=>setStorageError(true));},[ready,reader,haptics]);
 return {state,route,setActiveRoute,enabled,setup,open,start,exit,reader:effectiveReader,changeReader,haptics,changeHaptics,vibrate,
  caption,setCaption,paused,stop,resume,epoch,storageError,hapticsAvailable:Platform.OS!=='web'||typeof globalThis.navigator?.vibrate==='function'};
}
