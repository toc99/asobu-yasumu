import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyRewardInit,dailyRewardAdvance,dailyRewardDayRecord,dailyRewardCandidates,videoDayIndex,videoDailyPauseReset} from '../video-cycle-policy.js';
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
