import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc} from 'firebase/firestore';
if(!process.env.FIRESTORE_EMULATOR_HOST){
 test('pokedex link permissions require emulator',{skip:true},()=>{});
}else{
 const env=await initializeTestEnvironment({projectId:'demo-asobu-v316',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 after(()=>env.cleanup());
 test('only parents can save shared official Pokedex permission, children can read it',async()=>{
  const h='v334-pokedex',path=['households',h,'settings','main'];
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const [uid,role] of [['parent-user','parent'],['kid-user','kid']])await setDoc(doc(db,'households',h,'members',uid),{role});
   await setDoc(doc(db,...path),{videoLimitMinutes:30});
  });
  const p=doc(env.authenticatedContext('parent-user').firestore(),...path),k=doc(env.authenticatedContext('kid-user').firestore(),...path);
  await assertSucceeds(updateDoc(p,{allowKidPokedexLinks:true}));
  assert.equal((await assertSucceeds(getDoc(k))).data().allowKidPokedexLinks,true);
  await assertFails(updateDoc(k,{allowKidPokedexLinks:false}));
  await assertSucceeds(updateDoc(p,{allowKidPokedexLinks:false}));
  assert.equal((await assertSucceeds(getDoc(k))).data().allowKidPokedexLinks,false);
 });
}
