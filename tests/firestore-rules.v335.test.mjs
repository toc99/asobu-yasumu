import {saveDailyQuota} from '../daily-quota-store.js';
import * as api from 'firebase/firestore';
import {saveDailyParentStart} from '../daily-parent-start.js';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,runTransaction,serverTimestamp,Timestamp,deleteDoc} from 'firebase/firestore';
import {dailyPlayUsageAfter,dailyPlayContribution,dailyPlayPauseAfterResume,dailyVideoPauseAfterResume,dailyVideoUsageAfter,videoDayIndex,videoDailyPauseReset,dailyRewardAdvance,dailyRewardInit} from '../video-cycle-policy.js';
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
   for(const [uid,role] of [['kid-user','kid'],['parent-user','parent'],['own-kid','kid']])await setDoc(doc(db,'households',h,'members',uid),{role,...(uid==='own-kid'?{childId:'older'}:{})});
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
   tx.set(session(db,h,sid),modifySession({childId:'older',start,end,duration,activityType:game?'game':'video',deviceId:game?p.deviceId:'video',transition:!!target,exceptionPlay:false,pauseMs,pauseCount:p.pauseCount,dailyMode:true,dailyChargeMs:charge,createdAt:serverTimestamp(),createdBy:actor,edited:false}));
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
 test('self limit blocks direct Web start, resume and switch, but never traps the final stop',async()=>{
  const now=Date.now(),day=videoDayIndex(now),slot=day%2===0?'even':'odd';
  const self={selfLimitByDay:{[slot]:{day,minutes:30}},selfLimitMode:'tighten-only'};
  const h='v340-self-direct';await seed(h,{...self,dailyPlayUsage:{day,usedMs:30*MIN}});
  await assertFails(start(h));await assertFails(start(h,'older','video'));
  await assertFails(start(h,'older','game',p=>({...p,selfLimitByDay:{}})));
  await assertSucceeds(start(h,'younger'));
  const active='v340-self-active';
  await seed(active,{...self,dailyPlayUsage:{day,usedMs:29*MIN},activeStart:now-5*MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-5*MIN),pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-3*MIN)});
  await assertFails(finish(active,{target:'video'}));
  const p=(await getDoc(ref(kid,active))).data(),at=Date.now();
  await assertFails(updateDoc(ref(kid,active),{pauseStartedAt:null,pauseTotalMs:at-p.pauseStartedAt.toMillis(),dailyPlayPause:dailyPlayPauseAfterResume(p,at),updatedAt:serverTimestamp()}));
  await assertSucceeds(finish(active));await assertFails(start(active));
  const ended=(await getDoc(ref(kid,active))).data();
  assert.equal(ended.activeStart,0);assert.equal(ended.selfLimitByDay[slot].minutes,30);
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
 // Same transaction as app.js: both pause ledgers and immutable audit.
 async function resumeVideo(h,db=kid,actor='kid-user',modify=x=>x){
  return runTransaction(db,async tx=>{
   const p=(await tx.get(ref(db,h))).data(),now=Date.now();
   tx.update(ref(db,h),modify({pauseStartedAt:null,pauseTotalMs:p.pauseTotalMs+now-Math.floor(p.pauseStartedAt.toMillis()),dailyPlayPause:dailyPlayPauseAfterResume(p,now),videoDailyPause:dailyVideoPauseAfterResume(p,now),updatedAt:serverTimestamp()}));
   tx.set(doc(db,'households',h,'auditLogs','resume-'+p.pauseCount),{action:'play_resume',childId:'older',actorUid:actor,actorRole:'kid',before:'一時停止',after:'再開',sessionId:'',createdAt:serverTimestamp()});
  });
 }
 test('v3.40.1 daily video resume with self limit, penalty, both pause ledgers and audit',async()=>{
  const now=Date.now(),day=videoDayIndex(now),slot=day%2===0?'even':'odd';
  const own=env.authenticatedContext('own-kid').firestore();
  const initial={dailyLimitMinutes:60,dailyPenaltyEnabled:true,dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:10}},selfLimitMode:'tighten-only',selfLimitSchedule:{fromDay:day,minutes:45,previousMinutes:50},selfLimitByDay:{[slot]:{day,minutes:40}},dailyPlayUsage:{day,usedMs:10*MIN},dailyVideoUsage:{day,usedMs:5*MIN},videoStartedAt:Timestamp.fromMillis(now-5*MIN),videoDurationMinutes:30,pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN)};
  for(const [h,db,actor] of [['v3401-own',own,'own-kid'],['v3401-shared',kid,'kid-user'],['v346-calendar-resume',own,'own-kid']]){
   await seed(h,h==='v346-calendar-resume'?{...initial,dailyCalendar:{enabled:true,fromDay:day-1,priorDay:day-2,priorMinutes:60,weekday:90,saturday:90,holiday:90,vacationFrom:0,vacationTo:0,vacationMinutes:90,dates:{[day]:90}},dailyExtra:{day,minutes:20}}:initial);
   await assertFails(resumeVideo(h,db,actor,p=>({...p,dailyPlayPause:{day,usedMs:0}})));
   await assertFails(resumeVideo(h,db,actor,p=>({...p,videoDailyPause:{day,usedMs:0}})));
   await assertFails(resumeVideo(h,db,actor,p=>({...p,selfLimitByDay:{}})));
   await assertFails(resumeVideo(h,db,actor,p=>({...p,dailyVideoUsage:{day,usedMs:0}})));
   await assertSucceeds(resumeVideo(h,db,actor));
   const p=(await getDoc(ref(db,h))).data();
   assert.equal(p.pauseStartedAt,null);assert.equal(p.pauseCount,1);
   assert.deepEqual(p.dailyPlayPause,p.videoDailyPause);
   assert.equal(p.dailyPlayUsage.usedMs,10*MIN);assert.equal(p.dailyVideoUsage.usedMs,5*MIN);
   assert.deepEqual(p.selfLimitByDay,initial.selfLimitByDay);
   await assertSucceeds(updateDoc(ref(db,h),{pauseStartedAt:serverTimestamp(),pauseCount:2,updatedAt:serverTimestamp()}));
   await assertSucceeds(resumeVideo(h,db,actor));
   await assertSucceeds(finish(h,{db,actor}));
  }
  for(const [h,patch] of [['v3401-combined-exhaust',{dailyPlayUsage:{day,usedMs:39*MIN}}],['v3401-video-exhaust',{dailyVideoUsage:{day,usedMs:29*MIN}}]]){
   await seed(h,{...initial,...patch});
   await assertFails(resumeVideo(h,own,'own-kid'));
   await assertSucceeds(finish(h,{db:own,actor:'own-kid'}));
  }
 });
 test('calendar quota rollover preserves the approved prior day and full excess',async()=>{
  const day=videoDayIndex(Date.now()),h='v346-calendar-rollover';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},
   dailyCalendar:{enabled:true,fromDay:day-2,priorDay:day-3,priorMinutes:60,weekday:120,saturday:120,holiday:120,vacationFrom:0,vacationTo:0,vacationMinutes:120,dates:{[day-1]:60,[day]:180}},
   dailyExtra:{day:day-1,minutes:20},dailyPlayUsage:{day:day-1,usedMs:180*MIN},dailyVideoUsage:{day:day-1,usedMs:20*MIN}});
  await assertSucceeds(advanceReward(h));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.dailyRewardHistory[day-1].limitMinutes,80);
  assert.equal(p.dailyRewardHistory[day-1].nextPenaltyMinutes,100);
  await assertSucceeds(start(h));
 });
 test('v3.40.1 paused video crossing JST midnight preserves separate daily ledgers',async()=>{
  const now=Date.now(),day=videoDayIndex(now),boundary=day*86400000-32400000,h='v3401-midnight';
  // Pause started before midnight; the elapsed paused time remains excluded.
  await seed(h,{dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyRewardHistory:{},videoStartedAt:Timestamp.fromMillis(boundary-5*MIN),videoDurationMinutes:30,pauseCount:2,pauseTotalMs:MIN,pauseStartedAt:Timestamp.fromMillis(boundary-MIN),dailyPlayPause:{day:day-1,usedMs:MIN},videoDailyPause:{day:day-1,usedMs:MIN}});
  await assertSucceeds(resumeVideo(h));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.dailyPlayPause.day,day);assert.deepEqual(p.dailyPlayPause,p.videoDailyPause);
  assert.equal(p.dailyPlayUsage.usedMs,0);assert.equal(p.dailyVideoUsage.usedMs,0);
 });
 async function advanceReward(h,modify=x=>x,db=kid){
  return runTransaction(db,async tx=>{
   const p=(await tx.get(ref(db,h))).data(),patch=dailyRewardAdvance(p,Date.now());
   if(!patch)throw Error('No reward rollover');
   tx.update(ref(db,h),{...modify(patch),updatedAt:serverTimestamp()});
  });
 }
 const inv=(db,h,id='older')=>doc(db,'households',h,'pokemonInventory',id);
 const reward=(db,h,day,id='older')=>doc(db,'households',h,'rewards',id+'_'+day);
 async function seedRewardInventory(h){
  await env.withSecurityRulesDisabled(async c=>setDoc(inv(c.firestore(),h),{owned:{},reserved:{},seen:{},version:1,updatedAt:Timestamp.now(),buddyId:'',experience:{},bankedXp:0,evolutionLog:{}}));
 }
 async function claimDaily(h,day,{xp=5,patch={},no=25}={}){
  return runTransaction(kid,async tx=>{
   const p=(await tx.get(ref(kid,h))).data(),i=(await tx.get(inv(kid,h))).data(),rec=p.dailyRewardHistory?.[day]||{limitMinutes:60,usedMs:0,videoMs:0};
   const rr=reward(kid,h,day);
   tx.update(ref(kid,h),{dailyRewardLastClaimDay:day,updatedAt:serverTimestamp()});
   tx.update(inv(kid,h),{owned:{...i.owned,[no]:rr.id},seen:{...i.seen,[no]:true},version:i.version+1,bankedXp:i.bankedXp+xp,updatedAt:serverTimestamp()});
   tx.set(rr,{childId:'older',dayIndex:day,kind:'daily_limit_completed',catalogVersion:3,pokemonNo:no,claimedBy:'kid-user',claimedAt:serverTimestamp(),limitMinutes:rec.limitMinutes,usedMs:rec.usedMs,videoMs:rec.videoMs,...patch});
  });
 }
 test('daily rewards cannot be forged or bypassed by an old client; zero-use day earns exactly one reward and 5 XP',async()=>{
  const h='v336-zero',day=videoDayIndex(Date.now());
  await seed(h,{dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:0},dailyVideoUsage:{day:day-1,usedMs:0}});
  await seedRewardInventory(h);
  await assertFails(start(h));
  await assertFails(updateDoc(ref(parent,h),{dailyLimitMinutes:90,updatedAt:serverTimestamp()}));
  await assertFails(advanceReward(h,p=>({...p,dailyRewardHistory:{[day-1]:{usedMs:0,videoMs:0,limitMinutes:99,eligible:true}}})));
  await assertSucceeds(advanceReward(h));
  await assertFails(claimDaily(h,day));
  await assertFails(claimDaily(h,day-1,{xp:0}));
  await assertFails(claimDaily(h,day-1,{xp:10}));
  await assertFails(claimDaily(h,day-1,{patch:{usedMs:1}}));
  await assertSucceeds(claimDaily(h,day-1));
  const p=(await getDoc(inv(kid,h))).data();assert.equal(p.bankedXp,5);assert.equal(p.owned['25'],'older_'+(day-1));
  await assertFails(claimDaily(h,day-1,{no:26}));
  await assertSucceeds(start(h));
 });
 test('time bonus is parent-controlled, frozen and cannot be forged or double claimed',async()=>{
  const h='v341-bonus',day=videoDayIndex(Date.now());
  await seed(h,{dailyBonusFromDay:day-1,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:30*MIN},dailyVideoUsage:{day:day-1,usedMs:0}});
  await seedRewardInventory(h);
  await assertFails(updateDoc(ref(kid,h),{dailyBonusFromDay:0,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(parent,h),{dailyBonusFromDay:0,updatedAt:serverTimestamp()}));
  await assertFails(advanceReward(h,p=>({...p,dailyRewardHistory:{[day-1]:{...p.dailyRewardHistory[day-1],bonusXp:5}}})));
  await assertSucceeds(advanceReward(h));
  assert.equal((await getDoc(ref(kid,h))).data().dailyRewardHistory[day-1].bonusXp,10);
  await assertSucceeds(updateDoc(ref(parent,h),{dailyBonusFromDay:0,updatedAt:serverTimestamp()}));
  await assertFails(claimDaily(h,day-1));
  await assertFails(claimDaily(h,day-1,{xp:10,patch:{bonusXp:5}}));
  await assertFails(claimDaily(h,day-1,{xp:20,patch:{bonusXp:10}}));
  await assertSucceeds(claimDaily(h,day-1,{xp:15,patch:{bonusXp:10}}));
  assert.equal((await getDoc(inv(kid,h))).data().bankedXp,15);
  await assertFails(claimDaily(h,day-1,{xp:15,patch:{bonusXp:10},no:26}));
  await assertFails(updateDoc(ref(parent,h),{dailyBonusFromDay:day,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref(parent,h),{dailyBonusFromDay:day+1,updatedAt:serverTimestamp()}));
 });
 test('over-limit day is rejected; exact limit and immutable limit snapshot qualify',async()=>{
  const day=videoDayIndex(Date.now()),h='v336-over';
  await seed(h,{dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:60*MIN+1}});
  await seedRewardInventory(h);await assertSucceeds(advanceReward(h));
  await assertFails(claimDaily(h,day-1));
  await assertSucceeds(updateDoc(ref(parent,h),{dailyLimitMinutes:90,updatedAt:serverTimestamp()}));
  await assertFails(claimDaily(h,day-1));
  const h2='v336-exact';await seed(h2,{dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:60*MIN}});
  await seedRewardInventory(h2);await assertSucceeds(advanceReward(h2));
  await assertSucceeds(updateDoc(ref(parent,h2),{dailyLimitMinutes:30,updatedAt:serverTimestamp()}));
  await assertSucceeds(claimDaily(h2,day-1));
 });
 test('rollover before a cross-midnight paused video ends preserves prior day use',async()=>{
  const day=videoDayIndex(Date.now()),boundary=day*86400000-32400000,h='v336-cross';
  await seed(h,{dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:20*MIN},dailyVideoUsage:{day:day-1,usedMs:0},videoStartedAt:Timestamp.fromMillis(boundary-30*MIN),videoDurationMinutes:30,pauseStartedAt:Timestamp.fromMillis(boundary-5*MIN),pauseCount:1});
  await assertFails(finish(h));
  await assertSucceeds(advanceReward(h));
  const p=(await getDoc(ref(kid,h))).data();assert.deepEqual(p.dailyRewardHistory[String(day-1)],{usedMs:45*MIN,videoMs:25*MIN,limitMinutes:60,eligible:true});
  await assertSucceeds(finish(h));
 });
 test('initialization cannot grant past days; old rewards survive mode changes, expired rewards cannot be claimed',async()=>{
  const day=videoDayIndex(Date.now()),h='v336-init';
  await seed(h);await seedRewardInventory(h);
  await assertFails(advanceReward(h,p=>({...p,dailyRewardFromDay:day-1})));
  await assertSucceeds(advanceReward(h));
  const p=(await getDoc(ref(kid,h))).data();assert.equal(p.dailyRewardFromDay,day+1);
  await assertFails(claimDaily(h,day-1));
  const h2='v336-mode',record={usedMs:0,videoMs:0,limitMinutes:60,eligible:true};
  await seed(h2,{dailyRewardCursor:day,dailyRewardFromDay:day-10,dailyRewardHistory:{[day-1]:record,[day-8]:record}});
  await seedRewardInventory(h2);
  await assertSucceeds(updateDoc(ref(parent,h2),{playMode:'cycle',updatedAt:serverTimestamp()}));
  await assertFails(claimDaily(h2,day-8));
  await assertSucceeds(updateDoc(ref(parent,h2),{playMode:'daily',...dailyRewardInit(Date.now(),{[day-1]:record,[day-8]:record}),updatedAt:serverTimestamp()}));
  await assertSucceeds(claimDaily(h2,day-1));
 });

 test('v342 full deduction blocks both modes, rejects old caps and allows only parent relief',async()=>{
  const day=videoDayIndex(Date.now()),h='v342-full';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:135*MIN}});
  for(const old of [15,30])await assertFails(advanceReward(h,p=>({...p,dailyRewardHistory:{[day-1]:{...p.dailyRewardHistory[day-1],nextPenaltyMinutes:old}}})));
  await assertSucceeds(advanceReward(h));
  assert.equal((await getDoc(ref(kid,h))).data().dailyRewardHistory[day-1].nextPenaltyMinutes,60);
  await assertFails(start(h));await assertFails(start(h,'older','video'));
  const restore=(db,minutes,d=day)=>updateDoc(ref(db,h),{dailyPenaltyRelief:{day:d,minutes},updatedAt:serverTimestamp()});
  await assertFails(restore(kid,10));await assertFails(restore(parent,10,day+1));
  for(const m of [0,-1,2.5,60,61])await assertFails(restore(parent,m));
  await assertSucceeds(restore(parent,10));
  await assertFails(restore(parent,5));
  await assertSucceeds(start(h));
  await assertSucceeds(finish(h));
  await env.withSecurityRulesDisabled(async c=>updateDoc(ref(c.firestore(),h),{dailyPlayUsage:{day,usedMs:10*MIN}}));
  await assertFails(start(h));
  await assertSucceeds(restore(parent,15));
  await assertSucceeds(updateDoc(ref(parent,h),{dailyPenaltyWaivedDay:day,updatedAt:serverTimestamp()}));
  await assertSucceeds(start(h,'older','video'));
 });
 test('v342 zero allowance earns no daily reward or bonus and excess expires',async()=>{
  const day=videoDayIndex(Date.now()),h='v342-no-reward';
  await seed(h,{dailyPenaltyEnabled:true,dailyBonusFromDay:day-5,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,
   dailyRewardHistory:{[day-2]:{nextPenaltyMinutes:90}},dailyPlayUsage:{day:day-1,usedMs:0}});
  await seedRewardInventory(h);
  await assertFails(advanceReward(h,p=>({...p,dailyRewardHistory:{...p.dailyRewardHistory,[day-1]:{...p.dailyRewardHistory[day-1],eligible:true,bonusXp:10}}})));
  await assertSucceeds(advanceReward(h));
  const rec=(await getDoc(ref(kid,h))).data().dailyRewardHistory[day-1];
  assert.equal(rec.limitMinutes,0);assert.equal(rec.eligible,false);assert.equal(rec.bonusXp,undefined);
  assert.equal(rec.nextPenaltyMinutes,0);
  await assertFails(claimDaily(h,day-1));await assertSucceeds(start(h));
 });
 test('daily penalty rollover, full excess, child tampering and parent waiver',async()=>{
  const day=videoDayIndex(Date.now()),h='v337-penalty';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:90*MIN}});
  await assertFails(advanceReward(h,p=>({...p,dailyRewardHistory:{[day-1]:{...p.dailyRewardHistory[day-1],nextPenaltyMinutes:0}}})));
  await assertSucceeds(advanceReward(h));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.dailyRewardHistory[day-1].nextPenaltyMinutes,30);
  assert.equal(p.dailyRewardHistory[day-1].eligible,false);
  await assertFails(updateDoc(ref(kid,h),{dailyPenaltyWaivedDay:day,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(kid,h),{dailyPenaltyEnabled:false,updatedAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async c=>updateDoc(ref(c.firestore(),h),{dailyPlayUsage:{day,usedMs:45*MIN}}));
  await assertFails(start(h));await assertFails(start(h,'older','video'));
  await assertSucceeds(start(h,'younger'));
  await assertFails(updateDoc(ref(parent,h),{dailyPenaltyWaivedDay:day+1,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref(parent,h),{dailyPenaltyWaivedDay:day,updatedAt:serverTimestamp()}));
  await assertSucceeds(start(h));
 });
 test('reduced quota is enforced on switch and resume, but finish remains allowed',async()=>{
  const day=videoDayIndex(Date.now()),now=Date.now(),h='v337-switch';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:15}},dailyPlayUsage:{day,usedMs:44*MIN},
  activeStart:now-4*MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-4*MIN),pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN)});
  await assertFails(finish(h,{target:'video'}));
  const p=(await getDoc(ref(kid,h))).data(),at=Date.now();
  await assertFails(updateDoc(ref(kid,h),{pauseStartedAt:null,pauseTotalMs:at-p.pauseStartedAt.toMillis(),dailyPlayPause:dailyPlayPauseAfterResume(p,at),updatedAt:serverTimestamp()}));
  await assertSucceeds(finish(h));await assertFails(start(h));
 });
 test('reduced daily limit is the actual reward threshold and penalty does not carry over',async()=>{
  const day=videoDayIndex(Date.now()),h='v337-reward';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{[day-2]:{nextPenaltyMinutes:15}},dailyPlayUsage:{day:day-1,usedMs:45*MIN}});
  await seedRewardInventory(h);await assertSucceeds(advanceReward(h));
  const p=(await getDoc(ref(kid,h))).data(),r=p.dailyRewardHistory[day-1];
  assert.equal(r.limitMinutes,45);assert.equal(r.eligible,true);assert.equal(r.nextPenaltyMinutes,0);
  await assertSucceeds(claimDaily(h,day-1));
  await assertSucceeds(start(h));
 });

 test('valid paused video switch under an adjusted daily quota remains permitted',async()=>{
  const day=videoDayIndex(Date.now()),now=Date.now(),h='v337-allowed-switch';
  await seed(h,{dailyPenaltyEnabled:true,dailyRewardCursor:day,dailyRewardFromDay:day-5,
   dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:15}},dailyPlayUsage:{day,usedMs:10*MIN},
   dailyVideoUsage:{day,usedMs:5*MIN},videoStartedAt:Timestamp.fromMillis(now-5*MIN),
   videoDurationMinutes:30,pauseCount:1,pauseStartedAt:Timestamp.fromMillis(now-2*MIN)});
  await assertSucceeds(finish(h,{target:'game',sid:'v'}));
  const p=(await getDoc(ref(kid,h))).data();
  assert.equal(p.dailyPlayUsage.usedMs,13*MIN);assert.equal(p.dailyVideoUsage.usedMs,8*MIN);assert.ok(p.activeStart>0);
 });

 test('v3.42.1 daily game and video start with full history, penalty relief, self limits and audit',async()=>{
  const day=videoDayIndex(Date.now()),slot=day%2===0?'even':'odd';
  const history=Object.fromEntries(Array.from({length:7},(_,i)=>[day-7+i,{
    usedMs:30*MIN,videoMs:5*MIN,limitMinutes:60,eligible:true,bonusXp:10,
    baseLimitMinutes:60,penaltyMinutes:0,nextPenaltyMinutes:i===6?35:0
  }]));
  const profile={dailyPenaltyEnabled:true,dailyBonusFromDay:day-10,dailyRewardCursor:day,dailyRewardFromDay:day-10,
   dailyRewardHistory:history,dailyPenaltyRelief:{day,minutes:5},selfLimitMode:'tighten-only',
   selfLimitSchedule:{fromDay:day,minutes:45,previousMinutes:50},selfLimitByDay:{[slot]:{day,minutes:25}},
   dailyPlayUsage:{day,usedMs:10*MIN},dailyVideoUsage:{day,usedMs:5*MIN}};
  for(const mode of ['game','video']){
   const h='v3421-start-'+mode;await seed(h,{},profile);
   await runTransaction(kid,async tx=>{
    const p=(await tx.get(ref(kid,h,'younger'))).data(),now=Date.now();
    const patch={activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,dailyPlayUsage:dailyPlayUsageAfter(p,now),dailyPlayPause:videoDailyPauseReset(),dailyVideoUsage:dailyVideoUsageAfter(p,now),updatedAt:serverTimestamp(),...(mode==='game'?{activeStart:now,deviceId:'sw1',startedAt:serverTimestamp()}:{videoStartedAt:serverTimestamp(),videoDurationMinutes:30,videoDailyPause:videoDailyPauseReset()})};
    tx.update(ref(kid,h,'younger'),patch);
    tx.set(doc(kid,'households',h,'auditLogs','start'),{action:mode==='game'?'start':'video_start',childId:'younger',actorUid:'kid-user',actorRole:'kid',before:'利用なし',after:mode+'を開始',sessionId:'',createdAt:serverTimestamp()});
   });
  }
 });

 test('v3.42.1 positive fractional-minute excess rolls over and both starts succeed',async()=>{
  const day=videoDayIndex(Date.now()),h='v3421-fractional';
  const record={baseLimitMinutes:240,penaltyMinutes:30,limitMinutes:210,eligible:true,nextPenaltyMinutes:0,usedMs:95*MIN,videoMs:8*MIN,bonusXp:10};
  for(const mode of ['game','video']){
   const household=h+'-'+mode;
   await seed(household,{dailyLimitMinutes:240,dailyPenaltyEnabled:true,dailyBonusFromDay:day-3,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,
    dailyRewardHistory:{[day-2]:record},dailyPlayUsage:{day:day-1,usedMs:259*MIN+1000},dailyVideoUsage:{day:day-1,usedMs:109*MIN}});
   // A legacy truncation must be refused, not accepted as the daily record.
   await assertFails(start(household,'older',mode));
   await assertSucceeds(start(household,'younger',mode));
   await assertFails(advanceReward(household,p=>({...p,dailyRewardHistory:{...p.dailyRewardHistory,[day-1]:{...p.dailyRewardHistory[day-1],nextPenaltyMinutes:19}}})));
   await assertSucceeds(advanceReward(household));
   const profile=(await getDoc(ref(kid,household))).data();
   assert.equal(profile.dailyRewardCursor,day);
   assert.equal(profile.dailyRewardHistory[day-1].nextPenaltyMinutes,20);
   await assertSucceeds(start(household,'older',mode));
  }
 });

 test('v3.42.1 rollover agrees with JS for grace, fractional minute, exact minute and zero allowance boundaries',async()=>{
  const day=videoDayIndex(Date.now());
  for(const [i,excess,expected] of [[0,2*MIN-1,0],[1,2*MIN,0],[2,2*MIN+1,3],[3,3*MIN,3],[4,3*MIN+1,4],[5,30*MIN+1,31],[6,239*MIN+1,240],[7,240*MIN+1,240]]){
   const h='v3421-boundary-'+i;
   await seed(h,{dailyLimitMinutes:240,dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,
    dailyRewardHistory:{},dailyPlayUsage:{day:day-1,usedMs:240*MIN+excess},dailyVideoUsage:{day:day-1,usedMs:0}});
   await assertSucceeds(advanceReward(h));
   const p=(await getDoc(ref(kid,h))).data();
   assert.equal(p.dailyRewardHistory[day-1].nextPenaltyMinutes,expected);
   if(expected===240){await assertFails(start(h));await assertFails(start(h,'older','video'));}
  }
 });

 // Cross-layer contract: submit the actual client-generated daily record to
 // the production Rules, not a second implementation of the expected record.
 test('calculation parity: daily rollover bonus, penalty, prior relief and fraction boundaries',async()=>{
  const today=videoDayIndex(Date.now()),day=today-1;
  const fullHistory=Object.fromEntries(Array.from({length:7},(_,i)=>[day-7+i,{usedMs:0,videoMs:0,limitMinutes:120,eligible:true,nextPenaltyMinutes:i===6?30:0}]));
  // Parent allowance 120, prior penalty 30, partial relief 10 -> 100 minutes.
  const base={dailyLimitMinutes:120,dailyPenaltyEnabled:true,dailyBonusFromDay:day-3,dailyRewardCursor:day,dailyRewardFromDay:day-10,
    dailyRewardHistory:fullHistory,dailyPenaltyRelief:{day,minutes:10}};
  let i=0;
  for(const [used,bonus,deduction] of [
   [0,10,0],[50*MIN-1,10,0],[50*MIN,10,0],[50*MIN+1,5,0],
   [75*MIN-1,5,0],[75*MIN,5,0],[75*MIN+1,0,0],
   [100*MIN-1,0,0],[100*MIN,0,0],[100*MIN+1,0,0],
   [102*MIN-1,0,0],[102*MIN,0,0],[102*MIN+1,0,3],
   [130*MIN+1,0,31],[219*MIN+1,0,120],[300*MIN,0,120]
  ]){
   const h='parity-roll-'+i++;
   await seed(h,{...base,dailyPlayUsage:{day,usedMs:used},dailyVideoUsage:{day,usedMs:Math.min(used,10*MIN)}});
   await assertSucceeds(advanceReward(h));
   const profile=(await getDoc(ref(kid,h))).data(),r=profile.dailyRewardHistory[day];
   assert.equal(r.limitMinutes,100);assert.equal(r.bonusXp??0,bonus);assert.equal(r.nextPenaltyMinutes,deduction);
   assert.equal(r.eligible,used<=100*MIN);assert.equal(Object.keys(profile.dailyRewardHistory).length,7);
  }
 });
 test('calculation parity: active session across JST midnight with partial relief and millisecond timestamps',async()=>{
  const today=videoDayIndex(Date.now()),day=today-1,boundary=today*86400000-32400000;
  for(const mode of ['game','video']){
   const h='parity-cross-'+mode;
   const started=boundary-43*MIN-2001,paused=boundary-10*MIN-1;
   // Timestamp nanoseconds exercise the same flooring as server-generated timestamps.
   const fractional=t=>new Timestamp(Math.floor(t/1000),(t%1000)*1000000+123000);
   const active=mode==='game'?{activeStart:started,deviceId:'sw1',startedAt:fractional(started)}:{videoStartedAt:fractional(started),videoDurationMinutes:30};
   await seed(h,{dailyLimitMinutes:120,dailyRewardCursor:day,dailyRewardFromDay:day-5,dailyBonusFromDay:day-1,
    dailyPenaltyEnabled:true,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:30}},dailyPenaltyRelief:{day,minutes:10},
    dailyPlayUsage:{day,usedMs:80*MIN},dailyVideoUsage:{day,usedMs:5*MIN},...active,
    pauseCount:2,pauseTotalMs:3*MIN,dailyPlayPause:{day,usedMs:3*MIN},
    videoDailyPause:mode==='video'?{day,usedMs:3*MIN}:videoDailyPauseReset(),pauseStartedAt:fractional(paused)});
   await assertSucceeds(advanceReward(h));
   const p=(await getDoc(ref(kid,h))).data(),r=p.dailyRewardHistory[day];
   assert.equal(r.limitMinutes,100);assert.equal(r.usedMs,110*MIN+2000);assert.equal(r.nextPenaltyMinutes,11);
   await assertSucceeds(finish(h));
  }
 });
 test('calculation parity: mixed self-limit, penalty relief, pauses and switching do not exhaust the Rules budget',async()=>{
  const now=Date.now(),day=videoDayIndex(now),slot=day%2===0?'even':'odd';
  for(const [mode,target] of [['game','video'],['video','game']]){
   const h='parity-switch-'+mode,start=now-5*MIN-123,paused=now-2*MIN-11;
   const active=mode==='game'?{activeStart:start,deviceId:'sw1',startedAt:Timestamp.fromMillis(start)}:{videoStartedAt:Timestamp.fromMillis(start),videoDurationMinutes:30};
   await seed(h,{dailyLimitMinutes:120,dailyPenaltyEnabled:true,dailyRewardCursor:day,dailyRewardFromDay:day-10,
    dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:40}},dailyPenaltyRelief:{day,minutes:5},
    selfLimitMode:'tighten-only',selfLimitSchedule:{fromDay:day,minutes:60,previousMinutes:70},selfLimitByDay:{[slot]:{day,minutes:50}},
    dailyPlayUsage:{day,usedMs:15*MIN},dailyVideoUsage:{day,usedMs:5*MIN},...active,
    pauseCount:1,pauseStartedAt:Timestamp.fromMillis(paused)});
   await assertSucceeds(finish(h,{target,sid:'switch'}));
   const p=(await getDoc(ref(kid,h))).data();
   assert.equal(p.dailyPlayUsage.usedMs,18*MIN+112);
   assert.equal(p.dailyVideoUsage.usedMs,mode==='video'?8*MIN+112:5*MIN);
   await new Promise(r=>setTimeout(r,5));
   await assertSucceeds(finish(h,{sid:'end'}));
  }
 });

 test('parent retro starts game/video atomically; elapsed counts once; child cannot use proxy',async()=>{
  const day=videoDayIndex(Date.now()),h='v343-parent-retro';
  await seed(h,{dailyPlayUsage:{day,usedMs:55*MIN},dailyVideoUsage:{day,usedMs:25*MIN}});
  const startAt=Date.now()-10*MIN;
  const options={db:parent,api,householdId:h,uid:'parent-user',childId:'older',mode:'video',start:startAt,deviceId:'sw1',recordIncident:true};
  await assertFails(saveDailyParentStart({...options,db:kid,uid:'kid-user'}));
  await assertFails(updateDoc(ref(parent,h),{activeStart:startAt,deviceId:'sw1',startedAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  await assertSucceeds(saveDailyParentStart(options));
  const p=(await getDoc(ref(parent,h))).data();
  assert.equal(p.videoStartedAt.toMillis(),startAt);assert.equal(p.dailyPlayUsage.usedMs,55*MIN);
  assert.equal((await getDoc(doc(parent,'households',h,'retroReports',p.retroReportId))).data().reviewStatus,'pending');
  assert.equal((await getDoc(doc(parent,'households',h,'auditLogs',p.dailyParentStartAuditId))).data().action,'daily_parent_start');
  await assert.rejects(saveDailyParentStart(options),/すでに利用中/);
  await assertFails(finish(h,{target:'game'}));
  await assertSucceeds(finish(h,{sid:'retro-video'}));
  const ended=(await getDoc(ref(parent,h))).data(),row=(await getDoc(session(parent,h,'retro-video'))).data();
  assert.equal(ended.dailyPlayUsage.usedMs,55*MIN+row.duration);assert.equal(ended.dailyVideoUsage.usedMs,25*MIN+row.duration);
  await assert.rejects(saveDailyParentStart({...options,mode:'game',recordIncident:false}),/前回終了/);
  await assertSucceeds(saveDailyParentStart({...options,childId:'younger',mode:'game',deviceId:'sw2',recordIncident:false}));
  const g=(await getDoc(ref(parent,h,'younger'))).data();
  assert.equal(g.activeStart,startAt);assert.equal(g.deviceId,'sw2');assert.equal(g.retroReportId,undefined);
  const gameHouse='v343-parent-retro-game';
  await seed(gameHouse,{dailyRewardCursor:day,dailyRewardFromDay:day-2,dailyRewardHistory:{}});
  await assertSucceeds(saveDailyParentStart({...options,householdId:gameHouse,mode:'game',deviceId:'sw2'}));
  await assertSucceeds(finish(gameHouse,{db:parent,actor:'parent-user',sid:'retro-game'}));
  const gameRow=(await getDoc(session(parent,gameHouse,'retro-game'))).data();
  assert.equal(gameRow.start,startAt);assert.equal(gameRow.deviceId,'sw2');

 });

 test('calendar and same-day extension transactions are parent controlled and preserve usage',async()=>{
  const day=videoDayIndex(Date.now()),h='v346-quota';
  await seed(h,{dailyRewardCursor:day,dailyRewardFromDay:day-2,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:15}},dailyPlayUsage:{day,usedMs:45*MIN}});
  const params={db:parent,api,householdId:h,uid:'parent-user',id:'older'};
  const config={enabled:true,weekday:60,saturday:120,holiday:150,vacationFrom:0,vacationTo:0,vacationMinutes:90,dates:{[day+1]:180}};
  await assertFails(saveDailyQuota({...params,db:kid,uid:'kid-user',action:'calendar',config}));
  await assertSucceeds(saveDailyQuota({...params,action:'calendar',config}));
  let p=(await getDoc(ref(parent,h))).data();assert.equal(p.dailyCalendar.priorMinutes,60);
  await assertFails(start(h));
  await assertFails(saveDailyQuota({...params,db:kid,uid:'kid-user',action:'grant',minutes:30}));
  await assertSucceeds(saveDailyQuota({...params,db:kid,uid:'kid-user',action:'request',minutes:30,reason:'あと少し'}));
  p=(await getDoc(ref(parent,h))).data();
  await assertFails(saveDailyQuota({...params,db:kid,uid:'kid-user',action:'approve',expectedRequest:p.dailyExtensionRequest.requestedAt.toMillis()}));
  await assertSucceeds(saveDailyQuota({...params,action:'approve',expectedRequest:p.dailyExtensionRequest.requestedAt.toMillis()}));
  p=(await getDoc(ref(parent,h))).data();assert.equal(p.dailyExtra.minutes,30);
  await assertSucceeds(start(h));await assertSucceeds(finish(h,{sid:'v346-play'}));
  await assertSucceeds(saveDailyQuota({...params,action:'grant',minutes:10}));assert.equal((await getDoc(ref(parent,h))).data().dailyExtra.minutes,40);
  const own=env.authenticatedContext('own-kid').firestore();
  await assertFails(saveDailyQuota({...params,id:'younger',db:own,uid:'own-kid',action:'request',minutes:10}));
 });

}
