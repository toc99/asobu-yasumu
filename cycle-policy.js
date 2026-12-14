// v3.16: pure helpers for one game/video usage cycle and preserved rest debt.
export function totalCycleUseMs(carriedMs,latestMs){
  if(!Number.isFinite(carriedMs)||!Number.isFinite(latestMs)||carriedMs<0||latestMs<0)
    throw new RangeError('Negative or non-finite cycle duration');
  return Math.round(carriedMs+latestMs);
}
export function restEndWithDebt(previousRawEnd,end,carriedMs,latestMs,restDebtMs=0){
  if(!Number.isFinite(restDebtMs)||restDebtMs<0)throw new RangeError('Invalid rest debt');
  return Math.max(previousRawEnd||0,end+totalCycleUseMs(carriedMs,latestMs)+Math.round(restDebtMs));
}

// Live game/video estimate including previous-use carry, approved exception debt, and manual delay.
export function projectNextPlayableTime(now,currentUseMs,carriedUseMs,previousRawRestUntil,manualRestUntil,restDebtMs,advanceEligible){
  if(typeof advanceEligible!=='function')throw new TypeError('advanceEligible required');
  const rawEnd=restEndWithDebt(previousRawRestUntil,now,carriedUseMs,currentUseMs,restDebtMs);
  return Math.max(Number(manualRestUntil)||0,advanceEligible(now,Math.max(0,rawEnd-now)));
}

// Night carryover is an informational projection only; never changes the rest ledger.
const CARRY_MIN=60000,CARRY_DAY=86400000,CARRY_JST=32400000;
const carryClock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
const carryStamp=x=>x?.toMillis?.()||0;
function carryNight(settings,t){
  const n=settings?.nightPause||{},start=carryClock(n.start),end=carryClock(n.end);
  if(n.enabled!==true||start===null||end===null||start<=end)return null;
  const enabledAt=Math.max(0,Number(n.enabledAt)||0);
  const day=Math.floor((t+CARRY_JST)/CARRY_DAY)*CARRY_DAY-CARRY_JST;
  const morning=day+end*CARRY_MIN;
  const stop=t<morning?day-CARRY_DAY+start*CARRY_MIN:day+start*CARRY_MIN;
  return {stop,morning:stop+CARRY_DAY-(start-end)*CARRY_MIN,enabledAt};
}
// Caller supplies actual active milliseconds (excluding pauses); one-for-one rest.
export function carryoverForecast(p,settings,now,usedMs){
  if(p?.playMode==='daily'||!Number.isFinite(usedMs)||usedMs<0)return null;
  const start=Number(p?.activeStart)||carryStamp(p?.videoStartedAt);
  if(!start||start>now)return null;
  const night=carryNight(settings,now);
  if(!night||now<night.enabledAt)return null;
  const {stop,morning,enabledAt}=night;
  const resume=carryStamp(p.nightResumeAt);
  if(now>=stop&&resume>=Math.max(stop,enabledAt)&&resume<=now&&Number(p.nightResumeWindowEnd)===morning)return null;
  const debt=Math.max(0,Number(p.cycleUsedMs)||0)+(p.restException?.state==='active'?Math.max(0,Number(p.restException.debtMs)||0):0);
  const raw=restEndWithDebt(Number(p.restUntil)||0,now,debt,usedMs);
  const anchor=now-usedMs;
  const boundary=Math.ceil(Math.max(start,enabledAt,Math.min(stop,Number(p.restUntil)>stop?start:(stop+anchor-debt)/2)));
  const carryMs=Math.max(0,raw-Math.max(now,stop));
  return {stop,morning,boundary,carryMs,untilMs:Math.max(0,boundary-now),rate:now<stop?2:1};
}
// The first night crossed by a completed normal rest; excludes manual-only waiting.
export function completedCarryover(p,settings){
  if(!p||p.playMode==='daily')return null;
  const start=Number(p.restStart)||0,raw=Number(p.restUntil)||0;
  if(!start||raw<=start)return null;
  const night=carryNight(settings,Math.max(start,Number(settings?.nightPause?.enabledAt)||0));
  if(!night)return null;
  const {stop,morning,enabledAt}=night;
  if(raw<=Math.max(start,stop,enabledAt))return null;
  const pauseStart=Math.max(start,stop,enabledAt);
  if(pauseStart>=morning)return null;
  const resume=carryStamp(p.nightResumeAt);
  const resumeAt=resume>=Math.max(stop,enabledAt)&&resume<morning&&Number(p.nightResumeWindowEnd)===morning?Math.max(start,resume):morning;
  if(resumeAt<=pauseStart)return null;
  return {stop,morning,resumeAt,carryMs:raw-pauseStart};
}

// Keep a fresh, locally observed resume timestamp, never written back to Firestore.
// A restart with no preceding snapshot deliberately does not replay a past crossing.
export function observeCarryResume(previous,next,now=Date.now()){
  if(!next)return null;
  const active=p=>Number(p?.activeStart)||carryStamp(p?.videoStartedAt);
  const same=active(next)>0&&active(previous)===active(next)&&Boolean(previous?.activeStart)===Boolean(next.activeStart);
  let at=0;
  if(same&&!carryStamp(next.pauseStartedAt)){
    const updated=carryStamp(next.updatedAt);
    at=carryStamp(previous?.pauseStartedAt)>0&&updated>=carryStamp(previous.pauseStartedAt)&&updated<=now&&now-updated<90000
      ?updated:Number(previous?.carryResumeObservedAt)||0;
  }
  return {...next,carryResumeObservedAt:at};
}
