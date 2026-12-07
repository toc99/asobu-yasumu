import test from 'node:test';
import assert from 'node:assert/strict';
import {isDailyMode,dailyPlayLimit,dailyPlayRemaining,dailyPlayActive,dailyPlayContribution,dailyPlayUsageAfter,dailyPlayPauseAfterResume,initialDailyUsage,videoDayIndex,videoDailyPauseReset} from '../video-cycle-policy.js';
const MIN=60000,t=Date.parse('2026-12-07T10:00:00+09:00'),midnight=Date.parse('2026-12-08T00:00:00+09:00'),ts=x=>({toMillis:()=>x});
const base={playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day:videoDayIndex(t),usedMs:20*MIN},dailyPlayPause:videoDailyPauseReset()};
test('combined allowance survives end, pause and video/game transitions',()=>{
 let p={...base,activeStart:t,pauseCount:1,pauseTotalMs:0,pauseStartedAt:ts(t+10*MIN)};
 assert.equal(dailyPlayRemaining(p,t+25*MIN),30*MIN);
 const charge=dailyPlayContribution(p,t,t+25*MIN,10*MIN);
 const ended=dailyPlayUsageAfter(p,t+25*MIN,charge);
 p={...base,activeStart:0,videoStartedAt:ts(t+25*MIN),dailyPlayUsage:ended,pauseCount:0};
 assert.equal(dailyPlayRemaining(p,t+45*MIN),10*MIN);
 assert.equal(dailyPlayRemaining(p,t+55*MIN),0);
 assert.equal(dailyPlayRemaining({playMode:'cycle'},t),Infinity);
 assert.equal(dailyPlayLimit({dailyLimitMinutes:0}),0);
});
test('JST day rollover with pause spanning midnight',()=>{
 let p={...base,activeStart:midnight-20*MIN,pauseCount:1,pauseTotalMs:0,pauseStartedAt:ts(midnight-10*MIN)};
 assert.equal(dailyPlayActive(p,midnight+10*MIN),0);
 assert.equal(dailyPlayRemaining(p,midnight+10*MIN),60*MIN);
 p={...p,dailyPlayPause:dailyPlayPauseAfterResume(p,midnight+10*MIN),pauseStartedAt:null,pauseTotalMs:20*MIN};
 assert.equal(dailyPlayActive(p,midnight+25*MIN),15*MIN);
 assert.equal(dailyPlayRemaining(p,midnight+25*MIN),45*MIN);
});
test('parent mode change seeds prior game and video usage without sibling data or losing stored usage',()=>{
 const rows=[{childId:'older',start:t,end:t+10*MIN,duration:10*MIN},{childId:'older',activityType:'video',start:t+10*MIN,end:t+25*MIN,duration:10*MIN},{childId:'younger',start:t,end:t+10*MIN,duration:10*MIN}];
 const usage=initialDailyUsage(rows,'older',{dailyVideoUsage:{day:videoDayIndex(t),usedMs:15*MIN}},t+30*MIN);
 assert.equal(usage.dailyPlayUsage.usedMs,25*MIN);
 assert.equal(usage.dailyVideoUsage.usedMs,15*MIN);
});
