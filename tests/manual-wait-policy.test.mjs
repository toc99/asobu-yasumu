import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTimerPolicy} from '../timer-policy.js';
const MIN=60000,DAY=86400000;
const now=Date.parse('2026-12-20T01:00:00+09:00');
const profile={activeStart:0,videoStartedAt:null,restStart:0,restUntil:0,manualRestUntil:0};
const policy=(start='01:00',end='00:00',enabled=true)=>createTimerPolicy({model:{settings:{nightPause:{enabled,start,end,enabledAt:now-DAY}},profiles:{},sessions:[]},ids:[],serverTimestamp:()=>null});
test('child manual wait: exact seven-day deadline allowed, next minute rejected',()=>{
 const p=policy();
 assert.equal(p.manualWaitPlan(profile,420,false,now).manualUntil,now+7*DAY);
 assert.throws(()=>p.manualWaitPlan(profile,421,false,now),/420分以下/);
 assert.equal(p.manualWaitPlan(profile,420,false,now+1).manualUntil,now+7*DAY);
});
test('night pause disable, ordinary overnight and very narrow eligible window',()=>{
 assert.equal(policy('22:00','07:00',false).manualWaitPlan(profile,1440,false,now).manualUntil,now+DAY);
 assert.ok(policy('22:00','07:00').manualWaitPlan(profile,1440,false,now).manualUntil<now+7*DAY);
 const p=policy('00:01','00:00');
 assert.throws(()=>p.manualWaitPlan(profile,1440,false,now),/7分以下/);
 assert.ok(p.manualWaitPlan(profile,7,false,now).manualUntil<=now+7*DAY);
});
test('early night resume increases available time only within matched window',()=>{
 const p=policy(),resume=now+60*MIN,windowEnd=Date.parse('2026-12-21T00:00:00+09:00');
 const resumed={...profile,nightResumeAt:{toMillis:()=>resume},nightResumeWindowEnd:windowEnd};
 assert.throws(()=>p.manualWaitPlan(profile,600,false,resume),/420分以下/);
 assert.ok(p.manualWaitPlan(resumed,600,false,resume).manualUntil<resume+DAY);
 assert.throws(()=>p.manualWaitPlan({...resumed,nightResumeWindowEnd:windowEnd+DAY},600,false,resume),/420分以下/);
});
test('existing manual and normal rest preservation; parent retains shortening and long setting',()=>{
 const p=policy('22:00','07:00',false),old={...profile,manualRestUntil:now+60*MIN};
 assert.throws(()=>p.manualWaitPlan(old,30,false,now),/短く設定/);
 assert.throws(()=>p.manualWaitPlan(old,60,false,now),/短く設定/);
 assert.equal(p.manualWaitPlan(old,61,false,now).manualUntil,now+61*MIN);
 assert.throws(()=>p.manualWaitPlan({...profile,manualRestUntil:now+8*DAY},30,false,now),/今の待ち時間が7日/);
 assert.throws(()=>p.manualWaitPlan({...profile,restStart:now,restUntil:now+8*DAY},30,false,now),/今の待ち時間が7日/);
 assert.equal(p.manualWaitPlan(old,30,true,now).manualUntil,now+30*MIN);
 assert.equal(p.manualWaitPlan({...old,restStart:now,restUntil:now+90*MIN},30,true,now).effectiveUntil,now+90*MIN);
 assert.ok(policy().manualWaitPlan(profile,1440,true,now).manualUntil>now+7*DAY);
});
test('invalid minute inputs and active use rejected before calculating deadline',()=>{
 const p=policy();
 for(const n of [0,1441,1.5,NaN,Infinity])assert.throws(()=>p.manualWaitPlan(profile,n,false,now),/整数/);
 for(const active of [{activeStart:now},{videoStartedAt:{toMillis:()=>now}}])assert.throws(()=>p.manualWaitPlan({...profile,...active},30,false,now),/利用中/);
});
test('preview and actual save use the same policy, with save checked inside transaction',()=>{
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const preview=app.slice(app.indexOf('function updateManualPreview(){'),app.indexOf('async function saveManualWait'));
 const save=app.slice(app.indexOf('async function saveManualWait'),app.indexOf('async function clearManualWait'));
 assert.match(preview,/manualWaitPlan\(p,n,role==='parent'\)/);
 assert.match(preview,/aria-invalid/);
 assert.match(save,/runTransaction[\s\S]*snap\.data\(\)[\s\S]*manualWaitPlan\(p,n,role==='parent'\)[\s\S]*tx\.update/);
 const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
 assert.match(rules,/next\.manualRestUntil <= request\.time\.toMillis\(\) \+ 604800000/);
});
