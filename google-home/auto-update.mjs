// Independent unprivileged updater for the existing local bridge. Install once.
import {execFileSync} from 'node:child_process';
import {createConnection} from 'node:net';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {mkdirSync,lstatSync,readFileSync,writeFileSync,renameSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const REPO='https://github.com/toc99/asobu-yasumu';
const API='https://api.github.com/repos/toc99/asobu-yasumu';
const MARKER='https://toc99.github.io/asobu-yasumu/release.json';
const UNIT='asobu-google-home.service';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const check=(ok,reason)=>{if(!ok)throw Error(reason);};
const runtime=new Set(['google-home/bridge.mjs','google-home/family-os-ipc.mjs','google-home/monitor.mjs','google-home/cast.py','google-home-policy.js','google-home-queue.js','pause-timing.js','video-cycle-policy.js','pokedex-data.js','evolution-data.js']);
const web=new Set(['app.js','backup-data.js','cycle-policy.js','early-resume-policy.js','evolution-recovery.js','family-sso-flow.js','family-sso.css','family-sso.html','family-sso.js','feedback.js','google-home-monitor.js','google-home-ui.js','index.html','manifest.webmanifest','parent-identities.js','parent.html','parent.webmanifest','pokedex-link-policy.js','pokemon-release-policy.js','release-notes.js','retro-policy.js','style.css','sw.js']);
export function classifyChanges(rows){
 let changed=false;
 for(const {status,path} of rows){
  if(runtime.has(path)){if(!['A','M'].includes(status))return 'manual';changed=true;continue;}
  if(web.has(path)||/^icon-[a-z0-9-]+\.png$/.test(path)||/^[A-Za-z0-9_.-]+\.md$/.test(path)||/^(docs|tests|scripts|\.github\/workflows)\//.test(path)||['.gitignore','.gitleaksignore','google-home/auto-update.mjs','google-home/install-auto-update.sh','google-home/auto-update.md'].includes(path))continue;
  return 'manual';
 }
 return changed?'runtime':'no_change';
}
export function overnight(now){const hour=new Date(now+9*3600000).getUTCHours();return hour>=2&&hour<4;}
export function verifiedRelease(marker,head,runs,jobs){
 return sha(marker?.commit)&&marker.commit===head&&runs.some(r=>r.head_sha===head&&r.head_branch==='main'&&['push','workflow_dispatch'].includes(r.event)&&r.status==='completed'&&r.conclusion==='success'&&Number.isSafeInteger(r.id)&&jobs[r.id]?.some(j=>j.name==='Publish rules to Firebase (OIDC, no JSON key)'&&j.conclusion==='success')&&jobs[r.id]?.some(j=>j.name==='Publish tested web assets after Rules'&&j.conclusion==='success'));
}
export async function recover(io,state){
 const t=state.transaction;check(t&&sha(t.old)&&sha(t.target),'invalid transaction');
 try{
  await io.stop();await io.restore(t.old,t.target);await io.start();await io.verify();
  const result={transaction:null,last:{target:t.target,state:'failure'}};
  io.save(result);return result;
 }catch{
  const result={...state,last:{target:t.target,state:'blocked'}};
  io.save(result);return result;
 }
}
export async function apply(io,state,old,target){
 check(sha(old)&&sha(target)&&old!==target&&!state.transaction,'invalid release');
 const prepared={...state,transaction:{old,target}};
 io.save(prepared);
 try{
  await io.stop();await io.advance(old,target);await io.start();await io.verify();
  const result={transaction:null,last:{target,state:'success'}};io.save(result);return result;
 }catch{return recover(io,prepared);}
}
function privateMode(s){return s.uid===process.getuid()&&(s.mode&0o077)===0;}
function privateDir(dir){mkdirSync(dir,{recursive:true,mode:0o700});const s=lstatSync(dir);check(s.isDirectory()&&privateMode(s),'unsafe state directory');}
function load(path){
 try{
  const s=lstatSync(path);check(s.isFile()&&privateMode(s)&&s.size<8192,'unsafe state');
  const v=JSON.parse(readFileSync(path,'utf8'));check(v&&Object.hasOwn(v,'transaction')&&Object.hasOwn(v,'last'),'invalid state');
  check(v.transaction===null||sha(v.transaction.old)&&sha(v.transaction.target),'invalid transaction');
  check(v.last===null||sha(v.last.target)&&['success','failure','blocked'].includes(v.last.state),'invalid result');return v;
 }catch(e){if(e.code==='ENOENT')return {transaction:null,last:null};throw e;}
}
function save(path,v){const tmp=path+'.tmp-'+process.pid;writeFileSync(tmp,JSON.stringify(v),{mode:0o600,flag:'wx'});const fd=openSync(tmp,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}renameSync(tmp,path);const dir=openSync(dirname(path),'r');try{fsyncSync(dir);}finally{closeSync(dir);}}
async function json(url){
 const r=await fetch(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000),cache:'no-store'});
 check(r.ok,'release metadata unavailable');const raw=await r.text();check(raw.length<2*1024*1024,'metadata too large');return JSON.parse(raw);
}
async function bridgeStatus(path){
 const d=lstatSync(dirname(path)),s=lstatSync(path);check(d.isDirectory()&&s.isSocket()&&privateMode(d)&&privateMode(s),'unsafe bridge socket');
 return new Promise((resolve,reject)=>{
  const sock=createConnection(path);let text='',done=false;const finish=(v,e)=>{if(done)return;done=true;clearTimeout(timer);sock.destroy();e?reject(Error('bridge unavailable')):resolve(v);};
  const timer=setTimeout(()=>finish(null,true),2500);sock.setEncoding('utf8');sock.on('connect',()=>sock.write(JSON.stringify({op:'status',expiresAt:Date.now()+5000})+'\n'));sock.on('error',()=>finish(null,true));sock.on('end',()=>finish(null,true));
  sock.on('data',c=>{text+=c;if(text.length>4096)return finish(null,true);if(text.includes('\n'))try{finish(JSON.parse(text.trim()),false);}catch{finish(null,true);}});
 });
}
function ready(s,now){return s?.result==='status'&&s.state==='ready'&&Number.isSafeInteger(s.cloudCheckedAt)&&s.cloudCheckedAt<=now+5000&&now-s.cloudCheckedAt<90000;}
async function main(checkOnly){
 check(process.platform==='linux'&&process.getuid()>0,'run as bridge user');
 const repo=join(homedir(),'apps/asobu-yasumu'),dir=join(homedir(),'.local/state/msys-bridge-agent'),file=join(dir,'state.json'),socket=join(repo,'google-home/.local/family-os.sock');
 privateDir(dir);
 const run=(file,args,opts={})=>execFileSync(file,args,{cwd:repo,encoding:'utf8',timeout:35000,maxBuffer:2*1024*1024,stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH,HOME:homedir(),LANG:'C.UTF-8',GIT_TERMINAL_PROMPT:'0'},...opts}).trim();
 const git=(...args)=>run('git',['-c','core.hooksPath=/dev/null',...args]),head=()=>git('rev-parse','HEAD'),clean=()=>git('status','--porcelain','--untracked-files=no')==='',branch=()=>git('branch','--show-current');
 check([REPO,REPO+'.git','git@github.com:toc99/asobu-yasumu.git','git@github.com:toc99/asobu-yasumu'].includes(git('remote','get-url','origin')),'wrong repository');
 check(run('/usr/bin/systemctl',['show',UNIT,'-p','User','--value'])===run('id',['-un']),'bridge service user mismatch');
 const service=action=>run('/usr/bin/sudo',['-n','/usr/bin/systemctl',action,UNIT]);
 const verify=async()=>{for(let i=0;i<30;i++){try{run('/usr/bin/systemctl',['is-active',UNIT]);const s=await bridgeStatus(socket);if(ready(s,Date.now()))return;}catch{}await sleep(3000);}throw Error('bridge health not verified');};
 const io={save:v=>save(file,v),stop:()=>service('stop'),start:()=>service('start'),verify,
  advance:async(old,target)=>{check(branch()==='main'&&head()===old&&clean(),'local checkout changed');git('merge','--ff-only','--no-edit',target);check(head()===target,'unexpected commit');},
  restore:async(old,target)=>{check(branch()==='main'&&[old,target].includes(head())&&clean(),'unsafe rollback');if(head()!==old)git('reset','--keep',old);check(head()===old,'rollback mismatch');}
 };
 let state=load(file);
 if(state.transaction){check(!checkOnly,'recovery requires normal agent run');if(state.last?.state==='blocked')throw Error('manual recovery required');const result=await recover(io,state);console.log('Recovery: '+result.last.state);if(result.last.state==='blocked')process.exitCode=1;return;}
 if(!checkOnly&&!overnight(Date.now())){console.log('Outside maintenance window');return;}
 check(branch()==='main'&&clean(),'tracked checkout not clean');
 const old=head();check(sha(old),'invalid local commit');
 git('-c','credential.helper=','fetch','--no-tags',REPO+'.git','refs/heads/main');
 const target=git('rev-parse','FETCH_HEAD');check(sha(target),'invalid remote commit');
 if(old===target){console.log('Already at current main');return;}
 git('merge-base','--is-ancestor',old,target);
 if(state.last?.target===target&&state.last.state!=='success'){console.log('Previously failed SHA; manual review required');return;}
 const raw=git('diff','--name-status','--no-renames',old,target);
 const rows=raw.split('\n').filter(Boolean).map(l=>{const [status,path,...rest]=l.split('\t');check(status&&path&&!rest.length&&!path.includes('"'),'unsupported path');return {status,path};});
 const kind=classifyChanges(rows);
 if(kind==='no_change'){console.log('No bridge code changes; no restart');return;}
 check(kind==='runtime','incompatible or unclassified change; manual review');
 const marker=await json(MARKER+'?sha='+target);
 const rr=await json(API+'/actions/workflows/deploy-firestore-rules.yml/runs?branch=main&head_sha='+target+'&per_page=5');
 const runs=rr.workflow_runs||[],jobs={};
 for(const r of runs.filter(r=>r.head_sha===target&&r.conclusion==='success'&&Number.isSafeInteger(r.id)).slice(0,3)){const j=await json(API+'/actions/runs/'+r.id+'/jobs?per_page=100');jobs[r.id]=j.jobs||[];}
 check(verifiedRelease(marker,target,runs,jobs),'approved Pages and Rules release not verified');
 for(const {path} of rows.filter(x=>runtime.has(x.path))){
  check(/^100(644|755) blob [a-f0-9]{40}\t/.test(git('ls-tree',target,'--',path)),'nonregular source');
  const src=git('show',target+':'+path);
  if(path.endsWith('.py'))run('python3',['-c','import ast,sys;ast.parse(sys.stdin.read())'],{input:src});
  else run('node',['--input-type=module','--check'],{input:src});
 }
 const status=await bridgeStatus(socket);check(ready(status,Date.now())&&status.pending===0&&status.busy===false,'bridge not idle or not ready');
 if(checkOnly){console.log('BRIDGE DRY RUN PASSED: '+target);return;}
 check(overnight(Date.now())&&head()===old&&clean(),'preflight changed');
 const currentMarker=await json(MARKER+'?sha='+target);check(currentMarker.commit===target,'approved release changed');
 const result=await apply(io,state,old,target);console.log('Bridge update: '+result.last.state+' '+target);
 if(result.last.state!=='success')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{await main(process.argv.includes('--check'));}catch{console.error('Bridge update unavailable or requires manual review. Existing configuration is not changed.');process.exitCode=1;}}
