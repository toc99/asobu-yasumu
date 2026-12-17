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

/* v3.35: combined per-child daily quota, JST and excluding pause time. */
export const isDailyMode=p=>p?.playMode==='daily';
export function dailyPlayLimit(p){const n=p?.dailyLimitMinutes;return Number.isInteger(n)&&n>=1&&n<=1440?n:0;}
// After the grace period count the entire excess. No debt beyond the following JST day.
export function dailyPenaltyAmount(usedMs,effectiveMinutes,baseMinutes){
 const excess=Math.max(0,usedMs-effectiveMinutes*MINUTE);
 return excess<=2*MINUTE?0:Math.min(Math.ceil(excess/MINUTE),baseMinutes);
}
function penaltyForDay(p,day){
 const prior=p?.dailyRewardHistory?.[String(day-1)];
 if(p?.dailyPenaltyWaivedDay===day)return 0;
 const minutes=Math.min(nonnegative(prior?.nextPenaltyMinutes),dailyPlayLimit(p));
 return Math.max(0,minutes-reliefForDay(p,day));
}
function reliefForDay(p,day){
 return p.dailyPenaltyRelief?.day===day?nonnegative(p.dailyPenaltyRelief.minutes):0;
}
export function dailyReliefPatch(p,now,minutes){
 const day=videoDayIndex(now),amount=dailyPenaltyMinutes(p,now);
 if(!Number.isInteger(minutes)||minutes<1||minutes>amount)throw Error('解除する分数を確認してください。');
 return minutes===amount?{dailyPenaltyWaivedDay:day}:{dailyPenaltyRelief:{day,minutes:reliefForDay(p,day)+minutes}};
}
function effectiveForDay(p,day){return dailyPlayLimit(p)-penaltyForDay(p,day);}
function projectedRewardProfile(p,now){
 if(!isDailyMode(p))return p;
 // Read-only projection for timers and the bridge before the first client rollover.
 let result=p;
 for(let i=0;i<9;i++){const patch=dailyRewardAdvance(result,now);if(!patch)break;result={...result,...patch};}
 return result;
}
export function dailyPenaltyMinutes(p,now){return isDailyMode(p)?penaltyForDay(projectedRewardProfile(p,now),videoDayIndex(now)):0;}
export function dailyPlayEffectiveLimit(p,now){return dailyPlayLimit(p)-dailyPenaltyMinutes(p,now);}
export const selfLimitSlot=day=>day%2===0?'even':'odd';
export function selfLimitAt(p,day){
 const e=p?.selfLimitByDay?.[selfLimitSlot(day)];
 return e?.day===day&&Number.isInteger(e.minutes)&&e.minutes>=1&&e.minutes<=1440?e.minutes:null;
}
export function selfLimitStanding(p,day){
 const s=p?.selfLimitSchedule;
 if(!s||!Number.isInteger(s.fromDay))return null;
 const n=day>=s.fromDay?s.minutes:s.previousMinutes;
 return Number.isInteger(n)&&n>=1&&n<=1440?n:null;
}
export function selfLimitForDay(p,day){
 const standing=selfLimitStanding(p,day),specific=selfLimitAt(p,day);
 return standing===null?specific:specific===null?standing:Math.min(standing,specific);
}
// The parent's effective limit is still the reward/penalty baseline.
export function dailyPlayOperationalLimit(p,now){
 const parent=dailyPlayEffectiveLimit(p,now),self=selfLimitForDay(p,videoDayIndex(now));
 return self===null?parent:Math.min(parent,self);
}
export function dailyPlayOperationalExcess(p,now){
 return isDailyMode(p)?Math.max(0,dailyPlayUsed(p,now)-dailyPlayOperationalLimit(p,now)*MINUTE):0;
}
export function dailyPlayUsed(p,now){return dailyPlayRecorded(p,now)+dailyPlayActive(p,now);}
export function dailyPlayExcess(p,now){return isDailyMode(p)?Math.max(0,dailyPlayUsed(p,now)-dailyPlayEffectiveLimit(p,now)*MINUTE):0;}
export function dailyPenaltyPreview(p,now){
 return isDailyMode(p)&&p.dailyPenaltyEnabled===true
   ?dailyPenaltyAmount(dailyPlayUsed(p,now),dailyPlayEffectiveLimit(p,now),dailyPlayLimit(p)):0;
}
// Both the screen and spoken reminders project the same allowance if play stops now.
export function dailyTomorrowPreview(p,now){
 if(!isDailyMode(p))return null;
 const base=dailyPlayLimit(p),deduction=dailyPenaltyPreview(p,now);
 const self=selfLimitForDay(p,videoDayIndex(now)+1);
 const minutes=Math.min(base-deduction,self??base);
 const hours=Math.floor(minutes/60),rest=minutes%60;
 const duration=(hours?hours+'時間':'')+(rest||!hours?rest+'分':'');
 return {minutes,duration,deduction,selfLimited:minutes<base-deduction};
}
export function dailyOverrunMessage(p,now,threshold){
 const alert='今日の時間を'+threshold+'分過ぎているよ。';
 const end=threshold===30?'おうちの人と確認してね。':'今終わろう。';
 if(!isDailyMode(p)||!p.dailyPenaltyEnabled||dailyPlayExcess(p,now)<=0)return alert+end;
 const {minutes,duration}=dailyTomorrowPreview(p,now);
 return alert+(minutes?'今終わると、明日あそべるのは'+duration+'だよ。':'明日あそべる時間は0分だよ。')+end;
}
function playAsVideo(p){
 return {...p,videoStartedAt:p?.videoStartedAt||{toMillis:()=>Number(p?.activeStart)||0},
  dailyVideoUsage:p?.dailyPlayUsage,videoDailyPause:p?.dailyPlayPause};
}
export const dailyPlayRecorded=(p,now)=>dailyVideoRecorded(playAsVideo(p),now);
export const dailyPlayPauseAfterResume=(p,now)=>dailyVideoPauseAfterResume(playAsVideo(p),now);
export const dailyPlayContribution=(p,start,end,duration)=>dailyVideoContribution(playAsVideo(p),start,end,duration);
export const dailyPlayActive=(p,now)=>dailyVideoActive(playAsVideo(p),now);
export const dailyPlayUsageAfter=(p,now,charge=0)=>dailyVideoUsageAfter(playAsVideo(p),now,charge);
export function dailyPlayRemaining(p,now){
 return isDailyMode(p)?Math.max(0,dailyPlayOperationalLimit(p,now)*MINUTE-dailyPlayRecorded(p,now)-dailyPlayActive(p,now)):Infinity;
}
export function dailyPlayDeadline(p,now){
 if(!isDailyMode(p)||!(Number(p?.activeStart)>0||stamp(p?.videoStartedAt)>0))return 0;
 return now+dailyPlayOperationalLimit(p,now)*MINUTE-dailyPlayRecorded(p,now)-dailyPlayActive(p,now);
}
export function dailyHistoryContribution(row,now){
 const begin=videoDayStart(now),start=Number(row?.start),end=Number(row?.end);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 0;
 if(row.dailyMode===true&&row.edited!==true&&videoDayIndex(end)===videoDayIndex(now)
    &&Number.isSafeInteger(row.dailyChargeMs)&&row.dailyChargeMs>=0&&row.dailyChargeMs<=Number(row.duration)&&end<=now)return row.dailyChargeMs;
 const overlap=Math.max(0,Math.min(end,now)-Math.max(start,begin));
 return Math.min(overlap,Math.round(overlap*Math.max(0,Math.min(end-start,Number(row.duration)||0))/(end-start)));
}
export function initialDailyUsage(rows,id,p,now){
 const own=rows.filter(s=>s.childId===id);
 const game=own.filter(s=>s.activityType!=='video').reduce((n,s)=>n+dailyHistoryContribution(s,now),0);
 const video=Math.max(dailyVideoRecorded(p,now),own.filter(s=>s.activityType==='video').reduce((n,s)=>n+dailyHistoryContribution(s,now),0));
 const day=videoDayIndex(now);
 return {dailyPlayUsage:{day,usedMs:Math.min(DAY,Math.max(dailyPlayRecorded(p,now),game+video))},
  dailyVideoUsage:{day,usedMs:Math.min(DAY,video)}};
}

