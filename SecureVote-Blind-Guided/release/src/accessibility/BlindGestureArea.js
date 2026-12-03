import React,{useEffect,useRef,useState} from 'react';
import { Platform, Text, View } from 'react-native';
import { createGestureMachine, HOLD_MS } from './BlindPolicy';
export default function BlindGestureArea({label,onGesture,onReady,onCancel,hold=false,disabled=false,resetKey,children}) {
 const machine=useRef(null),latest=useRef({}),timer=useRef(null),size=useRef({width:1,height:1});
 const [holding,setHolding]=useState(false);latest.current={onGesture,onReady,onCancel,disabled};
 if(!machine.current)machine.current=createGestureMachine({hold});
 const cancel=(announce=false)=>{machine.current.cancel();clearTimeout(timer.current);setHolding(false);if(announce)latest.current.onCancel?.();};
 useEffect(()=>{cancel();return()=>{machine.current.cancel();clearTimeout(timer.current);};},[disabled,resetKey]);
 const start=(x,y,count,id)=>{if(latest.current.disabled)return;if(!machine.current.start(x,y,count,id)){cancel();return;}setHolding(true);if(hold)timer.current=setTimeout(()=>latest.current.onReady?.(),HOLD_MS);};
 const move=(x,y,count,inside)=>{const valid=machine.current.move(x,y,count,inside);if(valid===false||!inside||count!==1){clearTimeout(timer.current);setHolding(false);}};
 const end=(x,y,inside,id)=>{clearTimeout(timer.current);setHolding(false);if(latest.current.disabled){cancel();return;}const action=machine.current.end(x,y,inside,id);if(action)latest.current.onGesture?.(action);else if(hold)latest.current.onCancel?.();};
 const body=children||<Text style={{fontSize:17,color:'#102A43',fontWeight:'700',textAlign:'center'}}>{label}</Text>;
 if(Platform.OS==='web'){
  const point=e=>{const r=e.currentTarget.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,inside:e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};};
  return React.createElement('div',{role:'group','aria-label':label,'aria-disabled':disabled||undefined,tabIndex:0,
   style:{minHeight:hold?108:112,padding:14,border:'2px solid #1769E8',borderRadius:14,display:'flex',alignItems:'center',justifyContent:'center',background:holding?'#DCEAFF':'#EDF4FF',touchAction:'none',userSelect:'none'},
   onPointerDown:e=>{if(e.button!==0||e.isPrimary===false){cancel();return;}const p=point(e);e.currentTarget.setPointerCapture?.(e.pointerId);start(p.x,p.y,1,e.pointerId);},
   onPointerMove:e=>{const p=point(e);move(p.x,p.y,1,p.inside);},onPointerUp:e=>{const p=point(e);end(p.x,p.y,p.inside,e.pointerId);},
   onPointerCancel:()=>cancel(),onLostPointerCapture:()=>cancel(),onBlur:()=>cancel(),
   onKeyDown:e=>{if(disabled)return;if(e.key==='Escape'){e.preventDefault();cancel(true);}if(['Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat&&hold)start(0,0,1,'keyboard');}},
   onKeyUp:e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();if(hold)end(0,0,true,'keyboard');else if(!disabled)latest.current.onGesture?.('activate');}},
  },body);
 }
 const data=e=>e.nativeEvent;
 const inside=e=>e.locationX>=0&&e.locationY>=0&&e.locationX<=size.current.width&&e.locationY<=size.current.height;
 return <View accessible accessibilityLabel={label} onLayout={e=>{size.current=e.nativeEvent.layout;}}
  onStartShouldSetResponder={()=>!disabled} onResponderGrant={event=>{const e=data(event);start(e.locationX,e.locationY,e.touches?.length||1,e.identifier);}}
  onResponderMove={event=>{const e=data(event);move(e.locationX,e.locationY,e.touches?.length||1,inside(e));}}
  onResponderRelease={event=>{const e=data(event);end(e.locationX,e.locationY,inside(e),e.identifier);}}
  onResponderTerminationRequest={()=>true} onResponderTerminate={()=>cancel()}
  style={{minHeight:hold?108:112,padding:14,borderWidth:2,borderColor:'#1769E8',borderRadius:14,backgroundColor:holding?'#DCEAFF':'#EDF4FF',justifyContent:'center'}}>{body}</View>;
}
