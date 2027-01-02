import test from 'node:test';
import assert from 'node:assert/strict';
import {carryoverForecast,completedCarryover,observeCarryResume} from '../cycle-policy.js';
import {timedEvents,defaultConfig} from '../google-home-policy.js';
import {liveEvent} from '../google-home-queue.js';
const ms=s=>Date.parse('2026-12-14T'+s+':00+09:00');
const M=60000,ts=t=>({toMillis:()=>t});
const settings={nightPause:{enabled:true,start:'22:00',end:'07:00',enabledAt:ms('12:00')}};
const start=ms('20:30'),p={activeStart:start,startedAt:ts(start),name:'テスト'};
const f=(time,profile=p)=>carryoverForecast(profile,settings,ms(time),ms(time)-start);
test('boundary and 2 minutes of carried rest per minute',()=>{
 assert.equal(f('21:10').untilMs,5*M);assert.equal(f('21:15').carryMs,0);
 assert.equal(f('21:16').carryMs,2*M);assert.equal(f('21:25').carryMs,20*M);
 assert.equal(f('22:00').carryMs,90*M);assert.equal(f('22:01').rate,1);
});
test('disabled, daily, pause-adjusted and previous use debt',()=>{
 assert.equal(carryoverForecast(p,{},ms('21:10'),40*M),null);
 assert.equal(f('21:10',{...p,playMode:'daily'}),null);
 assert.equal(carryoverForecast(p,settings,ms('21:20'),40*M).untilMs,0);
 assert.equal(f('21:10',{...p,cycleUsedMs:10*M}).untilMs,0);
});
test('notice windows, queue expiry and mode exclusion',()=>{
 const c={...defaultConfig(),enabled:true,quietStart:'00:00',quietEnd:'00:00',types:{carryWarning:true,carryBegin:true}};
 const events=(t,profile=p)=>timedEvents({older:profile},settings,c,ms(t));
 const warning=events('21:10').find(e=>e.type==='carryWarning');
 assert.ok(warning);assert.ok(liveEvent(warning,c,{older:p},settings,ms('21:10')));
 assert.equal(events('21:14').length,0);
 assert.ok(events('21:15').find(e=>e.type==='carryBegin'));
 assert.equal(events('21:15',{...p,pauseStartedAt:ts(ms('21:14')),pauseCount:1}).length,0);
 assert.equal(events('21:15',{...p,playMode:'daily'}).length,0);
 assert.equal(liveEvent(warning,c,{older:p},settings,ms('21:15')),null);
});
test('rest start, morning and early resume',()=>{
 const q={restStart:ms('21:25'),restUntil:ms('22:20'),lastSessionId:'x',name:'テスト'};
 const carry=completedCarryover(q,settings);
 assert.equal(carry.carryMs,20*M);
 const morning=Date.parse('2026-12-15T07:00:00+09:00');
 assert.equal(carry.resumeAt,morning);
 const early=Date.parse('2026-12-15T06:00:00+09:00');
 assert.equal(completedCarryover({...q,nightResumeAt:ts(early),nightResumeWindowEnd:morning},settings).resumeAt,early);
 const c={...defaultConfig(),enabled:true,types:{carryStop:true,carryResume:true,carryEnd:true,restStart:true,restEnd:true}};
 assert.deepEqual(timedEvents({older:q},settings,c,q.restStart).map(e=>e.type),['carryStop']);
 assert.deepEqual(timedEvents({older:q},settings,c,morning).map(e=>e.type),['carryResume']);
 assert.deepEqual(timedEvents({older:q},settings,c,morning+20*M).map(e=>e.type),['carryEnd']);
});

