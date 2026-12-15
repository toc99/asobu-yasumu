// Shared timer transactions. Dependencies are supplied by the authenticated client;
// do not use Admin SDK or bypass Firestore Rules. Extracted unchanged from v3.37.1.
export function createTimerOperations(context) {
 const {ids,isParentPage,model,runLocked,syncDailyRewardProfile,refProfile,dbApi,sessionsRef,db,refSettings,dailyVideoLimit,isDailyMode,videoStartedMillis,waitingRemaining,dailyPlayRemaining,dailyVideoRemaining,totalPausedMillis,activeElapsed,DAY,dailyPlayContribution,dailyPlayUsageAfter,dailyVideoUsageAfter,videoDailyPauseReset,uid,appendAudit,dailyPlayOperationalLimit,MIN,$,toast,hms,warmAudio,readVideoDayBaseline,exceptionOffer,baselineAt,videoDayRemaining,exceptionStartChange,specialSession,specialTotalMs,specialRestUntil,closeExceptionChange,dailyVideoContribution,videoLimitOf,brief,exceptionDebt,exceptionActive,restEnd,playerLabel}=context;
async function dailyPlayAction(id,action,mode){
 if(!ids.includes(id)||!['start','end','switch'].includes(action)||!['game','video'].includes(mode))return;
 if(isParentPage&&action!=='end')return;
 return runLocked(async()=>{
  await syncDailyRewardProfile(id);
  const ref=refProfile(id),sidRef=dbApi.doc(sessionsRef());
  const result=await dbApi.runTransaction(db,async tx=>{
   const [snap,setting]=await Promise.all([tx.get(ref),tx.get(refSettings())]);
   if(!snap.exists())throw Error('子どもの記録がありません。');
   const p=snap.data(),now=Date.now(),configured=dailyVideoLimit(setting.data());
   if(!isDailyMode(p))throw Error('時間管理モードが変わりました。画面を確認してください。');
   const from=p.activeStart>0?'game':videoStartedMillis(p)>0?'video':null;
   if(action==='start'&&from||action!=='start'&&!from||action==='end'&&from!==mode||action==='switch'&&from===mode)throw Error('別の端末で状態が変わりました。');
   if(action==='start'&&waitingRemaining(p,now)>0)throw Error('設定された待ち時間が残っています。');
   if(action!=='end'&&dailyPlayRemaining(p,now)<=0)throw Error('今日の利用時間を使い切りました。');
   if(action!=='end'&&mode==='video'&&dailyVideoRemaining(p,configured,now)<=0)throw Error('今日の動画時間を使い切りました。');
   const start=from==='game'?Number(p.activeStart):from==='video'?videoStartedMillis(p):0;
   const pauseMs=start?totalPausedMillis(p,now):0,pauseCount=start?Number(p.pauseCount)||0:0;
   const duration=start?activeElapsed(p,start,now):0;
   if(start&&(now<=start||duration>7*DAY))throw Error('利用区間が正しくありません。');
   const charge=start?dailyPlayContribution(p,start,now,duration):0;
   const update={dailyPlayUsage:dailyPlayUsageAfter(p,now,charge),dailyVideoUsage:dailyVideoUsageAfter(p,now,from==='video'?charge:0),
     dailyPlayPause:videoDailyPauseReset(),pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,updatedAt:dbApi.serverTimestamp()};
   if(action==='end'){
    Object.assign(update,{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:null,videoDurationMinutes:0,
      restStart:now,restUntil:now,lastDuration:duration,lastSessionId:sidRef.id,cycleUsedMs:0,cycleVideoUsedMs:0});
   }else if(mode==='game'){
    Object.assign(update,{activeStart:now,deviceId:'sw1',startedAt:dbApi.serverTimestamp(),endedAt:null,videoStartedAt:null,videoDurationMinutes:0});
   }else{
    Object.assign(update,{activeStart:0,deviceId:null,startedAt:null,endedAt:null,videoStartedAt:dbApi.serverTimestamp(),videoDurationMinutes:configured,videoDailyPause:videoDailyPauseReset()});
   }
   if(action==='switch')Object.assign(update,{lastSwitchSessionId:sidRef.id,cycleUsedMs:0,cycleVideoUsedMs:0});
   tx.update(ref,update);
   if(from)tx.set(sidRef,{childId:id,start,end:now,duration,activityType:from,deviceId:from==='game'?(p.deviceId||'sw1'):'video',
     transition:action==='switch',exceptionPlay:false,pauseMs,pauseCount,dailyMode:true,dailyChargeMs:charge,
     createdAt:dbApi.serverTimestamp(),createdBy:uid,edited:false});
   appendAudit(tx,isParentPage?'daily_parent_stop':action==='switch'?'mode_switch':action==='start'?(mode==='game'?'start':'video_start'):(mode==='game'?'end':'video_stop'),
     id,from||'利用なし',action==='end'?'日次上限モード・終了':mode+'を開始',from?sidRef.id:'');
   return {remaining:Math.max(0,dailyPlayOperationalLimit(p,now)*MIN-update.dailyPlayUsage.usedMs)};
  });
  if(action==='end'&&$('end-dialog')?.open)$('end-dialog').close();
  toast((action==='end'?'利用を終了しました。':action==='switch'?'切り替えました。':'利用を開始しました。')+'今日の残り '+hms(result.remaining));
 });
}

async function startVideo(id){if(isDailyMode(model.profiles[id]))return dailyPlayAction(id,'start','video');return runLocked(async()=>{
  if(!ids.includes(id))throw Error('対象の子どもが不正です。');
  warmAudio();
  const ref=refProfile(id),baseline=await readVideoDayBaseline(id);
  const startedMinutes=await dbApi.runTransaction(db,async tx=>{
    const [snap,settingsSnap]=await Promise.all([tx.get(ref),tx.get(refSettings())]);
    if(!snap.exists())throw Error('子どものデータが見つかりません。');
    const p=snap.data();
    if(p.activeStart>0)throw Error('ゲーム中は動画タイマーを開始できません。');
    if(videoStartedMillis(p)>0)throw Error('すでに動画を見ています。');
    if(waitingRemaining(p,Date.now())>0&&!exceptionOffer(p))throw Error('休憩中は保護者の特例許可が必要です。');
    const now=Date.now(),prior=baselineAt(baseline,now),configured=dailyVideoLimit(settingsSnap.data());
    const remaining=videoDayRemaining(p,now,configured,prior);
    if(remaining<=0)throw Error('今日の動画時間を使い切りました。明日また見よう。');
    if(!Number.isInteger(configured)||configured<1||configured>240)throw Error('保護者設定の動画時間が正しくありません。');
    tx.update(ref,{videoStartedAt:dbApi.serverTimestamp(),videoDurationMinutes:configured,
      dailyVideoUsage:dailyVideoUsageAfter(p,now,0,prior),videoDailyPause:videoDailyPauseReset(),
      pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,...exceptionStartChange(p),updatedAt:dbApi.serverTimestamp()});
    appendAudit(tx,'video_start',id,'動画視聴なし',`今日の残り${hms(remaining)}で動画を開始`);
    return Math.ceil(remaining/MIN);
  });
  toast(`動画タイマーを開始しました（${startedMinutes}分）。iPadの通知タイマーもセットしてください。`);
});}

async function stopVideo(id){if(isDailyMode(model.profiles[id]))return dailyPlayAction(id,'end','video');return runLocked(async()=>{
  if(!ids.includes(id))throw Error('対象の子どもが不正です。');
  const ref=refProfile(id),sidRef=dbApi.doc(sessionsRef()),baseline=await readVideoDayBaseline(id);
  const duration=await dbApi.runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(!snap.exists())throw Error('子どものデータが見つかりません。');
    const p=snap.data(),start=videoStartedMillis(p),end=Date.now();
    if(!start)throw Error('動画タイマーは開始されていません。');
    const pauseMs=totalPausedMillis(p,end),pauseCount=Number(p.pauseCount)||0;
    const dur=activeElapsed(p,start,end);
    if(dur<1000)throw Error('開始から1秒以上経過してから終了してください。');
    if(dur>7*DAY)throw Error('動画視聴が7日を超えています。保護者が記録を確認してください。');
    // 既存の休憩が残る特殊なケースでも、待ち時間を短くしない。
    const special=specialSession(p),total=specialTotalMs(p,dur),until=special?specialRestUntil(p,end,dur):Math.max(Number(p.restUntil)||0,end+dur);
    tx.update(ref,{videoStartedAt:null,videoDurationMinutes:0,endedAt:null,
      dailyVideoUsage:dailyVideoUsageAfter(p,end,dailyVideoContribution(p,start,end,dur),baselineAt(baseline,end)),
      restStart:end,restUntil:until,lastDuration:total,lastSessionId:sidRef.id,
      cycleVideoUsedMs:0,...(special?{cycleUsedMs:0,...closeExceptionChange(p)}:{}),
      // Normalize even an old session where pauseCount=0 but pauseTotalMs was stale.
      pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,updatedAt:dbApi.serverTimestamp()});
    // 通常終了/一時停止後を同じ形式へ。切替・特例は別途厳密検証する。
    tx.set(sidRef,{childId:id,start,end,duration:dur,activityType:'video',deviceId:'video',
      createdAt:dbApi.serverTimestamp(),createdBy:uid,edited:false,pauseMs,pauseCount,
      ...(special?{cycleFinal:true,exceptionPlay:exceptionActive(p)}:{})});
    appendAudit(tx,'video_stop',id,`${videoLimitOf(p)}分設定・視聴中`,
      `${brief(total)}利用／${brief(special?total+exceptionDebt(p):dur)}の休憩を開始`,sidRef.id);
    return special?total+exceptionDebt(p):dur;
  });
  toast(`動画を終了しました。${brief(duration)}の休憩を開始します。iPad標準タイマーは必要なら停止してください。`);
});}

