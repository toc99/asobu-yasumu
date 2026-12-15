import test from 'node:test';
import assert from 'node:assert/strict';
import {timerQueryAnswer,queryNeedsVideoBaseline} from '../google-home/voice-timer-query.mjs';
import {videoDayIndex} from '../video-cycle-policy.js';
const M=60000,now=Date.parse('2026-12-15T11:00:00Z'),day=videoDayIndex(now);
const ts=n=>({toMillis:()=>n});
const p={name:'テスト',activeStart:now-35*M,dailyVideoUsage:{day,usedMs:10*M}};
const settings={videoLimitMinutes:30},cfg={gameMinutes:60};
const cmd=(mode,action)=>({child:'older',mode,action});
const answer=(mode,action,profile=p,baseline=null)=>timerQueryAnswer(cmd(mode,action),profile,settings,cfg,now,baseline);
test('traditional game uses the notice, not a hard limit',()=>{
 assert.match(answer('game','remaining').text,/お知らせ時間まであと25分/);
 assert.equal(answer('game','elapsed').text,'テスト、ゲームを35分利用しています。');
 assert.equal(answer('game','remaining',{...p,activeStart:now-61*M}).result,'due');
});
test('pause is excluded, current mode resolved, other mode not running',()=>{
 const paused={...p,pauseCount:1,pauseTotalMs:5*M,pauseStartedAt:ts(now-10*M)};
 assert.match(answer('active','elapsed',paused).text,/一時停止中です。ゲームを20分/);
 assert.match(answer('game','remaining',paused).text,/あと40分/);
 assert.equal(answer('video','elapsed',paused).result,'not_running');
});
test('daily video and shared quota, including inactive mode',()=>{
 const v={...p,activeStart:0,videoStartedAt:ts(now-5*M)};
 assert.match(answer('video','remaining',v).text,/動画利用時間は残り15分/);
 const d={...v,playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day,usedMs:50*M},dailyRewardCursor:day};
 assert.match(answer('video','remaining',d).text,/共通利用枠は残り5分/);
 assert.match(answer('game','remaining',d).text,/共通利用枠は残り5分/);
 assert.equal(answer('video','remaining',{...d,dailyPlayUsage:{day,usedMs:60*M}}).result,'exhausted');
 assert.match(answer('active','remaining',{...d,videoStartedAt:null}).text,/共通利用枠は残り10分/);
});
test('exception cap includes previous cycle segments',()=>{
 const e={...p,activeStart:now-10*M,cycleUsedMs:5*M,restException:{state:'active',maxMinutes:30}};
 assert.match(answer('game','remaining',e).text,/許可時間は残り15分/);
 assert.equal(answer('game','remaining',{...e,cycleUsedMs:25*M}).result,'exhausted');
});
test('missing daily video ledger needs verified history; no guessed zero',()=>{
 const v={...p,activeStart:0,videoStartedAt:ts(now-5*M),dailyVideoUsage:{day:day-1,usedMs:0}};
 assert.equal(queryNeedsVideoBaseline(cmd('active','remaining'),v,now),true);
 assert.throws(()=>answer('video','remaining',v),/history unavailable/);
 assert.match(answer('active','remaining',v,12*M).text,/残り13分/);
 assert.match(answer('active','elapsed',v).text,/5分/);
});
test('seconds, no active timer, invalid double start',()=>{
 assert.match(answer('game','remaining',{...p,activeStart:now-60*M+40*1000}).text,/40秒/);
 assert.equal(answer('active','elapsed',{...p,activeStart:0}).result,'not_running');
 assert.throws(()=>answer('active','elapsed',{...p,videoStartedAt:ts(now-M)}),/invalid active state/);
});

test('next-day penalty changes daily shared allowance',()=>{
 const d={...p,activeStart:now-10*M,playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day,usedMs:20*M},dailyRewardCursor:day,dailyRewardHistory:{[String(day-1)]:{nextPenaltyMinutes:15}}};
 assert.match(answer('game','remaining',d).text,/残り15分/);
 assert.match(answer('game','remaining',{...d,dailyPenaltyWaivedDay:day}).text,/残り30分/);
});
test('cross-midnight video counts today only and freezes when paused',()=>{
 const midnight=day*86400000-32400000;
 const clock=midnight+10*M;
 const v={name:'テスト',activeStart:0,videoStartedAt:ts(midnight-20*M),dailyVideoUsage:{day,usedMs:0},pauseCount:1,pauseStartedAt:ts(midnight+5*M),pauseTotalMs:0};
 assert.match(timerQueryAnswer(cmd('video','remaining'),v,settings,cfg,clock).text,/残り25分/);
 assert.match(timerQueryAnswer(cmd('video','elapsed'),v,settings,cfg,clock).text,/25分利用/);
});

test('voice query uses the stricter self limit, including independent video quota and an expired daily entry',()=>{
 const slot=day%2===0?'even':'odd',d={...p,activeStart:now-10*M,playMode:'daily',dailyLimitMinutes:120,dailyPlayUsage:{day,usedMs:20*M},dailyRewardCursor:day,selfLimitSchedule:{fromDay:day-1,minutes:60,previousMinutes:null},selfLimitByDay:{[slot]:{day,minutes:45}}};
 assert.match(answer('game','remaining',d).text,/残り15分/);
 assert.match(answer('active','remaining',{...d,selfLimitByDay:{[slot]:{day:day-2,minutes:10}}}).text,/残り30分/);
 assert.equal(answer('game','remaining',{...d,dailyPlayUsage:{day,usedMs:35*M}}).result,'exhausted');
 const idle={...d,activeStart:0,dailyVideoUsage:{day,usedMs:28*M}};
 assert.match(answer('video','remaining',idle).text,/動画利用時間は残り2分/);
});
