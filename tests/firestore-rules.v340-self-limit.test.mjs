import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as api from 'firebase/firestore';
import {saveSelfLimit,selfLimitAt,selfLimitSlot,selfLimitStanding,selfLimitForDay} from '../self-limit-store.js';
import {videoDayIndex} from '../video-cycle-policy.js';
test('schedule preserves current day and composes with date-specific plan',()=>{
 const p={selfLimitSchedule:{fromDay:20001,minutes:60,previousMinutes:90},selfLimitByDay:{odd:{day:20001,minutes:45}}};
 assert.equal(selfLimitStanding(p,20000),90);assert.equal(selfLimitStanding(p,20001),60);
 assert.equal(selfLimitForDay(p,20001),45);assert.equal(selfLimitForDay(p,20002),60);
});
test('stale slot is ignored',()=>{assert.equal(selfLimitAt({selfLimitByDay:{even:{day:20000,minutes:60}}},20002),null);});
if(!process.env.FIRESTORE_EMULATOR_HOST){test('self-limit emulator required',{skip:true},()=>{});}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const db=uid=>env.authenticatedContext(uid).firestore(),today=()=>videoDayIndex(Date.now()),ref=(d,h,c,id)=>api.doc(d,'households',h,c,id);
 async function seed(h,patch={}){
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();
   for(const [uid,m] of Object.entries({parent:{role:'parent'},older:{role:'kid',childId:'older'},younger:{role:'kid',childId:'younger'},shared:{role:'kid'}}))await api.setDoc(ref(d,h,'members',uid),m);
   for(const id of ['older','younger'])await api.setDoc(ref(d,h,'profiles',id),{playMode:'daily',dailyLimitMinutes:120,dailyPlayUsage:{day:today(),usedMs:30*60000},activeStart:0,videoStartedAt:null,pauseStartedAt:null,restUntil:0,selfLimitMode:'tighten-only',...patch});
  });
 }
 const save=(h,uid,value,extra={})=>saveSelfLimit({db:db(uid),api,householdId:h,uid,childId:'older',action:'day',day:today(),value,...extra});
 async function raw(h,uid,value,{day=today(),extra={},log=true}={}){
  const d=db(uid),p=ref(d,h,'profiles','older'),a=api.doc(api.collection(d,'households',h,'selfLimitAudit'));
  return api.runTransaction(d,async tx=>{
   const old=(await tx.get(p)).data();
   tx.update(p,{selfLimitByDay:{...old.selfLimitByDay,[selfLimitSlot(day)]:{day,minutes:value}},selfLimitAuditId:a.id,updatedAt:api.serverTimestamp(),...extra});
   if(log)tx.set(a,{childId:'older',actorUid:uid,actorRole:uid==='parent'?'parent':'kid',action:'day',day,before:selfLimitAt(old,day),after:value,createdAt:api.serverTimestamp()});
  });
 }
 test('own tightening, immutable audit, no usage reset, parent release',async()=>{
  const h='self-limit-own';await seed(h);
  console.log('[self-limit] first day save');await assertSucceeds(save(h,'older',90));
  console.log('[self-limit] tighten existing day');await assertSucceeds(save(h,'older',60));
  for(const v of [80,null,29,121])await assertFails(raw(h,'older',v));
  await assertFails(raw(h,'older',45,{log:false}));
  await assertFails(raw(h,'older',45,{extra:{dailyPlayUsage:{day:today(),usedMs:0}}}));
  const p=(await api.getDoc(ref(db('older'),h,'profiles','older'))).data();
  assert.equal(p.dailyPlayUsage.usedMs,30*60000);assert.equal(selfLimitAt(p,today()),60);
  const logs=await api.getDocs(api.collection(db('parent'),'households',h,'selfLimitAudit'));assert.equal(logs.size,2);
  await assertFails(api.deleteDoc(logs.docs[0].ref));await assertSucceeds(save(h,'parent',null));
 });
 test('identity and permissions',async()=>{
  const h='self-limit-identity';await seed(h);
  for(const uid of ['younger','shared','outsider'])await assertFails(raw(h,uid,60));
  await assertFails(api.updateDoc(ref(db('older'),h,'profiles','older'),{selfLimitMode:'bounded',updatedAt:api.serverTimestamp()}));
  await assertFails(api.updateDoc(ref(db('older'),h,'members','older'),{childId:'younger'}));
  console.log('[self-limit] parent grants bounded mode');await assertSucceeds(save(h,'parent','bounded',{action:'mode',day:-1}));
  console.log('[self-limit] bounded initial day');await assertSucceeds(save(h,'older',60));
  console.log('[self-limit] bounded extension');await assertSucceeds(save(h,'older',90));
  await assertSucceeds(save(h,'parent','parent-only',{action:'mode',day:-1}));
  await assertFails(raw(h,'older',45));
  assert.equal(selfLimitAt((await api.getDoc(ref(db('older'),h,'profiles','older'))).data(),today()),90);
 });
 test('standing plan is effective tomorrow, cannot be relaxed by child',async()=>{
  const h='self-limit-schedule';await seed(h);
  await assertSucceeds(save(h,'older',90,{action:'schedule',day:today()+1}));
  await assertSucceeds(save(h,'older',60,{action:'schedule',day:today()+1}));
  await assertFails(raw(h,'older',80,{day:today()+1}));
  const p=(await api.getDoc(ref(db('older'),h,'profiles','older'))).data();
  assert.equal(selfLimitStanding(p,today()),null);assert.equal(selfLimitStanding(p,today()+1),60);
  await assert.rejects(save(h,'older',80,{action:'schedule',day:today()+1}));
  await assertSucceeds(save(h,'parent',null,{action:'schedule',day:today()+1}));
 });
 test('day change rejects both slots, wrong slot, forged audit and extra protected fields',async()=>{
  const h='self-limit-day-integrity';await seed(h);
  const d=db('older'),p=ref(d,h,'profiles','older'),day=today();
  const current=selfLimitSlot(day),next=selfLimitSlot(day+1);
  for(const variant of ['both','wrong-slot','forged-audit','schedule']) {
   const log=api.doc(api.collection(d,'households',h,'selfLimitAudit'));
   const patch={selfLimitByDay:{[current]:{day,minutes:60}},selfLimitAuditId:log.id,updatedAt:api.serverTimestamp()};
   if(variant==='both')patch.selfLimitByDay[next]={day:day+1,minutes:60};
   if(variant==='wrong-slot')patch.selfLimitByDay={[next]:{day,minutes:60}};
   if(variant==='schedule')patch.selfLimitSchedule={fromDay:day+1,minutes:60,previousMinutes:null};
   const batch=api.writeBatch(d);
   batch.update(p,patch);
   batch.set(log,{childId:'older',actorUid:'older',actorRole:'kid',action:'day',day,before:null,after:variant==='forged-audit'?59:60,createdAt:api.serverTimestamp()});
   await assertFails(batch.commit());
  }
  console.log('[self-limit] valid single-slot control');
  await assertSucceeds(save(h,'older',60));
  const logs=await api.getDocs(api.collection(db('parent'),'households',h,'selfLimitAudit'));
  assert.equal(logs.size,1);
 });
 test('day scope and active state',async()=>{
  const h='self-limit-day';await seed(h);
  await assertFails(raw(h,'older',60,{day:today()-1}));await assertFails(raw(h,'older',60,{day:today()+2}));
  console.log('[self-limit] tomorrow slot');await assertSucceeds(save(h,'older',15,{day:today()+1}));
  console.log('[self-limit] today slot');await assertSucceeds(save(h,'older',60));
  const p=(await api.getDoc(ref(db('older'),h,'profiles','older'))).data();
  assert.equal(selfLimitAt(p,today()),60);assert.equal(selfLimitAt(p,today()+1),15);
  for(const [id,patch] of [['game',{activeStart:Date.now()}],['video',{videoStartedAt:api.Timestamp.now()}],['paused',{pauseStartedAt:api.Timestamp.now()}],['cycle',{playMode:'cycle'}]]){
   const x='self-limit-'+id;await seed(x,patch);await assertFails(raw(x,'older',60));
  }
 });
 test('calculation parity: millisecond usage and partially relieved parent cap',async()=>{
  const day=today(),m=60000;
  for(const [id,used,minimum] of [['exact',30*m,30],['fraction',30*m+1,31]]){
   const h='self-limit-parity-'+id;
   await seed(h,{dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:90}},
    dailyPenaltyRelief:{day,minutes:10},dailyPenaltyEnabled:true,dailyPlayUsage:{day,usedMs:used}});
   // Parent quota is 120 - 90 + 10 = 40 minutes.
   await assert.rejects(save(h,'older',41),/parent-cap/);
   await assertFails(raw(h,'older',41));
   await assert.rejects(save(h,'older',minimum-1),/already-used/);
   await assertFails(raw(h,'older',minimum-1));
   await assertSucceeds(save(h,'older',40));
   await assertSucceeds(save(h,'older',minimum));
   assert.equal(selfLimitAt((await api.getDoc(ref(db('older'),h,'profiles','older'))).data(),day),minimum);
  }
  const h='self-limit-parity-zero';
  await seed(h,{dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:120}},
   dailyPenaltyEnabled:true,dailyPlayUsage:{day,usedMs:0}});
  await assert.rejects(save(h,'older',1),/parent-cap/);
  await assertFails(raw(h,'older',1));
 });

}