async function startPlay(id,deviceId){if(isDailyMode(model.profiles[id]))return dailyPlayAction(id,'start','game');return runLocked(async()=>{
  const now=Date.now();await dbApi.runTransaction(db,async tx=>{
    const ref=refProfile(id),snap=await tx.get(ref);if(!snap.exists())throw Error('家族データが見つかりません');const p=snap.data();
    if(videoStartedMillis(p)>0)throw Error('動画視聴中です。先に動画を終了してください。');
    if(p.activeStart>0)throw Error('すでにゲーム中です。');if(now<restEnd(p)&&!exceptionOffer(p,now))throw Error('まだ待ち時間が残っています。保護者の特例許可が必要です。');
    tx.update(ref,{activeStart:now,deviceId,startedAt:dbApi.serverTimestamp(),endedAt:null,...exceptionStartChange(p),updatedAt:dbApi.serverTimestamp()});
    appendAudit(tx,'start',id,'ゲーム可能','ゲーム開始');
  });toast(`${playerLabel(id)}：ゲームをスタート！`);
 });
}

async function endPlay(id){if(isDailyMode(model.profiles[id]))return dailyPlayAction(id,'end','game');return runLocked(async()=>{
  const sidRef=dbApi.doc(sessionsRef());const now=Date.now();
  const duration=await dbApi.runTransaction(db,async tx=>{
    const ref=refProfile(id),snap=await tx.get(ref);if(!snap.exists())throw Error('家族データがありません');const p=snap.data();
    if(!p.activeStart)throw Error('すでに終了しています');
    const pauseMs=totalPausedMillis(p,now),pauseCount=Number(p.pauseCount)||0;
    const dur=activeElapsed(p,p.activeStart,now);
    if(dur<1000)throw Error('実際のプレイ時間が1秒以上になるまで終了できません。');
    if(dur>7*DAY)throw Error('7日以上計測されています。保護者が開始時刻を確認してください。');
    const special=specialSession(p),total=specialTotalMs(p,dur);
    tx.update(ref,{activeStart:0,deviceId:null,startedAt:null,endedAt:dbApi.serverTimestamp(),restStart:now,
      restUntil:special?specialRestUntil(p,now,dur):now+dur,lastDuration:total,lastSessionId:sidRef.id,updatedAt:dbApi.serverTimestamp(),
      ...(special?{cycleUsedMs:0,cycleVideoUsedMs:0,...closeExceptionChange(p),pauseStartedAt:null,pauseTotalMs:0,pauseCount:0}:{}),
      ...(!special&&pauseCount>0?{pauseStartedAt:null,pauseTotalMs:0,pauseCount:0}:{})});
    tx.set(sidRef,{childId:id,start:p.activeStart,end:now,duration:dur,deviceId:p.deviceId||'sw1',
      createdAt:dbApi.serverTimestamp(),createdBy:uid,edited:false,
      ...(special?{activityType:'game',cycleFinal:true,exceptionPlay:exceptionActive(p),pauseMs,pauseCount}:{}),
      ...(!special&&pauseCount>0?{pauseMs,pauseCount}:{}),
      ...(!special?{undoPrevious:{restStart:p.restStart||0,restUntil:p.restUntil||0,lastDuration:p.lastDuration||0,lastSessionId:p.lastSessionId||'',startedAt:p.startedAt||null}}:{})});
    appendAudit(tx,'end',id,'ゲーム中',`${brief(total)}利用／${brief(special?total+exceptionDebt(p):dur)}の休憩`,sidRef.id);
    return special?total+exceptionDebt(p):dur;
  });$('end-dialog').close();toast(`おつかれさま！ ${brief(duration)}の休憩スタート`);
 });
}
 return Object.freeze({dailyPlayAction,startVideo,stopVideo,startPlay,endPlay});
}
