import React,{useEffect,useState} from 'react';
import { Modal,Pressable,ScrollView,Text,View } from 'react-native';
import BlindGestureArea from './BlindGestureArea';
import { blindCopy } from './BlindCopy';
export function BlindButton({label,onPress,disabled=false,primary=false,...props}) {
 return <Pressable {...props} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
  style={{minHeight:48,minWidth:48,padding:12,borderWidth:1,borderColor:'#1769E8',borderRadius:10,backgroundColor:primary?'#1769E8':'#FFF',opacity:disabled?.5:1,justifyContent:'center'}}><Text style={{fontSize:16,color:primary?'#FFF':'#102A43',fontWeight:'600'}}>{label}</Text></Pressable>;
}
export default function BlindModeSetup({blind,language,speakGuide,voiceError}) {
 const copy=blindCopy(language),[practice,setPractice]=useState(-1);
 const message=practice<0?copy.intro:practice===0?copy.practiceNext:practice===1?copy.practicePrevious:practice===2?copy.practiceActivate:copy.practiceSuccess;
 useEffect(()=>{if(!blind.setup){setPractice(-1);return;}speakGuide([message,practice<0?copy.privacy:'',practice<0?(blind.reader?copy.readerHelp:copy.gestures):''].filter(Boolean).join(' '),{manual:true});},[blind.setup,practice,language,blind.reader,speakGuide]);
 return <Modal visible={blind.setup} transparent animationType="fade" onRequestClose={blind.exit}>
  <View style={{flex:1,backgroundColor:'rgba(16,42,67,.6)',justifyContent:'center',padding:16}}>
   <ScrollView contentContainerStyle={{padding:20,gap:12}} style={{alignSelf:'center',width:'100%',maxWidth:560,maxHeight:'92%',backgroundColor:'#FFF',borderRadius:18}}>
    <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'800',color:'#102A43'}}>{copy.title}</Text>
    <Text accessibilityLiveRegion={blind.reader?'polite':'off'} style={{fontSize:17,lineHeight:25,color:'#102A43'}}>{message}</Text>
    {practice<0?<><Text style={{fontSize:16,lineHeight:24,color:'#102A43'}}>{copy.privacy}</Text><Text style={{fontSize:16,lineHeight:24,color:'#102A43'}}>{blind.reader?copy.readerHelp:copy.gestures}</Text></>:null}
    <BlindButton label={(blind.reader?'':'✓ ')+copy.useGestures} onPress={()=>blind.changeReader(false)}/>
    <BlindButton label={(blind.reader?'✓ ':'')+copy.useReader} onPress={()=>blind.changeReader(true)}/>
    {blind.hapticsAvailable?<BlindButton label={(blind.haptics?'✓ ':'')+copy.vibration} onPress={()=>{blind.changeHaptics(!blind.haptics);if(!blind.haptics)blind.vibrate('move',true);}}/>:<Text>{copy.noVibration}</Text>}
    {!blind.reader?<><BlindButton label={copy.practice} onPress={()=>setPractice(0)}/>
     {practice>=0&&practice<3?<BlindGestureArea label={copy.pad} resetKey={practice} onGesture={action=>{if(action===['next','previous','activate'][practice]){blind.vibrate('move',true);setPractice(n=>n+1);}else speakGuide(message,{manual:true});}}/>:null}</>:null}
    {voiceError&&!blind.reader?<Text accessibilityRole="alert" style={{color:'#B42318'}}>{voiceError}</Text>:null}
    <BlindButton label={copy.repeat} onPress={()=>speakGuide([message,copy.privacy,blind.reader?copy.readerHelp:copy.gestures].join(' '),{manual:true})}/>
    <BlindButton label={copy.start} primary onPress={blind.start}/>
    <BlindButton label={copy.exit} onPress={blind.exit}/>
   </ScrollView>
  </View>
 </Modal>;
}
