export const VOTER_ROUTES = ['Landing','Login','Register','Dashboard','Candidates','ReviewVote','Results','FaceEnrollment'];
export const voterRoute = route => VOTER_ROUTES.includes(route);
export const HOLD_MS = 2000;
export function canSpeak(route, enabled, reader, options = {}) {
  return voterRoute(route) && !(enabled && (!options.blind || reader));
}
export function privateRegion(region) { return /^selected(?:-|$)/.test(String(region)); }
export function navigable(entries) { return entries.filter(([,i]) => !i.disabled && !i.skipBlind && (i.activate || i.input || i.blindText)).sort((a,b)=>Number(!!(b[1].input||b[1].guideKey||b[1].blindText||b[1].blindPrimary))-Number(!!(a[1].input||a[1].guideKey||a[1].blindText||a[1].blindPrimary))); }
export function nextEntry(entries, id, direction) {
  const list = navigable(entries), index = list.findIndex(([key]) => key === id);
  return list[index < 0 ? direction < 0 ? list.length-1 : 0 : index + direction] || null;
}
// No values, tokens, passwords, or OTPs enter this description.
export function stepDescription(item, copy) {
  const state = item.checked === true ? copy.selected : item.checked === false ? copy.notSelected : '';
  return [item.blindText || item.prompt, state, item.input ? copy.inputHelp : item.guideKey === 'castVote' ? copy.finalHint : item.activate ? copy.activateHint : copy.readHint].filter(Boolean).join('. ');
}
export function createGestureMachine({clock=()=>Date.now(), hold=false}={}) {
  let down=null, tap=null;
  const cancel=()=>{down=null;tap=null;};
  return {
    cancel,
    start(x,y,count=1,id=1){if(count!==1 || down){cancel();return false;}down={x,y,id,at:clock(),cancelled:false};return true;},
    move(x,y,count=1,inside=true){if(!down)return;if(count!==1||!inside||(hold&&Math.hypot(x-down.x,y-down.y)>18))down.cancelled=true;return !down.cancelled;},
    end(x,y,inside=true,id=1){
      const old=down;down=null;if(!old||old.cancelled||!inside||old.id!==id){tap=null;return null;}
      const elapsed=clock()-old.at,dx=x-old.x,dy=y-old.y;
      if(hold){tap=null;return elapsed>=HOLD_MS&&Math.hypot(dx,dy)<=18?'confirm':null;}
      if(elapsed<1500&&Math.abs(dx)>=55&&Math.abs(dx)>Math.abs(dy)*1.6){tap=null;return dx>0?'next':'previous';}
      if(elapsed>500||Math.hypot(dx,dy)>18){tap=null;return null;}
      const now=clock();if(tap&&now-tap.at<=450&&Math.hypot(x-tap.x,y-tap.y)<=35){tap=null;return 'activate';}
      tap={at:now,x,y};return null;
    }
  };
}
// A confirmation is single-use and bound to the current vote context.
export function createConfirmationGate() {
  let pending=null;
  return {
    open(key){pending=key;}, cancel(){pending=null;},
    consume(key,valid){if(!valid||pending===null||pending!==key){pending=null;return false;}pending=null;return true;}
  };
}
