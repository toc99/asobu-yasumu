import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,collection,setDoc,getDoc,updateDoc,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
import {videoDayIndex} from '../video-cycle-policy.js';
if(!process.env.FIRESTORE_EMULATOR_HOST){test('full reward claim integration requires emulator',{skip:true},()=>{});}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const kid=env.authenticatedContext('kid-user').firestore();
 const outsider=env.authenticatedContext('outsider').firestore();
 const ref=(db,h,c,id)=>doc(db,'households',h,c,id);
 async function seed(h,{daily=false,withBuddy=true,patch={},sessionPatch={}}={}){
  const now=Date.now(),end=now-20*60000,start=end-5*60000,day=videoDayIndex(end),today=videoDayIndex(now);
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   await setDoc(ref(db,h,'members','kid-user'),{role:'kid'});
   await setDoc(ref(db,h,'members','parent-user'),{role:'parent'});
   await setDoc(ref(db,h,'settings','main'),{videoLimitMinutes:30});
   await setDoc(ref(db,h,'profiles','older'),{name:'test',birthDate:'2016-01-01',gender:'female',activeStart:0,deviceId:null,startedAt:null,endedAt:Timestamp.fromMillis(end),videoStartedAt:null,videoDurationMinutes:0,restStart:end,restUntil:end+5*60000,manualRestUntil:0,manualRestMinutes:0,manualRestSetAt:null,manualRestSetBy:'',manualRestSetRole:'',lastDuration:5*60000,lastSessionId:'finished',lastSwitchSessionId:'',pauseStartedAt:null,pauseCount:0,pauseTotalMs:0,cycleUsedMs:0,cycleVideoUsedMs:0,nightResumeAt:null,nightResumeWindowEnd:0,rewardLastSessionId:'previous',rewardLastDayIndex:today-3,rewardBlockedSessionId:'',rewardSuspendedUntil:0,playMode:daily?'daily':'cycle',dailyLimitMinutes:120,dailyRewardCursor:today,dailyRewardFromDay:today-5,dailyRewardHistory:daily?{[today-1]:{usedMs:0,videoMs:0,limitMinutes:120,eligible:true}}:{},dailyPenaltyEnabled:true,updatedAt:Timestamp.fromMillis(end),...patch});
   await setDoc(ref(db,h,'sessions','finished'),{childId:'older',start,end,duration:end-start,deviceId:'sw1',activityType:'game',createdBy:'kid-user',createdAt:Timestamp.fromMillis(end),edited:false,transition:false,exceptionPlay:false,pauseMs:0,pauseCount:0,...sessionPatch});
   await setDoc(ref(db,h,'pokemonInventory','older'),{owned:{'25':'previous_reward','7':'another_reward'},reserved:{'4':'pending_activity'},seen:{'25':true,'7':true,'4':true},version:10,updatedAt:Timestamp.fromMillis(end),buddyId:withBuddy?'previous_reward':'',experience:withBuddy?{previous_reward:40,another_reward:10}:{},bankedXp:withBuddy?0:10,evolutionLog:{}});
  });
  return daily?today-1:day;
 }
 async function claim(h,day,{daily=false,db=kid,actor='kid-user',no=26,xp=5,profilePatch={},rewardPatch={},attemptDuplicate=false}={}){
  const profile=ref(db,h,'profiles','older'),inventory=ref(db,h,'pokemonInventory','older'),reward=ref(db,h,'rewards','older_'+day),audit=doc(collection(db,'households',h,'auditLogs'));
  return runTransaction(db,async tx=>{
   const [p,i,r,s]=await Promise.all([tx.get(profile),tx.get(inventory),tx.get(reward),...(daily?[]:[tx.get(ref(db,h,'sessions','finished'))])]);
   if(!p.exists()||!i.exists()||(r.exists()&&!attemptDuplicate)||(!daily&&!s.exists()))throw Error('claim state invalid');
   const inv=i.data(),rid=reward.id;
   tx.update(inventory,{owned:{...inv.owned,[no]:rid},reserved:inv.reserved,seen:{...inv.seen,[no]:true},version:inv.version+1,updatedAt:serverTimestamp(),...(inv.buddyId?{experience:{...inv.experience,[inv.buddyId]:Math.min(1980,inv.experience[inv.buddyId]+inv.bankedXp+xp)},bankedXp:0}:{bankedXp:Math.min(1980,inv.bankedXp+xp)})});
   tx.update(profile,{...(daily?{dailyRewardLastClaimDay:day}:{rewardLastSessionId:'finished',rewardLastDayIndex:day}),updatedAt:serverTimestamp(),...profilePatch});
   tx.set(reward,{childId:'older',dayIndex:day,claimedBy:actor,claimedAt:serverTimestamp(),kind:daily?'daily_limit_completed':'rest_completed',catalogVersion:3,pokemonNo:no,...(daily?{limitMinutes:120,usedMs:0,videoMs:0}:{sessionId:'finished'}),...rewardPatch});
   tx.set(audit,{action:'pokemon_claim',childId:'older',actorUid:actor,actorRole:'kid',createdAt:serverTimestamp(),before:'未獲得',after:'ゲット',sessionId:daily?rid:'finished'});
  });
 }
 test('real four-document conventional game reward with existing buddy and populated profile',async()=>{
  const h='v3371-cycle',day=await seed(h);
  await assertSucceeds(claim(h,day));
  const inv=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
  assert.equal(inv.experience.previous_reward,45);assert.equal(inv.owned['26'],'older_'+day);assert.equal(inv.reserved['4'],'pending_activity');
  await assert.rejects(claim(h,day,{no:27}),/claim state invalid/);
  await assertFails(claim(h,day,{no:27,attemptDuplicate:true}));
  const final=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
  assert.equal(final.version,11);assert.equal(final.experience.previous_reward,45);assert.equal(final.owned['27'],undefined);
 });
 test('real daily reward with existing buddy and audit',async()=>{
  const h='v3371-daily',day=await seed(h,{daily:true});
  await assertSucceeds(claim(h,day,{daily:true}));
  const inv=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
  assert.equal(inv.experience.previous_reward,45);
 });
 test('daily time bonus credits the current buddy and rejects inflated XP',async()=>{
  const h='v341-buddy',today=videoDayIndex(Date.now());
  const day=await seed(h,{daily:true,patch:{dailyRewardHistory:{[today-1]:{usedMs:0,videoMs:0,limitMinutes:120,eligible:true,bonusXp:10}}}});
  await assertFails(claim(h,day,{daily:true,xp:20,rewardPatch:{bonusXp:10}}));
  await assertSucceeds(claim(h,day,{daily:true,xp:15,rewardPatch:{bonusXp:10}}));
  const inv=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
  assert.equal(inv.experience.previous_reward,55);
  assert.equal(inv.experience.another_reward,10);
 });
 test('legacy claim with banked XP and no buddy',async()=>{
  const h='v3371-bank',day=await seed(h,{withBuddy:false});
  await assertSucceeds(claim(h,day));
  assert.equal((await getDoc(ref(kid,h,'pokemonInventory','older'))).data().bankedXp,15);
 });
 test('reward cannot bypass rest, activity type, membership, or alter other profile fields',async()=>{
  for(const [key,options,claimOptions] of [
   ['rest',{patch:{restUntil:Date.now()+60000}},{}],
   ['video',{sessionPatch:{activityType:'video'}},{}],
   ['daily-session',{sessionPatch:{dailyMode:true}},{}],
   ['outsider',{}, {db:outsider,actor:'outsider'}],
   ['tamper',{}, {profilePatch:{dailyLimitMinutes:1440}}],
   ['xp',{}, {xp:50}],
  ]){
   const h='v3371-deny-'+key,day=await seed(h,options);
   await assertFails(claim(h,day,claimOptions));
   const inv=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
   assert.equal(inv.version,10);assert.equal(inv.owned['26'],undefined);
  }
 });
 test('XP cap: daily bonus and existing experience or banked XP saturate at 1980',async()=>{
  const today=videoDayIndex(Date.now());
  for(const withBuddy of [true,false]){
   const h='v3421-xp-cap-'+withBuddy,day=await seed(h,{daily:true,withBuddy,patch:{
    dailyRewardHistory:{[today-1]:{usedMs:0,videoMs:0,limitMinutes:120,eligible:true,bonusXp:10}}}});
   await env.withSecurityRulesDisabled(async c=>{
    await updateDoc(ref(c.firestore(),h,'pokemonInventory','older'),withBuddy?{
     experience:{previous_reward:1970,another_reward:10},bankedXp:4
    }:{bankedXp:1970});
   });
   await assertSucceeds(claim(h,day,{daily:true,xp:15,rewardPatch:{bonusXp:10}}));
   const inv=(await getDoc(ref(kid,h,'pokemonInventory','older'))).data();
   if(withBuddy){
    assert.equal(inv.experience.previous_reward,1980);
    assert.equal(inv.experience.another_reward,10);
    assert.equal(inv.bankedXp,0);
   }else assert.equal(inv.bankedXp,1980);
  }
 });

}
