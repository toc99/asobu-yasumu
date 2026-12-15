// Optional loopback-only timer receiver. The existing bridge stays the single Cast owner.
import {readFileSync,lstatSync} from 'node:fs';
import {createConnection} from 'node:net';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {initializeApp} from 'firebase/app';
import {getAuth,signInWithEmailAndPassword} from 'firebase/auth';
import * as dbApi from 'firebase/firestore';
import {firebaseConfig,householdId} from '../firebase-config.js';
import {createTimerOperations} from '../timer-operations.js';
import {createTimerPolicy} from '../timer-policy.js';
import * as daily from '../video-cycle-policy.js';
import {createVoiceTimerReceiver,voiceTimerConfig} from './voice-timer-input.mjs';
import {timerQueryAnswer,queryNeedsVideoBaseline} from './voice-timer-query.mjs';

const live=process.argv.includes('--live'),here=path.dirname(fileURLToPath(import.meta.url));
const tokenPath=process.env.GH_VOICE_TIMER_TOKEN_FILE;
if(!tokenPath)throw Error('GH_VOICE_TIMER_TOKEN_FILE is required');
const tokenStat=lstatSync(tokenPath);
if(!tokenStat.isFile()||tokenStat.size>256||(tokenStat.mode&0o077)!==0||tokenStat.uid!==process.getuid())throw Error('unsafe token file');
const token=readFileSync(tokenPath,'utf8').trim();
const port=Number(process.env.GH_VOICE_TIMER_PORT||18790);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('invalid voice timer port');
const socketPath=process.env.GH_VOICE_TIMER_SOCKET||path.join(here,'.local','family-os.sock');
const ids=['older','younger'],MIN=60000,DAY=86400000;
const brief=ms=>{const m=Math.floor(Math.max(0,ms)/MIN);return m>=60?Math.floor(m/60)+'時間'+(m%60?m%60+'分':''):m>0?m+'分':Math.floor(Math.max(0,ms)/1000)+'秒';};
const hms=ms=>{const s=Math.max(0,Math.floor(ms/1000));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');};
const safeName=(p,id)=>typeof p?.name==='string'&&p.name.trim()?p.name.trim().slice(0,30):id==='older'?'子ども1':'子ども2';

let db,auth,uid;
if(live){
 const email=process.env.GH_EMAIL,password=process.env.GH_PASSWORD;
 if(!email||!password)throw Error('existing bridge credentials are required');
 const app=initializeApp(firebaseConfig,'voice-timer');
 auth=getAuth(app);db=dbApi.getFirestore(app);
 const login=await signInWithEmailAndPassword(auth,email,password);uid=login.user.uid;
}
const ref=(collection,id)=>dbApi.doc(db,'households',householdId,collection,id);
const col=collection=>dbApi.collection(db,'households',householdId,collection);
const fresh=async r=>{const s=await dbApi.getDocFromServer(r);if(!s.exists()||s.metadata.hasPendingWrites||s.metadata.fromCache)throw Error('fresh state unavailable');return s.data();};

async function speak(target,volume,text){
 // No retries: a response may have been played even when its delivery acknowledgement was lost.
 try{
  const s=lstatSync(socketPath),d=lstatSync(path.dirname(socketPath));
  if(!s.isSocket()||!d.isDirectory()||s.uid!==process.getuid()||d.uid!==process.getuid()||(s.mode&0o077)!==0||(d.mode&0o077)!==0)return 'skipped';
  return await new Promise(resolve=>{
   let result='',done=false;
   const sock=createConnection(socketPath);
   const finish=value=>{if(done)return;done=true;clearTimeout(timer);sock.destroy();resolve(value);};
   const timer=setTimeout(()=>finish('unconfirmed'),90000);
   sock.setEncoding('utf8');sock.on('error',()=>finish('unconfirmed'));
   sock.on('connect',()=>sock.write(JSON.stringify({op:'speak',speakerId:target,volume,text:text.slice(0,160),expiresAt:Date.now()+30000})+'\n'));
   sock.on('data',chunk=>{result+=chunk;if(Buffer.byteLength(result)>4096)return finish('unconfirmed');if(result.includes('\n')){try{const r=JSON.parse(result.trim());finish(r.result==='sent'?'sent':r.result==='skipped'?'skipped':'unconfirmed');}catch{finish('unconfirmed');}}});
   sock.on('end',()=>finish('unconfirmed'));
  });
 }catch{return 'skipped';}
}
async function runQuery(command,cfg,selected){
 let answer;
 try{
  const id=command.child;
  const [profile,settings]=await Promise.all([fresh(ref('profiles',id)),fresh(ref('settings','main'))]);
  let now=Date.now(),baseline=null;
  if(queryNeedsVideoBaseline(command,profile,now)){
   const day=daily.videoDayIndex(now);
   const q=dbApi.query(col('sessions'),dbApi.where('childId','==',id),dbApi.where('end','>=',daily.videoDayStart(now)),dbApi.orderBy('end','desc'),dbApi.limit(501));
   const snap=await dbApi.getDocsFromServer(q);
   if(snap.size>500||snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('history unavailable');
   // Refuse inconsistent reads if an iPad changed the profile during the history lookup.
   const checked=await fresh(ref('profiles',id));
   now=Date.now();
   if(day!==daily.videoDayIndex(now)||JSON.stringify(profile)!==JSON.stringify(checked))throw Error('state changed');
   baseline=daily.historicalVideoUsage(snap.docs.map(d=>d.data()),id,now);
  }
  answer=timerQueryAnswer(command,profile,settings,cfg,now,baseline);
 }catch{answer={result:'unavailable',text:'現在の利用時間を確認できません。少ししてからもう一度聞いてください。'};}
 // Recheck opt-in before disclosing state through the shared audio bridge.
 const latest=await fresh(ref('googleHome','config'));
 const enabled=voiceTimerConfig(await fresh(ref('googleHome','timerInput')));
 if(auth.currentUser?.uid!==uid||latest.bridgeUid!==uid||latest.enabled!==true||!enabled.enabled||!enabled.children[command.child].enabled||enabled.children[command.child].speaker!==selected.speaker)return {status:403,body:{result:'disabled'}};
 const volume=Number.isInteger(latest.volume)&&latest.volume>=5&&latest.volume<=80?latest.volume:30;
 void speak(selected.speaker,volume,answer.text).then(value=>console.log('Voice query feedback: '+value));
 return {status:answer.result==='unavailable'?503:200,body:{result:answer.result,feedback:'requested'}};
}
async function runCommand(command){
 if(auth.currentUser?.uid!==uid)throw Error('authentication changed');
 const cfg=await fresh(ref('googleHome','config'));
 if(cfg.bridgeUid!==uid||cfg.enabled!==true)return {status:403,body:{result:'disabled'}};
 const voice=voiceTimerConfig(await fresh(ref('googleHome','timerInput')));
 const selected=voice.children[command.child];
 const query=command.action==='remaining'||command.action==='elapsed';
 if(!voice.enabled||!selected.enabled||!selected.speaker||(!query&&!selected.device))return {status:403,body:{result:'disabled'}};
 if(query)return runQuery(command,cfg,selected);
 const id=command.child;
 const [profile,settings]=await Promise.all([fresh(ref('profiles',id)),fresh(ref('settings','main'))]);
 const model={profiles:{[id]:profile},settings,sessions:[]};
 const policy=createTimerPolicy({model,ids,serverTimestamp:dbApi.serverTimestamp});
 const refProfile=id=>ref('profiles',id),refSettings=()=>ref('settings','main'),sessionsRef=()=>col('sessions');
 const appendAudit=(writer,action,childId,before,after,sessionId='')=>{
  const truncate=v=>String(v??'').slice(0,300);
  writer.set(dbApi.doc(col('auditLogs')),{action,childId,actorUid:uid,actorRole:'voice',createdAt:dbApi.serverTimestamp(),before:truncate(before),after:truncate(after),sessionId});
 };
 const readVideoDayBaseline=async id=>{
  const now=Date.now(),day=daily.videoDayIndex(now);
  if(model.profiles[id]?.dailyVideoUsage?.day===day)return {day,usedMs:0};
  const q=dbApi.query(sessionsRef(),dbApi.where('childId','==',id),dbApi.where('end','>=',daily.videoDayStart(now)),dbApi.orderBy('end','desc'),dbApi.limit(501));
  const snap=await dbApi.getDocsFromServer(q);
  if(snap.size>500)throw Error('今日の利用履歴が多いため保護者に確認してください。');
  return {day,usedMs:daily.historicalVideoUsage(snap.docs.map(d=>d.data()),id,now)};
 };
 const baselineAt=(b,now)=>{if(b.day!==daily.videoDayIndex(now))throw Error('日付が変わりました。もう一度操作してください。');return b.usedMs;};
 const syncDailyRewardProfile=async id=>{
  for(let i=0;i<9;i++){
   if(auth.currentUser?.uid!==uid)throw Error('authentication changed');
   const changed=await dbApi.runTransaction(db,async tx=>{
    const r=refProfile(id),s=await tx.get(r);
    if(!s.exists())throw Error('missing profile');
    const patch=daily.dailyRewardAdvance(s.data(),Date.now());if(!patch)return false;
    tx.update(r,{...patch,updatedAt:dbApi.serverTimestamp()});return true;
   });
   if(!changed)return;
  }
  throw Error('日次報酬の同期を再確認してください。');
 };
 const operations=createTimerOperations({
  ...daily,...policy,model,ids,MIN,DAY,db,dbApi,uid,isParentPage:false,
  refProfile,refSettings,sessionsRef,readVideoDayBaseline,baselineAt,syncDailyRewardProfile,appendAudit,
  runLocked:async fn=>fn(),warmAudio(){},toast(){},$(){return {open:false,close(){}};},
  brief,hms,playerLabel:()=>safeName(profile,id)
 });
 const type=command.mode==='game'?'ゲーム':'動画',name=safeName(profile,id);
 const playing=profile.activeStart>0?'game':policy.videoStartedMillis(profile)>0?'video':null;
 let result='committed',message='',status=200;
 if(command.action==='start'&&playing===command.mode){result='already_started';message=name+'、すでに'+type+'を開始しています。';}
 else if(command.action==='end'&&playing!==command.mode){result='not_running';message=name+'、'+type+'のタイマーは動いていません。';}
 else if(command.action==='start'&&playing){result='conflict';status=409;message=name+'、別のタイマーが動いています。先に終わってください。';}
 else{
  try{
   if(command.mode==='game'){
    if(command.action==='start')await operations.startPlay(id,selected.device);
    else await operations.endPlay(id);
   }else if(command.action==='start')await operations.startVideo(id);
   else await operations.stopVideo(id);
   message=name+'、'+type+'を'+(command.action==='start'?'開始':'終了')+'しました。';
  }catch(e){
   // Never leak raw SDK errors, credentials, or profile data to the caller.
   const msg=String(e?.message||'');
   if(e?.code){result='unconfirmed';status=503;message=name+'、操作結果を確認できません。iPadで確認してください。';}
   else if(/休憩|待ち時間/.test(msg)){result='rejected';status=409;message=name+'、まだ休憩時間中です。';}
   else if(/使い切り|利用時間/.test(msg)){result='rejected';status=409;message=name+'、今日の利用時間を確認してください。';}
   else{result='unconfirmed';status=503;message=name+'、操作結果を確認できません。iPadで確認してください。';}
  }
 }
 const volume=Number.isInteger(cfg.volume)&&cfg.volume>=5&&cfg.volume<=80?cfg.volume:30;
 void speak(selected.speaker,volume,message).then(value=>console.log('Voice feedback: '+value));
 return {status,body:{result,feedback:'requested'}};
}
const server=createVoiceTimerReceiver({token,async handle(command){
 if(!live)return {status:200,body:{mode:'preview',command}};
 return runCommand(command);
}});
server.on('error',e=>{console.error('Timer receiver failed: '+(['EADDRINUSE','EACCES'].includes(e.code)?e.code:'UNKNOWN'));process.exit(e.code==='EADDRINUSE'?75:1);});
server.listen(port,'127.0.0.1',()=>console.log('Asobu voice timer receiver ready: '+(live?'live':'preview')));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>process.exit(0)));
