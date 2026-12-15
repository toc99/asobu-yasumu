import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createVoiceTimerReceiver,voiceTimerCommands,parseVoiceTimerCommand,voiceTimerConfig} from '../google-home/voice-timer-input.mjs';

test('twenty fixed commands and fail-closed settings',()=>{
 assert.equal(voiceTimerCommands.length,20);
 assert.deepEqual(parseVoiceTimerCommand('older-game-remaining'),{child:'older',mode:'game',action:'remaining'});
 assert.deepEqual(parseVoiceTimerCommand('younger-active-elapsed'),{child:'younger',mode:'active',action:'elapsed'});
 assert.equal(parseVoiceTimerCommand('older-active-start'),null);
 assert.deepEqual(parseVoiceTimerCommand('older-game-start'),{child:'older',mode:'game',action:'start'});
 assert.equal(parseVoiceTimerCommand('older-game-toggle'),null);
 assert.equal(parseVoiceTimerCommand('parent-game-start'),null);
 assert.equal(voiceTimerConfig(null).enabled,false);
 assert.equal(voiceTimerConfig({enabled:true,children:{older:{enabled:true,device:'bad'}}}).children.older.device,null);
 assert.equal(voiceTimerConfig({enabled:true}).children.younger.enabled,false);
});
test('loopback POST checks credentials and rejects malformed or repeated commands',async t=>{
 const token='a'.repeat(64),auth='Basic '+Buffer.from('family-os:'+token).toString('base64');
 const calls=[];let now=1000;
 const server=createVoiceTimerReceiver({token,clock:()=>now,handle:async command=>{calls.push(command);return {status:200,body:{result:'ok'}};}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/voice-timer/';
 const post=(key,headers={},body='{}')=>fetch(base+key,{method:'POST',headers:{authorization:auth,'content-type':'application/json',...headers},body});
 assert.equal((await post('older-game-start',{authorization:'Basic invalid'})).status,401);
 assert.equal((await post('older-game-start',{origin:'https://example.invalid'})).status,403);
 assert.equal((await post('older-game-toggle')).status,404);
 assert.equal((await post('older-game-start',{},'[]')).status,400);
 assert.equal((await post('older-game-start')).status,200);
 assert.equal((await post('older-game-end')).status,429);
 assert.equal((await post('younger-video-start')).status,200);
 now+=4000;
 assert.equal((await post('older-game-end')).status,200);
 assert.equal(calls.length,3);
});

test('all twelve query endpoints and strict request validation',async t=>{
 const token='b'.repeat(64),auth='Basic '+Buffer.from('family-os:'+token).toString('base64');
 const calls=[];let now=1000;
 const server=createVoiceTimerReceiver({token,clock:()=>now,handle:async c=>{calls.push(c);return {status:200,body:{result:'ok'}};}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/voice-timer/';
 const post=(key,body='{}')=>fetch(base+key,{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body});
 assert.equal((await fetch(base+'older-game-remaining',{headers:{authorization:auth}})).status,405);
 assert.equal((await post('older-active-start')).status,404);
 assert.equal((await post('older-game-remaining','[]')).status,400);
 for(const child of ['older','younger'])for(const mode of ['game','video','active'])for(const action of ['remaining','elapsed']){
  assert.equal((await post(child+'-'+mode+'-'+action)).status,200);
  assert.deepEqual(calls.at(-1),{child,mode,action});
  assert.equal((await post(child+'-'+mode+'-'+action)).status,429);
  now+=4000;
 }
 assert.equal(calls.length,12);
});
