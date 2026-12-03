import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
import {videoDayIndex,dailyVideoUsageAfter,dailyVideoContribution,dailyVideoPauseAfterResume,videoDailyPauseReset} from '../video-cycle-policy.js';
const MIN=60000;
if(!process.env.FIRESTORE_EMULATOR_HOST){test('daily video rule integration requires emulator',{skip:true},()=>{});}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const kid=env.authenticatedContext('kid-user').firestore(),parent=env.authenticatedContext('parent-user').firestore();
 const ref=(db,h,id='older')=>doc(db,'households',h,'profiles',id);
 async function seed(h,patch={},limit=30){
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,role] of [['kid-user','kid'],['parent-user','parent']])await setDoc(doc(db,'households',h,'members',uid),{role});
   await setDoc(doc(db,'households',h,'settings','main'),{videoLimitMinutes:limit});
   for(const id of ['older','younger'])await setDoc(ref(db,h,id),{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,restStart:0,restUntil:0,manualRestUntil:0,cycleUsedMs:0,cycleVideoUsedMs:0,pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,lastDuration:0,lastSessionId:'',...(id==='older'?patch:{})});
  });
 }
 async function start(h,id='older',modify=p=>p){
  return runTransaction(kid,async tx=>{
   const p=(await tx.get(ref(kid,h,id))).data(),s=(await tx.get(doc(kid,'households',h,'settings','main'))).data(),now=Date.now();
   tx.update(ref(kid,h,id),modify({videoStartedAt:serverTimestamp(),videoDurationMinutes:s.videoLimitMinutes,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,dailyVideoUsage:dailyVideoUsageAfter(p,now),videoDailyPause:videoDailyPauseReset(),updatedAt:serverTimestamp()}));
  });
 }
 test('unknown household roles cannot access family data or fall through to speaker identity',async()=>{
  const h='sec04-unknown-role';
  await seed(h);
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   await setDoc(doc(db,'households',h,'members','unknown-user'),{role:'unknown'});
   await setDoc(doc(db,'households',h,'googleHome','config'),{bridgeUid:'unknown-user'});
  });
  const unknown=env.authenticatedContext('unknown-user').firestore();
  const outside=env.authenticatedContext('outsider').firestore();
  for(const db of [unknown,outside]){
   await assertFails(getDoc(ref(db,h)));
   await assertFails(getDoc(doc(db,'households',h,'settings','main')));
   await assertFails(updateDoc(ref(db,h),{restUntil:0}));
  }
  await assertSucceeds(getDoc(ref(kid,h)));
  await assertSucceeds(getDoc(ref(parent,h)));
 });
 test('exhausted child cannot start, reset the total, or use a legacy client; sibling and increased limit work',async()=>{
  const h='v332-limit',day=videoDayIndex(Date.now());
  await seed(h,{dailyVideoUsage:{day,usedMs:30*MIN}});
  await assertFails(start(h));
  await assertFails(start(h,'older',p=>({...p,dailyVideoUsage:{day,usedMs:0}})));
  await assertFails(updateDoc(ref(kid,h),{dailyVideoUsage:{day,usedMs:0},updatedAt:serverTimestamp()}));
  await assertSucceeds(start(h,'younger'));
  await assertSucceeds(updateDoc(doc(parent,'households',h,'settings','main'),{videoLimitMinutes:45}));
  await assertFails(start(h,'older',p=>{const {dailyVideoUsage,videoDailyPause,...old}=p;return old;}));
  await assertSucceeds(start(h));
 });
 test('yesterday quota is ignored and day cannot be spoofed',async()=>{
  const h='v332-midnight',day=videoDayIndex(Date.now());
  await seed(h,{dailyVideoUsage:{day:day-1,usedMs:30*MIN}});
  await assertFails(start(h,'older',p=>({...p,dailyVideoUsage:{day:day+1,usedMs:0}})));
  await assertSucceeds(start(h));
 });
 test('linked final video end must increase the daily total and rest override cannot restore it',async()=>{
  const h='v332-stop',now=Date.now(),day=videoDayIndex(now);
  await seed(h,{dailyVideoUsage:{day,usedMs:20*MIN},videoDailyPause:videoDailyPauseReset(),videoStartedAt:Timestamp.fromMillis(now-10*MIN),videoDurationMinutes:30});
  async function stop(tamper){
   return runTransaction(kid,async tx=>{
    const p=(await tx.get(ref(kid,h))).data(),start=p.videoStartedAt.toMillis(),end=Date.now(),dur=end-start,session=doc(kid,'households',h,'sessions','stop');
    const usage=dailyVideoUsageAfter(p,end,dailyVideoContribution(p,start,end,dur));
    tx.update(ref(kid,h),{videoStartedAt:null,videoDurationMinutes:0,endedAt:null,restStart:end,restUntil:end+dur,lastDuration:dur,lastSessionId:'stop',cycleVideoUsedMs:0,pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,dailyVideoUsage:tamper?{day,usedMs:0}:usage,updatedAt:serverTimestamp()});
    tx.set(session,{childId:'older',activityType:'video',deviceId:'video',start,end,duration:dur,createdAt:serverTimestamp(),createdBy:'kid-user',edited:false,pauseMs:0,pauseCount:0});
   });
  }
  await assertFails(stop(true));
  await assertSucceeds(stop(false));
  const p=(await getDoc(ref(kid,h))).data();assert.ok(p.dailyVideoUsage.usedMs>=30*MIN);
  await assertSucceeds(updateDoc(ref(parent,h),{restUntil:0,manualRestUntil:0,updatedAt:serverTimestamp()}));
  await assertFails(start(h));
 });
 test('paused video resumes only with remaining daily allowance and correct pause bookkeeping',async()=>{
  const now=Date.now(),day=videoDayIndex(now);
  const profile={videoStartedAt:Timestamp.fromMillis(now-15*MIN),videoDurationMinutes:30,pauseStartedAt:Timestamp.fromMillis(now-5*MIN),pauseCount:1,pauseTotalMs:0,videoDailyPause:videoDailyPauseReset()};
  await seed('v332-resume-allowed',{...profile,dailyVideoUsage:{day,usedMs:5*MIN}});
  await seed('v332-resume-denied',{...profile,dailyVideoUsage:{day,usedMs:25*MIN}});
  const resume=(h,tamper=false)=>runTransaction(kid,async tx=>{
   const p=(await tx.get(ref(kid,h))).data(),end=Date.now();
   tx.update(ref(kid,h),{pauseStartedAt:null,pauseTotalMs:end-p.pauseStartedAt.toMillis(),videoDailyPause:tamper?{day,usedMs:0}:dailyVideoPauseAfterResume(p,end),updatedAt:serverTimestamp()});
  });
  await assertFails(resume('v332-resume-allowed',true));
  await assertSucceeds(resume('v332-resume-allowed'));
  await assertFails(resume('v332-resume-denied'));
 });
}
