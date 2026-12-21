import {checkSelfLimitChange,SELF_LIMIT_MODES} from './self-limit-policy.js';
import {videoDayIndex,dailyPlayEffectiveLimit,dailyScheduledLimit,dailyPlayRecorded,selfLimitSlot,selfLimitAt,selfLimitStanding} from './video-cycle-policy.js';
export {selfLimitSlot,selfLimitAt,selfLimitStanding,selfLimitForDay} from './video-cycle-policy.js';
// SDK-injected transaction. Firestore independently verifies identity, date, cap and audit.
export async function saveSelfLimit({db,api,householdId,uid,childId,action,day=-1,value,now=Date.now}){
 if(!['older','younger'].includes(childId)||!uid||!['mode','day','schedule'].includes(action))throw Error('invalid request');
 const profile=api.doc(db,'households',householdId,'profiles',childId),member=api.doc(db,'households',householdId,'members',uid);
 const audit=api.doc(api.collection(db,'households',householdId,'selfLimitAudit'));
 return api.runTransaction(db,async tx=>{
  const [ps,ms]=await Promise.all([tx.get(profile),tx.get(member)]);
  if(!ps.exists()||!ms.exists())throw Error('membership or profile missing');
  const p=ps.data(),m=ms.data(),parent=m.role==='parent',at=now(),today=videoDayIndex(at);
  if(!parent&&(m.role!=='kid'||m.childId!==childId))throw Error('identity');
  const patch={selfLimitAuditId:audit.id,updatedAt:api.serverTimestamp()};
  let before;
  if(action==='mode'){
   if(!parent||day!==-1||!SELF_LIMIT_MODES.includes(value))throw Error('disabled');
   before=p.selfLimitMode??'parent-only';patch.selfLimitMode=value;
  }else{
   if(![today,today+1].includes(day)||(action==='schedule'&&day!==today+1)||p.playMode!=='daily'||p.activeStart>0||p.videoStartedAt!=null||p.pauseStartedAt!=null)throw Error('day or active');
   if(p.dailyRewardCursor!==undefined&&p.dailyRewardCursor!==today)throw Error('daily rollover required');
   before=action==='schedule'?selfLimitStanding(p,day):selfLimitAt(p,day);
   const cap=day===today?dailyPlayEffectiveLimit(p,at):dailyScheduledLimit(p,day);
   if(!(parent&&value===null)){
    const error=checkSelfLimitChange({mode:parent?'bounded':p.selfLimitMode,playMode:p.playMode,authenticatedChildId:childId,targetChildId:childId,today,day,active:false,parentMinutes:cap,previousMinutes:before,standingMinutes:action==='day'?selfLimitStanding(p,day):null,proposedMinutes:value,usedMs:day===today?dailyPlayRecorded(p,at):0});
    if(error)throw Error(error);
   }
   if(action==='schedule')patch.selfLimitSchedule={fromDay:day,minutes:value,previousMinutes:selfLimitStanding(p,today)};
   else patch.selfLimitByDay={...(p.selfLimitByDay??{}),[selfLimitSlot(day)]:{day,minutes:value}};
  }
  if(before===value)return false;
  tx.update(profile,patch);
  tx.set(audit,{childId,actorUid:uid,actorRole:parent?'parent':'kid',action,day,before,after:value,createdAt:api.serverTimestamp()});
  return true;
 });
}
