import test from 'node:test';
import assert from 'node:assert/strict';
import {videoDayIndex,dailyPlayEffectiveLimit,dailyPlayOperationalLimit,dailyPlayRemaining,dailyPlayDeadline,dailyPlayExcess,dailyPlayOperationalExcess,dailyPenaltyPreview,dailyRewardDayRecord} from '../video-cycle-policy.js';
const M=60000,now=Date.parse('2026-12-15T12:00:00+09:00'),day=videoDayIndex(now),slot=day%2===0?'even':'odd';
const base={playMode:'daily',dailyLimitMinutes:120,dailyPenaltyEnabled:true,dailyRewardFromDay:day-1,dailyRewardCursor:day,dailyPlayUsage:{day,usedMs:30*M},dailyRewardHistory:{}};
const withSelf=(minutes,extra={})=>({...base,selfLimitByDay:{[slot]:{day,minutes}},...extra});
test('no self limit preserves existing behavior',()=>{
 assert.equal(dailyPlayOperationalLimit(base,now),120);assert.equal(dailyPlayRemaining(base,now),90*M);
});
test('self limit combines with parent penalty and recorded usage',()=>{
 const p=withSelf(60,{dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:15}}});
 assert.equal(dailyPlayEffectiveLimit(p,now),105);assert.equal(dailyPlayOperationalLimit(p,now),60);assert.equal(dailyPlayRemaining(p,now),30*M);
 assert.equal(dailyPlayOperationalLimit({...p,selfLimitByDay:{[slot]:{day,minutes:120}}},now),105);
});
test('running and paused game charge and deadline use actual quota',()=>{
 const p=withSelf(60,{activeStart:now-20*M,pauseCount:0});
 assert.equal(dailyPlayRemaining(p,now),10*M);assert.equal(dailyPlayDeadline(p,now),now+10*M);
 const paused={...p,pauseCount:1,pauseTotalMs:0,pauseStartedAt:{toMillis:()=>now-10*M}};
 assert.equal(dailyPlayRemaining(paused,now),20*M);
});
test('self-limit overage alone has no parental penalty or reward impact',()=>{
 const p=withSelf(60,{dailyPlayUsage:{day,usedMs:70*M}});
 assert.equal(dailyPlayRemaining(p,now),0);assert.equal(dailyPlayOperationalExcess(p,now),10*M);
 assert.equal(dailyPlayExcess(p,now),0);assert.equal(dailyPenaltyPreview(p,now),0);
 assert.equal(dailyRewardDayRecord(p,day).eligible,true);assert.equal(dailyRewardDayRecord(p,day).limitMinutes,120);
});
test('tomorrow plan and stale day-specific cap',()=>{
 const p=withSelf(60,{selfLimitSchedule:{fromDay:day+1,minutes:90,previousMinutes:100}});
 assert.equal(dailyPlayOperationalLimit(p,now),60);assert.equal(dailyPlayOperationalLimit(p,now+1440*M),90);
 assert.equal(dailyPlayRemaining({...p,playMode:'cycle'},now),Infinity);
});
