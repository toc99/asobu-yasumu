import test from 'node:test';
import assert from 'node:assert/strict';
import {videoDayIndex,videoDayStart,videoDailyPauseReset,dailyVideoRecorded,dailyVideoLimit,dailyVideoPauseAfterResume,dailyVideoContribution,dailyVideoActive,dailyVideoUsageAfter,dailyVideoRemaining,dailyVideoDeadline,historicalVideoUsage} from '../video-cycle-policy.js';
import {defaultConfig,timedEvents} from '../google-home-policy.js';
const MIN=60000, start=Date.parse('2026-12-02T10:00:00+09:00'),midnight=Date.parse('2026-12-03T00:00:00+09:00'),ts=x=>({toMillis:()=>x});
const idle={dailyVideoUsage:{day:videoDayIndex(start),usedMs:0}};
test('daily default 30 min, independent of rest, switching and child; limit edits immediately apply',()=>{
 assert.equal(dailyVideoLimit({}),30);assert.equal(dailyVideoLimit({videoLimitMinutes:45}),45);
 const first=dailyVideoUsageAfter(idle,start+10*MIN,10*MIN);
 const game={dailyVideoUsage:first,cycleUsedMs:0,cycleVideoUsedMs:0};
 assert.equal(dailyVideoRemaining(game,30,start+40*MIN),20*MIN);
 const second=dailyVideoUsageAfter(game,start+55*MIN,20*MIN);
 assert.equal(dailyVideoRemaining({dailyVideoUsage:second},30,start+60*MIN),0);
 assert.equal(dailyVideoRemaining({dailyVideoUsage:second},40,start+60*MIN),10*MIN);
 assert.equal(dailyVideoRemaining({},30,start+60*MIN),30*MIN);
 assert.equal(dailyVideoRemaining({dailyVideoUsage:second},30,midnight),30*MIN);
});
test('active time, pause, resume and stop; past pauses are not counted',()=>{
 let p={...idle,videoStartedAt:ts(start),videoDailyPause:videoDailyPauseReset(),pauseCount:1,pauseTotalMs:0,pauseStartedAt:ts(start+10*MIN)};
 assert.equal(dailyVideoActive(p,start+25*MIN),10*MIN);
 assert.equal(dailyVideoRemaining(p,30,start+25*MIN),20*MIN);
 p={...p,videoDailyPause:dailyVideoPauseAfterResume(p,start+25*MIN),pauseStartedAt:null,pauseTotalMs:15*MIN};
 assert.equal(dailyVideoDeadline(p,30,start+30*MIN),start+45*MIN);
 assert.equal(dailyVideoRemaining(p,30,start+45*MIN),0);
 assert.equal(dailyVideoContribution(p,start,start+45*MIN,30*MIN),30*MIN);
});
test('JST midnight, pause crossing midnight and resumed active time',()=>{
 let p={videoStartedAt:ts(midnight-20*MIN),dailyVideoUsage:{day:videoDayIndex(midnight-1),usedMs:10*MIN},videoDailyPause:videoDailyPauseReset(),pauseStartedAt:ts(midnight-10*MIN),pauseCount:1,pauseTotalMs:0};
 assert.equal(videoDayStart(midnight),midnight);
 assert.equal(dailyVideoActive(p,midnight+10*MIN),0);
 assert.equal(dailyVideoRemaining(p,30,midnight+10*MIN),30*MIN);
 p={...p,videoDailyPause:dailyVideoPauseAfterResume(p,midnight+10*MIN),pauseStartedAt:null,pauseTotalMs:20*MIN};
 assert.equal(dailyVideoActive(p,midnight+25*MIN),15*MIN);
 assert.equal(dailyVideoDeadline(p,30,midnight+25*MIN),midnight+40*MIN);
 assert.equal(dailyVideoUsageAfter(p,midnight+25*MIN,dailyVideoContribution(p,midnight-20*MIN,midnight+25*MIN,25*MIN)).usedMs,15*MIN);
});
test('legacy completed history seeds once without double counting',()=>{
 const rows=[{childId:'older',activityType:'video',start,end:start+15*MIN,duration:10*MIN},{childId:'younger',activityType:'video',start,end:start+MIN,duration:MIN}];
 const baseline=historicalVideoUsage(rows,'older',start+60*MIN);
 assert.equal(baseline,10*MIN);
 const stored=dailyVideoUsageAfter({},start+60*MIN,0,baseline);
 assert.equal(dailyVideoRemaining({dailyVideoUsage:stored},30,start+60*MIN,baseline),20*MIN);
 assert.equal(dailyVideoUsageAfter({dailyVideoUsage:stored},start+70*MIN,10*MIN,baseline).usedMs,20*MIN);
});
test('Google Home due is daily remainder, not cycle allowance',()=>{
 const p={videoStartedAt:ts(start),videoDurationMinutes:30,dailyVideoUsage:{day:videoDayIndex(start),usedMs:20*MIN},videoDailyPause:videoDailyPauseReset()};
 const c=defaultConfig();
 assert.equal(timedEvents({older:p},{videoLimitMinutes:30},c,start+9*MIN).some(e=>e.type==='videoDue'),false);
 assert.ok(timedEvents({older:p},{videoLimitMinutes:30},c,start+10*MIN).some(e=>e.type==='videoDue'));
 assert.ok(!timedEvents({older:p},{videoLimitMinutes:45},c,start+10*MIN).some(e=>e.type==='videoDue'));
});
