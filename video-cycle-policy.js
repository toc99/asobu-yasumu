// v3.19.0: a game/video mode switch must not reset the per-cycle video allowance.
// Only completed video segments contribute here; the currently running segment is timed separately.
const MINUTE=60000;
export function recordedVideoMillis(profile){
  const raw=Number(profile?.cycleVideoUsedMs??0);
  return Number.isFinite(raw)&&raw>=0?Math.floor(raw):0;
}
export function remainingVideoMs(limitMinutes,usedMs=0){
  if(!Number.isInteger(limitMinutes)||limitMinutes<1||limitMinutes>240)
    throw new RangeError('Invalid video time limit');
  if(!Number.isFinite(usedMs)||usedMs<0)throw new RangeError('Invalid video use');
  return Math.max(0,limitMinutes*MINUTE-Math.floor(usedMs));
}
export function nextVideoUseMs(previousVideoMs,segmentMs,segmentWasVideo){
  if(!Number.isFinite(previousVideoMs)||previousVideoMs<0||!Number.isFinite(segmentMs)||segmentMs<0)
    throw new RangeError('Invalid video segment');
  return Math.floor(previousVideoMs)+(segmentWasVideo?Math.floor(segmentMs):0);
}

 
// v3.32: independent per-child calendar-day allowance, JST (not device timezone).
const DAY=86400000,JST=32400000;
export const videoDayIndex=now=>Math.floor((now+JST)/DAY);
export const videoDayStart=now=>videoDayIndex(now)*DAY-JST;
const stamp=v=>Math.floor(Number(v?.toMillis?.())||0);
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0?v:0;
export const videoDailyPauseReset=()=>({day:-1,usedMs:0});
export function dailyVideoRecorded(p,now){
 const d=p?.dailyVideoUsage;
 return d?.day===videoDayIndex(now)?nonnegative(d.usedMs):0;
}
export function dailyVideoLimit(settings){const n=Number(settings?.videoLimitMinutes??30);return Number.isInteger(n)&&n>=1&&n<=240?n:30;}
export function dailyVideoPauseAfterResume(p,now){
 const day=videoDayIndex(now),start=videoDayStart(now),paused=stamp(p?.pauseStartedAt);
 const old=p?.videoDailyPause;
 const previous=old?.day===day?nonnegative(old.usedMs):!old&&stamp(p?.videoStartedAt)>=start?nonnegative(p?.pauseTotalMs):0;
 return {day,usedMs:previous+Math.max(0,now-Math.max(start,paused))};
}
export function dailyVideoContribution(p,start,end,duration){
 const wall=Math.max(0,end-start),actual=Math.max(0,Math.min(wall,Math.floor(duration)));
 const boundary=videoDayStart(end);
 if(start>=boundary)return actual;
 const activeEnd=Math.max(start,Math.min(end,stamp(p?.pauseStartedAt)||end));
 const elapsed=Math.max(0,activeEnd-boundary),pause=p?.videoDailyPause;
 const past=pause?.day===videoDayIndex(end)?nonnegative(pause.usedMs):0;
 // Legacy sessions with no per-day pause information use a conservative cap.
 return Math.min(actual,Math.max(0,elapsed-past));
}
export function dailyVideoActive(p,now){
 const start=stamp(p?.videoStartedAt);
 if(!start)return 0;
 const count=Number(p?.pauseCount)||0;
 const pause=count>0?nonnegative(p?.pauseTotalMs)+Math.max(0,stamp(p.pauseStartedAt)?now-stamp(p.pauseStartedAt):0):0;
 return dailyVideoContribution(p,start,now,Math.max(0,now-start-pause));
}
export function dailyVideoUsageAfter(p,now,contribution=0,baseline=0){
 const day=videoDayIndex(now);
 const used=p?.dailyVideoUsage?.day===day?dailyVideoRecorded(p,now):Math.max(0,Math.floor(baseline));
 return {day,usedMs:used+Math.max(0,Math.floor(contribution))};
}
export function dailyVideoRemaining(p,limit,now,baseline=0){
 const used=p?.dailyVideoUsage?.day===videoDayIndex(now)?dailyVideoRecorded(p,now):Math.max(0,Math.floor(baseline));
 return remainingVideoMs(limit,used+dailyVideoActive(p,now));
}
export function dailyVideoDeadline(p,limit,now,baseline=0){
 if(!stamp(p?.videoStartedAt))return 0;
 const used=p?.dailyVideoUsage?.day===videoDayIndex(now)?dailyVideoRecorded(p,now):Math.max(0,Math.floor(baseline));
 return now+limit*MINUTE-used-dailyVideoActive(p,now);
}
export function historicalVideoUsage(rows,id,now){
 const begin=videoDayStart(now);
 return rows.reduce((sum,s)=>{
  if(s.childId!==id||s.activityType!=='video')return sum;
  const wall=Math.max(0,Number(s.end)-Number(s.start));
  if(!wall)return sum;
  const overlap=Math.max(0,Math.min(Number(s.end),now)-Math.max(Number(s.start),begin));
  return sum+Math.min(overlap,Math.round(overlap*Math.max(0,Math.min(wall,Number(s.duration)||0))/wall));
 },0);
}
