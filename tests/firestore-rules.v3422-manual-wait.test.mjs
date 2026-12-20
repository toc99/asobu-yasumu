import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {createTimerPolicy} from '../timer-policy.js';
import {videoDayIndex} from '../video-cycle-policy.js';
const MIN=60000,DAY=86400000;
if(!process.env.FIRESTORE_EMULATOR_HOST){test('manual wait requires emulator',{skip:true},()=>{});}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const profile=(db,h)=>doc(db,'households',h,'profiles','older');
 const kid=env.authenticatedContext('kid-user').firestore(),parent=env.authenticatedContext('parent-user').firestore();
 const settings={nightPause:{enabled:true,start:'01:00',end:'00:00',startMinutes:60,endMinutes:0,enabledAt:Date.now()-DAY},videoLimitMinutes:30};
 const policy=createTimerPolicy({model:{settings,profiles:{},sessions:[]},ids:[],serverTimestamp});
 async function seed(h,mode){
  const day=videoDayIndex(Date.now());
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();
   await setDoc(doc(d,'households',h,'members','kid-user'),{role:'kid',childId:'older'});
   await setDoc(doc(d,'households',h,'members','parent-user'),{role:'parent'});
   await setDoc(doc(d,'households',h,'settings','main'),settings);
   await setDoc(profile(d,h),{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,restStart:0,restUntil:0,manualRestUntil:0,manualRestMinutes:0,manualRestSetAt:null,manualRestSetBy:'',manualRestSetRole:'',pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,cycleUsedMs:0,cycleVideoUsedMs:0,lastDuration:0,lastSessionId:'',lastSwitchSessionId:'',playMode:mode,dailyLimitMinutes:120,dailyRewardCursor:day,dailyRewardFromDay:day-3,dailyPlayUsage:{day,usedMs:0},dailyVideoUsage:{day,usedMs:0},dailyPenaltyEnabled:true,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:15}}});
  });
 }
 async function save(h,minutes,{isParent=false,bypass=false}={}){
  const db=isParent?parent:kid,uid=isParent?'parent-user':'kid-user',role=isParent?'parent':'kid';
  return runTransaction(db,async tx=>{
   const ref=profile(db,h),p=(await tx.get(ref)).data(),now=Date.now();
   const until=bypass?policy.advanceEligible(now,minutes*MIN):policy.manualWaitPlan(p,minutes,isParent,now).manualUntil;
   tx.update(ref,{manualRestUntil:until,manualRestMinutes:minutes,manualRestSetAt:serverTimestamp(),manualRestSetBy:uid,manualRestSetRole:role,updatedAt:serverTimestamp()});
   tx.set(doc(db,'households',h,'auditLogs','wait-'+uid+'-'+minutes),{action:'manual_set',childId:'older',actorUid:uid,actorRole:role,createdAt:serverTimestamp(),before:'未設定',after:'待ち時間を設定',sessionId:''});
  });
 }
 for(const mode of ['cycle','daily'])test('manual wait client and Rules agree: '+mode,async()=>{
  const h='manual-wait-'+mode;
  await seed(h,mode);
  await assert.rejects(save(h,421),/420分以下/);
  await assertFails(save(h,421,{bypass:true}));
  assert.equal((await getDoc(profile(kid,h))).data().manualRestUntil,0);
  await assertSucceeds(save(h,420));
  const after=(await getDoc(profile(kid,h))).data();
  assert.equal(after.manualRestMinutes,420);
  assert.ok(after.manualRestUntil<=after.manualRestSetAt.toMillis()+7*DAY);
  await assert.rejects(save(h,30),/短く設定/);
  await assertSucceeds(save(h,30,{isParent:true}));
  await assertSucceeds(save(h,1440,{isParent:true}));
  assert.equal((await getDoc(profile(parent,h))).data().manualRestMinutes,1440);
 });
}
