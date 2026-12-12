import {effectivePausedMillis} from './pause-timing.js';
import {totalCycleUseMs,restEndWithDebt} from './cycle-policy.js';
import {dailyVideoLimit,dailyVideoRemaining,historicalVideoUsage,isDailyMode} from './video-cycle-policy.js';

// Shared timing rules for both the iPad UI and the authenticated voice client.
export function createTimerPolicy({model,ids,serverTimestamp}) {
 const MIN=60000,DAY=86400000,JST_OFFSET=9*60*MIN;
 const stampMillis=stamp=>stamp?.toMillis?.()||0;
function clockMinute(value){
  if(typeof value!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return null;
  const [h,m]=value.split(':').map(Number);return h*60+m;
}
function pausePolicy(){
  const obj=model.settings?.nightPause||{};
  const start=clockMinute(obj.start),end=clockMinute(obj.end);
  if(obj.enabled!==true||start===null||end===null||start<=end)return null;
  return {start,end,enabledAt:Math.max(0,Number(obj.enabledAt)||0)};
}
function nightWindow(t,policy){
  const day=Math.floor((t+JST_OFFSET)/DAY)*DAY-JST_OFFSET;
  const minute=(t-day)/MIN;
  if(minute<policy.end)return {paused:true,until:day+policy.end*MIN};
  if(minute>=policy.start)return {paused:true,until:day+DAY+policy.end*MIN};
  return {paused:false,until:day+policy.start*MIN};
}
function nightResumeMillis(p){return stampMillis(p?.nightResumeAt);}
function eligibleSlice(t,policy,resumeAt=0,resumeWindowEnd=0){
  const win=nightWindow(t,policy);
  if(!win.paused)return {eligible:true,until:win.until};
  const matching=resumeAt>0&&resumeWindowEnd===win.until
    && nightWindow(resumeAt,policy).paused&&nightWindow(resumeAt,policy).until===win.until;
  if(!matching)return {eligible:false,until:win.until};
  if(t<resumeAt)return {eligible:false,until:Math.min(win.until,resumeAt)};
  return {eligible:true,until:win.until};
}
function advanceEligible(start,duration,policy=pausePolicy(),resumeAt=0,resumeWindowEnd=0){
  if(!(duration>0))return start;
  if(!policy)return start+duration;
  let t=start,left=duration;
  for(let i=0;left>0&&i<2000;i++){
    if(t<policy.enabledAt){const step=Math.min(left,policy.enabledAt-t);left-=step;t+=step;continue;}
    const window=eligibleSlice(t,policy,resumeAt,resumeWindowEnd);
    if(!window.eligible){t=window.until;continue;}
    const step=Math.min(left,window.until-t);
    if(step<=0)throw Error('夜間時間帯の計算に失敗しました');
    left-=step;t+=step;
  }
  if(left>0)throw Error('待ち時間が長すぎます');
  return t;
}
function eligibleElapsed(start,end,policy=pausePolicy(),resumeAt=0,resumeWindowEnd=0){
  if(!(end>start))return 0;
  if(!policy)return end-start;
  let t=start,result=0;
  for(let i=0;t<end&&i<2000;i++){
    if(t<policy.enabledAt){const next=Math.min(end,policy.enabledAt);result+=next-t;t=next;continue;}
    const window=eligibleSlice(t,policy,resumeAt,resumeWindowEnd),next=Math.min(end,window.until);
    if(window.eligible)result+=next-t;
    t=next;
  }
  return result;
}
function normalRestEnd(p){
  const raw=Number(p?.restUntil)||0,start=Number(p?.restStart)||0;
  const policy=pausePolicy();
  if(!policy||raw<=start||raw<=policy.enabledAt)return raw;
  return Math.max(raw,advanceEligible(start,raw-start,policy,nightResumeMillis(p),Number(p?.nightResumeWindowEnd)||0));
}
function restEnd(p){return Math.max(normalRestEnd(p),p?.manualRestUntil||0);}
function normalWaitRemaining(p, now=Date.now()){
  const raw=Number(p?.restUntil)||0,start=Number(p?.restStart)||0,policy=pausePolicy();
  if(!policy||raw<=start||raw<=policy.enabledAt)return Math.max(0,raw-now);
  return Math.max(0,(raw-start)-eligibleElapsed(start,now,policy,nightResumeMillis(p),Number(p?.nightResumeWindowEnd)||0));
}
function manualWaitRemaining(p, now=Date.now()){
  const until=Number(p?.manualRestUntil)||0;
  if(until<=now)return 0;
  const started=stampMillis(p.manualRestSetAt),policy=pausePolicy();
  // Older v3.3 manual waits retain their already recorded end time.
  if(!policy||!started||started<policy.enabledAt)return until-now;
  const minutes=Number(p.manualRestMinutes)||0;
  if(minutes<=0)return until-now;
  return Math.max(0,Math.min(until-now,minutes*MIN-eligibleElapsed(started,now,policy,nightResumeMillis(p),Number(p?.nightResumeWindowEnd)||0)));
}
function waitingRemaining(p,now=Date.now()){
  return Math.max(normalWaitRemaining(p,now),manualWaitRemaining(p,now));
}
function totalPausedMillis(p,now=Date.now()){
  // No pauses in this session => never inherit a stale pauseTotalMs from a previous session.
  return effectivePausedMillis(p,now);
}
function activeElapsed(p,start,now=Date.now()){
  return start>0?Math.max(0,now-start-totalPausedMillis(p,now)):0;
}
function videoStartedMillis(p){const ms=stampMillis(p?.videoStartedAt);return ms>0?Math.floor(ms):0;}
function videoLimitOf(p){const n=Number(p?.videoDurationMinutes);return Number.isInteger(n)&&n>=1&&n<=240?n:30;}
function videoHistoryBaseline(p,now){
 const id=ids.find(id=>model.profiles[id]===p);
 return id?historicalVideoUsage(model.sessions,id,now):0;
}
function videoDayRemaining(p,now=Date.now(),limit=dailyVideoLimit(model.settings),baseline=videoHistoryBaseline(p,now)){return dailyVideoRemaining(p,limit,now,baseline);}
function exceptionOffer(p,now=Date.now()){
  if(isDailyMode(p))return false;
  const e=p?.restException;
  return e?.state==='offered' && Number(e.expiresAt)>now && Number(e.debtMs)>0 && [15,30,60].includes(Number(e.maxMinutes));
}
function exceptionActive(p){return p?.restException?.state==='active';}
function cycleUsedMs(p){return Math.max(0,Number(p?.cycleUsedMs)||0);}
function exceptionDebt(p){return exceptionActive(p)?Math.max(0,Number(p.restException.debtMs)||0):0;}
function exceptionStartChange(p){
  return exceptionOffer(p)?{restException:{...p.restException,state:'active',startedAt:serverTimestamp()}}:{};
}
function closeExceptionChange(p){
  return exceptionActive(p)?{restException:{...p.restException,state:'used',finishedAt:serverTimestamp()}}:{};
}
function specialTotalMs(p,duration){return totalCycleUseMs(cycleUsedMs(p),duration);}
function specialRestUntil(p,end,duration){return restEndWithDebt(Number(p.restUntil)||0,end,cycleUsedMs(p),duration,exceptionDebt(p));}
function specialSession(p){return exceptionActive(p)||cycleUsedMs(p)>0;}
 return Object.freeze({clockMinute,pausePolicy,nightWindow,nightResumeMillis,eligibleSlice,advanceEligible,eligibleElapsed,normalRestEnd,restEnd,normalWaitRemaining,manualWaitRemaining,waitingRemaining,totalPausedMillis,activeElapsed,videoStartedMillis,videoLimitOf,videoHistoryBaseline,videoDayRemaining,exceptionOffer,exceptionActive,cycleUsedMs,exceptionDebt,exceptionStartChange,closeExceptionChange,specialTotalMs,specialRestUntil,specialSession});
}
