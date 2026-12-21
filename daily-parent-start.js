// Parent-only recording of actual use; the running interval, not the stored
// ledger, accounts for elapsed time until the normal finish/switch transaction.
import {isDailyMode,dailyPlayLimit,dailyPlayOperationalLimit,dailyPlayUsageAfter,dailyVideoUsageAfter,dailyVideoLimit,videoDayStart,videoDayIndex,videoDailyPauseReset} from './video-cycle-policy.js?v=3.46.0';
export function dailyParentStartEarliest(p,now,lastEnd=0){
 return Math.max(videoDayStart(now),p.restStart||0,p.restUntil||0,p.manualRestUntil||0,lastEnd);
}
export function planDailyParentStart(p,start,mode,now,settings,lastEnd=0){
 if(!isDailyMode(p)||!dailyPlayLimit(p))throw Error('制限時間モードの設定を確認してください。');
 if(p.activeStart>0||p.videoStartedAt||p.pauseStartedAt)throw Error('すでに利用中です。');
 if(!['game','video'].includes(mode))throw Error('利用種類を選択してください。');
 if(!Number.isSafeInteger(start)||start<dailyParentStartEarliest(p,now,lastEnd)||start>now-1000)
  throw Error('今日の待ち時間・前回終了より後で、現在より1秒以上前の時刻を指定してください。');
 const play=dailyPlayUsageAfter(p,now),video=dailyVideoUsageAfter(p,now),elapsed=now-start,configured=dailyVideoLimit(settings);
 if(video.usedMs>play.usedMs||play.usedMs>start-videoDayStart(now)||video.usedMs>start-videoDayStart(now))
  throw Error('今日の利用記録と開始時刻が重複しています。');
 return {play,video,elapsed,configured,remaining:dailyPlayOperationalLimit(p,now)*60000-play.usedMs-elapsed,
  videoRemaining:configured*60000-video.usedMs-(mode==='video'?elapsed:0)};
}
export async function saveDailyParentStart({db,api,householdId,uid,childId,mode,start,deviceId,recordIncident=false,clock=Date.now}){
 if(!['older','younger'].includes(childId)||!['game','video'].includes(mode)||(mode==='game'&&!['sw1','sw2'].includes(deviceId)))throw Error('入力内容を確認してください。');
 const ref=(collection,id)=>api.doc(db,'households',householdId,collection,id);
 const profile=ref('profiles',childId),audit=api.doc(api.collection(db,'households',householdId,'auditLogs'));
 const report=recordIncident?api.doc(api.collection(db,'households',householdId,'retroReports')):null;
 return api.runTransaction(db,async tx=>{
  const [snap,settings]=await Promise.all([tx.get(profile),tx.get(ref('settings','main'))]);
  if(!snap.exists()||!settings.exists())throw Error('最新の設定を確認できません。');
  const p=snap.data();let lastEnd=0;
  if(p.lastSessionId){
   const last=await tx.get(ref('sessions',p.lastSessionId));
   if(!last.exists()||last.data().childId!==childId||!Number.isSafeInteger(last.data().end))throw Error('前回の利用履歴を確認できません。');
   lastEnd=last.data().end;
  }
  const now=clock(),plan=planDailyParentStart(p,start,mode,now,settings.data(),lastEnd);
  if(p.dailyRewardCursor!=null&&p.dailyRewardCursor!==videoDayIndex(now))throw Error('日付が変わりました。もう一度操作してください。');
  const stamp=mode==='game'?api.serverTimestamp():api.Timestamp.fromMillis(start);
  tx.update(profile,{activeStart:mode==='game'?start:0,deviceId:mode==='game'?deviceId:null,
   startedAt:mode==='game'?stamp:null,endedAt:null,videoStartedAt:mode==='video'?stamp:null,videoDurationMinutes:mode==='video'?plan.configured:0,
   dailyPlayUsage:plan.play,dailyVideoUsage:plan.video,dailyPlayPause:videoDailyPauseReset(),videoDailyPause:videoDailyPauseReset(),
   pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,updatedAt:api.serverTimestamp(),dailyParentStartAuditId:audit.id,
   ...(report?{retroReportId:report.id,retroReportStartedAt:stamp}:{})});
  if(report)tx.set(report,{childId,source:'prompted',reportedBy:uid,reportedAt:api.serverTimestamp(),sessionStartedAt:stamp,actualStartMs:start,
   reviewStatus:'pending',reviewedAt:null,reviewedBy:'',penaltyEventId:''});
  tx.set(audit,{action:'daily_parent_start',childId,actorUid:uid,actorRole:'parent',createdAt:api.serverTimestamp(),
   before:'利用なし',after:(mode==='game'?'ゲーム':'動画')+'：'+new Date(start).toISOString()+'（実際の開始時刻）',sessionId:report?.id||''});
  return plan;
 });
}
