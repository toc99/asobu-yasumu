import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyTomorrowPreview,dailyReliefPatch,dailyPenaltyAmount,dailyPenaltyMinutes,dailyPlayEffectiveLimit,dailyPlayRemaining,dailyPenaltyPreview,dailyRewardInit,dailyRewardAdvance,dailyRewardDayRecord,dailyRewardCandidates,dailyRewardXp,dailyTimeBonusXp,videoDayIndex,videoDailyPauseReset} from '../video-cycle-policy.js';
const MIN=60000,DAY=86400000,now=Date.parse('2026-12-07T12:00:00+09:00'),day=videoDayIndex(now),boundary=day*DAY-32400000,ts=t=>({toMillis:()=>t});
const profile=(patch={})=>({playMode:'daily',dailyLimitMinutes:120,dailyRewardCursor:day-1,dailyRewardFromDay:day-10,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:0},dailyVideoUsage:{day:day-1,usedMs:0},dailyPlayPause:videoDailyPauseReset(),activeStart:0,...patch});
const roll=(p,t=now)=>{for(let i=0;i<9;i++){const patch=dailyRewardAdvance(p,t);if(!patch)return p;p={...p,...patch};}throw Error('too many rollovers');};
test('zero use and exact limit earn reward; any excess is rejected',()=>{
 for(const [used,eligible] of [[0,true],[120*MIN,true],[120*MIN+1,false]]){
  const p=roll(profile({dailyPlayUsage:{day:day-1,usedMs:used}}));
  assert.equal(p.dailyRewardHistory[day-1].eligible,eligible);
  assert.equal(dailyRewardCandidates(p,now).length,eligible?1:0);
 }
});
test('snapshot freezes previous limit, excludes current day and respects claimed/expired days',()=>{
 const p=roll(profile({dailyPlayUsage:{day:day-1,usedMs:100*MIN}}));
 assert.equal(dailyRewardCandidates({...p,dailyLimitMinutes:30},now)[0].record.limitMinutes,120);
 assert.equal(dailyRewardCandidates(p,now,[day-1]).length,0);
 assert.equal(dailyRewardCandidates(p,now+6*DAY).length,1);
 assert.equal(dailyRewardCandidates(p,now+7*DAY).length,0);
 assert.equal(dailyRewardCandidates({...p,dailyRewardHistory:{[day]:{eligible:true}}},now).length,0);
});
test('inactive days are recovered for seven days only, activation day does not qualify',()=>{
 let p=roll(profile({dailyRewardCursor:day-20,dailyRewardFromDay:day-19}));
 assert.equal(Object.keys(p.dailyRewardHistory).length,7);assert.equal(dailyRewardCandidates(p,now).length,7);
 const init=dailyRewardInit(now,p.dailyRewardHistory);
 p=roll({...p,...init},now+DAY);
 assert.equal(p.dailyRewardHistory[day].eligible,false);
 p=roll(p,now+2*DAY);
 assert.equal(p.dailyRewardHistory[day+1].eligible,true);
 assert.equal(dailyRewardAdvance({...p,playMode:'cycle'},now+3*DAY),null);
});
test('cross-midnight active video and pause are charged only to their actual day',()=>{
 const p=profile({videoStartedAt:ts(boundary-60*MIN),pauseStartedAt:ts(boundary-10*MIN),pauseCount:2,dailyPlayPause:{day:day-1,usedMs:15*MIN},dailyPlayUsage:{day:day-1,usedMs:50*MIN},dailyVideoUsage:{day:day-1,usedMs:10*MIN}});
 assert.deepEqual(dailyRewardDayRecord(p,day-1),{usedMs:85*MIN,videoMs:45*MIN,limitMinutes:120,eligible:true});
 assert.equal(dailyRewardDayRecord(p,day).usedMs,0);
});

test('daily excess grace, rounding, full deduction down to zero',()=>{
 assert.equal(dailyPenaltyAmount(120*MIN,120,120),0);
 assert.equal(dailyPenaltyAmount(122*MIN,120,120),0);
 assert.equal(dailyPenaltyAmount(122*MIN+1,120,120),3);
 assert.equal(dailyPenaltyAmount(135*MIN,120,120),15);
 assert.equal(dailyPenaltyAmount(180*MIN,120,120),60);
 assert.equal(dailyPenaltyAmount(100*MIN,40,40),40);
 assert.equal(dailyPenaltyAmount(20*MIN,1,1),1);
});
test('yesterday excess applies today even before sync; expires without carryover; reduced limit can earn reward',()=>{
 let p=profile({dailyPenaltyEnabled:true,dailyPlayUsage:{day:day-1,usedMs:135*MIN}});
 assert.equal(dailyPlayEffectiveLimit(p,now),105);
 p=roll(p);assert.equal(p.dailyRewardHistory[day-1].nextPenaltyMinutes,15);
 assert.equal(dailyPenaltyMinutes(p,now),15);
 assert.equal(dailyPlayRemaining(p,now),105*MIN);
 p={...p,dailyPlayUsage:{day,usedMs:105*MIN}};
 assert.equal(dailyPenaltyPreview(p,now),0);
 p=roll(p,now+DAY);assert.equal(p.dailyRewardHistory[day].eligible,true);
 assert.equal(p.dailyRewardHistory[day].limitMinutes,105);
 assert.equal(dailyPenaltyMinutes(p,now+DAY),0);
});
test('repeated excess uses adjusted limit; waiver, OFF and lower base do not rewrite old records',()=>{
 const p=roll(profile({dailyPenaltyEnabled:true,dailyPlayUsage:{day:day-1,usedMs:135*MIN}}));
 assert.equal(dailyPenaltyMinutes({...p,dailyLimitMinutes:40},now),15);
 assert.equal(dailyPenaltyMinutes({...p,dailyPenaltyWaivedDay:day},now),0);
 const q={...p,dailyPlayUsage:{day,usedMs:115*MIN}};
 assert.equal(dailyPenaltyPreview(q,now),10);
 assert.equal(roll(q,now+DAY).dailyRewardHistory[day].nextPenaltyMinutes,10);
 assert.equal(roll({...q,dailyPenaltyEnabled:false},now+DAY).dailyRewardHistory[day].nextPenaltyMinutes,0);
 assert.equal(dailyPenaltyMinutes({...p,dailyPenaltyEnabled:false},now),15);
 assert.equal(dailyPenaltyMinutes({...p,playMode:'cycle'},now),0);
 assert.equal(p.dailyRewardHistory[day-1].limitMinutes,120);
});

