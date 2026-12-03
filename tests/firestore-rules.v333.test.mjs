import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,runTransaction,serverTimestamp,setDoc,Timestamp} from 'firebase/firestore';
if(!process.env.FIRESTORE_EMULATOR_HOST){
 test('release count integration requires emulator',{skip:true},()=>{});
}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 const parent=env.authenticatedContext('parent-user').firestore(),kid=env.authenticatedContext('kid-user').firestore();
 const ids=Array.from({length:6},(_,i)=>'reward-'+(i+1));
 const ref=(db,h,collection,id)=>doc(db,'households',h,collection,id);
 async function seed(h){
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const [uid,role] of [['parent-user','parent'],['kid-user','kid']])await setDoc(ref(db,h,'members',uid),{role});
   const owned=Object.fromEntries(ids.map((id,i)=>[String(i+1),id]));
   const seen=Object.fromEntries(ids.map((id,i)=>[String(i+1),true]));
   await setDoc(ref(db,h,'profiles','older'),{activeStart:0,pokemonLastReleaseEventId:'',favoriteTeam:[1,2,3,4,5]});
   await setDoc(ref(db,h,'pokemonInventory','older'),{owned,reserved:{},seen,version:1,buddyId:ids[0],updatedAt:Timestamp.now()});
   for(let i=0;i<ids.length;i++)await setDoc(ref(db,h,'rewards',ids[i]),{childId:'older',pokemonNo:i+1,revoked:false});
  });
 }
 async function release(h,count,{duplicate=false,omitLast=false,reason='rules_violation',asKid=false}={}){
  const db=asKid?kid:parent,uid=asKid?'kid-user':'parent-user';
  const selected=ids.slice(0,count);
  const rewardIds=duplicate?[...selected.slice(0,-1),selected[0]]:selected;
  const eventId='event',invRef=ref(db,h,'pokemonInventory','older'),profileRef=ref(db,h,'profiles','older');
  const eventRef=ref(db,h,'pokemonReleases',eventId),rewardRefs=selected.map(id=>ref(db,h,'rewards',id));
  return runTransaction(db,async tx=>{
   const [inv,profile,...rewards]=await Promise.all([tx.get(invRef),tx.get(profileRef),...rewardRefs.map(r=>tx.get(r))]);
   assert.ok(inv.exists()&&profile.exists()&&rewards.every(r=>r.exists()));
   const owned={...inv.data().owned};
   for(const id of selected)delete owned[String(ids.indexOf(id)+1)];
   tx.update(invRef,{owned,version:2,buddyId:selected.includes(ids[0])?'':ids[0],updatedAt:serverTimestamp()});
   for(const r of omitLast?rewardRefs.slice(0,-1):rewardRefs)tx.update(r,{revoked:true,revokedReason:'released',revokedAt:serverTimestamp(),revokedBy:uid,releaseEventId:eventId});
   tx.set(eventRef,{childId:'older',createdBy:uid,createdAt:serverTimestamp(),reason,rewardIds,
    pokemon:rewardIds.map(id=>({rewardId:id,no:ids.indexOf(id)+1,name:'sample'})),count});
   tx.update(profileRef,{pokemonLastReleaseEventId:eventId,updatedAt:serverTimestamp(),favoriteTeam:[1,2,3,4,5].map(n=>selected.includes(ids[n-1])?0:n),teamUpdatedAt:serverTimestamp()});
   tx.set(ref(db,h,'auditLogs','audit'),{action:'pokemon_release',childId:'older',actorUid:uid,actorRole:asKid?'kid':'parent',createdAt:serverTimestamp(),before:'release '+count,after:'released',sessionId:eventId});
  });
 }
 test('manual release atomically supports each count from one through five',async()=>{
  for(let n=1;n<=5;n++){
   const h='v333-valid-'+n;await seed(h);await assertSucceeds(release(h,n));
   const inv=(await getDoc(ref(parent,h,'pokemonInventory','older'))).data();
   assert.equal(Object.keys(inv.owned).length,6-n);
   assert.equal(inv.buddyId,'');assert.equal(inv.version,2);
   const p=(await getDoc(ref(parent,h,'profiles','older'))).data();
   assert.deepEqual(p.favoriteTeam,[1,2,3,4,5].map(x=>x<=n?0:x));
   const event=(await getDoc(ref(parent,h,'pokemonReleases','event'))).data();
   assert.equal(event.count,n);
   for(let i=0;i<ids.length;i++)assert.equal((await getDoc(ref(parent,h,'rewards',ids[i]))).data().revoked,i<n);
  }
 });
 test('invalid counts, repeated reward IDs, missing fifth reward update and child writes are denied',async()=>{
  for(const [name,n,options] of [['zero',0,{}],['six',6,{}],['duplicate',5,{duplicate:true}],['missing',5,{omitLast:true}],['kid',5,{asKid:true}],['retro',2,{reason:'retro_three_notices'}]]){
   const h='v333-denied-'+name;await seed(h);await assertFails(release(h,n,options));
   const inv=(await getDoc(ref(parent,h,'pokemonInventory','older'))).data();
   assert.equal(inv.version,1);assert.equal(Object.keys(inv.owned).length,6);
  }
 });
}
