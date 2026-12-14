import test from 'node:test';
import assert from 'node:assert/strict';
import {carryoverForecast,completedCarryover} from '../cycle-policy.js';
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