test('time bonus thresholds use exact milliseconds',()=>{
 for(const [used,bonus] of [[0,10],[60*MIN,10],[60*MIN+1,5],[90*MIN,5],[90*MIN+1,0],[120*MIN,0],[120*MIN+1,0]]){
  assert.equal(dailyTimeBonusXp(used,120),bonus);
  const p=roll(profile({dailyBonusFromDay:day-1,dailyPlayUsage:{day:day-1,usedMs:used}}));
  const record=p.dailyRewardHistory[day-1];
  assert.equal(record.bonusXp??0,bonus);
  assert.equal(dailyRewardXp(record),5+bonus);
  assert.equal(record.eligible,used<=120*MIN);
 }
 assert.equal(dailyTimeBonusXp(0,0),0);
 assert.equal(dailyRewardXp({}),5);
});
test('bonus starts on effective day and closed records survive disabling',()=>{
 const old=roll(profile({dailyBonusFromDay:day}));
 assert.equal(old.dailyRewardHistory[day-1].bonusXp,undefined);
 const next=roll(old,now+DAY);
 assert.equal(next.dailyRewardHistory[day].bonusXp,10);
 const off=roll({...next,dailyBonusFromDay:0},now+2*DAY);
 assert.equal(off.dailyRewardHistory[day].bonusXp,10);
 assert.equal(off.dailyRewardHistory[day+1].bonusXp,undefined);
 assert.equal(roll(profile({dailyBonusFromDay:day-1,dailyRewardFromDay:day})).dailyRewardHistory[day-1].bonusXp,undefined);
});
test('bonus uses adjusted parent limit, ignores self limit',()=>{
 const p=roll(profile({dailyBonusFromDay:day-1,dailyPenaltyEnabled:true,dailyRewardHistory:{[day-2]:{nextPenaltyMinutes:20}},
  dailyPlayUsage:{day:day-1,usedMs:65*MIN},selfLimitSchedule:{fromDay:day-2,minutes:70,previousMinutes:70}}));
 assert.equal(p.dailyRewardHistory[day-1].limitMinutes,100);
 assert.equal(p.dailyRewardHistory[day-1].bonusXp,5);
});

test('tomorrow uses the normal quota minus full excess, then the next JST self limit',()=>{
 const p=profile({dailyRewardCursor:day,dailyPenaltyEnabled:true,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:45}},dailyPlayUsage:{day,usedMs:100*MIN}});
 assert.deepEqual(dailyTomorrowPreview(p,now),{minutes:95,duration:'1時間35分',deduction:25,selfLimited:false});
 const q={...p,selfLimitSchedule:{fromDay:day+1,minutes:50}};
 assert.deepEqual(dailyTomorrowPreview(q,now),{minutes:50,duration:'50分',deduction:25,selfLimited:true});
 assert.equal(dailyTomorrowPreview({...p,dailyPenaltyEnabled:false},now).duration,'2時間');
 assert.equal(dailyTomorrowPreview({...p,playMode:'cycle'},now),null);
});
test('zero allowance earns nothing and unused debt expires after one day',()=>{
 let p=roll(profile({dailyPenaltyEnabled:true,dailyBonusFromDay:day-1,dailyPlayUsage:{day:day-1,usedMs:260*MIN}}));
 assert.equal(dailyPlayEffectiveLimit(p,now),0);
 assert.equal(dailyPlayRemaining(p,now),0);
 assert.equal(dailyTomorrowPreview(p,now).minutes,120);
 p=roll(p,now+DAY);
 const r=p.dailyRewardHistory[day];
 assert.equal(r.limitMinutes,0);assert.equal(r.eligible,false);assert.equal(r.bonusXp,undefined);
 assert.equal(dailyRewardCandidates(p,now+DAY).length,0);
 assert.equal(dailyPlayEffectiveLimit(p,now+DAY),120);
});
test('partial relief accumulates only for today, preserves history and can end in a full waiver',()=>{
 const p=roll(profile({dailyPenaltyEnabled:true,dailyPlayUsage:{day:day-1,usedMs:200*MIN}}));
 for(const n of [-1,0,1.5,81])assert.throws(()=>dailyReliefPatch(p,now,n));
 const q={...p,...dailyReliefPatch(p,now,20)};
 const s={...q,...dailyReliefPatch(q,now,10)};
 assert.equal(dailyPlayEffectiveLimit(s,now),70);
 assert.equal(dailyPlayEffectiveLimit({...s,...dailyReliefPatch(s,now,50)},now),120);
 assert.equal(s.dailyRewardHistory[day-1].nextPenaltyMinutes,80);
 const t=roll({...s,dailyPlayUsage:{day,usedMs:100*MIN}},now+DAY);
 assert.equal(t.dailyRewardHistory[day].limitMinutes,70);
 assert.equal(dailyPenaltyMinutes(t,now+DAY),30);
});
