import test from 'node:test';
import assert from 'node:assert/strict';
import {planDailyParentStart} from '../daily-parent-start.js';
import {videoDayIndex,videoDayStart,dailyPlayActive,dailyRewardAdvance} from '../video-cycle-policy.js';
const now=Date.parse('2026-12-21T15:00:00+09:00'),min=60000,day=videoDayIndex(now);
const p={playMode:'daily',dailyLimitMinutes:60,activeStart:0,restStart:0,restUntil:0,
 dailyPlayUsage:{day,usedMs:40*min},dailyVideoUsage:{day,usedMs:20*min}};
test('parent retro start preserves ledgers and computes combined and video overrun',()=>{
 const x=planDailyParentStart(p,now-25*min,'video',now,{videoLimitMinutes:30});
 assert.equal(x.play.usedMs,40*min);assert.equal(x.video.usedMs,20*min);
 assert.equal(x.remaining,-5*min);assert.equal(x.videoRemaining,-15*min);
 assert.equal(dailyPlayActive({...p,activeStart:now-25*min},now),25*min);
});
test('retro start honors same JST day, overlap, waiting time, active state and future time',()=>{
 for(const [profile,start,last] of [[p,videoDayStart(now)-1,0],[p,now,0],[p,now-25*min,now-15*min],
  [{...p,restUntil:now-10*min},now-25*min,0],[{...p,activeStart:now-10*min},now-25*min,0],
  [{...p,manualRestUntil:now-10*min},now-25*min,0],[p,videoDayStart(now)+min,0]])
 assert.throws(()=>planDailyParentStart(profile,start,'game',now,{},last));
});
test('zero allowance still permits recording actual use and a prior-day ledger is not carried forward',()=>{
 const x=planDailyParentStart({...p,dailyPlayUsage:{day:day-1,usedMs:60*min},dailyVideoUsage:{day:day-1,usedMs:30*min},
 dailyRewardCursor:day,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:60}}},now-5*min,'game',now,{});
 assert.equal(x.play.usedMs,0);assert.equal(x.video.usedMs,0);assert.equal(x.remaining,-5*min);
});
