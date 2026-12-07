import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,runTransaction,serverTimestamp,Timestamp,deleteDoc} from 'firebase/firestore';
import {dailyPlayUsageAfter,dailyPlayContribution,dailyPlayPauseAfterResume,dailyVideoUsageAfter,videoDayIndex,videoDailyPauseReset} from '../video-cycle-policy.js';
const MIN=60000;
if(!process.env.FIRESTORE_EMULATOR_HOST){test('daily mode requires emulator',{skip:true},()=>{});}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const kid=env.authenticatedContext('kid-user').firestore(),parent=env.authenticatedContext('parent-user').firestore();
 const ref=(db,h,id='older')=>doc(db,'households',h,'profiles',id);
 const session=(db,h,sid)=>doc(db,'households',h,'sessions',sid);
 async function seed(h,patch={},other={}){
  const day=videoDayIndex(Date.now());
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,role] of [['kid-user','kid'],['parent-user','parent']])await setDoc(doc(db,'households',h,'members',uid),{role});
   await setDoc(doc(db,'households',h,'settings','main'),{videoLimitMinutes:30});
   for(const id of ['older','younger'])await setDoc(ref(db,h,id),{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,restStart:0,restUntil:0,manualRestUntil:0,cycleUsedMs:0,cycleVideoUsedMs:0,pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,lastDuration:0,lastSessionId:'',lastSwitchSessionId:'',playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day,usedMs:0},dailyPlayPause:videoDailyPauseReset(),dailyVideoUsage:{day,usedMs:0},videoDailyPause:videoDailyPauseReset(),...(id==='older'?patch:other)});
  });
 }
 async function start(h,id='older',mode='game',modify=x=>x){
  return runTransaction(kid,async tx=>{
   const p=(await tx.get(ref(kid,h,id))).data(),now=Date.now();
   const patch={activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,dailyPlayUsage:dailyPlayUsageAfter(p,now),dailyPlayPause:videoDailyPauseReset(),dailyVideoUsage:dailyVideoUsageAfter(p,now),updatedAt:serverTimestamp(),...(mode==='game'?{activeStart:now,deviceId:'sw1',startedAt:serverTimestamp()}:{videoStartedAt:serverTimestamp(),videoDurationMinutes:30,videoDailyPause:videoDailyPauseReset()})};
   tx.update(ref(kid,h,id),modify(patch));
  });
 }
 async function finish(h,{sid='segment',target=null,modify=x=>x,modifySession=x=>x,db=kid,actor='kid-user'}={}){
  return runTransaction(db,async tx=>{
   const p=(await tx.get(ref(db,h))).data(),end=Date.now(),game=p.activeStart>0,start=game?p.activeStart:Math.floor(p.videoStartedAt.toMillis());
   const pauseMs=p.pauseCount>0?p.pauseTotalMs+(p.pauseStartedAt?end-Math.floor(p.pauseStartedAt.toMillis()):0):0,duration=end-start-pauseMs;
   const charge=dailyPlayContribution(p,start,end,duration);
   const patch={activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,dailyPlayPause:videoDailyPauseReset(),dailyPlayUsage:dailyPlayUsageAfter(p,end,charge),dailyVideoUsage:dailyVideoUsageAfter(p,end,game?0:charge),cycleUsedMs:0,cycleVideoUsedMs:0,updatedAt:serverTimestamp(),...(target?{lastSwitchSessionId:sid,...(target==='game'?{activeStart:end,deviceId:'sw1',startedAt:serverTimestamp()}:{videoStartedAt:serverTimestamp(),videoDurationMinutes:30,videoDailyPause:videoDailyPauseReset()})}:{restStart:end,restUntil:end,lastDuration:duration,lastSessionId:sid})};
   tx.update(ref(db,h),modify(patch));
   tx.set(session(db,h,sid),modifySession({childId:'older',start,end,duration,activityType:game?'game':'video',deviceId:game?'sw1':'video',transition:!!target,exceptionPlay:false,pauseMs,pauseCount:p.pauseCount,dailyMode:true,dailyChargeMs:charge,createdAt:serverTimestamp(),createdBy:actor,edited:false}));
  });
 }
 test('daily limit is enforced independently; child cannot reset counter or use legacy start',async()=>{
  const day=videoDayIndex(Date.now()),h='v335-quota';
  await seed(h,{dailyPlayUsage:{day,usedMs:60*MIN}});
  await assertFails(start(h));
  await assertFails(start(h,'older','video'));
  await assertFails(start(h,'older','game',p=>({...p,dailyPlayUsage:{day,usedMs:0}})));
  await assertFails(updateDoc(ref(kid,h),{activeStart:Date.now(),deviceId:'sw1',startedAt:serverTimestamp(),endedAt:null,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(kid,h),{playMode:'cycle',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(kid,h),{dailyLimitMinutes:120,updatedAt:serverTimestamp()}));
  await assertSucceeds(start(h,'younger'));
  await assertSucceeds(updateDoc(ref(parent,h),{dailyLimitMinutes:90,updatedAt:serverTimestamp()}));
  await assertSucceeds(start(h));
 });
 test('new day clears previous total, not current-day total; video has independent cap',async()=>{
  const day=videoDayIndex(Date.now()),h='v335-rollover';
  await seed(h,{dailyPlayUsage:{day:day-1,usedMs:60*MIN},dailyVideoUsage:{day,usedMs:30*MIN}});
  await assertFails(start(h,'older','video'));
  await assertFails(start(h,'older','game',p=>({...p,dailyPlayUsage:{day:day+1,usedMs:0}})));
  await assertSucceeds(start(h));
 });
 test('paused video switches to game and accumulates only actual play; no rest on final stop',async()=>{
  const now=Date.now(),day=videoDayIndex(now),h='v335-switch';
  await seed(h,{dailyPlayUsage:{day,usedMs:10*MIN},dailyVideoUsage:{day,usedMs:5*MIN},videoStartedAt:Timestamp.fromMillis(now-5*MIN),videoDurationMinutes:30,pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN)});
  await assertFails(finish(h,{target:'game',modify:p=>({...p,dailyPlayUsage:{day,usedMs:0}})}));
  await assertFails(finish(h,{target:'game',modifySession:s=>({...s,pauseMs:s.pauseMs+1000,duration:s.duration-1000})}));
  await assertSucceeds(finish(h,{target:'game',sid:'v'}));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.dailyPlayUsage.usedMs,13*MIN);assert.equal(p.dailyVideoUsage.usedMs,8*MIN);
  assert.equal(p.pauseStartedAt,null);assert.equal(p.pauseCount,0);assert.ok(p.activeStart>0);
  // Seed a running segment with enough time for final-stop test; no sleeping.
  await env.withSecurityRulesDisabled(async c=>updateDoc(ref(c.firestore(),h),{activeStart:Date.now()-2*MIN,startedAt:Timestamp.fromMillis(Date.now()-2*MIN)}));
  await assertSucceeds(finish(h,{sid:'g'}));
  const q=(await getDoc(ref(kid,h))).data();
  assert.equal(q.activeStart,0);assert.equal(q.restUntil,q.restStart);assert.ok(q.dailyPlayUsage.usedMs>=15*MIN);
  await assertFails(deleteDoc(session(kid,h,'g')));
  await assertSucceeds(start(h));
 });
 test('exhausted active session can finish but cannot switch or resume',async()=>{
  const now=Date.now(),day=videoDayIndex(now),h='v335-exhaust';
  await seed(h,{activeStart:now-10*MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-10*MIN),dailyPlayUsage:{day,usedMs:59*MIN},pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-5*MIN)});
  await assertFails(finish(h,{target:'video'}));
  const p=(await getDoc(ref(kid,h))).data(),at=Date.now();
  await assertFails(updateDoc(ref(kid,h),{pauseStartedAt:null,pauseTotalMs:at-p.pauseStartedAt.toMillis(),dailyPlayPause:dailyPlayPauseAfterResume(p,at),updatedAt:serverTimestamp()}));
  await assertSucceeds(finish(h));
  await assertFails(start(h));
 });
 test('a very short paused session can still end without being trapped in pause',async()=>{
  const now=Date.now(),h='v335-short-paused';
  await seed(h,{activeStart:now-2*MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-2*MIN),pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN+250)});
  await assertSucceeds(finish(h));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.activeStart,0);assert.equal(p.dailyPlayUsage.usedMs,250);
 });
 test('pause/resume preserves quota, parent can finish a session',async()=>{
  const now=Date.now(),h='v335-resume';
  await seed(h,{activeStart:now-5*MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-5*MIN),pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN)});
  const p=(await getDoc(ref(kid,h))).data(),at=Date.now();
  await assertSucceeds(updateDoc(ref(kid,h),{pauseStartedAt:null,pauseTotalMs:at-p.pauseStartedAt.toMillis(),dailyPlayPause:dailyPlayPauseAfterResume(p,at),updatedAt:serverTimestamp()}));
  await assertSucceeds(finish(h,{db:parent,actor:'parent-user'}));
 });
}
