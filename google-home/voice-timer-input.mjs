import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';

const commands=new Map();
for(const child of ['older','younger']) for(const mode of ['game','video']) for(const action of ['start','end']){
 const key=child+'-'+mode+'-'+action;
 commands.set(key,Object.freeze({child,mode,action}));
}
for(const child of ['older','younger']) for(const mode of ['game','video','active']) for(const action of ['remaining','elapsed']){
 const key=child+'-'+mode+'-'+action;
 commands.set(key,Object.freeze({child,mode,action}));
}
export const voiceTimerCommands=Object.freeze([...commands.keys()]);
export function parseVoiceTimerCommand(key){return commands.get(key)||null;}
export function voiceTimerConfig(value){
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
 const children={};
 for(const id of ['older','younger']){
  const raw=value?.children?.[id];
  children[id]=Object.freeze({
   enabled:raw?.enabled===true,
   device:['sw1','sw2'].includes(raw?.device)?raw.device:null,
   speaker:typeof raw?.speaker==='string'&&uuid.test(raw.speaker)?raw.speaker:null
  });
 }
 return Object.freeze({enabled:value?.enabled===true,children:Object.freeze(children)});
}
export function createVoiceTimerReceiver({token,handle,clock=Date.now}){
 if(typeof token!=='string'||! /^[A-Za-z0-9_-]{32,128}$/.test(token)||typeof handle!=='function')throw Error('invalid timer receiver configuration');
 const expected=Buffer.from('Basic '+Buffer.from('family-os:'+token).toString('base64'));
 const inFlight=new Set(),last=new Map();
 const server=createServer({maxHeaderSize:4096,requestTimeout:5000,headersTimeout:5000},(req,res)=>{
  const reply=(status,body)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Connection':'close'});res.end(JSON.stringify(body));};
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+req.socket.localPort||req.headers.origin!==undefined)return reply(403,{error:'local only'});
  const auth=Buffer.from(req.headers.authorization||'');
  if(auth.length!==expected.length||!timingSafeEqual(auth,expected))return reply(401,{error:'unauthorized'});
  if(req.method!=='POST')return reply(405,{error:'method'});
  const length=req.headers['content-length']||'0';
  const emptyJson=length==='2'&&req.headers['content-type']==='application/json';
  if(req.headers['transfer-encoding']||(length!=='0'&&!emptyJson))return reply(400,{error:'unexpected body'});
  const key=req.url.slice('/voice-timer/'.length);
  const command=req.url.startsWith('/voice-timer/')?parseVoiceTimerCommand(key):null;
  if(!command)return reply(404,{error:'unknown command'});
  const dispatch=async()=>{
   const now=clock(),previous=last.get(command.child);
   if(inFlight.has(command.child)||previous!==undefined&&(now<previous||now-previous<3000))return reply(429,{error:'busy or repeated command'});
   last.set(command.child,now);inFlight.add(command.child);
   try{
    const result=await handle(command,now);
    if(!result||!Number.isInteger(result.status)||result.status<200||result.status>599)throw Error('invalid result');
    reply(result.status,result.body);
   }catch{reply(503,{error:'timer service unavailable'});}
   finally{last.set(command.child,clock());inFlight.delete(command.child);}
  };
  if(!emptyJson){void dispatch();return;}
  let body=Buffer.alloc(0);
  req.setTimeout(5000,()=>req.destroy());req.on('error',()=>{});
  req.on('data',chunk=>{if(body.length+chunk.length>2){req.destroy();return;}body=Buffer.concat([body,chunk]);});
  req.on('end',()=>{if(!req.complete||body.length!==2||body[0]!==123||body[1]!==125)return reply(400,{error:'unexpected body'});void dispatch();});
 });
 server.maxConnections=8;server.keepAliveTimeout=1000;
 return server;
}
