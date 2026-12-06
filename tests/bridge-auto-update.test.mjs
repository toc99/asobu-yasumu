import {test} from 'node:test';import assert from 'node:assert/strict';
import {classifyChanges,overnight,verifiedRelease,apply,recover} from '../google-home/auto-update.mjs';
const old='a'.repeat(40),target='b'.repeat(40);
test('only explicitly compatible bridge source can trigger an automatic update',()=>{
 assert.equal(classifyChanges([{status:'M',path:'app.js'}]),'no_change');
 assert.equal(classifyChanges([{status:'M',path:'google-home/bridge.mjs'}]),'runtime');
 for(const path of ['package-lock.json','firebase-config.js','firestore.rules','google-home/run.sh','google-home/collect-monitor.py','google-home/requirements.txt','unknown.js'])assert.equal(classifyChanges([{status:'M',path:'google-home/bridge.mjs'},{status:'M',path}]),'manual');
 assert.equal(classifyChanges([{status:'D',path:'google-home/bridge.mjs'}]),'manual');
 assert.ok(overnight(Date.parse('2026-12-06T03:15:00+09:00')));assert.ok(!overnight(Date.parse('2026-12-06T08:15:00+09:00')));
});
test('require exact successful Rules and Pages deployment',()=>{
 const run={head_sha:target,head_branch:'main',event:'push',status:'completed',conclusion:'success',id:1};
 const jobs={1:[{name:'Publish rules to Firebase (OIDC, no JSON key)',conclusion:'success'},{name:'Publish tested web assets after Rules',conclusion:'success'}]};
 assert.equal(verifiedRelease({commit:target},target,[run],jobs),true);
 assert.equal(verifiedRelease({commit:old},target,[run],jobs),false);
 jobs[1][1].conclusion='skipped';assert.equal(verifiedRelease({commit:target},target,[run],jobs),false);
});
test('durable transaction before stop, rollback on failed health, and blocked rollback',async()=>{
 const events=[],io={save:s=>events.push(s.transaction?'transaction':'result'),stop:async()=>events.push('stop'),advance:async()=>events.push('advance'),start:async()=>events.push('start'),verify:async()=>events.push('verify'),restore:async()=>events.push('restore')};
 assert.equal((await apply(io,{transaction:null,last:null},old,target)).last.state,'success');
 assert.deepEqual(events,['transaction','stop','advance','start','verify','result']);events.length=0;
 let n=0;io.verify=async()=>{if(++n===1)throw Error('health');};
 assert.equal((await apply(io,{transaction:null,last:null},old,target)).last.state,'failure');assert.ok(events.includes('restore'));
 io.restore=async()=>{throw Error('dirty');};const blocked=await recover(io,{transaction:{old,target},last:null});assert.equal(blocked.last.state,'blocked');assert.ok(blocked.transaction);
});
