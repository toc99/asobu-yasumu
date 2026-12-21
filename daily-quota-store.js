import {videoDayIndex,dailyScheduledLimit,dailyExtraMinutes,isDailyMode,dailyPlayLimit,videoDayStart} from './video-cycle-policy.js?v=3.46.0';
const valid=n=>Number.isInteger(n)&&n>=1&&n<=1440;
export function makeCalendar(p,day,config){
 const {enabled,weekday,saturday,holiday,vacationFrom=0,vacationTo=0,vacationMinutes=weekday,dates={}}=config;
 if(typeof enabled!=='boolean'||![weekday,saturday,holiday,vacationMinutes].every(valid)
  ||!Number.isInteger(vacationFrom)||!Number.isInteger(vacationTo)||vacationFrom<0||vacationTo<vacationFrom||vacationTo-vacationFrom>366
  ||Object.keys(dates).length>24||Object.entries(dates).some(([d,n])=>!/^\d+$/.test(d)||Number(d)<day+1||!valid(n)))throw Error('上限・日付・特別日の入力を確認してください。');
 return {enabled,weekday,saturday,holiday,vacationFrom,vacationTo,vacationMinutes,dates,fromDay:day+1,priorDay:day,priorMinutes:dailyScheduledLimit(p,day)};
}
export const extensionRequestFor=(p,day)=>p?.dailyExtensionRequest?.day===day?p.dailyExtensionRequest:null;
export async function saveDailyQuota({db,api,householdId,uid,id,action,config,minutes,reason='',expectedRequest,clock=Date.now}){
 if(!['older','younger'].includes(id)||!['calendar','request','grant','approve','reject'].includes(action))throw Error('操作が正しくありません。');
 const ref=api.doc(db,'households',householdId,'profiles',id),audit=api.doc(api.collection(db,'households',householdId,'auditLogs'));
 return api.runTransaction(db,async tx=>{
  const snap=await tx.get(ref);if(!snap.exists())throw Error('プロフィールがありません。');
  const p=snap.data(),now=clock(),day=videoDayIndex(now),request=extensionRequestFor(p,day),stamp=api.serverTimestamp();
  if(!isDailyMode(p)||!dailyPlayLimit(p)||p.dailyRewardCursor!=null&&p.dailyRewardCursor!==day)throw Error('制限時間モード・日付を確認してください。');
  const prior=dailyExtraMinutes(p,day),base=dailyScheduledLimit(p,day);
  const patch={updatedAt:stamp,dailyQuotaAuditId:audit.id};let before='',after='',event='daily_'+action,role='parent';
  if(action==='calendar'){
   patch.dailyCalendar=makeCalendar(p,day,config);
   before='日別設定 '+(p.dailyCalendar?.enabled?'ON':'OFF');
   after='翌日から '+(config.enabled?'平日'+config.weekday+'分／土曜'+config.saturday+'分／日祝'+config.holiday+'分':'通常設定')+'／特別日'+Object.keys(config.dates||{}).length+'件';
  }else if(action==='request'){
   if(request?.status==='pending')throw Error('すでに申請中です。');
   if(!Number.isInteger(minutes)||minutes<1||minutes>240||typeof reason!=='string'||reason.length>120)throw Error('申請内容を確認してください。');
   patch.dailyExtensionRequest={day,minutes,reason,status:'pending',requestedBy:uid,requestedAt:stamp,decidedBy:'',decidedAt:null};
   event='daily_extension_request';role='kid';before='未申請';after=minutes+'分：'+reason;
  }else{
   if(action!=='grant'){
    if(request?.status!=='pending'||request.requestedAt?.toMillis?.()!==expectedRequest)throw Error('申請が更新されました。画面を確認してください。');
    minutes=request.minutes;
    patch.dailyExtensionRequest={...request,status:action==='approve'?'approved':'rejected',decidedBy:uid,decidedAt:stamp};
   }
   if(action!=='reject'){
    if(!Number.isInteger(minutes)||minutes<1||minutes>240||base+prior+minutes>1440)throw Error('追加時間は1〜240分、当日上限との合計は1440分以内で設定してください。');
    patch.dailyExtra={day,minutes:prior+minutes};
   }
   event='daily_extension_'+({grant:'grant',approve:'approved',reject:'rejected'}[action]);
   before='追加 '+prior+'分';after=action==='reject'?'申請を見送り':minutes+'分追加（合計 '+(prior+minutes)+'分）';
  }
  tx.update(ref,patch);
  tx.set(audit,{action:event,childId:id,actorUid:uid,actorRole:role,createdAt:stamp,before,after,sessionId:''});
  return patch;
 });
}