test('overnight wording and cycle identity survive switching but change after final stop',()=>{
 const c={...defaultConfig(),enabled:true,quietStart:'00:00',quietEnd:'00:00',types:{carryWarning:true,carryBegin:true}};
 const first=timedEvents({older:p},settings,c,ms('21:10'))[0];
 const video={...p,activeStart:0,videoStartedAt:ts(ms('21:09')),cycleUsedMs:39*M};
 const switched=timedEvents({older:video},settings,c,ms('21:10'))[0];
 assert.equal(first.key,switched.key);
 assert.ok(timedEvents({older:{...p,lastSessionId:'another'}},settings,c,ms('21:10'))[0].key!==first.key);
 const afterMidnight=Date.parse('2026-12-15T01:00:00+09:00');
 const late={activeStart:afterMidnight,startedAt:ts(afterMidnight),name:'テスト'};
 const event=timedEvents({older:late},settings,c,afterMidnight).find(e=>e.type==='carryBegin');
 assert.ok(event.text.includes('今朝'));assert.ok(!event.text.includes('2分増える'));
});
test('起床後はゲーム・動画の開始だけを案内し、持ち越しを予告しない',()=>{
 const c={...defaultConfig(),enabled:true,quietStart:'00:00',quietEnd:'00:00',
  types:{gameStart:true,videoStart:true,carryWarning:true,carryBegin:true}};
 const custom={nightPause:{...settings.nightPause,end:'08:00'}};
 for(const mode of ['game','video']){
  const events=time=>{
   const now=ms(time)+24*60*M;
   const profile=mode==='game'?{activeStart:now,startedAt:ts(now)}:{videoStartedAt:ts(now)};
   return timedEvents({older:profile},custom,c,now).map(e=>e.type);
  };
  assert.ok(events('04:59').includes('carryBegin'));
  for(const time of ['05:00','06:30','07:59'])assert.deepEqual(events(time),[mode+'Start']);
 }
});
test('separate child keys, disabled warnings, and quiet hours',()=>{
 const c={...defaultConfig(),enabled:true,types:{carryWarning:true,carryBegin:true}};
 const events=timedEvents({older:p,younger:p},settings,c,ms('21:10'));
 assert.equal(events.length,2);assert.ok(events[0].key!==events[1].key);
 assert.equal(timedEvents({older:p},settings,{...c,carryWarningMinutes:0},ms('21:10')).length,0);
 const late={activeStart:ms('22:00'),startedAt:ts(ms('22:00'))};
 const event=timedEvents({older:late},settings,c,ms('22:00')).find(e=>e.type==='carryBegin');
 assert.equal(liveEvent(event,c,{older:late},settings,ms('22:00')),null);
});

test('freshly observed resume after the crossing is announced, but cold restart cannot replay',()=>{
 const c={...defaultConfig(),enabled:true,types:{carryBegin:true}};
 const paused={...p,pauseCount:1,pauseStartedAt:ts(ms('21:10'))};
 const next={...p,pauseCount:1,pauseTotalMs:20*M,pauseStartedAt:null,updatedAt:ts(ms('21:30'))};
 const now=ms('21:30');
 assert.equal(timedEvents({older:next},settings,c,now).length,0);
 const observed=observeCarryResume(paused,next,now);
 const e=timedEvents({older:observed},settings,c,now).find(e=>e.type==='carryBegin');
 assert.ok(e);assert.equal(e.at,now);
 assert.ok(liveEvent(e,c,{older:observeCarryResume(observed,next,now+1000)},settings,now+1000));
 assert.equal(observeCarryResume(undefined,next,now).carryResumeObservedAt,0);
 assert.equal(observeCarryResume(paused,next,now+120000).carryResumeObservedAt,0);
});

test('resume during the warning window announces the warning immediately',()=>{
 const c={...defaultConfig(),enabled:true,types:{carryWarning:true,carryBegin:true}};
 const paused={...p,pauseCount:1,pauseStartedAt:ts(ms('21:04'))};
 const next={...p,pauseCount:1,pauseTotalMs:15*M,pauseStartedAt:null,updatedAt:ts(ms('21:19'))};
 const now=ms('21:19');
 const observed=observeCarryResume(paused,next,now);
 const e=timedEvents({older:observed},settings,c,now).find(e=>e.type==='carryWarning');
 assert.ok(e);assert.equal(e.at,now);assert.ok(e.text.includes('あと4分'));
});
