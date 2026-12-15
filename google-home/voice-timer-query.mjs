// Read-only answers; shared time policies remain the authority.
import {effectivePausedMillis} from '../pause-timing.js';
import {dailyVideoLimit,dailyVideoRemaining,dailyPlayRemaining,dailyPlayLimit,isDailyMode,videoDayIndex} from '../video-cycle-policy.js';

const MIN=60000;
const stamp=x=>Number(x?.toMillis?.())||0;
const type=m=>m==='game'?'ゲーム':'動画';
function duration(ms){
 const sec=Math.floor(Math.max(0,ms)/1000),min=Math.floor(sec/60);
 return min>=60?Math.floor(min/60)+'時間'+(min%60?min%60+'分':''):min>0?min+'分':sec>0?sec+'秒':ms>0?'1秒未満':'0秒';
}
function active(p,now){
 const game=Number(p.activeStart)||0,video=stamp(p.videoStartedAt);
 if((game&&video)||game<0||video<0||game>now||video>now)throw Error('invalid active state');
 return game?'game':video?'video':null;
}
export function queryNeedsVideoBaseline(command,p,now){
 return command.action==='remaining'&&(command.mode==='video'||command.mode==='active'&&active(p,now)==='video')&&p.dailyVideoUsage?.day!==videoDayIndex(now);
}
export function timerQueryAnswer(command,p,settings,cfg,now=Date.now(),baseline=null){
 if(!p||!settings||!cfg||!Number.isSafeInteger(now)||!['older','younger'].includes(command?.child)||!['game','video','active'].includes(command.mode)||!['remaining','elapsed'].includes(command.action))throw Error('invalid query');
 const name=typeof p.name==='string'&&p.name.trim()?p.name.trim().slice(0,30):command.child==='older'?'子ども1':'子ども2';
 const current=active(p,now),mode=command.mode==='active'?current:command.mode;
 const paused=!!current&&stamp(p.pauseStartedAt)>0;
 const prefix=name+'、'+(paused&&current===mode?'現在一時停止中です。':'');
 const start=current==='game'?Number(p.activeStart):current==='video'?stamp(p.videoStartedAt):0;
 const elapsed=start?Math.max(0,now-start-effectivePausedMillis(p,now)):0;
 if(command.action==='elapsed'){
  if(!mode||current!==mode)return {result:'not_running',text:name+'、現在'+(mode?type(mode):'ゲームも動画も')+'のタイマーは動いていません。'};
  return {result:'ok',text:prefix+type(mode)+'を'+duration(elapsed)+'利用しています。'};
 }
 const daily=isDailyMode(p);
 if(daily&&!dailyPlayLimit(p))throw Error('invalid daily limit');
 const shared=daily?dailyPlayRemaining(p,now):Infinity;
 if(!mode&&daily)return {result:shared<=0?'exhausted':'ok',text:name+'、'+(shared<=0?'今日の利用時間を使い切りました。':'今日のゲームと動画の共通利用枠は残り'+duration(shared)+'です。')};
 if(!mode)return {result:'not_running',text:name+'、現在ゲームも動画も利用していません。'};
 const exception=!daily&&p.restException?.state==='active';
 let exceptionLeft=Infinity;
 if(exception){
  const limit=Number(p.restException.maxMinutes);
  if(![15,30,60].includes(limit))throw Error('invalid exception limit');
  exceptionLeft=Math.max(0,limit*MIN-Math.max(0,Number(p.cycleUsedMs)||0)-elapsed);
 }
 if(mode==='game'){
  if(daily)return {result:shared<=0?'exhausted':'ok',text:prefix+(shared<=0?'今日の利用時間を使い切いました。':'今日のゲームと動画の共通利用枠は残り'+duration(shared)+'です。')};
  if(current!=='game')return {result:'not_running',text:name+'、現在ゲームのタイマーは動いていません。'};
  if(exception)return {result:exceptionLeft<=0?'exhausted':'ok',text:prefix+(exceptionLeft<=0?'特例の許可時間を使い切りました。':'特例の許可時間は残り'+duration(exceptionLeft)+'です。')};
  const target=Number(cfg.gameMinutes);
  if(!Number.isInteger(target)||target<=0)throw Error('invalid notice time');
  const left=target*MIN-elapsed;
  return {result:left<=0?'due':'ok',text:prefix+(left<=0?'ゲームのお知らせ時間を過ぎています。':'ゲームのお知らせ時間まであと'+duration(left)+'です。')};
 }
 if(queryNeedsVideoBaseline(command,p,now)&&(!Number.isSafeInteger(baseline)||baseline<0))throw Error('video history unavailable');
 const videoLeft=dailyVideoRemaining(p,dailyVideoLimit(settings),now,baseline??0);
 const left=Math.min(videoLeft,shared,exceptionLeft);
 const label=left===shared?'今日のゲームと動画の共通利用枠':left===exceptionLeft?'特例の許可時間':'今日の動画利用時間';
 return {result:left<=0?'exhausted':'ok',text:prefix+label+(left<=0?'を使い切いました。':'は残り'+duration(left)+'です。')};
}