/* v3.36: close completed JST days before any new daily-mode operation.
   Cursor is the first unclosed day; history contains up to seven closed days. */
export const DAILY_REWARD_DAYS=7;
export function dailyRewardInit(now,previous={}){
 const cursor=videoDayIndex(now);
 const history=Object.fromEntries(Object.entries(previous).filter(([key])=>Number(key)>=cursor-DAILY_REWARD_DAYS&&Number(key)<cursor));
 return {dailyRewardCursor:cursor,dailyRewardFromDay:cursor+1,dailyRewardHistory:history};
}
// Compare the confirmed parental allowance using exact integer milliseconds.
export function dailyTimeBonusXp(usedMs,limitMinutes){
 if(!Number.isSafeInteger(usedMs)||usedMs<0||!Number.isInteger(limitMinutes)||limitMinutes<=0)return 0;
 const limit=limitMinutes*MINUTE;
 return usedMs*2<=limit?10:usedMs*4<=limit*3?5:0;
}
export function dailyRewardXp(record){
 return 5+([5,10].includes(record?.bonusXp)?record.bonusXp:0);
}
export function dailyRewardDayRecord(p,day){
 const start=day*DAY-32400000,end=start+DAY;
 const videoStart=stamp(p.videoStartedAt),gameStart=Number(p.activeStart)||0,activeStart=gameStart||videoStart;
 const pauseStart=stamp(p.pauseStartedAt);
 const activeEnd=pauseStart?Math.min(end,pauseStart):end;
 const paused=p.dailyPlayPause?.day===day?Number(p.dailyPlayPause.usedMs)||0:0;
 const active=activeStart>0?Math.max(0,activeEnd-Math.max(start,activeStart)-paused):0;
 const usedMs=dailyPlayRecorded(p,start)+active;
 const videoMs=dailyVideoRecorded(p,start)+(videoStart>0&&!gameStart?active:0);
 const baseLimitMinutes=dailyPlayLimit(p),penaltyMinutes=penaltyForDay(p,day),limitMinutes=baseLimitMinutes-penaltyMinutes;
 const record={usedMs,videoMs,limitMinutes,eligible:limitMinutes>0&&day>=p.dailyRewardFromDay&&usedMs<=limitMinutes*MINUTE};
 const from=p.dailyBonusFromDay;
 const bonus=record.eligible&&Number.isInteger(from)&&from>0&&day>=from?dailyTimeBonusXp(usedMs,limitMinutes):0;
 if(bonus>0)record.bonusXp=bonus;
 // Old records remain readable; include adjustment details only when relevant.
 if(p.dailyPenaltyEnabled===true||penaltyMinutes>0)Object.assign(record,{baseLimitMinutes,penaltyMinutes,
  nextPenaltyMinutes:p.dailyPenaltyEnabled===true?dailyPenaltyAmount(usedMs,limitMinutes,baseLimitMinutes):0});
 return record;
}
export function dailyRewardAdvance(p,now){
 if(!isDailyMode(p)||!dailyPlayLimit(p))return null;
 const today=videoDayIndex(now),cursor=p.dailyRewardCursor;
 if(!Number.isInteger(cursor))return dailyRewardInit(now);
 if(cursor>=today)return null;
 if(cursor<today-DAILY_REWARD_DAYS)return {dailyRewardCursor:today-DAILY_REWARD_DAYS,dailyRewardHistory:{}};
 const history={...(p.dailyRewardHistory||{}),[String(cursor)]:dailyRewardDayRecord(p,cursor)};
 delete history[String(cursor-DAILY_REWARD_DAYS)];
 return {dailyRewardCursor:cursor+1,dailyRewardHistory:history};
}
export function dailyRewardCandidates(p,now,claimedDays=[]){
 const today=videoDayIndex(now),claimed=new Set(claimedDays);
 return Object.entries(p?.dailyRewardHistory||{}).map(([day,record])=>({day:Number(day),record}))
  .filter(({day,record})=>Number.isInteger(day)&&day>=today-DAILY_REWARD_DAYS&&day<today&&record?.eligible===true&&!claimed.has(day))
  .sort((a,b)=>a.day-b.day);
}
