import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import * as dbApi from 'firebase/firestore';
import * as daily from '../video-cycle-policy.js';
import {createTimerOperations} from '../timer-operations.js';
import {createTimerPolicy} from '../timer-policy.js';
const {doc,collection,setDoc,updateDoc,getDocFromServer,serverTimestamp,Timestamp,runTransaction}=dbApi;
const ids=['older','younger'],MIN=60000,DAY=86400000;
const target='11111111-2222-3333-4444-555555555555';
if(!process.env.FIRESTORE_EMULATOR_HOST)test('voice timer requires Firestore emulator',{skip:true},()=>{});
else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const db=env.authenticatedContext('voice-bridge').firestore(),parent=env.authenticatedContext('voice-parent').firestore(),kid=env.authenticatedContext('voice-kid').firestore();
 const ref=(db,h,c,id)=>doc(db,'households',h,c,id);
 const config={enabled:true,children:{older:{enabled:true,device:'sw2',speaker:target},younger:{enabled:false,device:'sw1',speaker:''}}};
 async function seed(h,patch={},options={}){
  const now=Date.now(),day=daily.videoDayIndex(now);
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();
   await setDoc(ref(d,h,'members','voice-parent'),{role:'parent'});
   await setDoc(ref(d,h,'members','voice-kid'),{role:'kid'});
   await setDoc(ref(d,h,'googleHome','config'),{enabled:options.bridge!==false,bridgeUid:'voice-bridge'});
   if(options.config!==false)await setDoc(ref(d,h,'googleHome','timerInput'),{...config,enabled:options.enabled!==false});
   await setDoc(ref(d,h,'settings','main'),{videoLimitMinutes:30});
   for(const id of ids)await setDoc(ref(d,h,'profiles',id),{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,restStart:0,restUntil:0,manualRestUntil:0,cycleUsedMs:0,cycleVideoUsedMs:0,pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,lastDuration:0,lastSessionId:'',lastSwitchSessionId:'',dailyVideoUsage:{day,usedMs:0},videoDailyPause:daily.videoDailyPauseReset(),...(id==='older'?patch:{})});
  });
 }
 async function ops(h,id='older',actorDb=db,actor='voice-bridge',role='voice'){
  const refProfile=id=>ref(actorDb,h,'profiles',id),refSettings=()=>ref(actorDb,h,'settings','main'),sessionsRef=()=>collection(actorDb,'households',h,'sessions');
  const profile=(await getDocFromServer(refProfile(id))).data(),settings=(await getDocFromServer(refSettings())).data();
  const model={profiles:{[id]:profile},settings,sessions:[]};
  return createTimerOperations({...daily,...createTimerPolicy({model,ids,serverTimestamp}),model,ids,MIN,DAY,db:actorDb,dbApi,uid:actor,isParentPage:false,refProfile,refSettings,sessionsRef,
   readVideoDayBaseline:async()=>({day:daily.videoDayIndex(Date.now()),usedMs:0}),baselineAt:(b,now)=>{assert.equal(b.day,daily.videoDayIndex(now));return b.usedMs;},
   syncDailyRewardProfile:async()=>{},appendAudit:(tx,action,childId,before,after,sessionId='')=>tx.set(doc(collection(actorDb,'households',h,'auditLogs')),{action,childId,actorUid:actor,actorRole:role,createdAt:serverTimestamp(),before,after,sessionId}),
   runLocked:async fn=>fn(),warmAudio(){},toast(){},$(){return {open:false,close(){}};},brief:String,hms:String,playerLabel:()=>id});
 }
 test('opt-in: bridge may start the permitted child only, on its configured device',async()=>{
  const h='v338-voice-start';await seed(h);
  const o=await ops(h);await assertFails(o.startPlay('older','sw1'));await assertSucceeds(o.startPlay('older','sw2'));
  const p=(await getDocFromServer(ref(db,h,'profiles','older'))).data();assert.equal(p.deviceId,'sw2');
  await assertFails((await ops(h,'younger')).startPlay('younger','sw1'));
  await assertFails(updateDoc(ref(db,h,'settings','main'),{videoLimitMinutes:240}));
  await assertFails(setDoc(ref(db,h,'googleHome','timerInput'),config));
  await assertFails(updateDoc(ref(db,h,'profiles','older'),{pauseStartedAt:serverTimestamp(),pauseCount:1,pauseTotalMs:0,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(db,h,'profiles','older'),{activeStart:0,deviceId:null,startedAt:null,endedAt:null,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(ref(db,h,'rewards','forged'),{childId:'older'}));
  await assertFails(updateDoc(ref(db,h,'profiles','older'),{dailyLimitMinutes:1440,updatedAt:serverTimestamp()}));
 });
 test('missing, disabled and revoked configuration cannot start a timer; kid is unaffected',async()=>{
  for(const [suffix,options] of [['missing',{config:false}],['off',{enabled:false}],['bridge-off',{bridge:false}]]){
   const h='v338-voice-'+suffix;await seed(h,{},options);
   await assertFails((await ops(h)).startPlay('older','sw2'));
   await assertSucceeds((await ops(h,'older',kid,'voice-kid','kid')).startPlay('older','sw1'));
  }
 });
 test('cycle game and video end use the existing shared transaction and audit role',async()=>{
  const now=Date.now(),game='v338-voice-game-end',video='v338-voice-video-end',startVideo='v338-voice-video-start';
  await seed(game,{activeStart:now-MIN,deviceId:'sw2',startedAt:Timestamp.fromMillis(now-MIN)});
  await assertSucceeds((await ops(game)).endPlay('older'));
  const gp=(await getDocFromServer(ref(db,game,'profiles','older'))).data();assert.equal(gp.activeStart,0);assert.ok(gp.lastDuration>=MIN);assert.ok(gp.restUntil>gp.restStart);
  await seed(video,{videoStartedAt:Timestamp.fromMillis(now-MIN),videoDurationMinutes:30});
  await assertSucceeds((await ops(video)).stopVideo('older'));
  const vp=(await getDocFromServer(ref(db,video,'profiles','older'))).data();assert.equal(vp.videoStartedAt,null);
  await seed(startVideo);await assertSucceeds((await ops(startVideo)).startVideo('older'));
 });
 test('daily mode uses same limit, ledger and history; exhausted daily or video quota refuses start',async()=>{
  const day=daily.videoDayIndex(Date.now()),base={playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day,usedMs:0},dailyPlayPause:daily.videoDailyPauseReset(),dailyRewardCursor:day,dailyRewardFromDay:day+1,dailyRewardHistory:{}};
  const h='v338-voice-daily';await seed(h,base);
  await assertSucceeds((await ops(h)).startPlay('older','sw2'));
  const p=(await getDocFromServer(ref(db,h,'profiles','older'))).data();assert.equal(p.deviceId,'sw1');
  const h2='v338-voice-daily-end',now=Date.now();
  await seed(h2,{...base,activeStart:now-MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-MIN)});
  await assertSucceeds((await ops(h2)).endPlay('older'));
  const ended=(await getDocFromServer(ref(db,h2,'profiles','older'))).data();assert.equal(ended.activeStart,0);assert.ok(ended.dailyPlayUsage.usedMs>=MIN);assert.equal(ended.restStart,ended.restUntil);
  const full='v338-voice-full';await seed(full,{...base,dailyPlayUsage:{day,usedMs:60*MIN}});
  await assert.rejects((await ops(full)).startPlay('older','sw2'),/使い切り/);
  const vfull='v338-voice-vfull';await seed(vfull,{...base,dailyVideoUsage:{day,usedMs:30*MIN}});
  await assert.rejects((await ops(vfull)).startVideo('older'),/使い切り/);
 });
 test('self quota cannot be bypassed by a voice actor writing directly; final stop remains permitted',async()=>{
  const day=daily.videoDayIndex(Date.now()),slot=day%2===0?'even':'odd';
  const base={playMode:'daily',dailyLimitMinutes:120,dailyPlayUsage:{day,usedMs:45*MIN},dailyPlayPause:daily.videoDailyPauseReset(),dailyRewardCursor:day,dailyRewardFromDay:day+1,dailyRewardHistory:{},selfLimitMode:'tighten-only',selfLimitByDay:{[slot]:{day,minutes:45}}};
  const h='v340-voice-self-full';await seed(h,base);
  await assert.rejects((await ops(h)).startPlay('older','sw2'),/使い切り/);
  await assert.rejects((await ops(h)).startVideo('older'),/使い切り/);
  const p=ref(db,h,'profiles','older');
  // Use a fully valid old-client start shape, not an incomplete write that
  // would be rejected even without the new quota rule.
  const directStart=()=>({activeStart:Date.now(),deviceId:'sw1',startedAt:serverTimestamp(),endedAt:null,
   videoStartedAt:null,videoDurationMinutes:0,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,
   dailyPlayUsage:{day,usedMs:45*MIN},dailyPlayPause:daily.videoDailyPauseReset(),
   dailyVideoUsage:{day,usedMs:0},videoDailyPause:daily.videoDailyPauseReset(),updatedAt:serverTimestamp()});
  const start=directStart();
  await assertFails(updateDoc(p,start));
  await assertFails(updateDoc(p,{...start,selfLimitByDay:{}}));
  await assertFails(updateDoc(p,{selfLimitMode:'bounded',updatedAt:serverTimestamp()}));
  const control='v340-voice-self-direct-control';
  await seed(control,{...base,selfLimitByDay:{}});
  console.log('[voice-self-limit] valid direct start with empty day map');
  await assertSucceeds(updateDoc(ref(db,control,'profiles','older'),directStart()));
  const allowed='v340-voice-self-allowed';
  await seed(allowed,{...base,dailyPlayUsage:{day,usedMs:10*MIN}});
  console.log('[voice-self-limit] valid start with remaining quota');
  await assertSucceeds((await ops(allowed)).startPlay('older','sw2'));
  const ending='v340-voice-self-end',now=Date.now();
  await seed(ending,{...base,activeStart:now-MIN,deviceId:'sw1',startedAt:Timestamp.fromMillis(now-MIN)});
  console.log('[voice-self-limit] valid final stop after exceeding quota');
  await assertSucceeds((await ops(ending)).endPlay('older'));
  const ended=(await getDocFromServer(ref(db,ending,'profiles','older'))).data();
  assert.equal(ended.activeStart,0);assert.ok(ended.dailyPlayUsage.usedMs>=46*MIN);
  assert.equal(ended.selfLimitByDay[slot].minutes,45);
 });
 test('voice with standing and dated limits honors penalty, allows remaining quota and finishes',async()=>{
  const day=daily.videoDayIndex(Date.now()),slot=day%2===0?'even':'odd';
  const base={playMode:'daily',dailyLimitMinutes:60,dailyPlayUsage:{day,usedMs:10*MIN},
   dailyPlayPause:daily.videoDailyPauseReset(),dailyRewardCursor:day,dailyRewardFromDay:day,
   dailyRewardHistory:{[String(day-1)]:{nextPenaltyMinutes:10}},selfLimitMode:'tighten-only',
   selfLimitSchedule:{fromDay:day,minutes:40,previousMinutes:null},selfLimitByDay:{[slot]:{day,minutes:30}}};
  const partial='v342-voice-partial';
  await seed(partial,{...base,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:55}},dailyPenaltyRelief:{day,minutes:10}});
  await assertSucceeds((await ops(partial)).startVideo('older'));
  const h='v340-voice-both-plans';await seed(h,base);
  console.log('[voice-self-limit] both plans plus penalty, start video');
  await assertSucceeds((await ops(h)).startVideo('older'));
  const p=(await getDocFromServer(ref(db,h,'profiles','older'))).data();
  assert.ok(p.videoStartedAt);assert.equal(p.selfLimitByDay[slot].minutes,30);
  const full='v340-voice-both-full';await seed(full,{...base,dailyPlayUsage:{day,usedMs:30*MIN}});
  await assert.rejects((await ops(full)).startPlay('older','sw2'),/使い切り/);
  await assertFails(updateDoc(ref(db,full,'profiles','older'),{activeStart:Date.now(),deviceId:'sw1',startedAt:serverTimestamp(),endedAt:null,
   videoStartedAt:null,videoDurationMinutes:0,pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,
   dailyPlayUsage:{day,usedMs:30*MIN},dailyPlayPause:daily.videoDailyPauseReset(),
   dailyVideoUsage:{day,usedMs:0},videoDailyPause:daily.videoDailyPauseReset(),updatedAt:serverTimestamp()}));
  const ending='v340-voice-both-end',now=Date.now();
  await seed(ending,{...base,dailyPlayUsage:{day,usedMs:30*MIN},videoStartedAt:Timestamp.fromMillis(now-MIN),videoDurationMinutes:30});
  console.log('[voice-self-limit] both plans plus penalty, final video stop');
  await assertSucceeds((await ops(ending)).stopVideo('older'));
  const ended=(await getDocFromServer(ref(db,ending,'profiles','older'))).data();
  assert.equal(ended.videoStartedAt,null);assert.ok(ended.dailyPlayUsage.usedMs>=31*MIN);
  assert.equal(ended.selfLimitSchedule.minutes,40);assert.equal(ended.selfLimitByDay[slot].minutes,30);
 });
 test('bridge history query requires enabled child, JST day and bounded limit',async()=>{
  const h='v338-voice-history',now=Date.now(),start=daily.videoDayStart(now);
  await seed(h);
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();await setDoc(ref(d,h,'sessions','current'),{childId:'older',end:now});
   await setDoc(ref(d,h,'sessions','other'),{childId:'younger',end:now});
   await setDoc(ref(d,h,'sessions','old'),{childId:'older',end:start-1});
  });
  const {query,where,orderBy,limit,getDocsFromServer}=dbApi,rows=collection(db,'households',h,'sessions');
  const q=(id,from)=>query(rows,where('childId','==',id),where('end','>=',from),orderBy('end','desc'),limit(501));
  const result=await assertSucceeds(getDocsFromServer(q('older',start)));assert.equal(result.size,1);
  await assertFails(getDocsFromServer(q('younger',start)));
  await assertFails(getDocsFromServer(q('older',start-86400000)));
  await assertFails(getDocsFromServer(query(rows,limit(501))));
 });
 test('parent can save and revoke child-scoped settings; bridge cannot',async()=>{
  const h='v338-voice-config';await seed(h,{}, {config:false});
  await assertSucceeds(setDoc(ref(parent,h,'googleHome','timerInput'),config));
  await assertSucceeds(setDoc(ref(parent,h,'googleHome','timerInput'),{...config,enabled:false}));
  await assertFails((await ops(h)).startPlay('older','sw2'));
 });
 test('v3.42.1 voice rollover uses the same fractional-minute deduction as Web',async()=>{
  const day=daily.videoDayIndex(Date.now()),base={playMode:'daily',dailyLimitMinutes:120,
   dailyPenaltyEnabled:true,dailyRewardCursor:day-1,dailyRewardFromDay:day-5,dailyRewardHistory:{},
   dailyPlayUsage:{day:day-1,usedMs:150*MIN+1},dailyVideoUsage:{day:day-1,usedMs:10*MIN},dailyPlayPause:daily.videoDailyPauseReset()};
  for(const mode of ['game','video']){
   const h='v3421-voice-fractional-'+mode;await seed(h,base);
   const profile=ref(db,h,'profiles','older');
   await assertSucceeds(runTransaction(db,async tx=>{
    const p=(await tx.get(profile)).data(),patch=daily.dailyRewardAdvance(p,Date.now());
    tx.update(profile,{...patch,updatedAt:serverTimestamp()});
   }));
   const p=(await getDocFromServer(profile)).data();
   assert.equal(p.dailyRewardHistory[day-1].nextPenaltyMinutes,31);
   const o=await ops(h);
   await assertSucceeds(mode==='game'?o.startPlay('older','sw2'):o.startVideo('older'));
  }
 });

 test('calendar quota and approved extension cooperate with voice and self limits',async()=>{
  const day=daily.videoDayIndex(Date.now()),slot=day%2===0?'even':'odd',h='v346-voice-calendar';
  await seed(h,{playMode:'daily',dailyLimitMinutes:60,dailyRewardCursor:day,dailyRewardFromDay:day-2,dailyRewardHistory:{[day-1]:{nextPenaltyMinutes:10}},
   dailyCalendar:{enabled:true,fromDay:day-1,priorDay:day-2,priorMinutes:60,weekday:90,saturday:90,holiday:90,vacationFrom:0,vacationTo:0,vacationMinutes:90,dates:{[day]:90}},
   dailyExtra:{day,minutes:20},dailyPlayUsage:{day,usedMs:45*MIN},dailyPlayPause:daily.videoDailyPauseReset(),selfLimitMode:'bounded',selfLimitSchedule:{fromDay:day,minutes:90,previousMinutes:null},selfLimitByDay:{[slot]:{day,minutes:80}}});
  await assertSucceeds((await ops(h)).startVideo('older'));
  await assertSucceeds((await ops(h)).stopVideo('older'));
 });

}
