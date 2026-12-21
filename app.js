import {saveDailyQuota,extensionRequestFor} from './daily-quota-store.js?v=3.46.0';
import {dailyParentStartEarliest,planDailyParentStart,saveDailyParentStart} from './daily-parent-start.js?v=3.46.0';
import {selfLimitCard,openSelfLimitDialog} from './self-limit-ui.js';
import {saveSelfLimit} from './self-limit-store.js';
import {createTimerPolicy} from './timer-policy.js?v=3.46.0';
import {createTimerOperations} from './timer-operations.js?v=3.46.0';
import {firebaseConfig, householdId} from './firebase-config.js';
import {POKEMON_NAMES,POKEDEX_TOTAL,officialPokedexUrl,pokemonNoFromClaim,pokemonName,loadExtendedPokemonNames} from './pokedex-data.js';
import {EVOLUTION_TARGETS,evolutionStage} from './evolution-data.js';
import {APP_VERSION,RELEASE_NOTES} from './release-notes.js?v=3.46.0';
import {effectivePausedMillis} from './pause-timing.js?v=3.46.0';
import {totalCycleUseMs,restEndWithDebt,projectNextPlayableTime,carryoverForecast} from './cycle-policy.js?v=3.46.0';
import {recordedVideoMillis,nextVideoUseMs,videoDayIndex,videoDayStart,videoDailyPauseReset,dailyVideoLimit,dailyVideoPauseAfterResume,dailyVideoContribution,dailyVideoUsageAfter,dailyVideoRemaining,dailyVideoDeadline,historicalVideoUsage,isDailyMode,dailyPlayLimit,dailyPlayRemaining,dailyPlayDeadline,dailyPlayUsageAfter,dailyPlayContribution,dailyPlayPauseAfterResume,initialDailyUsage,dailyRewardInit,dailyRewardAdvance,dailyRewardXp,dailyRewardCandidates as availableDailyRewardDays,dailyPenaltyMinutes,dailyPlayEffectiveLimit,dailyPlayExcess,dailyTomorrowPreview,dailyOverrunMessage,dailyReliefPatch,dailyPlayOperationalLimit,dailyPlayOperationalExcess,dailyScheduledLimit,dailyExtraMinutes,dailyPlayUsed,dailyVideoActive,dailyVideoRecorded,HOLIDAY_COVERAGE_END} from './video-cycle-policy.js?v=3.46.0';
import {canResumeInMorning} from './early-resume-policy.js?v=3.46.0';
import {legacyEvolutionRecoveryCandidates} from './evolution-recovery.js?v=3.46.0';
import {releaseCountOptions,chooseRandomPokemon} from './pokemon-release-policy.js?v=3.46.0';
import {canOpenOfficialPokedex} from './pokedex-link-policy.js?v=3.46.0';
import {setupFeedback} from './feedback.js?v=3.46.0';
import {loadAuthorizedPokemonInventories} from './backup-data.js?v=3.46.0';
import {sameRetroSession,unresolvedNotices,availablePenalty,RETRO_PENALTY_THRESHOLD} from './retro-policy.js?v=3.46.0';

import {parseParentIdentities,parentNameFor,parentDisplayName} from './parent-identities.js?v=3.46.0';

const $ = id => document.getElementById(id);
const rolePage = document.body.dataset.role;
const isParentPage = rolePage === 'parent';
const ids = ['older','younger'];
const palette = ['sis','bro'];
const MIN = 60000, DAY = 86400000, JST_OFFSET = 9 * 60 * MIN;
const version = APP_VERSION;
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const hms = ms => { const s=Math.max(0, Math.floor(ms/1000));return `${pad(Math.floor(s/3600))}:${pad(Math.floor(s/60)%60)}:${pad(s%60)}`; };
const brief = ms => {const m=Math.floor(Math.max(0,ms)/MIN);return m>=60?`${Math.floor(m/60)}時間${m%60?`${m%60}分`:''}`:m>0?`${m}分`: `${Math.max(0,Math.floor(ms/1000))}秒`;};
const clock = t => new Date(t).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});
const dateTime = t => new Date(t).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const dateKey = t => {const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
const dayStart = t => {const d=new Date(t);d.setHours(0,0,0,0);return d.getTime();};
const addDays = (t,n) => {const d=new Date(t);d.setDate(d.getDate()+n);return d.getTime();};
const dateInput = t => {const d=new Date(t);return `${dateKey(t)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;};
const overlap = (s,e,a,b) => Math.max(0, Math.min(e,b)-Math.max(s,a));
const defaultSettings = () => ({devices:{sw1:'Switch',sw2:'Switch2'},reminderMinutes:60,videoLimitMinutes:30,allowKidPokedexLinks:false,nightPause:{enabled:false,start:'22:00',end:'07:00',startMinutes:1320,endMinutes:420,enabledAt:0}});
const playerBase = (id) => ({name:id==='older'?'子ども1':'子ども2',birthDate:'',gender:'neutral',activeStart:0,deviceId:null,startedAt:null,endedAt:null,restStart:0,restUntil:0,manualRestUntil:0,manualRestMinutes:0,manualRestSetAt:null,manualRestSetBy:'',manualRestSetRole:'',lastDuration:0,lastSessionId:'',nightResumeAt:null,nightResumeWindowEnd:0,videoStartedAt:null,videoDurationMinutes:0,updatedAt:null});
const model = {profiles:{},settings:defaultSettings(),sessions:[],presence:null,fromCache:true,ready:false,receivedAt:0,historyExtra:null,profilesServerConfirmed:false,settingsServerConfirmed:false,auditLogs:[],retroReports:[],retroReportsLoaded:false,retroReportsServerConfirmed:false,reportSessions:[],reportLoaded:false,reportFromCache:true,reportTruncated:false,rewards:[],rewardsLoaded:false,rewardsServerConfirmed:false,activityRequests:[],activityLoaded:false,activityServerConfirmed:false,bonusGrants:[],bonusLoaded:false,bonusServerConfirmed:false,pokemonReleaseEvents:[],pokemonReleaseLoaded:false,pokemonReleaseServerConfirmed:false,pokemonInventories:{older:null,younger:null},inventoryLoaded:{older:false,younger:false},inventoryError:{older:'',younger:''}};
const {clockMinute,pausePolicy,nightWindow,nightResumeMillis,eligibleSlice,advanceEligible,eligibleElapsed,normalRestEnd,restEnd,normalWaitRemaining,manualWaitRemaining,waitingRemaining,manualWaitPlan,totalPausedMillis,activeElapsed,videoStartedMillis,videoLimitOf,videoHistoryBaseline,videoDayRemaining,exceptionOffer,exceptionActive,cycleUsedMs,exceptionDebt,exceptionStartChange,closeExceptionChange,specialTotalMs,specialRestUntil,specialSession}=createTimerPolicy({model,ids,serverTimestamp:()=>dbApi.serverTimestamp()});
let firebase, authApi, dbApi, auth, db, uid, role, paths, cleanups=[], busy=false, pendingStart=null, pendingEnd=null, editingId=null, lastSettingsHash='', historiesLastLoaded=0;
let selectedDay=dayStart(Date.now()), historyTab='home', toastHandle=null, familyInitialized=false, pendingManual=null, pendingRestOverride=null;
// v3.12.0 UI state: no Firestore write, shared selection across the collection views.
let focusChild='older', parentFocusChild='older', kidView='time', parentView='home';
let playerRenderSignature='', playerRenderedAt=0, dashboardRenderedAt=0;
let lastActivityDayIndex=-1,feedbackUi=null,googleHomeUi=null;
let parentIdentities=null, selfLimitChildId=null;
const parentName=(actorUid,at)=>parentNameFor(parentIdentities,actorUid,at);
function renderParentIdentity(){
  const node=$('parent-identity');if(!node)return;
  const name=parentDisplayName(parentIdentities,uid);
  node.textContent='ログイン中：'+name;
  node.dataset.identity=name;
  node.title=name==='保護者'?'個別保護者の設定を確認してください。':'現在ログインしている保護者';
}
let pendingCorrection=null, reconnecting=null, retryAfterError=false, authCheckBusy=false, refreshing=false;

function toast(message){const box=$('toast');box.textContent=message;box.classList.add('show');clearTimeout(toastHandle);toastHandle=setTimeout(()=>box.classList.remove('show'),4200);}
function isTransient(e){return ['unavailable','deadline-exceeded'].includes(e?.code)||/client is offline|network-request-failed|network error|offline|failed to fetch/i.test(String(e?.message||''));}
function errorText(e){return e?.code==='permission-denied'?'アクセス権限がありません。Firestore Rulesとmembers設定を確認してください。':e?.code?.startsWith('auth/')?'ログインに失敗しました。メールアドレスとパスワードを確認してください。':String(e?.message||e);}
function hasConfig(){return !Object.values(firebaseConfig).some(x=>!x||String(x).includes('REPLACE_')) && householdId && /^[a-z0-9-]{3,50}$/.test(householdId);}
function canOperate(){return !!uid && !!model.ready && !!model.profilesServerConfirmed && !!model.settingsServerConfirmed && navigator.onLine;}
function stampMillis(stamp){return stamp?.toMillis?.()||0;}
function undoKind(p, now=Date.now()){
  if(!p||isDailyMode(p)||!canOperate()||isParentPage||Number(p.pauseCount)>0||exceptionActive(p)||cycleUsedMs(p)>0)return null;
  if(model.sessions.some(s=>s.sid===p.lastSessionId&&(s.cycleFinal===true||s.exceptionPlay===true)))return null;
  if(p.activeStart>0 && stampMillis(p.startedAt)>0 && now-stampMillis(p.startedAt)>=0 && now-stampMillis(p.startedAt)<30000) return 'start';
  if(p.activeStart===0 && p.lastSessionId && !model.sessions.some(s=>s.sid===p.lastSessionId&&Number(s.pauseCount)>0) && stampMillis(p.endedAt)>0 && now-stampMillis(p.endedAt)>=0 && now-stampMillis(p.endedAt)<30000) return 'end';
  return null;
}
// 夜間待ち時間の持ち越し。計算の基準時刻はJST（夏時間なし）。



function isNightPaused(now=Date.now(),policy=pausePolicy()){
  return !!policy && now>=policy.enabledAt && nightWindow(now,policy).paused;
}
// 子どもごとに、当夜の夜間停止だけを「いまから消化」に切り替える。
// Firestoreの時刻を使い、他の夜や前倒し前の時間には遡及させない。

function resumedForWindow(p,t,policy=pausePolicy()){
  if(!policy || !p)return false;
  const start=nightResumeMillis(p),end=Number(p.nightResumeWindowEnd)||0;
  if(!start||!end||start<policy.enabledAt||t<start||t>=end)return false;
  const w=nightWindow(t,policy);
  return w.paused && w.until===end && nightWindow(start,policy).paused
    && nightWindow(start,policy).until===end;
}
function resumedThisNight(p,now=Date.now(),policy=pausePolicy()){
  return resumedForWindow(p,now,policy);
}

function canEarlyResume(p,now=Date.now()){
  const policy=pausePolicy();
  if(isParentPage||!p||p.activeStart>0||videoStartedMillis(p)>0||!canOperate()||!policy||!isNightPaused(now,policy)||!canResumeInMorning(now,policy.end))return false;
  if(resumedThisNight(p,now,policy))return false;
  return waitingRemaining(p,now)>0;
}
function hasNightResumeRuleConfig(){
  const cfg=model.settings?.nightPause;
  const policy=pausePolicy();
  return !!policy&&Number.isInteger(cfg.startMinutes)&&Number.isInteger(cfg.endMinutes)
    && cfg.startMinutes===policy.start&&cfg.endMinutes===policy.end;
}
// 消化対象時間だけを進める。ページを閉じても、同じ開始時刻・時間帯から同じ終了予定を再現できる。




/* v3.12.1: 夜間の持ち越し休憩を、既存の時間計算を変えずに可視化する。 */
function nightCarryoverInfo(p,now=Date.now()){
  const policy=pausePolicy();
  if(!policy||!p||p.activeStart>0||videoStartedMillis(p)>0||waitingRemaining(p,now)<=0)return null;
  const start=Number(p.restStart)||0,rawEnd=Number(p.restUntil)||0;
  const normalCarry=start>=policy.enabledAt&&rawEnd>start&&normalWaitRemaining(p,now)>0
    && normalRestEnd(p)>rawEnd+1000;
  const manualStart=stampMillis(p.manualRestSetAt),manualMinutes=Number(p.manualRestMinutes)||0;
  const manualCarry=manualStart>=policy.enabledAt&&manualMinutes>0&&manualWaitRemaining(p,now)>0
    && Number(p.manualRestUntil)>manualStart+manualMinutes*MIN+1000;
  if(!normalCarry&&!manualCarry)return null;
  const remain=brief(waitingRemaining(p,now)),end=dateTime(restEnd(p));
  const paused=isNightPaused(now,policy),resumed=resumedThisNight(p,now,policy);
  if(paused&&!resumed){
    const morning=nightWindow(now,policy).until;
    return {phase:'paused',message:'🌙 夜間停止中（休憩を翌朝へ持ち越し）：残り '+remain+' ／ '+dateTime(morning)+' から消化再開 ／ 次の利用 '+end};
  }
  if(paused&&resumed){
    return {phase:'resumed',message:'🌅 夜間停止を前倒し解除・休憩消化中：残り '+remain+' ／ 次の利用 '+end};
  }
  const nextStop=nightWindow(now,policy).until;
  const futureCarry=restEnd(p)>nextStop&&now<nextStop &&
    ((normalCarry&&start>=now-DAY&&start<nextStop)||(manualCarry&&manualStart>=now-DAY&&manualStart<nextStop));
  if(futureCarry)return {phase:'scheduled',message:'🌙 今夜の休憩は翌朝へ持ち越し予定：残り '+remain+' ／ 次の利用 '+end};
  return {phase:'resumed',message:'🌅 前夜からの持ち越し休憩を消化中：残り '+remain+' ／ 次の利用 '+end};
}

function displayTimeRange(){const p=pausePolicy();return p?`${model.settings.nightPause.start}〜${model.settings.nightPause.end}`:'';}
function renderNightPolicy(){const e=$('night-policy');if(!e)return;
  const p=pausePolicy();
  if(!p){e.classList.add('hidden');return;}
  const entries=ids.map(id=>({id,info:nightCarryoverInfo(model.profiles[id])})).filter(x=>x.info);
  // 設定時刻の常時バナーは不要。実際に持ち越し中のときだけ表示。
  e.classList.toggle('hidden',entries.length===0);
  if(entries.length){
    e.classList.add('night-policy-carryover');
    e.innerHTML='<strong>🌙 夜間休憩の持ち越し</strong>'+entries.map(x=>'<p>'+safe(playerLabel(x.id))+'：'+safe(x.info.message)+'</p>').join('')+'<small>夜間停止の設定 '+safe(displayTimeRange())+'</small>';
  }else{
    e.classList.remove('night-policy-carryover');
    e.textContent='';
  }
}
function auditRef(){return dbApi.doc(dbApi.collection(db,'households',householdId,'auditLogs'));}
function appendAudit(writer,action,childId,before,after,sessionId=''){
  const truncate=v=>String(v??'').slice(0,300);
  writer.set(auditRef(),{action,childId,actorUid:uid,actorRole:role,createdAt:dbApi.serverTimestamp(),
    before:truncate(before),after:truncate(after),sessionId:sessionId||''});
}
const AUDIT_ACTIONS={daily_calendar:'曜日・特別日の上限設定',daily_extension_request:'追加時間を申請',daily_extension_grant:'追加時間を付与',daily_extension_approved:'追加時間申請を承認',daily_extension_rejected:'追加時間申請を見送り',daily_parent_start:'日次モードの保護者代理開始',daily_penalty_waive:'日次上限の削減を解除',daily_parent_stop:'日次モードの保護者終了',play_pause:'ゲーム・動画の一時停止',play_resume:'ゲーム・動画の再開',pokemon_release:'ポケモンを逃がす',start_backdated:'開始忘れを遡及入力',start_corrected:'ゲーム開始時刻の訂正',start:'ゲーム開始',end:'ゲーム終了',undo_start:'開始取り消し',undo_end:'終了取り消し',
  manual_set:'手動待ち時間の設定',manual_clear:'手動待ち時間の解除',rest_override:'保護者による残り休憩の短縮',activity_request:'報酬申請',activity_approve:'報酬承認',activity_reject:'報酬却下',night_resume:'夜間の前倒し再開',forgotten_end:'終了忘れ修正',
  rest_exception_grant:'休憩中の特例許可',rest_exception_cancel:'未使用の特例取消',mode_switch:'ゲーム・動画の切替',history_edit:'履歴修正',settings_update:'保護者設定の変更',family_init:'家族の初期化',video_start:'動画視聴開始',video_stop:'動画視聴終了',pokemon_claim:'ポケモンをゲット',cheat_confirm:'ズル確認・休憩修正',cheat_honest:'正直な申告・休憩修正',cheat_restore:'誤判定の解除'};
function renderAudit(){const node=$('audit-list');if(!node)return;
  const entries=model.auditLogs;
  node.innerHTML=entries.length?entries.map(a=>{
    const created=stampMillis(a.createdAt);
    const who=a.actorRole==='parent'?parentName(a.actorUid,created):a.actorRole==='kid'?'子ども用iPad':a.actorRole==='voice'?'Google Home':'不明';
    const target=ids.includes(a.childId)?playerLabel(a.childId):'家族全体';
    return `<div class="audit-entry"><div class="audit-head"><strong>${safe(AUDIT_ACTIONS[a.action]||a.action)} · ${safe(target)}</strong><span>${created?safe(new Date(created).toLocaleString('ja-JP')):'日時確認中'} · ${safe(who)}</span></div><div class="audit-values"><span>変更前：${safe(a.before||'—')}</span><span>変更後：${safe(a.after||'—')}</span></div></div>`;
  }).join(''):'<p class="empty">v3.4導入後の操作履歴はまだありません。</p>';
}

function restWasOverridden(p){const at=stampMillis(p?.restOverrideAt);return at>0&&Math.abs(at-(Number(p?.restStart)||0))<60000;}




/* v3.12.4: 一時停止の累積はFirestoreに保存。休憩の計測は終了した時点で開始する。 */
function pauseStartedMillis(p){return Math.floor(stampMillis(p?.pauseStartedAt));}
function isPlayPaused(p){return pauseStartedMillis(p)>0&&(Number(p?.activeStart)>0||videoStartedMillis(p)>0);}


function videoElapsed(p,now=Date.now()){return activeElapsed(p,videoStartedMillis(p),now);}
function activeSessionOverlap(session,start,end){
  const wall=Math.max(0,(Number(session.end)||0)-(Number(session.start)||0));
  const duration=Math.max(0,Math.min(wall,Number(session.duration)||0));
  const overlapMs=overlap(session.start,session.end,start,end);
  // 合計利用時間は厳密に集計する。日付をまたぐ一時停止履歴の按分は近似。
  return wall>0?Math.min(overlapMs,Math.round(overlapMs*duration/wall)):0;
}
async function togglePlayPause(id){
  if(isParentPage||!ids.includes(id)||!canOperate())return;
  const current=model.profiles[id];
  if(!current||!(Number(current.activeStart)>0||videoStartedMillis(current)>0))return toast('ゲーム・動画の利用中だけ一時停止できます。');
  const resume=isPlayPaused(current);
  if(!confirm(resume?playerLabel(id)+'：ゲーム・動画を再開しますか？':playerLabel(id)+'：ゲーム・動画を中断しましたか？\n一時停止の時間は利用時間・休憩時間に含みません。'))return;
  await runLocked(async()=>{
    if(isDailyMode(current))await syncDailyRewardProfile(id);
    await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),[snap,settingsSnap]=await Promise.all([tx.get(ref),tx.get(refSettings())]);
      if(!snap.exists())throw Error('プロフィールがありません。');
      const p=snap.data(),start=Number(p.activeStart)>0?Number(p.activeStart):videoStartedMillis(p),now=Date.now();
      if(!start)throw Error('ゲーム・動画が終了しています。');
      if(resume!==isPlayPaused(p))throw Error('別の端末で状態が変更されました。再確認してください。');
      if(!resume){
        const count=Number(p.pauseCount)||0;
        if(count>=100)throw Error('一時停止回数の上限に達しました。');
        tx.update(ref,{pauseStartedAt:dbApi.serverTimestamp(),pauseCount:count+1,
          ...(count===0?{pauseTotalMs:0}:{}),updatedAt:dbApi.serverTimestamp()});
        appendAudit(tx,'play_pause',id,'利用中','一時停止');
      }else{
        const pausedFor=now-pauseStartedMillis(p);
        if(pausedFor<0||pausedFor>7*DAY)throw Error('一時停止時間が正しくありません。');
        const video=videoStartedMillis(p)>0;
        if(isDailyMode(p)&&dailyPlayRemaining(p,now)<=0)throw Error('今日の利用時間を使い切りました。終了してください。');
        if(video&&videoDayRemaining(p,now,dailyVideoLimit(settingsSnap.data()),historicalVideoUsage(model.sessions,id,now))<=0)throw Error('今日の動画時間を使い切りました。動画を終了してください。');
        tx.update(ref,{pauseStartedAt:null,pauseTotalMs:(Number(p.pauseTotalMs)||0)+pausedFor,...(video?{videoDailyPause:dailyVideoPauseAfterResume(p,now)}:{}),...(isDailyMode(p)?{dailyPlayPause:dailyPlayPauseAfterResume(p,now)}:{}),updatedAt:dbApi.serverTimestamp()});
        appendAudit(tx,'play_resume',id,'一時停止','再開');
      }
    });
    toast(resume?'計測を再開しました。':'計測を一時停止しました。ゲーム・動画も止めてください。');
  });
}

function status(p,now=Date.now()){if(!p)return 'unknown';return p.activeStart>0?'playing':videoStartedMillis(p)>0?'watching':restEnd(p)>now?'resting':'ready';}
function gameDuration(p,now=Date.now()){return p?.activeStart>0?activeElapsed(p,p.activeStart,now):0;}
function summaryFor(p,now=Date.now()){const s=status(p,now);return s==='playing'?gameDuration(p,now):s==='watching'?videoElapsed(p,now):s==='resting'?waitingRemaining(p,now):0;}
function todayTotal(child,now=Date.now()){
  const a=dayStart(now),b=addDays(a,1);let total=model.sessions.reduce((sum,s)=>sum+(s.childId===child?activeSessionOverlap(s,a,b):0),0);
  const p=model.profiles[child];if(p?.activeStart>0)total+=Math.round(overlap(p.activeStart,now,a,b)*gameDuration(p,now)/Math.max(1,now-p.activeStart));
  const videoStart=videoStartedMillis(p);if(videoStart>0)total+=Math.round(overlap(videoStart,now,a,b)*videoElapsed(p,now)/Math.max(1,now-videoStart));return total;
}
function playerLabel(id){
  const name=String(model.profiles[id]?.name||'').trim();
  // v3.0初期値の続柄を画面から除去。利用者が入力したその他の名前は維持。
  if(!name||name==='お姉ちゃん'||name==='弟くん')return id==='older'?'子ども1':'子ども2';
  return name;
}
function validBirthDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 9999) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    && value <= dateKey(Date.now());
}
function ageOf(profile, now = Date.now()) {
  const dob = profile?.birthDate;
  if (!validBirthDate(dob)) return null;
  const [year, month, day] = dob.split('-').map(Number);
  const today = dateKey(now).split('-').map(Number);
  return today[0] - year - (today[1] < month || (today[1] === month && today[2] < day) ? 1 : 0);
}
// v3.11.5: 1台のiPadに2人を並べて表示するため、年齢による見た目の変更は子ども単位。
// ゲーム・休憩・報酬の判定とFirestore上の値には一切影響を与えない。
const JUNIOR_MAX_AGE = 7;
const JUNIOR_ACTIVITIES = Object.freeze({
  study:{icon:'✏️',label:'べんきょうを した'},
  reading:{icon:'📖',label:'ほんを よんだ'},
  exercise:{icon:'🏃',label:'からだを うごかした'},
  helping:{icon:'🧹',label:'おてつだいを した'},
  cleaning:{icon:'🧺',label:'おかたづけを した'},
  creating:{icon:'🎨',label:'なにかを つくった'},
  practicing:{icon:'🎵',label:'れんしゅうを した'},
  trying:{icon:'🌟',label:'あたらしい ことに ちょうせん'},
  persevering:{icon:'💪',label:'さいごまで がんばった'},
  outingCalm:{icon:'🚶',label:'おでかけで おちついて すごせた'},
  upstairs21:{icon:'🏠',label:'よる9じまでに 2かいへ あがる'}
});
function ageModeFor(profile,now=Date.now()){
  const age=ageOf(profile,now);
  return age!==null&&age>=0&&age<=JUNIOR_MAX_AGE?'junior':'standard';
}
function ageModeForChild(id,now=Date.now()){
  return ageModeFor(model.profiles[id],now);
}
function displayIds() {
  // Both birth dates must be known; otherwise preserve existing positions.
  if (!ids.every(id => validBirthDate(model.profiles[id]?.birthDate))) return ids;
  return [...ids].sort((a, b) =>
    model.profiles[a].birthDate.localeCompare(model.profiles[b].birthDate)
    || ids.indexOf(a) - ids.indexOf(b));
}
function themeFor(profile) {
  return profile?.gender === 'female' ? 'sis' : profile?.gender === 'male' ? 'bro' : 'neutral';
}
function symbolFor(profile) {
  return profile?.gender === 'female' ? '🌸' : profile?.gender === 'male' ? '🚀' : '⭐';
}

// v3.5: 週間レポートは完了済みの7日間を対象にし、途中の「今日」を含めない。
const REPORT_LIMIT = 1500;
function reportRange(now=Date.now()) {
  const end=dayStart(now);
  return {before:addDays(end,-14),start:addDays(end,-7),end};
}
function reportStats(id) {
  const {before,start,end}=reportRange();
  const sessions=model.reportSessions.filter(s=>s.childId===id && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end>s.start).sort((a,b)=>a.start-b.start || a.end-b.end);
  const videoTotal=sessions.reduce((a,s)=>a+(s.activityType==='video'?activeSessionOverlap(s,start,end):0),0);
  const days=Array.from({length:7},(_,i)=>addDays(start,i));
  const daily=days.map(d=>sessions.reduce((total,s)=>total+activeSessionOverlap(s,d,addDays(d,1)),0));
  const total=daily.reduce((a,b)=>a+b,0);
  const priorDays=Array.from({length:7},(_,i)=>addDays(before,i));
  const prevTotal=priorDays.reduce((sum,d)=>sum+sessions.reduce((a,s)=>a+activeSessionOverlap(s,d,addDays(d,1)),0),0);
  // 休憩間隔の「記録上の比較」。夜間停止・保護者修正・端末外のゲームは監査できない。
  let checked=0,passed=0;
  for(let i=1;i<sessions.length;i++){
    const s=sessions[i],prev=sessions[i-1];
    if(s.start<start||s.start>=end || prev.end> s.start || prev.end < before)continue;
    checked++;
    if(s.start>=prev.end+(Number(prev.duration)||prev.end-prev.start))passed++;
  }
  return {total,videoTotal,gameTotal:total-videoTotal,prevTotal,average:total/7,daily,days,checked,passed};
}
function reportDelta(now,prev){
  if(prev===0)return now===0?'前週と同じ':'前週の記録なし';
  const p=Math.round((now-prev)/prev*100);
  return `${p>0?'+':''}${p}%`;
}
function reportDateLabel(t){
  const d=new Date(t);
  return (d.getMonth()+1)+'/'+d.getDate()+'('+['日','月','火','水','木','金','土'][d.getDay()]+')';
}
function renderReport(){
  const node=$('weekly-report');if(!node)return;
  if(!model.reportLoaded){node.innerHTML='<p class="empty">週間レポートを読み込み中…</p>';return;}
  const range=reportRange();
  const header=`<p class="report-note">${safe(dateKey(range.start))}〜${safe(dateKey(range.end-DAY))}の確定記録（今日のプレイは明日の集計から反映）</p>`;
  const cards=displayIds().map(id=>{
    const stats=reportStats(id);
    const theme=themeFor(model.profiles[id]);
    const pct=stats.checked?Math.round(stats.passed/stats.checked*100):null;
    const dayBars=stats.daily.map((v,i)=>{
      const pctBar=Math.max(0,Math.min(100,v/(Math.max(...stats.daily,30*MIN))*100));
      const label=reportDateLabel(stats.days[i]);
      return `<div class="report-day"><span>${safe(label)}</span><div class="report-track"><i class="${theme}" style="width:${pctBar.toFixed(1)}%"></i></div><span>${safe(brief(v))}</span></div>`;
    }).join('');
    return `<article class="report-card ${theme}"><h3>${safe(symbolFor(model.profiles[id]))} ${safe(playerLabel(id))}</h3>
      <div class="report-metrics"><div><small>7日間の合計</small><strong>${safe(brief(stats.total))}</strong></div><div><small>1日平均（7日割）</small><strong>${safe(brief(stats.average))}</strong></div><div><small>前週比</small><strong>${safe(reportDelta(stats.total,stats.prevTotal))}</strong></div></div><div class="report-breakdown">ゲーム ${safe(brief(stats.gameTotal))} ／ 動画 ${safe(brief(stats.videoTotal))}</div>
      <div class="report-subtitle">日別の合計利用時間</div><div class="report-days">${dayBars}</div>
      <div class="report-subtitle">記録上の休憩間隔</div><p class="report-compliance">${pct===null?'比較できる連続記録がありません':`${stats.passed}/${stats.checked}回（${pct}%）`}</p>
      </article>`;
  }).join('');
  node.innerHTML=header+`<div class="report-grid">${cards}</div>`+
    `<p class="tiny report-caveat">集計はアプリに記録された履歴に基づきます。休憩間隔は「直前のゲームまたは動画の利用時間と同じ長さを空けたか」の参考値です。夜間停止・保護者による変更や、ゲーム機本体の実利用までは判定しません。${model.reportFromCache?'（通信が不安定なため保存済みデータを表示中）':''}${model.reportTruncated?'（取得上限に達したため集計が不完全な可能性があります）':''}</p>`;
}
// v3.5: iPadでアプリを開いている間に使える画面通知＋音＋任意のOS通知。
// Web Pushサーバーがないため、アプリを閉じた状態への通知は保証しない。
const notifyKeys={enabled:'asobu.v35.notify.enabled',sound:'asobu.v35.notify.sound'};
function storedFlag(key,fallback=false){try{const v=localStorage.getItem(key);return v===null?fallback:v==='true';}catch{return fallback;}}
function saveFlag(key,value){try{localStorage.setItem(key,String(value));}catch{}}
let notifyEnabled=storedFlag(notifyKeys.enabled,false),notifySound=storedFlag(notifyKeys.sound,true);
let noticeAudio=null,noticeHideTimer=null;
const previousRest=new Map(),noticeDedup=new Set();
function initNotifySettings(){
  if(isParentPage)return;
  $('notify-enabled').checked=notifyEnabled;$('notify-sound').checked=notifySound;
  updateNotifyHelp();
}
function updateNotifyHelp(){
  const el=$('notify-help');if(!el)return;
  const granted=typeof Notification!=='undefined' && Notification.permission==='granted';
  const possible=typeof Notification!=='undefined' && typeof Notification.requestPermission==='function' && 'serviceWorker' in navigator;
  el.textContent=(!notifyEnabled?'お知らせはOFFです。':`画面内のお知らせはONです。${notifySound?'音も鳴らします。':'音は鳴らしません。'}`)+
    (granted?' 端末のシステム通知も許可されています（アプリ起動中のみ）。':possible?' 「システム通知を許可」は任意です。':' このブラウザーではシステム通知を使えません。')+
    ' iPadを閉じた状態や別アプリ使用中の通知は保証しません。';
  $('notify-permission').classList.toggle('hidden',!possible||granted);
}
function warmAudio(){
  if(!notifySound)return;
  try{
    const Ctor=window.AudioContext||window.webkitAudioContext;
    if(Ctor){noticeAudio=noticeAudio||new Ctor();noticeAudio.resume().catch(()=>{});}
  }catch(e){console.warn('audio warm-up',e);}
}
function playNoticeSound(){
  if(!notifySound||!noticeAudio||noticeAudio.state!=='running')return;
  try{
    const ctx=noticeAudio,t=ctx.currentTime;
    for(const [index,freq] of [660,880].entries()){
      const osc=ctx.createOscillator(),gain=ctx.createGain(),at=t+index*.19;
      osc.type='sine';osc.frequency.value=freq;
      gain.gain.setValueAtTime(0.0001,at);gain.gain.exponentialRampToValueAtTime(0.10,at+.025);gain.gain.exponentialRampToValueAtTime(0.0001,at+.17);
      osc.connect(gain);gain.connect(ctx.destination);osc.start(at);osc.stop(at+.18);
    }
  }catch(e){console.warn('notification sound',e);}
}
async function systemNotice(title,body,tag){
  if(typeof Notification==='undefined'||Notification.permission!=='granted'||!('serviceWorker' in navigator))return;
  try{const reg=await navigator.serviceWorker.ready;
    if(typeof reg.showNotification==='function')await reg.showNotification(title,{body,tag,icon:'./icon-192.png',badge:'./icon-192.png'});
  }catch(e){console.warn('system notification unavailable',e);}
}
function showRestNotice(title,body,tag){
  const panel=$('rest-notice');if(!panel)return;
  $('rest-notice-title').textContent=title;$('rest-notice-text').textContent=body;panel.classList.remove('hidden');
  clearTimeout(noticeHideTimer);noticeHideTimer=setTimeout(()=>panel.classList.add('hidden'),20000);
  playNoticeSound();systemNotice(title,body,tag);
}
function checkRestNotices(now=Date.now()){
  if(isParentPage||!model.ready||!canOperate()||document.hidden)return;
  for(const id of ids){
    const p=model.profiles[id];if(!p)continue;
    const due=restEnd(p),left=p.activeStart>0?0:waitingRemaining(p,now),resting=p.activeStart===0&&left>0;
    const prev=previousRest.get(id);const current={due,left,resting};
    previousRest.set(id,current);
    if(!notifyEnabled||!prev||!prev.resting||prev.due!==due)continue;
    let kind=null,title='',body='';
    if(prev.left>0 && !resting && left===0 && now-due>=0 && now-due<=60000){kind='end';title=`${playerLabel(id)}：休憩おわり！`;body='ゲームをはじめてもいいよ。';}
    else if(resting&&prev.left>MIN&&left<=MIN){kind='1m';title=`${playerLabel(id)}：あと1分`;body='もうすぐ休憩がおわるよ。';}
    else if(resting&&prev.left>5*MIN&&left<=5*MIN){kind='5m';title=`${playerLabel(id)}：あと5分`;body='あと少し、ゆっくり休もう。';}
    if(!kind)continue;
    const key=`${id}|${due}|${kind}`;
    if(noticeDedup.has(key))continue;
    noticeDedup.add(key);showRestNotice(title,body,`asobu-${key}`);
  }
}

// v3.7: 公式ずかん連携型のコレクション。獲得ドキュメントに画像・ポケモン名は保存しない。
const POKEMON_DAY_MS=86400000, POKEMON_JST_MS=32400000;
function rewardDayIndex(now=Date.now()){return Math.floor((now+POKEMON_JST_MS)/POKEMON_DAY_MS);}
function rewardDocumentId(id,day=rewardDayIndex()){return `${id}_${day}`;}
function rewardRef(id,day=rewardDayIndex()){return dbApi.doc(db,'households',householdId,'rewards',rewardDocumentId(id,day));}

// v3.9: 世代別解放。従来の151匹の記録は図鑑番号を固定して保存し直さない。
const GENERATIONS = Object.freeze([
  {name:'第1世代',end:151,needed:0},
  {name:'第2世代',end:251,needed:30},
  {name:'第3世代',end:386,needed:60},
  {name:'第4世代',end:493,needed:100},
  {name:'第5世代',end:649,needed:150},
  {name:'第6世代',end:721,needed:220},
  {name:'第7世代',end:809,needed:300},
  {name:'第8世代',end:905,needed:400},
  {name:'第9世代',end:1025,needed:500}
]);
// v3.13.1: 11種類を各1日1回申請可能。くじは同日に5件まで、以降は相棒XP。
const ACTIVITY_KINDS = Object.freeze({
  study:'勉強した', reading:'本を読んだ', exercise:'体を動かした',
  helping:'お手伝いした', cleaning:'片付けた', creating:'何かを作った',
  practicing:'練習した', trying:'新しいことに挑戦した', persevering:'最後まで頑張った', outingCalm:'お出かけの時に落ち着いて行動できた', upstairs21:'よる9時までに2階に上がる'
});
// Retired activities remain readable in the history; they are not available to submit.
const LEGACY_ACTIVITY_KINDS = Object.freeze({kindness:'誰かを助けた'});
function activityKindLabel(kind){return ACTIVITY_KINDS[kind]||LEGACY_ACTIVITY_KINDS[kind]||kind;}
const ACTIVITY_POKEMON_MAX = 5;
const ACTIVITY_DAILY_MAX = Object.keys(ACTIVITY_KINDS).length;
const ACTIVITY_EXTRA_XP = 5;
const ACTIVITY_LEGACY_EXTRA_XP = 2;
const ACTIVITY_SLOTS = Array.from({length:ACTIVITY_DAILY_MAX},(_,i)=>i+1);
const UPSTAIRS_ACTIVITY_ID='upstairs21';
function activityIsPokemon(request){return Number(request?.slotNo)>=1&&Number(request?.slotNo)<=ACTIVITY_POKEMON_MAX&&Number(request?.candidateNo)>0;}
function activityIsXpOnly(request){return Number(request?.slotNo)>ACTIVITY_POKEMON_MAX&&Number(request?.candidateNo)===0;}
// Old approved XP-only challenges received 2 XP. Preserve history while new approvals earn 5 XP.
function activityXpAmount(request){
  return request?.status==='approved'
    ?(Number(request.awardedXp)===ACTIVITY_EXTRA_XP?ACTIVITY_EXTRA_XP:ACTIVITY_LEGACY_EXTRA_XP)
    :ACTIVITY_EXTRA_XP;
}
const activitySlotId = (id,day,slot) => `${id}_${day}_${slot}`;
const activitySlotRef = (id,day,slot) => dbApi.doc(db,'households',householdId,'activitySlots',activitySlotId(id,day,slot));
function dailyRequests(id,day=rewardDayIndex()){
  return model.activityRequests.filter(r=>r.childId===id && r.dayIndex===day);
}
function dailyActivityActive(id,day=rewardDayIndex()){
  return dailyRequests(id,day).filter(r=>r.status==='pending'||r.status==='approved').length;
}
/* Firestoreの1ドキュメントに所持・申請予約をまとめる。
   取得と予約は必ずinventory文書を読み書きする単一トランザクションで行う。 */
const pokemonInventoryRef=id=>dbApi.doc(db,'households',householdId,'pokemonInventory',id);
function inventoryReady(id){return !!model.pokemonInventories[id]&&model.inventoryLoaded[id]&&!model.inventoryError[id];}
function inventoryState(snapshot){
  if(!snapshot.exists())throw Error('ポケモンの重複防止データが未初期化です。保護者画面を開いてください。');
  const d=snapshot.data();
  if(!d||!Number.isInteger(d.version)||!d.owned||!d.reserved||!d.seen)throw Error('ポケモン管理情報が不正です。');
  return d;
}
function chooseUniquePokemon(state,key){
  const occupied=new Set([...Object.keys(state.owned),...Object.keys(state.reserved)].map(Number));
  const history=Object.keys(state.seen).length;
  const max=GENERATIONS[generationFor(history)].end;
  const choices=[];
  for(let no=1;no<=max;no++)if(!occupied.has(no))choices.push(no);
  if(!choices.length)throw Error('現在の世代で新しいポケモンが見つかりません。');
  return choices[hashReward(key)%choices.length];
}
function nextInventory(tx,ref,state,owned,reserved,seen=state.seen,extra={}){
  tx.update(ref,{owned,reserved,seen,version:state.version+1,updatedAt:dbApi.serverTimestamp(),...extra});
}
const BUDDY_XP_PER_ACTIVITY=10, BUDDY_XP_PER_GAME=5, BUDDY_LEVEL_STEP=20;
function ownedSpeciesByReward(state,rewardId){
  if(!state||!rewardId)return 0;
  const item=Object.entries(state.owned||{}).find(([,rid])=>rid===rewardId);
  return item?Number(item[0]):0;
}
function buddyProgress(state){
  const rewardId=String(state?.buddyId||'');
  const no=ownedSpeciesByReward(state,rewardId);
  const xp=Math.max(0,Number(state?.experience?.[rewardId])||0);
  return {rewardId,no,xp,level:Math.min(99,1+Math.floor(xp/BUDDY_LEVEL_STEP))};
}
function evolutionXpRequired(target){
  return evolutionStage(target)>=3?180:80;
}
function buddyXpUpdate(state,delta){
  if(!Number.isInteger(delta)||delta<=0)return {};
  const buddy=buddyProgress(state),banked=Math.max(0,Number(state?.bankedXp)||0);
  if(!buddy.no)return {bankedXp:Math.min(1980,banked+delta)};
  return {experience:{...(state.experience||{}),[buddy.rewardId]:Math.min(1980,buddy.xp+delta+banked)},bankedXp:0};
}
function makeInventorySeed(id){
  const owned={},reserved={},seen={},assigned=assignedPokemon(id);
  for(const claim of rewardClaims(id)){
    const no=assigned.get(claimIdOf(claim));
    if(!Number.isInteger(no)||no<1||no>POKEDEX_TOTAL)throw Error('既存の図鑑番号を読み取れません。');
    seen[String(no)]=true;
    // 不正申告で一時取消された個体は復旧され得るため、番号を確保し続ける。
    if(claim.revoked===true&&claim.revokedReason==='released')continue;
    if(owned[String(no)])throw Error(playerLabel(id)+'に既存の重複ポケモンがあります。安全に統合するため移行作業が必要です。');
    owned[String(no)]=claimIdOf(claim);
  }
  for(const request of model.activityRequests.filter(x=>x.childId===id&&x.status==='pending')){
    if(activityIsXpOnly(request))continue;
    const no=Number(request.candidateNo),key=String(no);
    if(!Number.isInteger(no)||no<1||no>POKEDEX_TOTAL||owned[key]||reserved[key])
      throw Error(playerLabel(id)+'に番号が重複した仮ゲットがあります。保護者の承認前に移行作業が必要です。');
    reserved[key]=request.requestId;
  }
  return {owned,reserved,seen,version:1,updatedAt:dbApi.serverTimestamp()};
}
let inventoryInitializing=false;
async function initializePokemonInventories(){
  if(!isParentPage||inventoryInitializing||!db||!uid
     ||!model.rewardsServerConfirmed||!model.activityServerConfirmed
     ||!model.inventoryLoaded.older||!model.inventoryLoaded.younger)return;
  inventoryInitializing=true;
  try{
    for(const id of ids){
      if(model.pokemonInventories[id]){model.inventoryError[id]='';continue;}
      try{
        const seed=makeInventorySeed(id);
        await dbApi.runTransaction(db,async tx=>{
          const ref=pokemonInventoryRef(id),snap=await tx.get(ref);
          if(!snap.exists())tx.set(ref,seed);
        });
        model.inventoryError[id]='';
      }catch(e){
        model.inventoryError[id]=String(e.message||e);
        console.warn('Pokemon inventory migration',id,e);
      }
    }
  }finally{inventoryInitializing=false;renderActivities();renderBonuses();renderReleaseAdmin();}
}
function provisionalPokemonFor(id,requestId,alsoReserved=[]){
  const state=model.pokemonInventories[id];
  if(!state)return 0;
  return chooseUniquePokemon(state,requestId);
}

// v3.11.2: parent-confirmed early finish reporting. Rules enforce the same guards.
function rewardSuspended(p,now=Date.now()){
  return Number(p?.rewardSuspendedUntil||0)>now;
}
function rewardSuspensionText(p,now=Date.now()){
  return rewardSuspended(p,now)?`あたらしい ポケモンは ${dateTime(Number(p.rewardSuspendedUntil))}まで おやすみ`:' ';
}
function honestCorrectionAllowed(s){return !!s&&(s.edited!==true || s.correctionKind==='honest');}
function rewardClaims(id){return model.rewards.filter(r=>r.childId===id);}
function activityRequestId(id,kind,day=rewardDayIndex()){return `${id}_${day}_${kind}`;}
function activityRef(id,kind,day=rewardDayIndex()){
  return dbApi.doc(db,'households',householdId,'activityRequests',activityRequestId(id,kind,day));
}
function activityRewardRef(requestId){return dbApi.doc(db,'households',householdId,'rewards',`activity_${requestId}`);}
function claimIdOf(c){return c.rewardId||`${c.childId}_${c.dayIndex}`;}
function claimOrder(a,b){
  return stampMillis(a.claimedAt)-stampMillis(b.claimedAt)
    || claimIdOf(a).localeCompare(claimIdOf(b));
}
function generationFor(count){
  return GENERATIONS.reduce((acc,g,i)=>count>=g.needed?i:acc,0);
}
function hashReward(value){
  let hash=2166136261;
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619)>>>0;
  return hash>>>0;
}
// 図鑑番号は報酬履歴の取得時点順に確定する。将来の「逃がす」操作で
// 既存の番号は変化させず、逃がした後に獲得する報酬の抽選候補だけを広げる。
function assignedPokemon(id,additional=[]){
  const docs=[...rewardClaims(id),...additional].sort(claimOrder);
  const result=new Map(),everOwned=new Set(),activeCounts=new Map(),pendingReleases=[];
  for(const c of docs){
    const claimed=stampMillis(c.claimedAt);
    // 過去の捕獲時点ではまだ所持していた個体を、逃走後の抽選からだけ除外する。
    for(let i=pendingReleases.length-1;i>=0;i--){
      const release=pendingReleases[i];
      if(release.at>claimed)continue;
      const remain=(activeCounts.get(release.no)||0)-1;
      if(remain>0)activeCounts.set(release.no,remain);
      else activeCounts.delete(release.no);
      pendingReleases.splice(i,1);
    }
    const rewardId=claimIdOf(c);
    let no;
    if(c.catalogVersion===3 && Number.isInteger(c.pokemonNo)){
      no=c.pokemonNo;
    }else if(c.catalogVersion===2){
      // 世代解放に必要な歴代獲得種類数は、逃走によって遡って変更しない。
      const gen=generationFor(everOwned.size),max=GENERATIONS[gen].end;
      const candidates=[];
      for(let i=1;i<=max;i++)if(!activeCounts.has(i))candidates.push(i);
      no=candidates.length?candidates[hashReward(rewardId)%candidates.length]
        :1+hashReward(rewardId)%POKEDEX_TOTAL;
    }else{
      no=pokemonNoFromClaim(c); // v3.7-v3.8の従来結果を保存
    }
    result.set(rewardId,no);
    everOwned.add(no);
    activeCounts.set(no,(activeCounts.get(no)||0)+1);
    // ズル判定による取消は従来の抽選仕様を維持し、escape（逃走）だけを再抽選対象とする。
    if(c.revoked===true&&c.revokedReason==='released'){
      const released=stampMillis(c.revokedAt);
      if(released>claimed)pendingReleases.push({at:released,no});
    }
  }
  return result;
}
function pokemonMapFor(id){
  const state=model.pokemonInventories[id];
  if(state?.owned){
    const byReward=new Map(rewardClaims(id).map(c=>[claimIdOf(c),c]));
    const counts=new Map();
    for(const [key,rid] of Object.entries(state.owned)){
      const reward=byReward.get(rid);
      if(reward?.revoked===true)continue;
      const no=Number(key);
      if(Number.isInteger(no)&&no>0&&no<=POKEDEX_TOTAL)counts.set(no,1);
    }
    return counts;
  }
  // 旧版の所持情報は移行前にのみ使用する。
  const counts=new Map(),assigned=assignedPokemon(id);
  for(const claim of rewardClaims(id)){
    if(claim.revoked===true)continue;
    const no=assigned.get(claimIdOf(claim));
    if(Number.isInteger(no))counts.set(no,(counts.get(no)||0)+1);
  }
  return counts;
}

function buddyCandidates(id){
  const state=model.pokemonInventories[id];
  if(!state?.owned)return [];
  const rewards=new Map(rewardClaims(id).map(r=>[claimIdOf(r),r]));
  return Object.entries(state.owned).map(([no,rid])=>({no:Number(no),rid}))
    .filter(x=>rewards.has(x.rid)&&rewards.get(x.rid).revoked!==true).sort((a,b)=>a.no-b.no);
}
function renderBuddy(){
  const root=$('buddy-panel');if(!root)return;
  const id=isParentPage?parentFocusChild:focusChild;
  if(!model.ready||!inventoryReady(id)||!model.rewardsLoaded){
    root.innerHTML='<p class="empty">相棒の記録を読み込み中です。保護者画面で重複防止管理を確認してください。</p>';return;
  }
  const data=model.pokemonInventories[id],list=buddyCandidates(id),b=buddyProgress(data);
  if(!list.length){root.innerHTML='<p class="empty">ポケモンをゲットすると相棒を選べるよ！</p>';return;}
  const select=isParentPage?'':
    '<label class="buddy-choose">育てる相棒をえらぼう<select id="buddy-select"><option value="">相棒なし</option>'+
    list.map(x=>'<option value="'+safe(x.rid)+'" '+(x.rid===b.rewardId?'selected':'')+'>'+safe(pokemonName(x.no))+' (No.'+x.no+')</option>').join('')+
    '</select></label>';
  if(!b.no){root.innerHTML='<p>好きなポケモンを1匹選ぶと、チャレンジを通じて成長するよ。</p>'+select+
    '<p class="tiny">あとで相棒に反映できる経験値：'+(Number(data.bankedXp)||0)+' XP</p>'+
    (isParentPage?'<p class="tiny">相棒は子ども画面で選択できます。</p>':'');return;}
  const unlocked=GENERATIONS[generationFor(Object.keys(data.seen||{}).length)].end;
  const targets=EVOLUTION_TARGETS[b.no]||[];
  const lines=targets.map(to=>{
    const xp=evolutionXpRequired(to),already=!!data.owned[String(to)]||!!data.reserved[String(to)];
    const locked=to>unlocked;
    const reason=already?'所持または予約済み':locked?'世代を解放すると進化できる':b.xp<xp?'あと '+(xp-b.xp)+' XP':'進化できる！';
    return '<div class="buddy-target"><div><strong>'+safe(pokemonName(to))+'</strong><small>Lv.'+
      (Math.floor(xp/BUDDY_LEVEL_STEP)+1)+'（累計 '+xp+' XP）／'+safe(reason)+'</small></div>'+
      (isParentPage?'':'<button type="button" class="btn primary" data-buddy-evolve="'+id+':'+to+'" '+(already||locked||b.xp<xp||busy||!canOperate()?'disabled':'')+'>進化する</button>')+
      '</div>';
  }).join('');
  const currentStep=(b.xp%BUDDY_LEVEL_STEP)/BUDDY_LEVEL_STEP*100;
  root.innerHTML='<div class="buddy-profile"><div class="buddy-orb">✦</div><div class="buddy-facts"><strong>'+
    safe(pokemonName(b.no))+'</strong><small>全国図鑑 No.'+String(b.no).padStart(4,'0')+'</small>'+
    '<div class="buddy-level">Lv.'+b.level+' <span>'+b.xp+' XP</span></div>'+
    '<div class="buddy-bar"><i style="width:'+currentStep.toFixed(1)+'%"></i></div>'+
    '<small>'+(b.xp>=180?'称号：育成マスター':'次のレベルまで '+(BUDDY_LEVEL_STEP-b.xp%BUDDY_LEVEL_STEP)+' XP')+'</small></div></div>'+
    select+
    '<p class="tiny">チャレンジ承認（1～5件目）+10 XP、6件目以降 +5 XP、ゲーム・休憩または日次上限のごほうび +5 XP。相棒を変更しても経験値は残ります。</p>'+
    (lines?'<div class="buddy-evolutions"><h3>進化先</h3>'+lines+'</div>':
      '<p class="tiny">この種類は通常の進化先がありません。レベルと称号を育てよう。</p>')+
    '<p class="tiny">進化前と進化後の両方を所持できます。どちらも相棒に選べるよ。</p>';
}
async function selectBuddy(id,rid){
  if(isParentPage||!ids.includes(id)||!inventoryReady(id)||!canOperate())return;
  if(rid&&!buddyCandidates(id).some(x=>x.rid===rid))return toast('所持していないポケモンは選べません。');
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const ref=pokemonInventoryRef(id),inv=inventoryState(await tx.get(ref));
      if(rid&&!ownedSpeciesByReward(inv,rid))throw Error('そのポケモンは所持していません。');
      if((inv.buddyId||'')===rid)return;
      const banked=Math.max(0,Number(inv.bankedXp)||0),oldXp=Math.max(0,Number(inv.experience?.[rid])||0);
      tx.update(ref,{buddyId:rid,version:inv.version+1,updatedAt:dbApi.serverTimestamp(),
        ...(rid&&banked?{experience:{...(inv.experience||{}),[rid]:Math.min(1980,oldXp+banked)},bankedXp:0}:{})});
    });
    toast(rid?'相棒を変更したよ！':'相棒を外したよ。');
  });
}
async function evolveBuddy(id,no){
  if(isParentPage||!ids.includes(id)||!Number.isInteger(no)||!inventoryReady(id)||!canOperate())return;
  const start=buddyProgress(model.pokemonInventories[id]);
  if(!start.no||!(EVOLUTION_TARGETS[start.no]||[]).includes(no))return toast('進化先が正しくありません。');
  if(!confirm(pokemonName(start.no)+'を '+pokemonName(no)+'に進化させますか？\n進化前も進化後も、どちらも所持したままになります。'))return;
  await runLocked(async()=>{
    const rewardRef=dbApi.doc(dbApi.collection(db,'households',householdId,'rewards'));
    const evolutionId='evolution_'+rewardRef.id;
    const evolutionRef=dbApi.doc(db,'households',householdId,'rewards',evolutionId);
    const ev=await dbApi.runTransaction(db,async tx=>{
      const ref=pokemonInventoryRef(id);
      const [snapshot,evolutionSnapshot]=await Promise.all([tx.get(ref),tx.get(evolutionRef)]);
      const inv=inventoryState(snapshot),b=buddyProgress(inv);
      if(evolutionSnapshot.exists())throw Error('この進化報酬は既に登録されています。');
      if(b.rewardId!==start.rewardId||!(EVOLUTION_TARGETS[b.no]||[]).includes(no))throw Error('相棒の状態が変わりました。');
      if(b.xp<evolutionXpRequired(no))throw Error('経験値が足りません。');
      const max=GENERATIONS[generationFor(Object.keys(inv.seen).length)].end;
      if(no>max)throw Error('進化先の世代はまだ解放されていません。');
      if(inv.owned[String(no)]||inv.reserved[String(no)])throw Error('進化先はすでに所持・予約中です。');
      const owned={...inv.owned,[String(no)]:evolutionId};
      const history={...(inv.evolutionLog||{})},old=Array.isArray(history[b.rewardId])?history[b.rewardId]:[];
      history[b.rewardId]=[...old,{from:b.no,to:no,at:Date.now()}];
      tx.set(evolutionRef,{
        childId:id,kind:'evolution',sourceRewardId:b.rewardId,fromPokemonNo:b.no,
        catalogVersion:3,pokemonNo:no,claimedAt:dbApi.serverTimestamp(),claimedBy:uid
      });
      nextInventory(tx,ref,inv,owned,inv.reserved,{...inv.seen,[String(b.no)]:true,[String(no)]:true},
        {buddyId:evolutionId,experience:{...(inv.experience||{}),[evolutionId]:b.xp},evolutionLog:history});
      return {from:b.no,to:no};
    });
    const dlg=$('buddy-evolution-dialog');
    if(dlg){
      $('buddy-evolution-from').textContent=pokemonName(ev.from);
      $('buddy-evolution-to').textContent=pokemonName(ev.to);
      updatePokedexDialogLink('buddy-evolution-link',ev.to);
      if(!dlg.open)dlg.showModal();
    }else toast(pokemonName(ev.from)+'が'+pokemonName(ev.to)+'に進化した！');
  });
}

// v3.11.6: 5匹編成のマイチーム。プロフィールの独立フィールドのみ更新し、報酬処理は変更しない。
const TEAM_SIZE=5;
let favoriteTeamChild='older', editingTeamSlot=null;
function teamFromProfile(profile){
  const raw=Array.isArray(profile?.favoriteTeam)?profile.favoriteTeam:[];
  const seen=new Set();
  return Array.from({length:TEAM_SIZE},(_,i)=>{
    const no=raw[i];
    if(!Number.isInteger(no)||no<1||no>POKEDEX_TOTAL||seen.has(no))return 0;
    seen.add(no);return no;
  });
}
function effectiveTeamFor(id,profile=model.profiles[id]){
  const owned=pokemonMapFor(id);
  // ズル判定によって取り消された報酬はチームから非表示にする。保存した編成は消さない。
  return teamFromProfile(profile).map(no=>no&&owned.has(no)?no:0);
}
function teamAfterSelection(team,slot,no){
  if(!Number.isInteger(slot)||slot<0||slot>=TEAM_SIZE||!Number.isInteger(no)||no<0||no>POKEDEX_TOTAL)
    throw Error('チームの選択が正しくありません。');
  const next=[...team];
  if(next.length!==TEAM_SIZE)throw Error('チームの人数が正しくありません。');
  const previous=next.indexOf(no);
  if(no===0){next[slot]=0;return next;}
  // すでにチーム内にいるポケモンを選ぶと、その枠と位置を入れ替える。
  if(previous>=0&&previous!==slot)next[previous]=next[slot];
  next[slot]=no;
  return next;
}
function renderFavoriteTeam(){
  const stage=$('team-stage'),selector=$('team-child'),info=$('team-status');
  if(!stage||!selector||!info)return;
  if(!ids.includes(favoriteTeamChild))favoriteTeamChild='older';
  for(const option of selector.options)if(ids.includes(option.value))option.textContent=playerLabel(option.value);
  if(selector.value!==favoriteTeamChild)selector.value=favoriteTeamChild;
  if(!model.ready||!model.rewardsLoaded){stage.innerHTML='<p class="empty">チームをよみこみ中…</p>';info.textContent='ずかんのデータを かくにん中…';return;}
  const id=favoriteTeamChild,team=effectiveTeamFor(id),count=team.filter(Boolean).length;
  const junior=!isParentPage&&ageModeForChild(id)==='junior';
  const canEdit=!isParentPage&&canOperate()&&model.rewardsServerConfirmed&&!busy;
  $('favorite-team')?.classList.toggle('age-junior',junior);
  $('favorite-team')?.classList.toggle('team-bro',id==='younger');
  info.textContent=`${playerLabel(id)}の チーム　${count} / ${TEAM_SIZE}ひき`;
  stage.innerHTML=team.map((no,i)=>{
    const leader=i===0,role=leader?'リーダー':`メンバー ${i+1}`;
    const name=no?pokemonName(no):'あいている ばしょ';
    const hue=no?(no*37+40)%360:215;
    const inside=`<span class="team-slot-top"><span class="team-role">${leader?'★ ':''}${role}</span><span class="team-order">${pad(i+1)}</span></span>`+
       `<span class="team-portrait" style="--team-hue:${hue}"><span class="team-orb" aria-hidden="true"><i></i></span></span>`+
       `<strong class="team-pokemon-name">${safe(name)}</strong>`+
       `<span class="team-pokemon-number">${no?'No.'+String(no).padStart(4,'0'):'＋ えらぶ'}</span>`+
       (!isParentPage?`<span class="team-slot-action">${no?(junior?'いれかえる':'いれかえ'):(junior?'ここに いれる':'なかまを えらぶ')}</span>`:'');
    const className=`team-slot ${leader?'team-leader':''} ${no?'team-occupied':'team-empty'} ${junior?'team-junior':''}`;
    return isParentPage?`<article class="${className}" aria-label="${safe(role)} ${safe(name)}">${inside}</article>`:
      `<button type="button" class="${className}" data-team-slot="${i}" aria-label="${safe(role)}：${safe(name)} をいれかえる" ${canEdit?'':'disabled'}>${inside}</button>`;
  }).join('');
  if(!isParentPage){
    const note=count===0?'まずは すきな ポケモンを えらんで チームを つくろう！':
      count===TEAM_SIZE?'5ひき そろったよ！ いつでも いれかえられるよ。':'あいている ばしょを おして なかまを ふやそう！';
    info.textContent+='　・　'+note;
  }
}
function teamSearchKey(value){
  // 6歳児も入力しやすいように、ひらがな・カタカナ・全角数字を同じ条件で検索する。
  return String(value??'').normalize('NFKC').toLowerCase()
    .replace(/[\u3041-\u3096]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
}
function renderTeamPicker(){
  const dialog=$('team-picker'),list=$('team-choice-list');
  if(!dialog||!dialog.open||!list||editingTeamSlot===null)return;
  const id=favoriteTeamChild,team=effectiveTeamFor(id),current=team[editingTeamSlot],owned=[...pokemonMapFor(id).keys()].sort((a,b)=>a-b);
  const q=teamSearchKey($('team-search').value.trim());
  const options=owned.filter(no=>!q||teamSearchKey(pokemonName(no)).includes(q)||String(no).includes(q)).slice(0,80);
  $('team-picker-title').textContent=`${editingTeamSlot===0?'リーダー':`${editingTeamSlot+1}ばんめの なかま`}を えらぼう`;
  $('team-picker-caption').textContent=`ゲットした ${owned.length}しゅるいから えらべるよ。${q?'':' なまえで さがすことも できるよ。'}`;
  $('team-remove').disabled=!current||busy;
  const inTeam=new Set(team.filter(Boolean));
  list.innerHTML=options.length?options.map(no=>{
    const selected=no===current,assigned=inTeam.has(no);
    return `<button type="button" class="team-choice ${selected?'selected':''}" data-team-pick="${no}" ${busy?'disabled':''}>`+
      `<span class="team-choice-icon" aria-hidden="true">${selected?'★':'●'}</span><span class="team-choice-text"><strong>${safe(pokemonName(no))}</strong><small>No.${String(no).padStart(4,'0')} ${selected?'・いま えらんでいる':assigned?'・チームに いる':''}</small></span>`+
      `<span class="team-choice-arrow">${selected?'✓':'＋'}</span></button>`;
  }).join(''):'<p class="empty">みつからなかったよ。べつの なまえで さがしてね。</p>';
  if(owned.length>80&&!q)list.innerHTML+='<p class="tiny">たくさん いるから 80ひきずつ ひょうじしているよ。なまえで さがしてね。</p>';
}
function openTeamPicker(slot){
  if(isParentPage||!Number.isInteger(slot)||slot<0||slot>=TEAM_SIZE)return;
  if(!canOperate()||!model.rewardsServerConfirmed)return toast('チームの最新データを確認中です。');
  if(pokemonMapFor(favoriteTeamChild).size===0)return toast('まずはポケモンをゲットしてね！');
  editingTeamSlot=slot;
  $('team-search').value='';$('team-picker').showModal();renderTeamPicker();
}
async function saveTeamChoice(no){
  if(isParentPage||editingTeamSlot===null||busy)return;
  const id=favoriteTeamChild,slot=editingTeamSlot;
  if(no!==0&&!pokemonMapFor(id).has(no))return toast('ゲットしたポケモンだけえらべるよ。');
  await runLocked(async()=>{
    if(!model.rewardsServerConfirmed)throw Error('クラウドの図鑑データを確認中です。');
    let changed=false;
    await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('子どものデータが見つかりません。');
      const before=effectiveTeamFor(id,snap.data());
      const next=teamAfterSelection(before,slot,no);
      if(next.every((n,i)=>n===before[i]))return;
      tx.update(ref,{favoriteTeam:next,teamUpdatedAt:dbApi.serverTimestamp()});changed=true;
    });
    $('team-picker')?.close();editingTeamSlot=null;
    toast(changed?no===0?'チームから はずしたよ！':'マイチームを かえたよ！':'このポケモンは もう チームに いるよ！');
  });
}
// v3.13.3: ゲーム終了日（JST）を報酬日として扱う。受け取る日ではない。
function gameRewardDateLabel(day,now=Date.now()){
  const today=rewardDayIndex(now);
  if(day===today)return '今日分';
  if(day===today-1)return '昨日分';
  if(day===today-2)return '一昨日分';
  const date=new Date(day*POKEMON_DAY_MS);
  return (date.getUTCMonth()+1)+'/'+date.getUTCDate()+'分';
}
function gameRewardCandidates(id,now=Date.now()){
  const p=model.profiles[id];
  if(!p||!model.rewardsLoaded)return [];
  const claimedDays=new Set(model.rewards.filter(r=>r.childId===id && ['rest_completed','daily_limit_completed'].includes(r.kind))
    .map(r=>Number(r.dayIndex)));
  const claimedSessions=new Set(model.rewards.filter(r=>r.childId===id && r.kind==='rest_completed')
    .map(r=>r.sessionId));
  const byDay=new Map();
  for(const session of model.sessions){
    if(session.childId!==id||!session.sid||session.activityType==='video'||session.exceptionPlay===true||session.dailyMode===true
      ||session.createdBy!==uid||!honestCorrectionAllowed(session)
      ||!Number.isFinite(session.end)||!Number.isFinite(session.duration)
      ||session.duration<MIN||session.end>now||session.end<now-2*DAY
      ||claimedSessions.has(session.sid)||session.sid===p.rewardLastSessionId
      ||session.sid===p.rewardBlockedSessionId)continue;
    const day=rewardDayIndex(session.end);
    if(claimedDays.has(day))continue;
    const old=byDay.get(day);
    if(!old||session.end>old.end)byDay.set(day,session);
  }
  return [...byDay.entries()].sort(([a],[b])=>a-b)
    .map(([day,session])=>({day,session,
      ready:now>=session.end+session.duration && waitingRemaining(p,now)<=0}));
}
function dailyRewardOptions(id,now=Date.now()){
  const claimed=model.rewards.filter(r=>r.childId===id&&['rest_completed','daily_limit_completed'].includes(r.kind)).map(r=>Number(r.dayIndex));
  return availableDailyRewardDays(model.profiles[id],now,claimed).map(c=>({...c,session:{sid:'daily'}}));
}
const dailyRewardSyncs=new Map();
let dailyRewardRetryAt=0;
async function syncDailyRewardProfile(id){
  const actor=uid,house=householdId;
  if(!actor||!house||!ids.includes(id))return;
  const key=house+':'+actor+':'+id;
  if(dailyRewardSyncs.has(key))return dailyRewardSyncs.get(key);
  const ref=refProfile(id);
  const task=(async()=>{
    for(let i=0;i<9;i++){
      if(uid!==actor||householdId!==house)throw Error('ログイン状態が変わりました。');
      const changed=await dbApi.runTransaction(db,async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists())return false;
        const p=snap.data(),patch=dailyRewardAdvance(p,Date.now());
        if(!patch)return false;
        tx.update(ref,{...patch,updatedAt:dbApi.serverTimestamp()});
        return true;
      });
      if(!changed)return;
    }
    throw Error('日次報酬の同期を再確認してください。');
  })();
  dailyRewardSyncs.set(key,task);
  try{await task;}finally{if(dailyRewardSyncs.get(key)===task)dailyRewardSyncs.delete(key);}
}
function maybeSyncDailyRewards(now){
  if(busy||!canOperate()||now<dailyRewardRetryAt||document.hidden)return;
  const pending=ids.filter(id=>dailyRewardAdvance(model.profiles[id],now));
  if(!pending.length)return;
  dailyRewardRetryAt=now+30000;
  Promise.all(pending.map(syncDailyRewardProfile)).catch(e=>console.warn('daily reward sync',e));
}
function claimEligibility(id,now=Date.now()){
  const p=model.profiles[id];
  if(!p||!model.rewardsLoaded)return {ok:false,label:'図鑑を読み込み中'};
  if(rewardSuspended(p,now))return {ok:false,label:rewardSuspensionText(p,now)};
  if(p.activeStart>0||videoStartedMillis(p)>0)
    return {ok:false,label:'ゲーム・動画を終えてからチャレンジ'};
  const candidates=gameRewardCandidates(id,now),ready=[...dailyRewardOptions(id,now),...candidates.filter(c=>c.ready)].sort((a,b)=>a.day-b.day);
  if(!canOperate()||!model.rewardsServerConfirmed||!inventoryReady(id))
    return {ok:false,label:'クラウドを確認中'};
  if(ready.length)return {ok:true,label:'ポケモンをゲット！',candidates:ready};
  if(isDailyMode(p)){
    if(!Number.isInteger(p.dailyRewardCursor)||p.dailyRewardCursor<rewardDayIndex(now))return {ok:false,label:'昨日までの利用時間を確認中'};
    const yesterday=rewardDayIndex(now)-1,record=p.dailyRewardHistory?.[String(yesterday)];
    if(model.rewards.some(r=>r.childId===id&&r.kind==='daily_limit_completed'&&r.dayIndex===yesterday))return {ok:false,label:'昨日のごほうびはゲット済み！'};
    if(dailyPlayEffectiveLimit(p,now)===0)return {ok:false,label:'今日は0分のため、今日のごほうびはお休みだよ。'};
    if(record?.limitMinutes===0)return {ok:false,label:'昨日は0分でごほうびはお休み。今日はまたチャレンジ！'};
    if(record&&!record.eligible&&yesterday>=p.dailyRewardFromDay)return {ok:false,label:'昨日は上限を超えました。今日はまたチャレンジ！'};
    return {ok:false,label:p.dailyBonusFromDay>0?(p.dailyBonusFromDay>rewardDayIndex(now)?'時間ボーナスは明日の利用分から。上限を守るとポケモン＋5 XP！':'上限を守ってポケモン＋5 XP！ 残り25％で＋5、50％で＋10 XPのボーナス。'):'1日の上限を守ったら、翌日にポケモン＋5 XP！'};
  }
  if(candidates.length)return {ok:false,label:isDailyMode(p)?'報酬を受け取れる時刻まで待とう（利用枠内なら遊べます）':'おやすみを守ったらゲット！'};
  if(model.rewards.some(r=>r.childId===id&&r.kind==='rest_completed'&&Number(r.dayIndex)===rewardDayIndex(now)))
    return {ok:false,label:'きょうのゲーム報酬はゲット済み'};
  return {ok:false,label:'ゲームと休憩を守ったらチャレンジ'};
}
function rewardActionFor(id,now=Date.now()){
  const state=claimEligibility(id,now),junior=!isParentPage&&ageModeForChild(id,now)==='junior';
  const caption=isDailyMode(model.profiles[id])?'🎁 じかんの やくそく':junior?'🎁 ゲームと おやすみの ごほうび':'🎁 ゲーム・休憩のごほうび';
  const simpleMessages={
    '図鑑を読み込み中':'ずかんを よんでいるよ',
    'きょうのゲーム報酬はゲット済み':'きょうの ポケモンは もう もらったよ',
    'ゲームと休憩を守ったらチャレンジ':'ゲームを やめて、おやすみ したら もらえるよ',
    'このゲームのごほうびは おやすみ':'こんかいの ポケモンは おやすみ',
    '次のゲームと休憩でチャレンジ':'つぎの ゲームの あとに チャレンジ！',
    'ゲーム・動画を終えてからチャレンジ':'ゲームや どうがを やめてからね',
    'おやすみを守ったらゲット！':'おやすみ が おわったら ゲット！',
    'クラウドを確認中':'つながるのを まってね'
  };
  const stateLabel=junior?(simpleMessages[state.label]||state.label):state.label;
  if(!isParentPage&&state.ok){
    const buttons=state.candidates.map(({day,session,record})=>{
      const label=gameRewardDateLabel(day,now);
      const text=junior?label+'の ポケモンを ゲット！':label+'のポケモンをゲット！';
      if(record)return `<div class="daily-reward-card"><small>${safe(label)}：上限 ${record.limitMinutes}分 ／ 合計 ${safe(brief(record.usedMs))}<br>ゲーム ${safe(brief(Math.max(0,record.usedMs-record.videoMs)))} ／ 動画 ${safe(brief(record.videoMs))}<br>残した時間 ${safe(brief(Math.max(0,record.limitMinutes*MIN-record.usedMs)))}<br>相棒 +${dailyRewardXp(record)} XP${record.bonusXp?"（時間ボーナス +"+record.bonusXp+" XP）":""}</small><button class="btn pokemon-claim" data-daily-reward-claim="${id}:${day}" ${busy?'disabled':''}>${safe(text)}</button></div>`;
      return `<button class="btn pokemon-claim" data-pokemon-claim="${id}:${day}:${safe(session.sid)}" ${busy?'disabled':''}>${safe(text)}</button>`;
    }).join('');
    return `<div class="pokemon-reward-action"><span>${caption}</span><div class="pokemon-reward-day-actions">${buttons}</div></div>`;
  }
  if(isParentPage&&state.ok){const days=state.candidates.filter(c=>c.record);if(days.length)return `<div class="pokemon-reward-action"><span>🎁 日次上限のごほうび</span><small>${days.map(c=>safe(gameRewardDateLabel(c.day,now))+'：'+safe(brief(c.record.usedMs))+'／'+c.record.limitMinutes+'分／相棒 +'+dailyRewardXp(c.record)+' XP（受取待ち）').join('<br>')}</small></div>`;}
  return `<div class="pokemon-reward-action"><span>${caption}</span><small>${safe(stateLabel)}</small></div>`;
}
// v3.17.0: Self-reported forgotten starts are never penalized.
// Only a parent's explicit confirmation counts once per recorded play, for 30 days.
const retroCollection=()=>dbApi.collection(db,'households',householdId,'retroReports');
const retroRef=id=>dbApi.doc(db,'households',householdId,'retroReports',id);
function renderRetroAdmin(){
  const kid=$('retro-kid-summary');
  if(kid){
    if(!model.retroReportsLoaded)kid.textContent='きろくを かくにんちゅう…';
    else {
      const now=Date.now(),id=focusChild;
      const own=model.retroReports.filter(x=>x.childId===id&&x.source==='self'&&
        x.reviewStatus!=='counted'&&stampMillis(x.reportedAt)>=now-30*DAY).length;
      const noticed=unresolvedNotices(model.retroReports,id,now).length;
      kid.textContent='じぶんから つたえた '+own+'かい ／ おうちのひとと かくにんした '+noticed+'かい（30にちかん）';
    }
  }
  const root=$('retro-report-list'),summary=$('retro-report-summary');
  if(!isParentPage||!root||!summary)return;
  if(!model.retroReportsLoaded){summary.textContent='開始忘れの申告履歴を確認中…';root.innerHTML='<p class="empty">クラウドを確認中…</p>';return;}
  const now=Date.now(),fresh=model.retroReports.filter(x=>stampMillis(x.reportedAt)>=now-30*DAY);
  summary.innerHTML=displayIds().map(id=>{
    const self=fresh.filter(x=>x.childId===id&&x.source==='self'&&x.reviewStatus!=='counted').length;
    const counted=unresolvedNotices(model.retroReports,id,now).length;
    return '<div class="retro-count"><strong>'+safe(playerLabel(id))+'</strong><span>自主申告 '+self+'件 ／ 指摘 '+counted+' / '+RETRO_PENALTY_THRESHOLD+'回</span></div>';
  }).join('');
  const pending=model.retroReports.filter(x=>x.reviewStatus==='pending');
  const reviewed=model.retroReports.filter(x=>x.reviewStatus!=='pending').slice(0,25);
  const retroHtml=x=>{
    const type=x.source==='self'?'自分からの申告':'保護者に言われて申告';
    const status={pending:'未確認',acknowledged:'自主申告を確認',counted:'指摘あり',excused:'事情を確認・免除'}[x.reviewStatus]||'確認中';
    const locked=!!x.penaltyEventId||busy||!canOperate()||!model.retroReportsServerConfirmed;
    const controls=x.penaltyEventId?'<small>指摘3回による対応済み</small>':
      '<div class="retro-review-actions">'+
      (x.reviewStatus!=='acknowledged'?'<button class="btn outline" data-retro-review="'+safe(x.reportId)+':acknowledged" '+(locked?'disabled':'')+'>自主申告として確認</button>':'')+
      (x.reviewStatus!=='counted'?'<button class="btn outline" data-retro-review="'+safe(x.reportId)+':counted" '+(locked?'disabled':'')+'>保護者の指摘として1回</button>':'')+
      (x.reviewStatus!=='excused'?'<button class="btn outline" data-retro-review="'+safe(x.reportId)+':excused" '+(locked?'disabled':'')+'>今回は免除</button>':'')+'</div>';
    return '<article class="retro-record"><div><strong>'+safe(playerLabel(x.childId))+'</strong> · '+safe(type)+'</div>'+
      '<small>'+safe(dateTime(stampMillis(x.reportedAt)))+' ／ '+safe(status)+'</small>'+
      '<p>最初に申告した開始時刻：'+safe(dateTime(x.actualStartMs))+'</p>'+controls+'</article>';
  };
  root.innerHTML=pending.map(retroHtml).join('')||'<p class="empty">未確認の申告はありません。</p>';
  if($('retro-pending-count'))$('retro-pending-count').textContent=pending.length+'件';
  if($('retro-reviewed-list'))$('retro-reviewed-list').innerHTML=reviewed.map(retroHtml).join('')||'<p class="empty">対応済みの申告はありません。</p>';
  const thresholds=ids.filter(id=>unresolvedNotices(model.retroReports,id,now).length>=RETRO_PENALTY_THRESHOLD);
  if(thresholds.length){
    root.insertAdjacentHTML('afterbegin',thresholds.map(id=>{
      const owned=releaseCandidatesFor(id).length;
      const disabled=busy||!canOperate()||!model.retroReportsServerConfirmed||
        !model.rewardsServerConfirmed||!model.pokemonReleaseServerConfirmed||!inventoryReady(id);
      return '<section class="retro-threshold" role="status"><strong>'+safe(playerLabel(id))+'：指摘が3回になりました</strong>'+
        '<p>30日以内の指摘を3件確認しました。事情を確認してから判断してください。自動でポケモンは逃げません。</p>'+
        (owned?'<button type="button" class="btn finish" data-retro-penalty="'+id+'" '+(disabled?'disabled':'')+'>ランダムで1匹逃がす</button>':'<p>現在の所持ポケモンは0匹です。</p>')+
        '<button type="button" class="btn outline" data-retro-penalty-excuse="'+id+'" '+(busy||!canOperate()?'disabled':'')+'>今回は免除する</button></section>';
    }).join(''));
  }
}
async function reviewRetroReport(reportId,reviewStatus){
  if(!isParentPage||busy||!['acknowledged','counted','excused'].includes(reviewStatus))return;
  const item=model.retroReports.find(x=>x.reportId===reportId);
  if(!item||item.penaltyEventId)return;
  const action={acknowledged:'自主申告として確認',counted:'保護者の指摘として1回加算',excused:'今回は免除'}[reviewStatus];
  if(!confirm(playerLabel(item.childId)+'の開始忘れを「'+action+'」として記録しますか？'))return;
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const ref=retroRef(reportId),snap=await tx.get(ref);
      if(!snap.exists()||snap.data().penaltyEventId)throw Error('すでに別の対応が行われています。');
      if(snap.data().reviewStatus===reviewStatus)throw Error('すでに確認済みです。');
      tx.update(ref,{reviewStatus,reviewedAt:dbApi.serverTimestamp(),reviewedBy:uid});
    });
    toast(action+'を記録しました。');
  });
}
async function excuseRetroPenalty(id){
  if(!isParentPage||!ids.includes(id))return;
  const list=availablePenalty(model.retroReports,id);
  if(list.length!==RETRO_PENALTY_THRESHOLD)return toast('最新の指摘回数を確認してください。');
  const chosen=list[list.length-1];
  await reviewRetroReport(chosen.reportId,'excused');
}
async function applyRetroPenalty(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  if(!model.retroReportsServerConfirmed||!model.rewardsServerConfirmed||!model.pokemonReleaseServerConfirmed||!inventoryReady(id))
    return toast('クラウドの最新情報を確認中です。');
  const reports=availablePenalty(model.retroReports,id);
  if(reports.length!==RETRO_PENALTY_THRESHOLD)return toast('30日以内の未処理の指摘が3件必要です。');
  const choices=releaseCandidatesFor(id);
  if(!choices.length)return toast('現在の所持ポケモンがありません。今回は免除を選択してください。');
  if(!confirm(playerLabel(id)+'について30日以内の指摘3件を確認しましたか？\nランダムで所持ポケモンを1匹逃がします。元に戻せません。実行しますか？'))return;
  const choice=chooseRandomPokemon(choices,1)[0];
  const eventRef=dbApi.doc(dbApi.collection(db,'households',householdId,'pokemonReleases'));
  const rewardRef=dbApi.doc(db,'households',householdId,'rewards',choice.rewardId);
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const profileRef=refProfile(id),inventoryRef=pokemonInventoryRef(id);
      const notices=reports.map(x=>retroRef(x.reportId));
      const [profileSnap,invSnap,rewardSnap,...reportSnaps]=await Promise.all([
        tx.get(profileRef),tx.get(inventoryRef),tx.get(rewardRef),...notices.map(ref=>tx.get(ref))
      ]);
      if(!profileSnap.exists()||!rewardSnap.exists()||rewardSnap.data().childId!==id||rewardSnap.data().revoked===true)
        throw Error('最新のポケモン所持記録が一致しません。');
      const inventory=inventoryState(invSnap),profile=profileSnap.data(),now=Date.now();
      if(inventory.owned[String(choice.no)]!==choice.rewardId)throw Error('ポケモンの所持状態が変わりました。');
      if(reportSnaps.some(snap=>!snap.exists()||snap.data().childId!==id||
        snap.data().reviewStatus!=='counted'||snap.data().penaltyEventId||
        stampMillis(snap.data().reviewedAt)<now-30*DAY))
        throw Error('指摘3件の状態が変わりました。もう一度確認してください。');
      const newOwned={...inventory.owned};delete newOwned[String(choice.no)];
      nextInventory(tx,inventoryRef,inventory,newOwned,inventory.reserved,inventory.seen,
        inventory.buddyId===choice.rewardId?{buddyId:''}:{});
      const remaining=new Set(Object.keys(newOwned).map(Number));
      const oldTeam=teamFromProfile(profile),newTeam=oldTeam.map(no=>no&&remaining.has(no)?no:0);
      tx.update(rewardRef,{revoked:true,revokedReason:'released',revokedAt:dbApi.serverTimestamp(),
        revokedBy:uid,releaseEventId:eventRef.id});
      const details=[{rewardId:choice.rewardId,no:choice.no,name:pokemonName(choice.no)}];
      tx.set(eventRef,{childId:id,createdBy:uid,createdAt:dbApi.serverTimestamp(),
        reason:'retro_three_notices',triggerReports:reports.map(x=>x.reportId),
        rewardIds:[choice.rewardId],pokemon:details,count:1});
      for(const ref of notices)tx.update(ref,{penaltyEventId:eventRef.id});
      const changes={pokemonLastReleaseEventId:eventRef.id,updatedAt:dbApi.serverTimestamp()};
      if(newTeam.some((v,i)=>v!==oldTeam[i])){changes.favoriteTeam=newTeam;changes.teamUpdatedAt=dbApi.serverTimestamp();}
      tx.update(profileRef,changes);
      appendAudit(tx,'pokemon_release',id,'開始忘れ指摘が30日以内に3回',
        pokemonName(choice.no)+'がランダムで1匹逃げた',eventRef.id);
    });
    toast(playerLabel(id)+'の開始忘れ指摘3回により、'+pokemonName(choice.no)+'が逃げました。');
    renderRetroAdmin();renderReleaseAdmin();
  });
}

/* Manual release of 1–5 captured Pokemon without deleting historic claims. */
const releaseSeenFallback=new Set();
let pokemonReleasePending=null;
function releaseCandidatesFor(id){
  const state=model.pokemonInventories[id];
  if(state?.owned){
    const rewardById=new Map(rewardClaims(id).map(r=>[claimIdOf(r),r]));
    return Object.entries(state.owned).filter(([,rid])=>rewardById.has(rid)&&rewardById.get(rid).revoked!==true)
      .map(([no,rewardId])=>({rewardId,no:Number(no)}))
      .filter(v=>Number.isInteger(v.no)&&v.no>0&&v.no<=POKEDEX_TOTAL);
  }
  const assigned=assignedPokemon(id);
  return rewardClaims(id).filter(c=>c.revoked!==true).map(c=>({
    rewardId:claimIdOf(c),no:assigned.get(claimIdOf(c))
  })).filter(c=>Number.isInteger(c.no)&&c.no>0&&c.no<=POKEDEX_TOTAL);
}
function legacyRecoveryCandidatesFor(id,state=model.pokemonInventories[id]){
  // A Pokémon deliberately released after an old-data repair must not be resurrected.
  const released=rewardClaims(id).filter(r=>r.kind==='evolution_restore'
    && r.revoked===true&&r.revokedReason==='released').map(r=>Number(r.pokemonNo));
  return legacyEvolutionRecoveryCandidates(state,POKEDEX_TOTAL,released);
}
function renderReleaseAdmin(){
  const root=$('pokemon-release-actions');if(!root||!isParentPage)return;
  if(!model.rewardsLoaded||!model.ready){root.textContent='ポケモンの獲得記録を読み込み中…';return;}
  const statusNode=$('pokemon-inventory-status');
  if(statusNode){const errors=ids.map(id=>model.inventoryError[id]).filter(Boolean);
    statusNode.textContent=errors.length?errors.join(' ／ '):ids.every(inventoryReady)?'重複防止管理は有効です。':'重複防止データを確認中です。保護者画面で初回移行します。';}
  const previousCounts=new Map([...root.querySelectorAll('[data-pokemon-release-count]')].map(el=>[el.dataset.pokemonReleaseCount,Number(el.value)]));
  root.innerHTML=displayIds().map(id=>{
    const count=releaseCandidatesFor(id).length;
    const options=releaseCountOptions(count);
    const selected=options.includes(previousCounts.get(id))?previousCounts.get(id):1;
    const recoveries=legacyRecoveryCandidatesFor(id);
    const recoveryDisabled=busy||!inventoryReady(id)||!model.rewardsServerConfirmed||!canOperate();
    const disabled=count===0||busy||!inventoryReady(id)||!model.rewardsServerConfirmed||!model.pokemonReleaseServerConfirmed||!canOperate();
    return '<div class="pokemon-release-person"><div><strong>'+safe(playerLabel(id))+'</strong><small>いま持っている：'+count+'匹</small></div>'+
      '<div class="pokemon-release-controls"><label for="pokemon-release-count-'+id+'">逃がす匹数</label>'+
      '<select id="pokemon-release-count-'+id+'" data-pokemon-release-count="'+id+'" aria-label="'+safe(playerLabel(id))+'の逃がす匹数" '+(disabled?'disabled':'')+'>'+
      [1,2,3,4,5].map(n=>'<option value="'+n+'" '+(n===selected?'selected ':'')+(!options.includes(n)?'disabled':'')+'>'+n+'匹</option>').join('')+'</select>'+
      '<button type="button" class="btn outline" data-pokemon-release="'+id+'" '+(disabled?'disabled':'')+'>逃がす</button></div>'+
      (recoveries.length?'<button type="button" class="btn outline" data-evolution-recover="'+id+'" '+(recoveryDisabled?'disabled':'')+'>旧進化元 '+recoveries.length+'匹を復元</button>':'')+'</div>';
  }).join('');
}
async function recoverLegacyEvolution(id){
  if(!isParentPage||!ids.includes(id)||!canOperate()||!inventoryReady(id)||!model.rewardsServerConfirmed)return;
  const list=legacyRecoveryCandidatesFor(id);
  if(!list.length)return toast('復元対象の進化元はありません。');
  const names=list.map(c=>pokemonName(c.no)).join('、');
  if(!confirm(playerLabel(id)+'の以前の進化で未所持になった '+list.length+'匹（'+names+'）を復元しますか？\n逃がしたポケモンは復元しません。'))return;
  await runLocked(async()=>{
    let restored=0;
    for(const candidate of list){
      const rewardRef=dbApi.doc(dbApi.collection(db,'households',householdId,'rewards'));
      const restoredId='evo_restore_'+rewardRef.id;
      const restoredRef=dbApi.doc(db,'households',householdId,'rewards',restoredId);
      await dbApi.runTransaction(db,async tx=>{
        const invRef=pokemonInventoryRef(id);
        const sourceRef=dbApi.doc(db,'households',householdId,'rewards',candidate.sourceRewardId);
        const [snap,sourceSnap]=await Promise.all([tx.get(invRef),tx.get(sourceRef)]);
        const inv=inventoryState(snap);
        if(!sourceSnap.exists()||sourceSnap.data().childId!==id||sourceSnap.data().revoked===true)
          throw Error('進化元の獲得記録が無効です。');
        const eligible=legacyRecoveryCandidatesFor(id,inv)
          .some(c=>c.no===candidate.no&&c.sourceRewardId===candidate.sourceRewardId);
        if(!eligible)throw Error('復元状況が変更されています。最新画面で確認してください。');
        nextInventory(tx,invRef,inv,{...inv.owned,[String(candidate.no)]:restoredId},inv.reserved,inv.seen);
        tx.set(restoredRef,{childId:id,kind:'evolution_restore',sourceRewardId:candidate.sourceRewardId,
          catalogVersion:3,pokemonNo:candidate.no,claimedAt:dbApi.serverTimestamp(),claimedBy:uid});
      });
      restored++;
    }
    toast(playerLabel(id)+'の旧進化元を '+restored+'匹復元しました。');
  });
}
async function releasePokemon(id,requestedCount){
  if(!isParentPage||!ids.includes(id)||!canOperate()||!model.rewardsServerConfirmed||!model.pokemonReleaseServerConfirmed)return;
  const choices=releaseCandidatesFor(id);
  if(!inventoryReady(id))return toast('ポケモン管理情報を確認中です。');
  if(!choices.length)return toast('所持ポケモンがありません。');
  if(!releaseCountOptions(choices.length).includes(requestedCount))return toast('所持数の範囲で1〜5匹を選択してください。');
  if(!confirm(playerLabel(id)+'のポケモンをランダムで'+requestedCount+'匹逃がします。\n図鑑・相棒・チームにも反映され、元には戻せません。実行しますか？'))return;
  await runLocked(async()=>{
    const selected=chooseRandomPokemon(choices,requestedCount);
    const details=selected.map(c=>({rewardId:c.rewardId,no:c.no,name:pokemonName(c.no)}));
    const eventRef=dbApi.doc(dbApi.collection(db,'households',householdId,'pokemonReleases'));
    const refList=selected.map(c=>dbApi.doc(db,'households',householdId,'rewards',c.rewardId));
    const priorMarker=model.profiles[id]?.pokemonLastReleaseEventId||'';
    await dbApi.runTransaction(db,async tx=>{
      const profileRef=refProfile(id),invRef=pokemonInventoryRef(id);
      const [profileSnap,invSnap,...rewardSnaps]=await Promise.all([tx.get(profileRef),tx.get(invRef),...refList.map(ref=>tx.get(ref))]);
      const inventory=inventoryState(invSnap);
      if(!profileSnap.exists())throw Error('プロフィールがありません。');
      const profile=profileSnap.data();
      if((profile.pokemonLastReleaseEventId||'')!==priorMarker)
        throw Error('別の操作で所持状況が変わりました。画面を確認してやり直してください。');
      for(let i=0;i<selected.length;i++){
        if(!rewardSnaps[i].exists()||rewardSnaps[i].data().childId!==id||rewardSnaps[i].data().revoked===true)
          throw Error('獲得記録が更新されました。もう一度確認してください。');
      }
      const taken=new Set(selected.map(c=>c.rewardId));
      const newOwned={...inventory.owned};
      for(const c of selected){
        if(newOwned[String(c.no)]!==c.rewardId)throw Error('最新の所持データと一致しません。再表示してください。');
        delete newOwned[String(c.no)];
      }
      nextInventory(tx,invRef,inventory,newOwned,inventory.reserved,inventory.seen,
        selected.some(c=>c.rewardId===inventory.buddyId)?{buddyId:''}:{});
      const remaining=new Set(choices.filter(c=>!taken.has(c.rewardId)).map(c=>c.no));
      const oldTeam=teamFromProfile(profile);
      const newTeam=oldTeam.map(no=>no&&remaining.has(no)?no:0);
      for(const ref of refList)tx.update(ref,{
        revoked:true,revokedReason:'released',revokedAt:dbApi.serverTimestamp(),revokedBy:uid,releaseEventId:eventRef.id
      });
      tx.set(eventRef,{
        childId:id,createdBy:uid,createdAt:dbApi.serverTimestamp(),reason:'rules_violation',
        rewardIds:selected.map(c=>c.rewardId),pokemon:details,count:selected.length
      });
      const changes={pokemonLastReleaseEventId:eventRef.id,updatedAt:dbApi.serverTimestamp()};
      if(newTeam.some((n,i)=>n!==oldTeam[i])){
        changes.favoriteTeam=newTeam;changes.teamUpdatedAt=dbApi.serverTimestamp();
      }
      tx.update(profileRef,changes);
      appendAudit(tx,'pokemon_release',id,'所持ポケモンから'+selected.length+'匹',
        details.map(c=>c.name).join('・')+' が逃げた',eventRef.id);
    });
    toast(playerLabel(id)+'：'+details.map(c=>c.name).join('、')+'が逃げていきました。');
    const countInput=$('pokemon-release-count-'+id);if(countInput)countInput.value='1';
    renderReleaseAdmin();
  });
}
function releaseSeenKey(){return 'asobu-yasumu-release-seen-'+householdId;}
function readSeenReleases(){
  try{
    const items=JSON.parse(localStorage.getItem(releaseSeenKey())||'[]');
    return Array.isArray(items)?items.filter(x=>typeof x==='string'):[];
  }catch{return [...releaseSeenFallback];}
}
function markReleaseSeen(eventId){
  const ids=[...new Set([...readSeenReleases(),eventId])].slice(-200);
  releaseSeenFallback.add(eventId);
  try{localStorage.setItem(releaseSeenKey(),JSON.stringify(ids));}catch{}
}
function showReleaseNotice(){
  const dialog=$('pokemon-release-dialog');
  if(isParentPage||!dialog||dialog.open||document.hidden||!model.pokemonReleaseServerConfirmed||!model.ready)return;
  const seen=new Set([...readSeenReleases(),...releaseSeenFallback]);
  const cutoff=Date.now()-30*DAY;
  const next=[...model.pokemonReleaseEvents].reverse().find(e=>
    !seen.has(e.eventId)&&stampMillis(e.createdAt)>=cutoff&&ids.includes(e.childId));
  if(!next)return;
  pokemonReleasePending=next.eventId;
  $('pokemon-release-title').textContent=playerLabel(next.childId)+'へ おしらせ';
  const pokemon=Array.isArray(next.pokemon)?next.pokemon:[];
  $('pokemon-release-message').textContent=next.reason==='retro_three_notices'?'開始忘れを3回指摘されたので、ポケモンが1ぴき たびに でたよ。':'ポケモンが '+pokemon.length+'ひき、たびに でたよ。';
  $('pokemon-release-names').textContent=pokemon.map(p=>p.name||pokemonName(p.no)).join('・');
  dialog.showModal();
}
function acknowledgeRelease(){
  if(!pokemonReleasePending)return;
  markReleaseSeen(pokemonReleasePending);
  pokemonReleasePending=null;
  $('pokemon-release-dialog')?.close();
  showReleaseNotice();
}

// Child navigation is fail-closed until the latest parent setting is confirmed.
function officialPokedexAllowed(){
  return canOpenOfficialPokedex({isParent:isParentPage,authenticated:!!uid,confirmed:model.settingsServerConfirmed,online:navigator.onLine,enabled:model.settings.allowKidPokedexLinks});
}
function updatePokedexDialogLink(id,no){
  const link=$(id);if(!link)return;
  if(Number.isInteger(no)&&no>=1&&no<=POKEDEX_TOTAL)link.dataset.pokemonNo=String(no);
  const number=Number(link.dataset.pokemonNo);
  const allowed=officialPokedexAllowed()&&Number.isInteger(number)&&number>=1&&number<=POKEDEX_TOTAL;
  link.hidden=!allowed;
  if(allowed)link.href=officialPokedexUrl(number);
  else link.removeAttribute('href');
}
let lastPokedexLinkAccess=null;
function syncPokedexLinkAccess(){
  const allowed=officialPokedexAllowed();
  if(allowed===lastPokedexLinkAccess)return;
  lastPokedexLinkAccess=allowed;
  updatePokedexDialogLink('pokemon-result-link');
  updatePokedexDialogLink('buddy-evolution-link');
  if(model.ready){renderPokedex();renderEffortCalendar();}
}
function renderPokedex(){
  const target=$('pokedex-grid');if(!target)return;
  const select=$('pokedex-child'),filter=$('pokedex-filter');
  if(!ids.includes(select.value))select.value=displayIds()[0];
  for(const option of select.options)if(ids.includes(option.value))option.textContent=playerLabel(option.value);
  if(!model.rewardsLoaded){target.innerHTML='<p class="empty">図鑑を読み込み中…</p>';return;}
  const id=select.value,map=pokemonMapFor(id),inventory=model.pokemonInventories[id];
  const registered=new Set(inventory?.seen?Object.keys(inventory.seen).map(Number):[...map.keys()]);
  if(!isParentPage)$('pokemon-collection')?.classList.toggle('age-junior',ageModeForChild(id)==='junior');
  const unique=map.size,registeredCount=registered.size;
  const genIndex=generationFor(registeredCount),max=GENERATIONS[genIndex].end;
  $('pokedex-summary').textContent=`所持：${unique}匹　・　図鑑登録：${registeredCount} / ${POKEDEX_TOTAL}種類`;
  $('pokedex-progress').style.width=`${(registeredCount/POKEDEX_TOTAL*100).toFixed(2)}%`;
  const next=GENERATIONS[genIndex+1];
  $('pokedex-milestone').textContent=next
    ? `${GENERATIONS[genIndex].name}まで解放中（No.001〜${max}）。次の${next.name}まであと${Math.max(0,next.needed-registeredCount)}種類`
    : '第9世代まで解放中！ 全1,025匹を目指そう';
  const currentFilter=filter.value;
  const entries=[],linksAllowed=officialPokedexAllowed();
  // 初期描画負荷を抑えるため、全件表示でも現在解放中の番号まで。
  for(let no=1;no<=max;no++){
    const count=map.get(no)||0,seen=registered.has(no);
    if(currentFilter==='owned'&&!count)continue;
    if(currentFilter==='seen'&&!seen)continue;
    const name=pokemonName(no),label=`No.${String(no).padStart(4,'0')}`;
    if(count||seen){
      const tag=linksAllowed?'a':'div';
      const attrs=linksAllowed?` data-pokedex-link href="${officialPokedexUrl(no)}" target="_blank" rel="noopener noreferrer"`:'';
      const state=count?'所持中':'登録済み';
      entries.push(`<${tag} class="pokedex-entry ${count?'caught':'registered'}"${attrs} aria-label="${safe(name)}：${state}"><span class="pokedex-number">${label}</span><span class="pokedex-mark">${count?'★':'✓'}</span><strong>${safe(name)}</strong><small>${count?(linksAllowed?'所持中・公式ずかん':'所持中'):'登録済み・現在未所持'}</small></${tag}>`);
    }
    else entries.push(`<div class="pokedex-entry locked" aria-label="${label} 未発見"><span class="pokedex-number">${label}</span><span class="pokedex-mark">？</span><strong>？？？</strong><small>まだ見つけていない</small></div>`);
  }
  target.innerHTML=entries.join('')||'<p class="empty">まだポケモンをゲットしていません。ゲームの休憩や今日のチャレンジでゲットしよう！</p>';
  renderProvisionalPokedex(id);
  $('pokedex-note').textContent=(model.rewardsServerConfirmed?'図鑑データはクラウドで同期しています。':'オフラインまたは同期確認中のため、獲得操作は停止しています。')
    +(!isParentPage&&!linksAllowed?' 公式ずかんへのリンクは利用できません。':'')
    +' 新しいポケモンの日本語名は外部データから読み込むため、通信環境によっては番号のみ表示されます。';
}
function renderProvisionalPokedex(id){
  const root=$('pokedex-provisional');if(!root)return;
  const pending=model.activityRequests.filter(r=>r.childId===id&&r.status==='pending'&&Number(r.candidateNo)>0);
  if(!pending.length){root.innerHTML='';return;}
  root.innerHTML='<h3>⏳ 仮ゲット（保護者の確認待ち）</h3><div class="provisional-grid">'+pending.map(r=>{
    const no=Number(r.candidateNo),pokemon=Number.isInteger(no)&&no>0?`${safe(pokemonName(no))}（No.${String(no).padStart(4,'0')}）`:'ポケモンは承認時に決まります';
    return `<div class="provisional-card"><strong>${pokemon}</strong><small>${safe(activityKindLabel(r.activityKind))}・確認待ち</small><small>まだ正式な図鑑には入りません</small></div>`;
  }).join('')+'</div>';
}
function announcePokemon(id,number){
  const dialog=$('pokemon-result');if(!dialog)return;
  $('pokemon-result-title').textContent=`${playerLabel(id)}、新しいポケモンをゲット！`;
  $('pokemon-result-name').textContent=pokemonName(number);
  $('pokemon-result-number').textContent=`全国図鑑 No.${String(number).padStart(4,'0')}`;
  updatePokedexDialogLink('pokemon-result-link',number);
  if(!dialog.open)dialog.showModal();
}
async function claimDailyLimitReward(id,day){
  if(isParentPage||!ids.includes(id)||!Number.isInteger(day))return;
  if(!claimEligibility(id).candidates?.some(c=>c.day===day&&c.record))return toast('ごほうびを確認してください。');
  await runLocked(async()=>{
    const ref=refProfile(id),reward=rewardRef(id,day),invRef=pokemonInventoryRef(id);
    const no=await dbApi.runTransaction(db,async tx=>{
      const [pSnap,rSnap,invSnap]=await Promise.all([tx.get(ref),tx.get(reward),tx.get(invRef)]);
      if(!pSnap.exists()||rSnap.exists())throw Error('ごほうびの状態が変わりました。');
      const p=pSnap.data(),record=p.dailyRewardHistory?.[String(day)],today=rewardDayIndex();
      if(!record?.eligible||day>=today||day<today-7||record.usedMs>record.limitMinutes*MIN
          ||p.activeStart>0||videoStartedMillis(p)>0||rewardSuspended(p))throw Error('この日の報酬は受け取れません。');
      const inventory=inventoryState(invSnap),no=chooseUniquePokemon(inventory,reward.id),xp=dailyRewardXp(record);
      nextInventory(tx,invRef,inventory,{...inventory.owned,[String(no)]:reward.id},inventory.reserved,
        {...inventory.seen,[String(no)]:true},buddyXpUpdate(inventory,xp));
      tx.update(ref,{dailyRewardLastClaimDay:day,updatedAt:dbApi.serverTimestamp()});
      tx.set(reward,{childId:id,dayIndex:day,kind:'daily_limit_completed',catalogVersion:3,pokemonNo:no,
        limitMinutes:record.limitMinutes,usedMs:record.usedMs,videoMs:record.videoMs,
        ...(record.bonusXp?{bonusXp:record.bonusXp}:{}),claimedBy:uid,claimedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'pokemon_claim',id,gameRewardDateLabel(day)+'・上限達成','ポケモン獲得＋相棒'+xp+' XP',reward.id);
      return no;
    });
    announcePokemon(id,no);
  });
}
async function claimPokemon(id,gameDay,sessionId){
  if(isParentPage||!ids.includes(id)||!Number.isInteger(gameDay)||!sessionId)return;
  const eligible=claimEligibility(id);
  if(!eligible.ok)return toast(eligible.label);
  const candidate=eligible.candidates.find(c=>c.day===gameDay&&c.session.sid===sessionId);
  if(!candidate)return toast('その日の報酬状況が変わりました。画面を更新してください。');
  await runLocked(async()=>{
    const ref=refProfile(id),reward=rewardRef(id,gameDay),invRef=pokemonInventoryRef(id);
    const result=await dbApi.runTransaction(db,async tx=>{
      const [pSnap,rewardSnap,invSnap,sSnap]=await Promise.all([
        tx.get(ref),tx.get(reward),tx.get(invRef),tx.get(dbApi.doc(sessionsRef(),sessionId))
      ]);
      const inventory=inventoryState(invSnap);
      if(!pSnap.exists())throw Error('プロフィールを取得できません。');
      if(rewardSnap.exists())throw Error('その日のポケモンはすでにゲット済みです。');
      if(!sSnap.exists())throw Error('ゲーム記録が見つかりません。');
      const p=pSnap.data(),session=sSnap.data(),now=Date.now();
      if(!Number.isInteger(gameDay)||rewardDayIndex(session.end)!==gameDay
        ||gameDay>rewardDayIndex(now)||session.childId!==id||session.activityType==='video'||session.exceptionPlay===true||session.dailyMode===true
        ||session.createdBy!==uid||!honestCorrectionAllowed(session)||session.duration<MIN
        ||session.end>now||session.end<now-2*DAY||now<session.end+session.duration
        ||sessionId===p.rewardLastSessionId||sessionId===p.rewardBlockedSessionId
        ||rewardSuspended(p,now)||p.activeStart>0||videoStartedMillis(p)>0
        ||p.restUntil>now||waitingRemaining(p,now)>0||cycleUsedMs(p)>0)
        throw Error('このゲーム記録は報酬対象外です。');
      const no=chooseUniquePokemon(inventory,reward.id);
      nextInventory(tx,invRef,inventory,
        {...inventory.owned,[String(no)]:reward.id},inventory.reserved,
        {...inventory.seen,[String(no)]:true},buddyXpUpdate(inventory,BUDDY_XP_PER_GAME));
      tx.update(ref,{rewardLastSessionId:sessionId,rewardLastDayIndex:gameDay,updatedAt:dbApi.serverTimestamp()});
      tx.set(reward,{childId:id,sessionId,dayIndex:gameDay,claimedBy:uid,
        claimedAt:dbApi.serverTimestamp(),kind:'rest_completed',catalogVersion:3,pokemonNo:no});
      appendAudit(tx,'pokemon_claim',id,gameRewardDateLabel(gameDay,now)+'未獲得',
        gameRewardDateLabel(gameDay,now)+'のポケモンをゲット',sessionId);
      return no;
    });
    announcePokemon(id,result);
  });
}
// v3.11.1 F06: 保護者が1回付与した権利を、子どもが1回だけ確定獲得する。
// アカウント/データの不正操作は Firestore Rules で防止する。
function bonusCollection(){return dbApi.collection(db,'households',householdId,'bonusGrants');}
function bonusGrantRef(grantId){return dbApi.doc(bonusCollection(),grantId);}
function bonusRewardRef(grantId){return dbApi.doc(db,'households',householdId,'rewards',`bonus_${grantId}`);}
function availableBonusGrants(childId){
  return model.bonusGrants.filter(g=>g.childId===childId&&g.status==='available')
    .sort((a,b)=>stampMillis(a.grantedAt)-stampMillis(b.grantedAt)||a.grantId.localeCompare(b.grantId));
}
function renderBonuses(){
  const child=$('bonus-child-list'),admin=$('bonus-admin-list');
  if(!child&&!admin)return;
  const target=child||admin;
  if(!model.ready||!model.bonusLoaded||!model.rewardsLoaded){
    target.innerHTML='<p class="empty">特別ボーナスを確認中…</p>';return;
  }
  if(child){
    child.innerHTML=displayIds().filter(id=>id===focusChild).map(id=>{
      const count=availableBonusGrants(id).length,total=model.bonusGrants.filter(g=>g.childId===id).length,junior=ageModeForChild(id)==='junior';
      const message=junior?`🎁 これまで ${total}かい プレゼント ／ あと ${count}かい もらえるよ`:`🎁 総プレゼント ${total}回 ／ 受け取り待ち ${count}回`;
      return `<div class="bonus-person ${junior?'age-junior':''}"><div class="bonus-person-info"><strong>${safe(playerLabel(id))}</strong><span>${message}</span></div>`+
        (count?`<button type="button" class="btn primary" data-bonus-claim="${id}" ${busy||rewardSuspended(model.profiles[id])||!canOperate()||!model.bonusServerConfirmed||!model.rewardsServerConfirmed||!inventoryReady(id)?'disabled':''}>${junior?'🎉 ポケモンを もらう！':'🎉 ポケモンを1匹ゲット！'}</button>`:'<small>おうちの人から届くのを楽しみにしてね</small>')+
        '</div>';
    }).join('');
  }else if(admin){
    admin.innerHTML=displayIds().map(id=>{
      const pending=availableBonusGrants(id).length,total=model.bonusGrants.filter(g=>g.childId===id).length;
      const recent=model.bonusGrants.filter(g=>g.childId===id&&g.status==='claimed')
        .sort((a,b)=>stampMillis(b.claimedAt)-stampMillis(a.claimedAt))[0];
      const last=recent&&stampMillis(recent.claimedAt)?`最後の受け取り：${dateTime(stampMillis(recent.claimedAt))}`:'受け取り履歴なし';
      return `<div class="bonus-person"><div class="bonus-person-info"><strong>${safe(playerLabel(id))}</strong><span>総プレゼント ${total}回 ／ 受け取り済み ${total-pending}回 ／ 未受け取り ${pending}回　/　${safe(last)}</span></div>`+
        `<button type="button" class="btn primary" data-bonus-grant="${id}" ${busy||!canOperate()||!model.bonusServerConfirmed?'disabled':''}>🎁 特別ボーナスを1回付与</button></div>`;
    }).join('');
  }
}
async function grantSpecialBonus(id){
  if(!isParentPage||!ids.includes(id)||busy)return;
  if(!model.bonusServerConfirmed)return toast('ボーナスの最新状態を確認中です。');
  const outstanding=availableBonusGrants(id).length;
  const msg=`${playerLabel(id)}にポケモン1匹分の特別ボーナスを贈りますか？`+
    (outstanding?`\nすでに未受け取りが${outstanding}匹分あります。`:'')+
    '\n付与後の取り消しはできません。';
  if(!confirm(msg))return;
  await runLocked(async()=>{
    const ref=dbApi.doc(bonusCollection());
    await dbApi.setDoc(ref,{childId:id,status:'available',grantedBy:uid,grantedAt:dbApi.serverTimestamp()});
    toast(`${playerLabel(id)}へ特別ボーナスを1匹分プレゼントしました！`);
  });
}
async function claimSpecialBonus(id){
  if(isParentPage||!ids.includes(id)||busy)return;
  if(!model.bonusServerConfirmed||!model.rewardsServerConfirmed||!inventoryReady(id))return toast('ポケモンの管理情報を確認中です。');
  if(rewardSuspended(model.profiles[id]))return toast(rewardSuspensionText(model.profiles[id]));
  const grant=availableBonusGrants(id)[0];
  if(!grant)return toast('受け取れる特別ボーナスはありません。');
  await runLocked(async()=>{
    const grantRef=bonusGrantRef(grant.grantId),rewardRef=bonusRewardRef(grant.grantId);
    const invRef=pokemonInventoryRef(id);
    const result=await dbApi.runTransaction(db,async tx=>{
      const [grantSnap,rewardSnap,invSnap]=await Promise.all([tx.get(grantRef),tx.get(rewardRef),tx.get(invRef)]);
      const inventory=inventoryState(invSnap);
      if(!grantSnap.exists()||grantSnap.data().status!=='available'||grantSnap.data().childId!==id)
        throw Error('特別ボーナスはすでに受け取り済みか、対象が異なります。');
      if(rewardSnap.exists())throw Error('この特別ボーナスはすでにゲット済みです。');
      const pSnap=await tx.get(refProfile(id));
      if(!pSnap.exists()||rewardSuspended(pSnap.data()))throw Error('いまはポケモンを受け取れません。');
      const no=chooseUniquePokemon(inventory,rewardRef.id);
      nextInventory(tx,invRef,inventory,{...inventory.owned,[String(no)]:rewardRef.id},inventory.reserved,{...inventory.seen,[String(no)]:true});
      tx.update(grantRef,{status:'claimed',claimedBy:uid,claimedAt:dbApi.serverTimestamp(),rewardId:rewardRef.id});
      tx.set(rewardRef,{childId:id,grantId:grant.grantId,sessionId:'',dayIndex:rewardDayIndex(),
        kind:'special_bonus',claimedBy:uid,claimedAt:dbApi.serverTimestamp(),catalogVersion:3,pokemonNo:no});
      return no;
    });
    announcePokemon(id,result);
  });
}
// v3.11 F02: JSTの申請日を基準にする「がんばりカレンダー」。全件既存購読を再利用。
function calendarNowMonth(now=Date.now()){
  const d=new Date(now+JST_OFFSET);return {year:d.getUTCFullYear(),month:d.getUTCMonth()};
}
const calendarInitial=calendarNowMonth();
let effortCalendarYear=calendarInitial.year,effortCalendarMonth=calendarInitial.month;
let effortCalendarChild='older',effortCalendarDay=rewardDayIndex();
function effortDayIndex(year,month,day){return Math.floor(Date.UTC(year,month,day)/DAY);}
function effortCalendarMonthShift(delta){
  const date=new Date(Date.UTC(effortCalendarYear,effortCalendarMonth+delta,1));
  effortCalendarYear=date.getUTCFullYear();effortCalendarMonth=date.getUTCMonth();
  const current=calendarNowMonth();
  if(effortCalendarYear>current.year||(effortCalendarYear===current.year&&effortCalendarMonth>current.month)){
    effortCalendarYear=current.year;effortCalendarMonth=current.month;
  }
  effortCalendarDay=effortDayIndex(effortCalendarYear,effortCalendarMonth,1);
  renderEffortCalendar();
}
function effortCalendarRows(id,day){
  return model.activityRequests.filter(r=>r.childId===id&&r.dayIndex===day)
    .sort((a,b)=>stampMillis(a.requestedAt)-stampMillis(b.requestedAt));
}
function renderEffortCalendar(){
  const grid=$('effort-calendar-grid'),detail=$('effort-calendar-detail');if(!grid||!detail)return;
  const selector=$('effort-calendar-child');
  if(!ids.includes(effortCalendarChild))effortCalendarChild=displayIds()[0];
  for(const option of selector.options)if(ids.includes(option.value))option.textContent=playerLabel(option.value);
  if(selector.value!==effortCalendarChild)selector.value=effortCalendarChild;
  if(!isParentPage)$('activity-calendar')?.classList.toggle('age-junior',ageModeForChild(effortCalendarChild)==='junior');
  $('effort-calendar-month').textContent=`${effortCalendarYear}年${effortCalendarMonth+1}月`;
  const current=calendarNowMonth();
  $('effort-calendar-next').disabled=effortCalendarYear>=current.year&&effortCalendarMonth>=current.month;
  if(!model.activityLoaded){grid.innerHTML='<p class="empty">活動記録を読み込み中…</p>';detail.innerHTML='';return;}
  const today=rewardDayIndex();
  const days=new Date(Date.UTC(effortCalendarYear,effortCalendarMonth+1,0)).getUTCDate();
  const first=new Date(Date.UTC(effortCalendarYear,effortCalendarMonth,1)).getUTCDay();
  const rows=[];const records=[];
  for(let d=1;d<=days;d++){
    const day=effortDayIndex(effortCalendarYear,effortCalendarMonth,d);
    const items=effortCalendarRows(effortCalendarChild,day);
    const approved=items.filter(r=>r.status==='approved').length;
    const pending=items.filter(r=>r.status==='pending').length;
    records.push({day,approved,pending});
    rows.push(`<button type="button" class="effort-day ${effortCalendarDay===day?'selected':''} ${day===today?'today':''}" data-effort-day="${day}" aria-pressed="${effortCalendarDay===day}" ${day>today?'disabled':''} aria-label="${d}日：承認済み${approved}件、確認待ち${pending}件${approved===ACTIVITY_DAILY_MAX?'、全達成バッジ獲得':''}"><span class="effort-day-number">${d}</span><span class="effort-day-symbols">${approved===ACTIVITY_DAILY_MAX?'<span class="effort-complete" aria-label="全達成バッジ">🏆</span>':approved?`<span class="effort-approved" aria-label="承認済み">✓${approved}</span>`:''}${pending?`<span class="effort-pending" aria-label="承認待ち">◷${pending}</span>`:''}</span></button>`);
  }
  grid.innerHTML='<div class="effort-weekdays">'+['日','月','火','水','木','金','土'].map(x=>`<span>${x}</span>`).join('')+'</div>'+
    `<div class="effort-days">${Array.from({length:first},()=>'<span class="effort-blank" aria-hidden="true"></span>').join('')}${rows.join('')}</div>`;
  const approvedDays=records.filter(d=>d.approved>0).length;
  const approvedTotal=records.reduce((sum,r)=>sum+r.approved,0);
  const pendingTotal=records.reduce((sum,r)=>sum+r.pending,0);
  const completedDays=records.filter(d=>d.approved===ACTIVITY_DAILY_MAX).length;
  $('effort-calendar-summary').textContent=`承認済みの活動 ${approvedTotal}件 / がんばった日 ${approvedDays}日 / 全達成バッジ ${completedDays}個 / 確認待ち ${pendingTotal}件`;
  const selected=effortCalendarDay;
  const selectedDayNumber=new Date(selected*DAY).getUTCDate();
  const selectedRows=effortCalendarRows(effortCalendarChild,selected);
  const assigned=(model.rewardsLoaded&&selectedRows.some(r=>r.status==='approved'))?assignedPokemon(effortCalendarChild):null;
  const allComplete=selectedRows.filter(r=>r.status==='approved').length===ACTIVITY_DAILY_MAX;
  detail.innerHTML=`<h3>${effortCalendarMonth+1}月${selectedDayNumber}日のチャレンジ</h3>`+
    (allComplete?'<p class="activity-complete-badge">🏆 全11チャレンジ達成！ がんばりバッジ獲得</p>':'')+
    (selectedRows.length?`<div class="effort-details">${selectedRows.map(r=>{
      const label=r.status==='approved'?'承認済み':r.status==='pending'?'確認待ち':'見送り';
      const statusClass=r.status==='approved'?'approved':r.status==='pending'?'pending':'rejected';
      let pokemon='';
      const no=activityIsXpOnly(r)?0:r.status==='pending'?Number(r.candidateNo):r.status==='approved'?assigned?.get(`activity_${r.requestId}`):null;
      if(Number.isInteger(no)&&no>=1&&no<=POKEDEX_TOTAL){
        const name=`${safe(pokemonName(no))}（No.${String(no).padStart(4,'0')}）`;
        pokemon=r.status==='approved'?(officialPokedexAllowed()?`<a data-pokedex-link href="${officialPokedexUrl(no)}" target="_blank" rel="noopener noreferrer">${name}を公式ずかんで見る</a>`:`<span>${name}</span>`):`<span>仮ゲット：${name}</span>`;
      }
      if(activityIsXpOnly(r)&&r.status!=='rejected')pokemon='<span>🌱 相棒 +'+activityXpAmount(r)+' XP（くじなし）</span>';
      return `<div class="effort-detail-row"><span><strong>${safe(activityKindLabel(r.activityKind))}</strong>${pokemon?`<small>${pokemon}</small>`:''}</span><span class="effort-status ${statusClass}">${label}${r.status!=='pending'?' · '+safe(parentName(r.reviewedBy,stampMillis(r.reviewedAt))):''}</span></div>`;
    }).join('')}</div>`:'<p class="tiny">この日の活動申請はありません。</p>');
}

function requestFor(id,kind,day=rewardDayIndex()){
  return model.activityRequests.find(r=>r.childId===id&&r.activityKind===kind&&r.dayIndex===day);
}
function renderActivities(){
  const root=$('activity-rewards');if(!root)return;
  // 監視データ更新時に、子どもが開いた/閉じたパネルの状態を維持する。
  const existing=root.querySelectorAll('details.activity-person');
  const hasExisting=existing.length>0;
  const expanded=new Set([...root.querySelectorAll('details.activity-person[open]')].map(el=>el.dataset.child));
  if(!model.ready||!model.activityLoaded||!model.rewardsLoaded){root.innerHTML='<p class="empty">ごほうびを読み込み中…</p>';return;}
  root.innerHTML=displayIds().filter(id=>isParentPage||id===focusChild).map(id=>{
    const junior=!isParentPage&&ageModeForChild(id)==='junior';
    const used=dailyActivityActive(id),remaining=Math.max(0,ACTIVITY_DAILY_MAX-used);
    const approved=dailyRequests(id).filter(r=>r.status==='approved').length;
    const pokemonUsed=dailyRequests(id).filter(r=>['pending','approved'].includes(r.status)&&activityIsPokemon(r)).length;
    // Put available/retry actions above pending/approved items so children see what they can do first.
    const activityOrder=kind=>{const entry=requestFor(id,kind);return !entry||entry.status==='rejected'?0:entry.status==='pending'?1:2;};
    const actions=Object.entries(ACTIVITY_KINDS).sort(([a],[b])=>activityOrder(a)-activityOrder(b)).map(([kind,name])=>{
      const req=requestFor(id,kind),number=Number(req?.candidateNo);
      const label=Number.isInteger(number)&&number>0?`${pokemonName(number)}（No.${String(number).padStart(4,'0')}）`:'';
      const retry=req?.status==='rejected';
      const alreadyDone=!!req&&!retry;
      const suspended=rewardSuspended(model.profiles[id]);
      const xpOnly=(req&&req.status!=='rejected')?activityIsXpOnly(req):pokemonUsed>=ACTIVITY_POKEMON_MAX;
      const status=junior
        ?(req?.status==='approved'?(activityIsXpOnly(req)?`できた！ あいぼうに +${activityXpAmount(req)} XP！`:'できた！ ポケモン ゲット！')
          :retry?'もういちど できたら おくれるよ':req?'おうちのひとの かくにんまち'
          :xpOnly?'できたら あいぼうが そだつよ':'まだ おくってないよ')
        :(req?.status==='approved'?(activityIsXpOnly(req)?`承認済み・相棒 +${activityXpAmount(req)} XP`:'承認済み・正式ゲット')
          :retry?'見送り・もういちどできたら再申請可能':req?'保護者の確認待ち'
          :xpOnly?`承認で相棒 +${ACTIVITY_EXTRA_XP} XP`:'申請するとポケモンを仮ゲット');
      const detail=req?.status==='pending'&&label?`<span class="provisional-label">⏳ ${safe(label)}を仮ゲット！</span>`
        :req?.status==='pending'&&activityIsXpOnly(req)?`<span class="provisional-label">🌱 承認後に相棒へ +${ACTIVITY_EXTRA_XP} XP</span>`:req&&['approved','rejected'].includes(req.status)?`<small class="parent-actor">${safe(parentName(req.reviewedBy,stampMillis(req.reviewedAt)))}${req.status==='approved'?'が承認':'が見送り'}</small>`:'';
      const unavailable=alreadyDone||remaining===0||suspended||!inventoryReady(id)||!canOperate()||!model.activityServerConfirmed||!model.rewardsServerConfirmed||busy;
      const buttonLabel=junior
        ?(alreadyDone?'もう おくったよ':suspended?'いまは おやすみ':remaining===0?'きょうは おわり':retry?'もういちど できた！':'できた！ おくる')
        :(alreadyDone?'申請済み':suspended?'ごほうびおやすみ中':remaining===0?'全11種類申請済み':retry?'もういちど できた！申請':'できた！申請');
      const display=junior?(JUNIOR_ACTIVITIES[kind]||{icon:'⭐',label:name}):null;
      if(junior)return `<div class="activity-item activity-junior-item"><div class="activity-junior-icon" aria-hidden="true">${display.icon}</div><div class="activity-junior-text"><strong>${safe(display.label)}</strong><small>${safe(status)}</small>${detail}</div><button type="button" class="btn outline" data-activity-request="${id}:${kind}" ${unavailable?'disabled':''}>${buttonLabel}</button></div>`;
      return `<div class="activity-item"><span><strong>${safe(name)}</strong><small>${status}</small>${detail}</span>${!isParentPage?`<button class="btn outline" data-activity-request="${id}:${kind}" ${unavailable?'disabled':''}>${buttonLabel}</button>`:''}</div>`;
    }).join('');
    const opened=!isParentPage||expanded.has(id)||(!hasExisting&&junior);
    const summary=junior?`<strong>${safe(playerLabel(id))} 🌱 やさしい がめん</strong><span>きょうの チャレンジ：${used} / ${ACTIVITY_DAILY_MAX}　くじ ${pokemonUsed} / 5</span>`:`<strong>${safe(playerLabel(id))}</strong><span>きょうの活動：${used} / ${ACTIVITY_DAILY_MAX}種類　・　ポケモンくじ ${pokemonUsed} / 5</span>`;
    const note=junior?'まだ おくっていない ことが さきに でるよ。できたことを えらんでね。':'まだ申請していない活動を上に表示しています。各活動1日1回。最初の5件はポケモンくじ＋相棒10 XP、6件目以降は相棒5 XPです。';
    const complete=approved===ACTIVITY_DAILY_MAX?'<div class="activity-complete-badge" role="status">🏆 きょうの全11チャレンジ達成！ がんばりバッジ獲得</div>':'';
    return `<details class="activity-person ${junior?'age-junior':''}" data-child="${id}" ${opened?'open':''}><summary>${summary}</summary><p class="tiny">${note}</p>${complete}<div class="${junior?'activity-junior-grid':'activity-standard-list'}">${actions}</div></details>`;
  }).join('');
}
// v3.11 F04: 現行の承認トランザクションを変えず、一覧の視認性と子ども別フィルターを改善。
let approvalFilter='all';
function renderApprovals(){
  const root=$('activity-approvals');if(!root||!isParentPage)return;
  if(!model.activityLoaded){root.innerHTML='<p class="empty">申請を読み込み中…</p>';return;}
  const all=model.activityRequests;
  const pendingAll=all.filter(r=>r.status==='pending');
  const count=pendingAll.length;
  const countEl=$('approval-pending-count');if(countEl)countEl.textContent=`未承認 ${count}件`;
  const topCount=$('approval-jump-count');if(topCount)topCount.textContent=`${count}件`;
  const select=$('approval-filter');
  if(select){for(const option of select.options)if(ids.includes(option.value))option.textContent=playerLabel(option.value);
    if(select.value!==approvalFilter)select.value=approvalFilter;}
  const matches=r=>approvalFilter==='all'||r.childId===approvalFilter;
  const pending=pendingAll.filter(matches).sort((a,b)=>stampMillis(a.requestedAt)-stampMillis(b.requestedAt));
  const recent=all.filter(r=>r.status!=='pending'&&matches(r))
    .sort((a,b)=>stampMillis(b.reviewedAt)-stampMillis(a.reviewedAt)).slice(0,8);
  const requests=pending;
  const staleCount=pendingAll.filter(r=>stampMillis(r.requestedAt)>0 && Date.now()-stampMillis(r.requestedAt)>=DAY).length;
  const summary=$('approval-filter-summary');if(summary)summary.textContent=
    `全員の確認待ち ${count}件${staleCount?`（うち24時間以上 ${staleCount}件）`:''}。表示中 ${pending.length}件。`;
  const approvalHtml=r=>{
    const kind=activityKindLabel(r.activityKind);
    const when=stampMillis(r.requestedAt)?dateTime(stampMillis(r.requestedAt)):'日時確認中';
    const overdue=r.status==='pending'&&stampMillis(r.requestedAt)>0&&Date.now()-stampMillis(r.requestedAt)>=DAY;
    const no=Number(r.candidateNo);
    const pokemon=r.status==='pending'&&Number.isInteger(no)&&no>0?`<small class="provisional-label">⏳ 仮ゲット：${safe(pokemonName(no))}（No.${String(no).padStart(4,'0')}）</small>`:r.status==='pending'&&activityIsXpOnly(r)?`<small>🌱 承認すると相棒へ +${ACTIVITY_EXTRA_XP} XP（くじなし）</small>`:'';
    return `<div class="approval-item ${overdue?'approval-overdue':''}"><div class="approval-copy"><strong>${safe(playerLabel(r.childId))}：${safe(kind)}</strong><small>${safe(when)} 申請・${r.status==='pending'?'確認待ち':r.status==='approved'?'承認済み':'見送り'}${r.status!=='pending'?' · '+safe(parentName(r.reviewedBy,stampMillis(r.reviewedAt))):''}</small>${overdue?'<span class="approval-overdue-label">24時間以上確認待ち</span>':''}${pokemon}</div>${r.status==='pending'?`<div class="approval-buttons"><button class="btn primary" data-activity-review="${safe(r.requestId)}:approve" ${busy||rewardSuspended(model.profiles[r.childId])?'disabled':''}>${activityIsXpOnly(r)?'経験値を承認':'正式にゲット'}</button><button class="btn outline" data-activity-review="${safe(r.requestId)}:reject" ${busy?'disabled':''}>見送る</button></div>`:''}</div>`;
  };
  root.innerHTML=requests.length?requests.map(approvalHtml).join(''):'<p class="empty">この条件に該当する承認待ちはありません。</p>';
  const reviewed=$('activity-reviewed');if(reviewed)reviewed.innerHTML=recent.length?recent.map(approvalHtml).join(''):'<p class="empty">対応済みの活動はありません。</p>';
  if($('approval-reviewed-count'))$('approval-reviewed-count').textContent=recent.length+'件';
}
async function requestActivity(id,kind){
  if(isParentPage||!ids.includes(id)||!Object.hasOwn(ACTIVITY_KINDS,kind))return;
  if(!model.activityServerConfirmed||!model.rewardsServerConfirmed||!inventoryReady(id))
    return toast('クラウド接続とポケモン管理情報を確認してください。');
  if(rewardSuspended(model.profiles[id]))return toast(rewardSuspensionText(model.profiles[id]));
  const existing=requestFor(id,kind);
  if(existing&&existing.status!=='rejected')return toast('今日はこの項目をすでに申請しています。');
  if(dailyActivityActive(id)>=ACTIVITY_DAILY_MAX)return toast('11種類すべて申請済みです。');
  const junior=ageModeForChild(id)==='junior';
  const activityName=junior?(JUNIOR_ACTIVITIES[kind]?.label||ACTIVITY_KINDS[kind]):ACTIVITY_KINDS[kind];
  const xpOnly=dailyActivityActive(id)>=ACTIVITY_POKEMON_MAX;
  const prompt=junior
    ?`${playerLabel(id)}：${activityName}？\nほんとうに できたら、おうちのひとに おくろう！`
    :existing?.status==='rejected'
      ?`${playerLabel(id)}：「${ACTIVITY_KINDS[kind]}」をもう一度達成しましたか？\n確認して再申請します。`
      :`${playerLabel(id)}：「${ACTIVITY_KINDS[kind]}」を達成しましたか？\n${xpOnly?'承認後、相棒の経験値を獲得します。':'ポケモンを仮ゲットして保護者に申請します。'}`;
  if(!confirm(prompt))return;
  await runLocked(async()=>{
    const day=rewardDayIndex(),rid=activityRequestId(id,kind,day),ref=activityRef(id,kind,day);
    let candidate=0,chosenSlot=0;
    await dbApi.runTransaction(db,async tx=>{
      const invRef=pokemonInventoryRef(id);
      const snapshots=await Promise.all([tx.get(ref),...ACTIVITY_SLOTS.map(n=>tx.get(activitySlotRef(id,day,n))),tx.get(invRef)]);
      const inventory=inventoryState(snapshots[ACTIVITY_DAILY_MAX+1]);
      const oldRequest=snapshots[0].exists()?snapshots[0].data():null;
      if(oldRequest&&oldRequest.status!=='rejected')throw Error('今日はすでにこの項目を申請しています。');
      if(oldRequest&&(oldRequest.childId!==id||oldRequest.activityKind!==kind||oldRequest.dayIndex!==day))
        throw Error('申請履歴と対象の活動が一致しません。');
      const available=ACTIVITY_SLOTS.find(n=>!snapshots[n].exists()||snapshots[n].data().requestId==='');
      if(!available)throw Error('本日の11種類はすべて申請済みです。');
      chosenSlot=available;
      candidate=available<=ACTIVITY_POKEMON_MAX?chooseUniquePokemon(inventory,rid):0;
      if(candidate){
        nextInventory(tx,invRef,inventory,inventory.owned,{...inventory.reserved,[String(candidate)]:rid});
      }
      tx.set(ref,{childId:id,activityKind:kind,dayIndex:day,status:'pending',
        requestedBy:uid,requestedAt:dbApi.serverTimestamp(),slotNo:available,candidateNo:candidate});
      tx.set(activitySlotRef(id,day,available),{childId:id,dayIndex:day,slotNo:available,
        requestId:rid,candidateNo:candidate,updatedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'activity_request',id,oldRequest?'見送り・再挑戦':'未申請',
        candidate?'仮ゲット・承認待ち':'相棒XP・承認待ち',rid);
    });
    toast(candidate
      ?`${pokemonName(candidate)}を仮ゲット！保護者の承認で正式ゲットになります。`
      :`${playerLabel(id)}：チャレンジを申請！承認後、相棒に +${ACTIVITY_EXTRA_XP} XP。`);
  });
}
async function reviewActivity(requestId,action){
  if(!isParentPage||!['approve','reject'].includes(action))return;
  const req=model.activityRequests.find(r=>r.requestId===requestId);
  if(!req||req.status!=='pending')return;
  if(action==='approve'&&rewardSuspended(model.profiles[req.childId]))
    return toast('ごほうび停止中です。停止が終わってから承認してください。');
  const label=`${playerLabel(req.childId)}の${activityKindLabel(req.activityKind)}`;
  const xpOnly=activityIsXpOnly(req);
  const actionLabel=action==='reject'
    ?'見送りにしますか？'
    :xpOnly?`承認して相棒へ +${ACTIVITY_EXTRA_XP} XP を付与しますか？`
      :'承認して仮ゲットを正式獲得にしますか？';
  if(!confirm(`${label}を${actionLabel}`))return;
  await runLocked(async()=>{
    const requestRef=dbApi.doc(db,'households',householdId,'activityRequests',requestId);
    const rewardRef=activityRewardRef(requestId),invRef=pokemonInventoryRef(req.childId);
    const result=await dbApi.runTransaction(db,async tx=>{
      const [snap,oldReward,invSnap]=await Promise.all([tx.get(requestRef),tx.get(rewardRef),tx.get(invRef)]);
      const inventory=inventoryState(invSnap);
      if(!snap.exists()||snap.data().status!=='pending'||oldReward.exists())
        throw Error('この申請はすでに処理されています。');
      const d=snap.data(),hasSlot=Number.isInteger(d.slotNo)&&d.slotNo>=1&&d.slotNo<=ACTIVITY_DAILY_MAX;
      const slotRef=hasSlot?activitySlotRef(d.childId,d.dayIndex,d.slotNo):null;
      const slotSnap=slotRef?await tx.get(slotRef):null;
      if(!hasSlot||!slotSnap.exists()||slotSnap.data().requestId!==requestId)
        throw Error('申請枠の状態が一致しません。');
      const isXp=activityIsXpOnly(d),isPokemon=activityIsPokemon(d);
      if(!isXp&&!isPokemon)throw Error('申請の報酬種別が正しくありません。');
      const no=Number(d.candidateNo),key=String(no);
      if(isPokemon){
        if(inventory.reserved[key]!==requestId)throw Error('予約ポケモンが一致しません。');
        const reserved={...inventory.reserved};delete reserved[key];
        if(action==='approve'){
          if(inventory.owned[key])throw Error('すでに所持しているポケモンです。');
          nextInventory(tx,invRef,inventory,{...inventory.owned,[key]:rewardRef.id},reserved,
            {...inventory.seen,[key]:true},buddyXpUpdate(inventory,BUDDY_XP_PER_ACTIVITY));
        }else nextInventory(tx,invRef,inventory,inventory.owned,reserved);
      }else if(action==='approve'){
        nextInventory(tx,invRef,inventory,inventory.owned,inventory.reserved,inventory.seen,
          buddyXpUpdate(inventory,ACTIVITY_EXTRA_XP));
      }
      tx.update(requestRef,{status:action==='approve'?'approved':'rejected',
        reviewedAt:dbApi.serverTimestamp(),reviewedBy:uid,
        ...(isXp&&action==='approve'?{awardedXp:ACTIVITY_EXTRA_XP}:{})});
      if(action==='approve'&&isPokemon){
        tx.set(rewardRef,{childId:d.childId,dayIndex:d.dayIndex,kind:'activity',
          activityKind:d.activityKind,sourceRequestId:requestId,sessionId:'',
          claimedBy:uid,claimedAt:dbApi.serverTimestamp(),catalogVersion:3,pokemonNo:no});
      }else if(action==='reject'){
        tx.update(slotRef,{requestId:'',candidateNo:0,updatedAt:dbApi.serverTimestamp()});
      }
      appendAudit(tx,action==='approve'?'activity_approve':'activity_reject',
        d.childId,'チャレンジ申請',action==='reject'?'見送り':
          isXp?`相棒 +${ACTIVITY_EXTRA_XP} XP`:'ポケモン正式獲得',requestId);
      return {isXp,no,approved:action==='approve'};
    });
    if(!result.approved)toast(`${label}を見送りにしました。再挑戦できます。`);
    else if(result.isXp)toast(`${label}を承認しました。相棒へ +${ACTIVITY_EXTRA_XP} XP！`);
    else toast(`${label}を承認しました。${pokemonName(result.no)}を正式ゲット！`);
  });
}
// v3.11.2 事実確認は必ず保護者。未確認のズル判定や子どもからの報酬削除はしない。
let honestyPendingChild=null;
const CHEAT_RESET_WINDOW=30*DAY;
function recentCheatCount(p,now=Date.now()){
  return Number(p?.cheatLastAt||0)>0 && now-Number(p.cheatLastAt)<=CHEAT_RESET_WINDOW
    ?Math.max(0,Number(p.cheatStrikeCount)||0):0;
}
function lastCorrectableSession(id){
  const p=model.profiles[id];
  if(!p||p.activeStart!==0||videoStartedMillis(p)>0||!p.lastSessionId)return null;
  return model.sessions.find(s=>s.childId===id&&s.sid===p.lastSessionId&&s.activityType!=='video')||null;
}
function preciseDateInput(t){
  const d=new Date(t);
  return `${dateKey(t)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function renderHonestyAdmin(){
  const node=$('honesty-admin-list');if(!node||!isParentPage)return;
  if(!model.ready){node.innerHTML='<p class="empty">記録を読み込み中…</p>';return;}
  node.innerHTML=displayIds().map(id=>{
    const p=model.profiles[id],s=lastCorrectableSession(id),blocked=rewardSuspended(p);
    const previous=Number(p.cheatStrikeCount)||0;
    const count=recentCheatCount(p);
    const canApply=!isDailyMode(p)&&!!s&&s.edited!==true&&Number.isFinite(s.end)&&s.end<=Date.now()&&canOperate();
    const canRestore=!isDailyMode(p)&&!!s&&p.cheatLastSessionId===s.sid && !!p.cheatPenaltyPrevious;
    const note=!s?'最後のゲーム終了履歴がありません。':
      `最後の終了申告：${dateTime(s.end)} ／ ${brief(s.duration)}${s.edited?'（確認・修正済み）':''}`;
    return `<div class="honesty-person"><div class="honesty-person-info"><strong>${safe(playerLabel(id))}</strong>`+
      `<small>${safe(note)}</small><small>直近30日以内の確認件数：${count}回${previous!==count?'（カウント期間外はリセット）':''}`+
      `${blocked?` ／ 新規獲得停止：${safe(dateTime(Number(p.rewardSuspendedUntil)))}まで`:''}</small></div>`+
      `<div class="honesty-person-actions"><button type="button" class="btn outline" data-honesty-open="${id}" ${busy||!canApply?'disabled':''}>終了申告を確認・修正</button>`+
      `${canRestore?`<button type="button" class="btn secondary" data-honesty-restore="${id}" ${busy||!canOperate()?'disabled':''}>直前の判定を解除</button>`:''}</div></div>`;
  }).join('');
}
function updateHonestyImpact(){
  const el=$('honesty-impact');if(!el)return;
  const id=honestyPendingChild,p=model.profiles[id];
  if(!p)return;
  const cheating=$('honesty-kind').value==='cheat';
  const repeat=recentCheatCount(p)+1>=2;
  el.textContent=cheating?
    `このゲームのごほうびは無効。${repeat?'確認が2回目以降のため、新しいポケモンの獲得を24時間停止します。':'今回が初回なので24時間停止はしません。'}`:
    '自分から正直に申告した場合は、休憩時間の修正だけ行います。新しいペナルティはありません。';
}
function openHonestyDialog(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  const s=lastCorrectableSession(id);
  if(!s||s.edited||s.end>=Date.now())return toast('修正対象の最新ゲーム終了記録がありません。');
  honestyPendingChild=id;
  $('honesty-title').textContent=`${playerLabel(id)}：終了申告の確認`;
  $('honesty-last-info').textContent=`アプリ上の終了：${dateTime(s.end)}。実際にSwitchを止めてから、正しい終了時刻を入力してください。`;
  $('honesty-actual-end').value=preciseDateInput(Date.now());
  $('honesty-actual-end').min=preciseDateInput(s.end+1000);
  $('honesty-actual-end').max=preciseDateInput(Date.now()+30000);
  $('honesty-kind').value='cheat';$('honesty-verified').checked=false;
  updateHonestyImpact();$('honesty-dialog').showModal();
}
async function saveHonestyCorrection(event){
  event.preventDefault();
  const id=honestyPendingChild,actual=new Date($('honesty-actual-end').value).getTime(),kind=$('honesty-kind').value;
  if(!isParentPage||!ids.includes(id)||!['cheat','honest'].includes(kind)||!$('honesty-verified').checked)return;
  if(!Number.isFinite(actual))return toast('実際の終了時刻を確認してください。');
  const message=kind==='cheat'?'ズルを確認した内容で、今回の報酬を無効にします。':'正直な申告として休憩時間だけ修正します。';
  if(!confirm(`${playerLabel(id)}：${message}\nこの操作を確定しますか？`))return;
  await runLocked(async()=>{
    const result=await dbApi.runTransaction(db,async tx=>{
      const profRef=refProfile(id),pSnap=await tx.get(profRef);
      if(!pSnap.exists())throw Error('プロフィールがありません。');
      const p=pSnap.data(),sid=p.lastSessionId;
      if(isDailyMode(p))throw Error('日次上限モードでは終了申告の修正はできません。');
      if(p.activeStart!==0||videoStartedMillis(p)>0||!sid)throw Error('終了申告後の最新ゲーム記録だけ確認できます。');
      const sessionRef=dbApi.doc(sessionsRef(),sid),sSnap=await tx.get(sessionRef);
      if(!sSnap.exists())throw Error('終了履歴を取得できません。');
      const s=sSnap.data(),now=Date.now();
      if(s.childId!==id||s.activityType==='video'||s.edited===true||!Number.isFinite(s.start)||!Number.isFinite(s.end))
        throw Error('この履歴はすでに修正済みか対象外です。');
      if(actual<s.end+1000||actual>now+30000||actual-s.start>7*DAY)
        throw Error('実際の終了は、申告より後の日時、かつ現在時刻以前を入力してください。');
      const duration=actual-s.start,until=actual+duration;
      if(duration<=0)throw Error('終了時刻が開始時刻より前です。');
      const gameRewardId=p.rewardLastSessionId===sid && Number.isInteger(p.rewardLastDayIndex)
        ?rewardDocumentId(id,p.rewardLastDayIndex):'';
      const gameRewardRef=gameRewardId?dbApi.doc(db,'households',householdId,'rewards',gameRewardId):null;
      const gameRewardSnap=gameRewardRef?await tx.get(gameRewardRef):null;
      const canRevoke=kind==='cheat'&&gameRewardSnap?.exists()&&gameRewardSnap.data().kind==='rest_completed'
        && gameRewardSnap.data().sessionId===sid&&gameRewardSnap.data().revoked!==true;
      const lastCount=recentCheatCount(p,now),nextCount=lastCount+1;
      const suspended=kind==='cheat'&&nextCount>=2;
      const previous={
        restStart:p.restStart||0,restUntil:p.restUntil||0,lastDuration:p.lastDuration||0,
        blockedSessionId:p.rewardBlockedSessionId||'',rewardSuspendedUntil:Number(p.rewardSuspendedUntil)||0,
        cheatStrikeCount:Number(p.cheatStrikeCount)||0,cheatLastAt:Number(p.cheatLastAt)||0,
        cheatLastSessionId:p.cheatLastSessionId||'',
        sessionEnd:s.end,sessionDuration:s.duration,sessionEdited:s.edited===true,
        sessionCorrectionKind:s.correctionKind||'',revokedRewardId:canRevoke?gameRewardId:''
      };
      tx.update(sessionRef,{end:actual,duration,edited:true,correctionKind:kind,updatedAt:dbApi.serverTimestamp()});
      const updates={restStart:actual,restUntil:until,lastDuration:duration,updatedAt:dbApi.serverTimestamp()};
      if(kind==='cheat'){
        Object.assign(updates,{
          rewardBlockedSessionId:sid,
          rewardSuspendedUntil:suspended?Math.max(Number(p.rewardSuspendedUntil)||0,now+DAY):Number(p.rewardSuspendedUntil)||0,
          cheatStrikeCount:nextCount,cheatLastAt:now,cheatLastSessionId:sid,
          cheatPenaltyPrevious:previous
        });
      }
      tx.update(profRef,updates);
      if(canRevoke)tx.update(gameRewardRef,{revoked:true,revokedAt:dbApi.serverTimestamp(),revokedBy:uid});
      appendAudit(tx,kind==='cheat'?'cheat_confirm':'cheat_honest',id,
        `終了申告 ${dateTime(s.end)}`,`実終了 ${dateTime(actual)}、${kind==='cheat'?(suspended?'獲得24時間停止':'今回の報酬無効'):'自己申告・休憩のみ修正'}`,sid);
      return {suspended,revoked:canRevoke,kind};
    });
    $('honesty-dialog').close();honestyPendingChild=null;
    toast(result.kind==='honest'?'正直な申告として休憩時間を修正しました。':
      result.suspended?'休憩を修正し、新しいポケモンを24時間停止しました。':'休憩を修正し、このゲームの報酬を無効にしました。');
  });
}
async function restoreHonestyDecision(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  const p=model.profiles[id];
  if(!p?.cheatPenaltyPrevious||!p.cheatLastSessionId||p.cheatLastSessionId!==p.lastSessionId)return;
  if(!confirm(`${playerLabel(id)}の直前のズル判定・休憩修正を取り消しますか？\n最新のゲーム履歴が変わっていない場合に限ります。`))return;
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const profRef=refProfile(id),pSnap=await tx.get(profRef);
      if(!pSnap.exists())throw Error('プロフィールがありません。');
      const current=pSnap.data(),prev=current.cheatPenaltyPrevious,sid=current.cheatLastSessionId;
      if(isDailyMode(current))throw Error('日次上限モードでは判定解除はできません。');
      if(!prev||sid!==current.lastSessionId||current.activeStart!==0||videoStartedMillis(current)>0)
        throw Error('最新の記録が変わったため、自動解除できません。');
      const sessionRef=dbApi.doc(sessionsRef(),sid),sSnap=await tx.get(sessionRef);
      if(!sSnap.exists()||sSnap.data().correctionKind!=='cheat')throw Error('解除対象のズル判定が見つかりません。');
      const rewardRefToRestore=prev.revokedRewardId?dbApi.doc(db,'households',householdId,'rewards',prev.revokedRewardId):null;
      const rewardSnap=rewardRefToRestore?await tx.get(rewardRefToRestore):null;
      if(rewardRefToRestore&&(!rewardSnap?.exists()||rewardSnap.data().revoked!==true))
        throw Error('獲得履歴が変わっているため自動解除できません。');
      const sessionPatch={end:prev.sessionEnd,duration:prev.sessionDuration,edited:prev.sessionEdited,updatedAt:dbApi.serverTimestamp(),
        correctionKind:prev.sessionCorrectionKind||dbApi.deleteField()};
      tx.update(sessionRef,sessionPatch);
      tx.update(profRef,{
        restStart:prev.restStart,restUntil:prev.restUntil,lastDuration:prev.lastDuration,
        rewardBlockedSessionId:prev.blockedSessionId,rewardSuspendedUntil:prev.rewardSuspendedUntil,
        cheatStrikeCount:prev.cheatStrikeCount,cheatLastAt:prev.cheatLastAt,cheatLastSessionId:prev.cheatLastSessionId,
        cheatPenaltyPrevious:dbApi.deleteField(),updatedAt:dbApi.serverTimestamp()
      });
      if(rewardRefToRestore)tx.update(rewardRefToRestore,{revoked:false,restoredAt:dbApi.serverTimestamp(),restoredBy:uid});
      appendAudit(tx,'cheat_restore',id,'直前のズル判定','誤判定を解除・元の記録に復元',sid);
    });
    toast(`${playerLabel(id)}の直前の判定を解除しました。`);
  });
}

function currentDateTick(){const now=Date.now();$('clock').textContent=clock(now);$('today-date').textContent=new Date(now).toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'short'});}
function renderSync(){const node=$('sync-indicator'),last=$('last-sync');if(!node)return;
  const online=navigator.onLine;
  let text='クラウド接続済み',cls='ok';
  if(!online){text='オフライン：操作を停止中';cls='warn'}
  else if(!model.profilesServerConfirmed||!model.settingsServerConfirmed){text='再接続中：最新状態を確認中';cls='warn'}
  if(!model.ready){text='データ読み込み中';cls='pending'}
  $('retry-connect')?.classList.toggle('hidden',!!model.profilesServerConfirmed&&!!model.settingsServerConfirmed&&online);
  node.className=`signal ${cls}`;node.textContent=text;
  if(isParentPage){
    const t=model.presence?.lastSeenAt?.toMillis?.()||0;
    const diff=t?Date.now()-t:Infinity;
    last.textContent=t?`iPad最終接続：${dateTime(t)}（${diff<150000?'最近接続あり': '接続未確認'}）`:'iPadの接続情報なし';
  }else{
    const p=model.receivedAt;last.textContent=p?`受信：${clock(p)}`:'クラウド待機中';
  }
}
function renderAlerts(now=Date.now()){
  const alerts=[];
  if(isParentPage){
    const t=model.presence?.lastSeenAt?.toMillis?.()||0;
    if(!t||now-t>150000)alerts.push('<div class="alert stale">iPadの接続を現在確認できません。表示中のゲーム時間は、最後に届いた開始情報からの推定値です。</div>');
  }
  // 終了忘れの注意機能は廃止。通信状態の注意だけを残す。
  $('alerts').innerHTML=alerts.join('');
}
// v3.8: 動画視聴も画面利用時間として履歴に保存し、終了時に同時間の休憩を設定。
// iPadでYouTubeを開いている間のお知らせは、別途iPad標準の「タイマーを開始」ショートカットを使用する。
const VIDEO_SHORTCUT_NAME = 'あそぶやすむ動画タイマー';


function cycleVideoUsedMs(p){return recordedVideoMillis(p);}


function videoDueMillis(p,now=Date.now()){const due=dailyVideoDeadline(p,dailyVideoLimit(model.settings),now,videoHistoryBaseline(p,now));return due&&isDailyMode(p)?Math.min(due,dailyPlayDeadline(p,now)):due;}
// Legacy completed sessions are counted on first use of the day. New transactions persist the authoritative total.
async function readVideoDayBaseline(id){
 const now=Date.now(),day=videoDayIndex(now);
 if(model.profiles[id]?.dailyVideoUsage?.day===day)return {day,usedMs:0};
 const q=dbApi.query(sessionsRef(),dbApi.where('end','>=',videoDayStart(now)),dbApi.orderBy('end','desc'),dbApi.limit(501));
 const snap=await dbApi.getDocsFromServer(q);
 if(snap.size>500)throw Error('今日の利用履歴が多いため保護者に確認してください。');
 return {day,usedMs:historicalVideoUsage(snap.docs.map(d=>d.data()),id,now)};
}
function baselineAt(b,now){if(b.day!==videoDayIndex(now))throw Error('日付が変わりました。もう一度操作してください。');return b.usedMs;}
function videoShortcutUrl(minutes){
  const n=Math.max(1,Math.min(240,Math.floor(Number(minutes)||30)));
  return `shortcuts://run-shortcut?name=${encodeURIComponent(VIDEO_SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(String(n))}`;
}
function renderVideoAction(id,p,now=Date.now()){
  const start=videoStartedMillis(p),minutes=dailyVideoLimit(model.settings),due=videoDueMillis(p,now),active=!!start,paused=isPlayPaused(p);
  const dailyRemaining=videoDayRemaining(p,now),videoExhausted=dailyRemaining<=0,playExhausted=dailyPlayRemaining(p,now)<=0;
  const junior=!isParentPage&&ageModeForChild(id,now)==='junior';
  if(!active){
    if(isParentPage)return `<div class="video-box"><div class="video-head">今日の動画 <small>上限 ${minutes}分</small></div><p class="video-note" data-video-daily>今日の残り ${hms(dailyRemaining)}／${minutes}分</p></div>`;
    return `<div class="video-box"><div class="video-head">${junior?'📺 どうがを みる':'📺 動画を見る'} <small data-video-daily>今日の残り ${hms(dailyRemaining)}／${minutes}分</small></div>`+
      (isParentPage?'<p class="video-note">動画も利用時間に加算。終了後は同じ長さだけ休みます。</p>':
       `<button type="button" class="btn video-start" data-video-start="${id}" ${p.activeStart>0||videoExhausted||playExhausted||(waitingRemaining(p,now)>0&&!exceptionOffer(p,now))||busy||!canOperate()?'disabled':''}>${junior?'▶️ どうがを みる':'▶️ 動画を見る'}</button>`)+
      (videoExhausted?'<p class="video-note">今日の動画時間を使い切ったよ。</p>':'')+'</div>';
  }
  const remaining=Math.max(0,due-now),overdue=now>=due;
  const label=paused?`一時停止中・残り ${hms(remaining)}`:overdue?'時間になったよ！':`あと ${hms(remaining)}`;
  const nativeAction=!isParentPage&&!paused&&!overdue?`<a class="btn video-shortcut" href="${safe(videoShortcutUrl(Math.max(1,Math.ceil(remaining/MIN))))}" aria-label="iPadの標準タイマーを残り${Math.max(1,Math.ceil(remaining/MIN))}分で設定する">🔔 iPadの通知タイマーをセット</a>`:'';
  const switchAction=!isParentPage?`<button type="button" class="btn outline" data-switch-mode="${id}:game" ${playExhausted||busy||!canOperate()?'disabled':''}>🎮 ゲームにきりかえる</button>`:'';
  const stopAction=!isParentPage?`<button type="button" class="btn outline video-stop" data-video-stop="${id}" ${busy||!canOperate()?'disabled':''}>${junior?'⏹️ どうがを やめたよ':'⏹️ 動画をおわる'}</button>`:'';
  const pauseAction=!isParentPage?`<button type="button" class="btn pause-action" data-play-pause="${id}" ${busy||!canOperate()||(paused&&(videoExhausted||playExhausted))?'disabled':''}>${paused?'▶️ 動画を再開':'⏸️ 動画を一時停止'}</button>`:'';
  return `<div class="video-box ${paused?'video-paused':overdue?'video-overdue':''}"><div class="video-head">${junior?'📺 どうがを みているよ':'📺 動画を見ているよ'} <small>1日の動画上限${minutes}分</small></div>`+
    `<div class="video-countdown">${safe(label)}</div>`+
    (paused?'<p class="video-note">動画を止めてね。iPad標準タイマーは自動停止しないため、使っている場合は手動で停止し、再開後に設定し直してください。</p>':overdue?'<p class="video-note">今日の動画時間を使い切ったよ。動画を終了してね。</p>':'')+
    (isParentPage?'':`<p class="video-note">YouTubeを開いている間に知らせるには、下のボタンからiPad標準タイマーを起動してね。</p>`)+
    `<div class="video-actions">${pauseAction}${switchAction}${nativeAction}${stopAction}</div></div>`;
}
const videoNoticeSent = new Set();
function checkVideoNotices(now=Date.now()){
  if(isParentPage||!model.ready||!canOperate()||document.hidden)return;
  for(const id of ids){
    const p=model.profiles[id],due=videoDueMillis(p,now);
    if(isPlayPaused(p))continue;
    if(isDailyMode(p)&&dailyPlayRemaining(p,now)<=0)continue;
    if(!due||now<due)continue;
    const key=`${id}|${due}`;
    if(videoNoticeSent.has(key))continue;
    const storageKey=`asobu.v36.video.lastNotice.${id}`;
    let previous='';try{previous=localStorage.getItem(storageKey)||'';}catch{}
    videoNoticeSent.add(key);
    if(previous===key)continue;
    try{localStorage.setItem(storageKey,key);}catch{}
    showRestNotice(`${playerLabel(id)}：動画の時間だよ！`,isDailyMode(p)&&dailyPlayRemaining(p,now)<=0?'今日の利用時間を使い切りました。動画を終わろう。':'今日の動画時間を使い切りました。動画を終わろう。',`video-${id}-${due}`);
  }
}
// v3.17.0: 保護者承認制の例外利用。以前の休憩残量を消さず次回に繰り越す。









function predictedPlayableTime(p,now,mode){
  const used=mode==='watching'?videoElapsed(p,now):gameDuration(p,now);
  return projectNextPlayableTime(now,used,cycleUsedMs(p),Number(p.restUntil)||0,
    Number(p.manualRestUntil)||0,exceptionDebt(p),advanceEligible);
}
function liveCarryText(p,now,mode){
  const used=mode==='watching'?videoElapsed(p,now):gameDuration(p,now);
  const info=carryoverForecast(p,model.settings,now,used);
  if(!info)return '';
  const morning=dateKey(info.morning)===dateKey(now)?'今朝':'明日';
  if(info.carryMs>0)return morning+'への持ち越し予定 '+brief(info.carryMs);
  if(info.untilMs<=0)return 'これから遊ぶと休憩が'+morning+'に持ち越されるよ';
  return '持ち越し発生まで '+hms(info.untilMs);
}
function stopForecastText(p,now,mode,junior=false){
  if(isDailyMode(p))return dailyPlayRemaining(p,now)>0?'今日の利用枠内なら、終了後も利用できます。':'今日の利用時間を使い切ったよ。終了しよう。';
  const due=predictedPlayableTime(p,now,mode);
  const when=dateKey(now)===dateKey(due)?clock(due):dateTime(due);
  const text=junior?'いま やめたら、つぎに あそべるのは '+when+' だよ':'今やめたら次に遊べる時間は '+when;
  const carry=liveCarryText(p,now,mode);
  return text+(carry?' ／ '+carry:'');
}
async function grantRestException(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  const profile=model.profiles[id];
  if(isDailyMode(profile))return toast('日次上限モードでは上限時間を保護者設定で調整してください。');
  if(!profile||status(profile)!=='resting'){toast('休憩中の子どもだけに特例を許可できます。');return;}
  const reason=prompt('特例の理由を入力してください（80文字以内）','友達からのお誘い');
  if(reason===null)return;
  const trimmed=reason.trim();
  if(!trimmed||trimmed.length>80){toast('理由を80文字以内で入力してください。');return;}
  const raw=prompt('特例の利用上限（分）：15 / 30 / 60','30');
  if(raw===null)return;
  const maxMinutes=Number(raw);
  if(![15,30,60].includes(maxMinutes)){toast('15、30、60分から選んでください。');return;}
  if(!confirm(playerLabel(id)+'に「'+trimmed+'」で最大'+maxMinutes+'分の特例利用を許可しますか？\n未消化の休憩は消えず、利用した分も後から休憩になります。\n開始操作の有効期限は10分です。'))return;
  await runLocked(async()=>{
    const ref=refProfile(id);
    await dbApi.runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists())throw Error('子どもの記録がありません。');
      const p=snap.data(),now=Date.now();
      if(p.activeStart>0||videoStartedMillis(p)>0||waitingRemaining(p,now)<=0)throw Error('すでに利用中か、休憩が終わっています。');
      if(exceptionActive(p))throw Error('特例利用中です。終了後に再度許可してください。');
      const debtMs=Math.ceil(waitingRemaining(p,now));
      if(!Number.isInteger(debtMs)||debtMs<=0||debtMs>7*DAY)throw Error('休憩の残量が正しくありません。');
      tx.update(ref,{restException:{state:'offered',reason:trimmed,grantedAt:dbApi.serverTimestamp(),
        expiresAt:now+10*MIN,maxMinutes,debtMs},updatedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'rest_exception_grant',id,'休憩中',
        '特例'+maxMinutes+'分・持越し休憩'+brief(debtMs));
    });
    toast('特例利用を許可しました。10分以内にiPadから開始してください。');
  });
}
async function cancelRestException(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  if(!confirm(playerLabel(id)+'の未使用の特例許可を取り消しますか？'))return;
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists()||snap.data().restException?.state!=='offered')throw Error('未使用の許可がありません。');
      tx.update(ref,{restException:null,updatedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'rest_exception_cancel',id,'特例許可中','許可取消');
    });
    toast('未使用の許可を取り消しました。');
  });
}


/* v3.35: atomic start/stop/switch and per-child JST daily ledger. */
function timerOperations(){return createTimerOperations({ids,isParentPage,model,runLocked,syncDailyRewardProfile,refProfile,dbApi,sessionsRef,db,refSettings,dailyVideoLimit,isDailyMode,videoStartedMillis,waitingRemaining,dailyPlayRemaining,dailyVideoRemaining,totalPausedMillis,activeElapsed,DAY,dailyPlayContribution,dailyPlayUsageAfter,dailyVideoUsageAfter,videoDailyPauseReset,uid,appendAudit,dailyPlayOperationalLimit,MIN,$,toast,hms,warmAudio,readVideoDayBaseline,exceptionOffer,baselineAt,videoDayRemaining,exceptionStartChange,specialSession,specialTotalMs,specialRestUntil,closeExceptionChange,dailyVideoContribution,videoLimitOf,brief,exceptionDebt,exceptionActive,restEnd,playerLabel});}

async function dailyPlayAction(id,action,mode){return timerOperations().dailyPlayAction(id,action,mode);}
const dailyPlayNotices=new Set();
function dailyPenaltyStatus(p,now){
 const excess=dailyPlayExcess(p,now);
 if(excess>0){
  const {deduction,duration}=dailyTomorrowPreview(p,now);
  const adjustment=deduction?'明日の削減予定 '+deduction+'分':p.dailyPenaltyEnabled?'2分以内は削減なし':'翌日調整はオフ';
  return '上限を '+hms(excess)+' 超過 ／ '+adjustment+'。明日の利用予定枠 '+duration+'。今日の報酬は対象外です。';
 }
 if(!dailyPlayEffectiveLimit(p,now))return '昨日の超過で今日は0分。今日のごほうびもお休みです。';
 return p.dailyPenaltyEnabled===true?'2分を超えたら、超えた分をすべて明日の時間から引くよ。':'上限を守ると翌日にごほうび。';
}
function updateTomorrowCard(card,p,now){
 const panel=card.querySelector('[data-tomorrow]');
 if(!panel)return;
 const excess=dailyPlayExcess(p,now);
 panel.hidden=excess<=0;
 if(panel.hidden)return;
 const {duration,minutes,deduction,selfLimited}=dailyTomorrowPreview(p,now);
 const active=p.activeStart>0||videoStartedMillis(p)>0;
 const over=Math.ceil(excess/1000);
 const elapsed=(over>=60?Math.floor(over/60)+'分':'')+(over%60?over%60+'秒':'');
 panel.querySelector('[data-overrun]').textContent='今日の時間を '+elapsed+' こえたよ';
 panel.querySelector('strong').textContent=duration;
 const hint=!p.dailyPenaltyEnabled?'明日の時間はへらないよ。'
  :!deduction?'2分をこえると、こえた分がぜんぶ明日からへるよ。'
  :!minutes?'明日はお休み。あさってには持ちこさないよ。'
  :selfLimited?'明日は自分で決めた時間のほうが短いよ。'
  :active?'あと1分あそぶと、明日の時間が1分へるよ。':'明日の時間から'+deduction+'分へるよ。';
 panel.querySelector('small').textContent=hint+' 今日のごほうびはお休みだよ。';
}
async function waiveDailyPenalty(id){
 if(!isParentPage||!ids.includes(id)||!canOperate())return;
 const at=Date.now(),expected=dailyPenaltyMinutes(model.profiles[id],at);
 if(!expected)return;
 const input=prompt(playerLabel(id)+'の今日の削減から何分戻しますか？（1〜'+expected+'分）',String(expected));
 if(input===null)return;
 const minutes=Number(input);
 if(!Number.isInteger(minutes)||minutes<1||minutes>expected)return toast('1〜'+expected+'分の整数で入力してください。');
 const reason=prompt('解除する理由（80文字以内）','終了操作の遅れ');
 if(reason===null)return;
 if(!reason.trim()||reason.trim().length>80)return toast('理由を1〜80文字で入力してください。');
 if(!confirm(playerLabel(id)+'の時間を'+minutes+'分戻しますか？ 残る削減は'+(expected-minutes)+'分です。'))return;
 await runLocked(async()=>{
  await syncDailyRewardProfile(id);
  const ref=refProfile(id);
  await dbApi.runTransaction(db,async tx=>{
   const snap=await tx.get(ref),p=snap.data(),now=Date.now(),amount=dailyPenaltyMinutes(p,now);
   if(videoDayIndex(at)!==videoDayIndex(now)||amount!==expected)throw Error('日付か削減時間が変わりました。もう一度確認してください。');
   tx.update(ref,{...dailyReliefPatch(p,now,minutes),updatedAt:dbApi.serverTimestamp()});
   appendAudit(tx,'daily_penalty_waive',id,'今日の削減 '+amount+'分',minutes+'分解除（残り'+(amount-minutes)+'分）：'+reason.trim());
  });
  toast('今日の削減を'+minutes+'分解除しました。');
 });
}
const dailyParentNoticeSent=new Set();
function checkDailyPlayNotices(now){
 if(!canOperate()||document.hidden)return;
 for(const id of ids){
  const p=model.profiles[id];if(!isDailyMode(p))continue;
  const day=videoDayIndex(now),excess=dailyPlayExcess(p,now),active=p.activeStart>0||videoStartedMillis(p)>0;
  const previous=p.dailyRewardHistory?.[String(day-1)];
  const priorOver=previous&&previous.usedMs-previous.limitMinutes*MIN>=30*MIN;
  if(isParentPage){
   const alertDay=excess>=30*MIN?day:priorOver?day-1:null;
   if(alertDay!==null){
    const key=householdId+':'+id+':'+alertDay,storageKey='asobu.daily-parent-over:'+key;
    if(!dailyParentNoticeSent.has(key)){
     dailyParentNoticeSent.add(key);let sent=false;try{sent=localStorage.getItem(storageKey)==='1';}catch{}
     if(!sent&&typeof Notification!=='undefined'&&Notification.permission==='granted'){
      systemNotice(playerLabel(id)+'：利用上限を30分以上超過','保護者画面で利用実績と削減内容を確認してください。','daily-parent-over-'+key);
      try{localStorage.setItem(storageKey,'1');}catch{}
     }
    }
   }
   continue;
  }
  if(!active||isPlayPaused(p))continue;
  const left=dailyPlayRemaining(p,now);
  const operationalExcess=dailyPlayOperationalExcess(p,now);
  const stage=operationalExcess>=30*MIN?'over30':operationalExcess>=5*MIN?'over5':left<=0?'due':left<=MIN?'1':left<=5*MIN?'5':left<=10*MIN?'10':null;
  if(!stage)continue;
  // The daily quota's warnings are per child/day, not per session or device mode.
  const cap=dailyPlayOperationalLimit(p,now),key=householdId+':'+id+':'+day+':'+cap+':'+stage;
  if(dailyPlayNotices.has(key))continue;
  const storageKey='asobu.daily-notice:'+householdId+':'+id;
  const order=['10','5','1','due','over5','over30'];
  let saved=[];try{const x=JSON.parse(localStorage.getItem(storageKey)||'{}');if(x.day===day&&x.cap===cap&&Array.isArray(x.stages))saved=x.stages;}catch{}
  if(saved.includes(stage)){dailyPlayNotices.add(key);continue;}
  const seen=order.slice(0,order.indexOf(stage)+1);
  for(const old of seen)dailyPlayNotices.add(householdId+':'+id+':'+day+':'+cap+':'+old);
  try{localStorage.setItem(storageKey,JSON.stringify({day,cap,stages:[...new Set([...saved,...seen])]}));}catch{}
  const body=stage==='over30'||stage==='over5'?dailyOverrunMessage(p,now,stage==='over30'?30:5):stage==='due'?'今日の利用時間はおしまい。ゲーム・動画を終わろう。':'今日の利用時間はあと'+stage+'分。終わる準備をしよう。';
  showRestNotice(playerLabel(id)+'：時間のお知らせ',body,'daily-play-'+key);
 }
}

async function startVideo(id){return timerOperations().startVideo(id);}
// 🎮⇔📺 切替時は同一利用サイクルの休憩を保留し、各区間は履歴へ残す。
// 最終終了時だけ全区間の実利用時間を休憩として確定する。
async function switchUseMode(id,nextMode){
  if(isParentPage||!ids.includes(id)||!['game','video'].includes(nextMode))return;
  const current=model.profiles[id];
  if(!current)return;
  if(isDailyMode(current))return confirm(playerLabel(id)+'：'+(nextMode==='video'?'動画':'ゲーム')+'に切り替えますか？\n一時停止時間を除き、切替前の利用時間も今日の合計に加算します。')?dailyPlayAction(id,'switch',nextMode):undefined;
  if(nextMode==='video'&&videoDayRemaining(current)<=0)return toast('今日の動画時間を使い切りました。');
  if(nextMode==='video'&&!current.activeStart || nextMode==='game'&&!videoStartedMillis(current))return;
  if(!confirm(playerLabel(id)+'：'+(nextMode==='video'?'ゲームから動画':'動画からゲーム')+'に切り替えますか？\n切替では休憩は発生せず、最後にまとめて休みます。'))return;
  await runLocked(async()=>{
    const ref=refProfile(id),sidRef=dbApi.doc(sessionsRef()),baseline=await readVideoDayBaseline(id);
    const ended=await dbApi.runTransaction(db,async tx=>{
      const [profileSnap,settingsSnap]=await Promise.all([tx.get(ref),tx.get(refSettings())]);
      if(!profileSnap.exists())throw Error('子どもの記録がありません。');
      const p=profileSnap.data();

      if(nextMode==='video'&&!p.activeStart||nextMode==='game'&&!videoStartedMillis(p))throw Error('切替元の利用記録がありません。');
      const end=Date.now(),prior=baselineAt(baseline,end),configured=dailyVideoLimit(settingsSnap.data());
      if(nextMode==='video'&&videoDayRemaining(p,end,configured,prior)<=0)throw Error('今日の動画時間を使い切りました。');
      const start=nextMode==='video'?p.activeStart:videoStartedMillis(p);
      const pauseCount=Number(p.pauseCount)||0,pauseMs=totalPausedMillis(p,end),duration=activeElapsed(p,start,end);
      if(duration<1000||cycleUsedMs(p)+duration>7*DAY)throw Error('利用区間が1秒未満、または7日を超えています。');
      const fromMode=nextMode==='video'?'game':'video';
      const update={cycleUsedMs:cycleUsedMs(p)+duration,
        cycleVideoUsedMs:nextVideoUseMs(cycleVideoUsedMs(p),duration,nextMode==='game'),lastSwitchSessionId:sidRef.id,
        pauseStartedAt:null,pauseTotalMs:0,pauseCount:0,updatedAt:dbApi.serverTimestamp()};
      if(nextMode==='video'){
        Object.assign(update,{activeStart:0,deviceId:null,startedAt:null,endedAt:null,
          videoStartedAt:dbApi.serverTimestamp(),videoDurationMinutes:configured,
          dailyVideoUsage:dailyVideoUsageAfter(p,end,0,prior),videoDailyPause:videoDailyPauseReset()});
      }else{
        Object.assign(update,{videoStartedAt:null,videoDurationMinutes:0,dailyVideoUsage:dailyVideoUsageAfter(p,end,dailyVideoContribution(p,start,end,duration),prior),activeStart:end,
          deviceId:'sw1',startedAt:dbApi.serverTimestamp(),endedAt:null});
      }
      tx.update(ref,update);
      tx.set(sidRef,{childId:id,start,end,duration,activityType:fromMode,
        deviceId:fromMode==='game'?(p.deviceId||'sw1'):'video',
        transition:true,exceptionPlay:exceptionActive(p),pauseMs,pauseCount,
        createdAt:dbApi.serverTimestamp(),createdBy:uid,edited:false});
      appendAudit(tx,'mode_switch',id,fromMode+' '+brief(duration),nextMode+'へ切替（休憩は持ち越し）',sidRef.id);
      return duration;
    });
    toast((nextMode==='video'?'動画':'ゲーム')+'に切り替えました。前の利用'+brief(ended)+'も最後の休憩に加算します。');
  });
}

async function stopVideo(id){return timerOperations().stopVideo(id);}
function renderPlayers(now=Date.now()){
  if(!model.ready)return;
  const keepOpen=new Set([...$('players').querySelectorAll('details[data-player-tools][open]')].map(el=>el.dataset.playerTools));
  $('players').innerHTML=displayIds().map((id,i)=>{
    const p=model.profiles[id]||playerBase(id),st=status(p,now),elapsed=gameDuration(p,now),until=restEnd(p),paused=isPlayPaused(p);
    const dailyMode=isDailyMode(p),dailyLeft=dailyPlayRemaining(p,now),dailyExhausted=dailyMode&&dailyLeft<=0;
    const deduction=dailyPenaltyMinutes(p,now);
    const dailyBadge=dailyMode?`<div class="video-box"><div class="video-head">1日の利用上限 <small>${dailyPlayOperationalLimit(p,now)}分</small></div>
      ${deduction?`<p class="video-note">通常 ${dailyScheduledLimit(p,videoDayIndex(now))}分 − 昨日の超過分 ${deduction}分（今日のみ）</p>`:''}
      ${dailyQuotaControls(p,id,now)}<p class="video-note" data-daily-play>今日の残り ${hms(dailyLeft)}</p>
      <p class="daily-penalty-status" data-daily-penalty ${!isParentPage&&dailyPlayExcess(p,now)>0?'hidden':''}>${safe(dailyPenaltyStatus(p,now))}</p>
      ${dailyExhausted&&st!=='ready'?'<strong>今日の時間はおしまい。今終わろう。</strong>':''}
      ${isParentPage&&deduction?`<button type="button" class="btn outline" data-daily-penalty-waive="${id}" ${busy||!canOperate()?'disabled':''}>今日の削減を一部・すべて解除</button>`:''}</div>`:'';
    const junior=!isParentPage&&ageModeFor(p,now)==='junior';
    const manualControlling=(p.manualRestUntil||0)>Math.max(normalRestEnd(p),now);
    const restAdjusted=st==='resting'&&restWasOverridden(p);
    const restStart=manualControlling?(p.manualRestSetAt?.toMillis?.()||now):(p.restStart||now);
    const restDuration=Math.max(1,manualControlling?(p.manualRestMinutes||1)*MIN:(p.restUntil||0)-(p.restStart||0));
    const title=dailyExhausted&&st==='ready'?'本日終了':paused?'一時停止中':st==='playing'?'ゲーム中':st==='watching'?'動画視聴中':st==='resting'?'休憩中':'利用OK';
    const juniorTitle=dailyExhausted&&st==='ready'?'きょうは おしまい':paused?'⏸️ とめてるよ':st==='playing'?'🎮 あそんでる':st==='watching'?'📺 どうがちゅう':st==='resting'?'💤 おやすみ':'✨ あそべるよ';
    const mainTitle=paused?'一時停止までに あそんだじかん':st==='playing'?'ゲームをはじめてから':st==='watching'?'動画を見はじめてから':st==='resting'?'つぎまで、あと':'ゲームも動画もできるよ！';
    const sub=paused?'計測は一時停止中。ゲームや動画の再開時に「再開」を押してください':st==='playing'?'じぶんで終わる時間をきめよう':st==='watching'?'動画を終えたら、同じ時間休もう':st==='resting'?`${dateTime(until)}から遊べる${manualControlling?'（手動設定）':''}`:'じぶんのタイミングでスタート！';
    const detail=(st==='playing'||st==='watching')?stopForecastText(p,now,st):
      st==='resting'?(restAdjusted?'おうちの人が残り休憩を '+(p.restOverrideMinutes||0)+'分に調整したよ':manualControlling?'手動で設定した待ち時間だよ':`${brief(p.lastDuration)} 利用したので、同じだけ休憩中`):(p.lastDuration>0?'前の休憩はおわったよ':'最初のゲームをはじめよう');
    const juniorMainTitle=st==='playing'?'あそんでいる じかん':st==='watching'?'どうがを みている じかん':st==='resting'?'あと これだけ おやすみ':'いまは あそべるよ！';
    const juniorSub=paused?'ゲーム・どうがも とめよう。おわったら さいかいしてね':st==='playing'?'おわる ときは、ゲームも とめよう':st==='watching'?'どうがを おわったら おやすみ':st==='resting'?'おわったら また あそべるよ':'じぶんで じかんを まもろう！';
    const juniorDetail=(st==='playing'||st==='watching')?stopForecastText(p,now,st,true):
      st==='resting'?`あと ${brief(waitingRemaining(p,now))} おやすみ${restAdjusted?'（おうちの人が調整）':''}`:'ゲームを はじめられるよ！';
    const progress=st==='resting'?Math.min(100,Math.max(0,eligibleElapsed(restStart,now,manualControlling && restStart < (pausePolicy()?.enabledAt||0) ? null : pausePolicy(),nightResumeMillis(p),Number(p.nightResumeWindowEnd)||0)/restDuration*100)):100;
    const actionText=st==='resting'&&exceptionOffer(p,now)?'🎟️ とくべつに あそぶ':junior?(st==='playing'?'🛑 ゲームを やめたよ':st==='watching'?'📺 どうがを みているよ':st==='resting'?'💤 いまは おやすみ':'▶️ ゲームを はじめる'):(st==='playing'?'🛑 ゲームをおわる':st==='watching'?'🎬 動画を視聴中':st==='resting'?'💤 おやすみ中':'▶️ ゲームをはじめる');
    const actions=isParentPage?'':`<button class="action ${st==='playing'?'stop':''}" data-action="${st==='playing'?'end':'start'}" data-child="${id}" ${(st==='resting'&&!exceptionOffer(p,now))||st==='watching'||(dailyExhausted&&st!=='playing')||busy||!canOperate()?'disabled':''}>${actionText}</button>`;
    const videoQuotaReached=videoDayRemaining(p,now)<=0;
    const modeSwitch=!isParentPage&&st==='playing'?`<button type="button" class="btn outline" data-switch-mode="${id}:video" ${dailyExhausted||videoQuotaReached||busy||!canOperate()?'disabled':''}>📺 どうがにきりかえる</button>${videoQuotaReached?'<p class="video-note">今日の動画時間を使い切ったよ。</p>':''}`:'';
    const pauseAction=!isParentPage&&st==='playing'?`<button class="btn pause-action" data-play-pause="${id}" ${busy||!canOperate()||(paused&&dailyExhausted)?'disabled':''}>${paused?'▶️ ゲームを再開':'⏸️ ゲームを一時停止'}</button>`:'';
    const pausedNote=paused?`<div class="play-paused-note" role="status">一時停止中：この時間はゲーム・動画の利用時間に含まれません。必ず実機も止めてください。</div>`:'';
    const recordTime=p.manualRestSetAt?.toMillis?.()||0;
    const carried=cycleUsedMs(p);
    const cycleNote=carried>0?`<p class="video-note">🔄 切替前の利用${brief(carried)}も、最後の休憩に加算されるよ。</p>`:'';
    const recordText=restAdjusted?`保護者が残り休憩を${p.restOverrideMinutes||0}分に短縮したよ` : recordTime?`最後の手動操作：${p.manualRestSetRole==='parent'?'保護者':'子ども用画面'}・${dateTime(recordTime)}・${p.manualRestUntil>0?`${p.manualRestMinutes||0}分の設定`:'解除'}`:'手動待ち時間の設定履歴なし';
    const manualAction=`<button class="btn outline manual-open" data-manual="${id}" ${p.activeStart>0||videoStartedMillis(p)>0||busy||!canOperate()?'disabled':''}>⏳ 待ち時間を手動で設定</button>`;
    const restOverrideAction=isParentPage&&st==='resting'?`<button type="button" class="btn outline" data-rest-override="${id}" ${busy||!canOperate()?'disabled':''}>休憩の残りを上書き（保護者）</button>`:'';
    const earlyPossible=canEarlyResume(p,now);
    const tooEarlyForMorning=!isParentPage&&pausePolicy()&&isNightPaused(now)&&waitingRemaining(p,now)>0&&!resumedThisNight(p,now)&&!canResumeInMorning(now,pausePolicy().end);
    const nightAction=!isParentPage&&earlyPossible
      ? `<button class="btn early-resume-action" data-night-resume="${id}" ${busy||!canOperate()||!hasNightResumeRuleConfig()?'disabled':''}>☀️ いまから休憩の消化を再開</button><p class="early-resume-hint">夜間の停止だけを解除。残りの休憩時間はそのまま守ろう。</p>${!hasNightResumeRuleConfig()?'<p class="early-resume-hint">保護者画面で夜間停止設定を一度保存してください。</p>':''}`
      : (!isParentPage&&resumedThisNight(p,now)&&waitingRemaining(p,now)>0?'<p class="early-resume-hint early-active">☀️ 今朝は休憩時間を消化中</p>':tooEarlyForMorning?'<p class="early-resume-hint">前倒し再開は、翌朝5:00以降に起きてから押してね。夜のうちは操作できないよ。</p>':'');
    const videoAction=renderVideoAction(id,p,now);
    const exceptionUsed=cycleUsedMs(p)+(st==='playing'?gameDuration(p,now):st==='watching'?videoElapsed(p,now):0);
    const exceptionOver=exceptionActive(p)&&exceptionUsed>Number(p.restException.maxMinutes)*MIN;
    const exceptionNote=exceptionActive(p)?`<p class="feedback-reply" role="status">🎟️ 特例利用中：最大${Number(p.restException.maxMinutes)}分。以前の休憩${brief(exceptionDebt(p))}と、今回の利用分は終了後に休もう。${exceptionOver?'<strong>許可時間を過ぎています。いま終了しよう。</strong>':''}</p>`:exceptionOffer(p,now)?'<p class="feedback-reply">🎟️ 保護者が特例を許可したよ。10分以内にゲームか動画を始めてね。</p>':'';
    const undo=undoKind(p,now);
    const undoAction=undo?`<button class="btn outline undo-action" data-undo="${id}" ${busy||!canOperate()?'disabled':''}>↩️ まちがえた！ あと${Math.max(1,Math.ceil((30000-(now-stampMillis(undo==='start'?p.startedAt:p.endedAt)))/1000))}秒</button>`:'';
    const retroAction=isParentPage&&dailyMode&&st==='ready'?dailyParentStartButton(id):!dailyMode&&(st==='ready'||st==='playing')?`<button class="btn outline retro-start" data-retro-start="${id}" ${busy||!canOperate()?'disabled':''}>${st==='playing'?'⏮️ 開始時刻を修正':'⏮️ 開始忘れ・時刻を指定'}</button>`:'';
    const correction=isParentPage&&!dailyMode&&st==='playing'&&!!$('correct-dialog')?`<button class="btn outline correction-action" data-correct="${id}" ${busy||!canOperate()?'disabled':''}>終了忘れを修正</button>`:'';
    const pokemonReward=rewardActionFor(id,now);
    const carry=nightCarryoverInfo(p,now);
    const carryBadge=carry?`<div class="night-carryover-badge night-carryover-${carry.phase}" role="status">${safe(carry.message)}</div>`:'';
    const penaltyBanner=rewardSuspended(p,now)?`<p class="penalty-notice" role="status">⚠️ ${safe(rewardSuspensionText(p,now))}。まえに ゲットした ポケモンは なくならないよ。</p>`:'';
    const today=todayTotal(id,now),count=model.sessions.filter(s=>s.childId===id&&s.end>=dayStart(now)).length;
    const gameToday=model.sessions.reduce((sum,s)=>sum+(s.childId===id && s.activityType!=='video'?activeSessionOverlap(s,dayStart(now),addDays(dayStart(now),1)):0),0)+(p.activeStart>0?Math.round(overlap(p.activeStart,now,dayStart(now),addDays(dayStart(now),1))*gameDuration(p,now)/Math.max(1,now-p.activeStart)):0);
    const videoToday=Math.max(0,today-gameToday);
    const age = ageOf(p, now);
    const subtitle = age === null ? '年齢未設定' : `${age}さい`;
    return `<article class="player ${themeFor(p)} ${junior?'age-junior':''} ${!isParentPage&&id===focusChild?'ui-player-focused':''}" data-player-id="${id}" data-age-mode="${junior?'junior':'standard'}"><div class="player-head"><div><div class="player-name"><span class="emoji">${symbolFor(p)}</span>${safe(playerLabel(id))}</div><div class="player-sub">${safe(subtitle)}${junior?' · 🌱 やさしい がめん':''}</div></div><span class="pill ${st}">${junior?juniorTitle:title}</span></div>
      <div class="big-time"><div class="caption">${dailyExhausted&&st==='ready'?'きょうは おしまい':junior?juniorMainTitle:mainTitle}</div><div class="digits">${hms(summaryFor(p,now))}</div><div class="detail">${safe(dailyMode&&st==='ready'?(dailyExhausted?'今日の利用時間はおしまい。':'残り時間の中で遊ぼう。'):junior?juniorSub:sub)}</div></div>
      <div class="progress"><i style="width:${progress.toFixed(1)}%"></i></div><div class="forecast"><strong>${junior?'⏰ じかんの おやくそく':st==='playing'?'⏰ いま終わったら':st==='watching'?'📺 いま終わったら':st==='resting'?'⌛ 前の利用時間':'✨ じぶんでじかんを決めよう'}</strong><div class="forecast-line">${safe(dailyExhausted&&st==='ready'?'今日の利用時間はおしまい。':junior?juniorDetail:detail)}</div>${!dailyMode&&!junior&&st==='playing'&&!pausePolicy()?'<small>あと5分あそぶと、休憩時間も5分増えるよ</small>':''}</div>
      ${dailyMode&&!isParentPage?'<section class="tomorrow-card" data-tomorrow hidden><span data-overrun></span><div>明日あそべる時間 <strong></strong></div><small></small></section>':''}
      <div class="player-primary-actions">${actions}${pauseAction}${modeSwitch}${videoAction}${dailyBadge}${selfLimitCard(p,id,now,{parent:isParentPage,own:selfLimitChildId,enabled:!busy&&canOperate()})}${isParentPage&&dailyMode&&(st==='playing'||st==='watching')?`<button class="btn outline" data-daily-parent-stop="${id}:${st==='playing'?'game':'video'}" ${busy||!canOperate()?'disabled':''}>利用を終了（保護者）</button>`:''}</div>${pausedNote}${cycleNote}${exceptionNote}${carryBadge}${undoAction}${!isParentPage?retroAction:''}${penaltyBanner}${pokemonReward}
      <details class="player-tools" data-player-tools="${id}" ${keepOpen.has(id)?'open':''}>
        <summary>⏳ 待ち時間の調整・その他の操作</summary>
        <div class="player-tools-content">${retroAction}${manualAction}${restOverrideAction}${nightAction}${correction}<div class="manual-info">${safe(recordText)}${p.manualRestUntil>now?`<strong>手動設定の残り：${brief(manualWaitRemaining(p,now))}</strong>`:''}</div></div>
      </details><div class="mini screen-summary"><div>今日の合計<strong>${brief(today)}</strong></div><div>ゲーム<strong>${brief(gameToday)}</strong></div><div>動画<strong>${brief(videoToday)}</strong></div><div>今日の終了<strong>${count}回</strong></div></div></article>`;
  }).join('');
  for(const card of $('players').querySelectorAll('[data-player-id]')){
    updateTomorrowCard(card,model.profiles[card.dataset.playerId],now);
  }
}
function weekData(now=Date.now()){
  const today=dayStart(now),days=Array.from({length:7},(_,i)=>addDays(today,i-6));
  const ordered=displayIds();
  const totals=days.map(d=>ordered.map(id=>{
    const end=addDays(d,1),p=model.profiles[id];
    let game=0,video=0;
    for(const s of model.sessions){
      if(s.childId!==id)continue;
      const used=activeSessionOverlap(s,d,end);
      if(s.activityType==='video')video+=used;else game+=used;
    }
    if(p?.activeStart>0)game+=Math.round(overlap(p.activeStart,now,d,end)*gameDuration(p,now)/Math.max(1,now-p.activeStart));
    const vs=videoStartedMillis(p);if(vs>0)video+=Math.round(overlap(vs,now,d,end)*videoElapsed(p,now)/Math.max(1,now-vs));
    return {game,video,total:game+video};
  }));
  return {days,ordered,totals};
}
function renderParentTodayUsage(now=Date.now()){
  const root=$('parent-today-usage');if(!isParentPage||!root||!model.ready)return;
  const start=dayStart(now),end=addDays(start,1);
  root.innerHTML=displayIds().map(id=>{
    const p=model.profiles[id],videoStart=videoStartedMillis(p);
    const video=model.sessions.reduce((sum,s)=>sum+(s.childId===id&&s.activityType==='video'?activeSessionOverlap(s,start,end):0),0)+(videoStart>0?Math.round(overlap(videoStart,now,start,end)*videoElapsed(p,now)/Math.max(1,now-videoStart)):0);
    const total=todayTotal(id,now),game=Math.max(0,total-video);
    const width=total?Math.max(0,Math.min(100,game/total*100)):0;
    return `<div class="parent-usage-row"><div><strong>${safe(playerLabel(id))}</strong><strong>${safe(brief(total))}</strong></div><div class="parent-usage-bar" aria-hidden="true"><i style="width:${width}%"></i><b style="width:${total?100-width:0}%"></b></div><small>ゲーム ${safe(brief(game))} ／ 動画 ${safe(brief(video))}</small></div>`;
  }).join('');
}
function renderWeek(){
  renderParentTodayUsage();const root=$('week-chart');if(!root)return;
  const {days,ordered,totals}=weekData();
  const max=Math.max(15*MIN,...totals.flat().map(v=>v.total));
  const legend=ordered.map(id=>`<span class="week-legend-person"><strong>${safe(playerLabel(id))}</strong><i class="week-swatch ${themeFor(model.profiles[id])} game" aria-hidden="true"></i>ゲーム<i class="week-swatch ${themeFor(model.profiles[id])} video" aria-hidden="true"></i>動画</span>`).join('');
  root.innerHTML=`<div class="chart-legend week-legend">${legend}</div>`+days.map((d,i)=>{
    const label=reportDateLabel(d),t=totals[i];
    const bars=t.map((v,j)=>{
      const id=ordered[j],theme=themeFor(model.profiles[id]),name=safe(playerLabel(id));
      const breakdown='ゲーム '+brief(v.game)+' ／ 動画 '+brief(v.video);
      return `<div class="week-person"><div class="track week-stacked ${theme}" role="img" aria-label="${name}：${safe(breakdown)}"><i class="week-segment game" style="width:${v.game/max*100}%"></i><i class="week-segment video" style="width:${v.video/max*100}%"></i></div><strong class="week-person-total" aria-label="${name}の合計 ${safe(brief(v.total))}">${safe(brief(v.total))}</strong><small class="week-breakdown">${safe(breakdown)}</small></div>`;
    }).join('');
    return `<div class="week-row"><div class="week-label">${safe(label)}</div><div class="week-bars">${bars}</div></div>`;
  }).join('');
}
function daySessions(){const start=selectedDay,end=addDays(start,1);const arr=[...model.sessions];const now=Date.now();for(const id of ids){const p=model.profiles[id];if(p?.activeStart>0)arr.push({sid:'active-'+id,childId:id,start:p.activeStart,end:now,duration:gameDuration(p,now),pauseMs:totalPausedMillis(p,now),deviceId:p.deviceId,ongoing:true});
  const vs=videoStartedMillis(p);if(vs>0)arr.push({sid:'video-active-'+id,childId:id,start:vs,end:now,duration:videoElapsed(p,now),pauseMs:totalPausedMillis(p,now),activityType:'video',ongoing:true});}
  if(model.historyExtra && model.historyExtra.day===selectedDay){for(const s of model.historyExtra.items){if(!arr.some(x=>x.sid===s.sid))arr.push(s);}}
  return arr.filter(s=>activeSessionOverlap(s,start,end)>0).sort((a,b)=>b.start-a.start);
}
function renderHistory(){const target=$('history-list');if(!target)return;const sessions=daySessions(),start=selectedDay,end=addDays(start,1);
 $('history-date').value=dateKey(start);
 const frac=t=>Math.min(100,Math.max(0,(t-start)/(end-start)*100));
 const lines=displayIds().map((id,i)=>{const segs=sessions.filter(s=>s.childId===id).map(s=>`<i class="tseg ${themeFor(model.profiles[id])}" title="${safe(dateTime(s.start))}〜${safe(dateTime(s.end))}" style="left:${frac(s.start).toFixed(2)}%;width:${Math.max(.1,frac(s.end)-frac(s.start)).toFixed(2)}%"></i>`).join('');return `<div class="tlrow"><span>${safe(playerLabel(id))}</span><div class="tlbar">${segs}</div></div>`;}).join('');
 $('timeline').innerHTML=`<div class="tlaxis"><span>0時</span><span>6時</span><span>12時</span><span>18時</span><span>24時</span></div><div class="timeline-people">${lines}</div>`;
 target.innerHTML=sessions.length?sessions.map(s=>`<div class="history-entry"><div><strong>${s.activityType==='video'?'📺 動画':'🎮 ゲーム'} · ${safe(playerLabel(s.childId))}</strong><small>${dateTime(s.start)} 〜 ${s.ongoing?'現在':dateTime(s.end)} ${s.edited?'（修正済み）':''}${Number(s.pauseMs)>0?`（一時停止 ${brief(Number(s.pauseMs))}）`:''}</small></div><div class="right-entry"><strong>${brief(s.duration)}</strong>${isParentPage&&!s.ongoing?`<button class="btn outline" data-edit="${safe(s.sid)}">修正</button>`:''}</div></div>`).join('') :'<div class="empty">この日のゲーム・動画の記録はまだありません</div>';
}
// v3.12.0 UI navigation: changing tabs never mutates rewards, sessions or Firestore.
const KID_VIEWS=['time','challenge','pokemon','feedback','more','updates'];
const PARENT_VIEWS=['home','actions','feedback','reports','more','updates'];
const VIEW_CAPTIONS={time:'じぶんの じかんを みよう',challenge:'できた ことを えらんで おくろう',pokemon:'ゲットした ポケモンと あいぼうを みよう',feedback:'おうちのひとへ こまったことや アイデアを おくろう',more:'あそんだ じかんと おしらせを みよう',updates:'あぷりの あたらしい ところを みよう'};
function revealNavigation(){
  const nav=$(isParentPage?'parent-primary-nav':'kid-primary-nav');
  if(nav&&typeof nav.scrollIntoView==='function')nav.scrollIntoView({behavior:'auto',block:'start'});
}
function renderReleaseNotes(){
  const root=$('release-notes-list');if(!root)return;
  document.querySelectorAll('.app-version,[data-release-current]').forEach(el=>el.textContent=version);
  if(!Array.isArray(RELEASE_NOTES)||!RELEASE_NOTES.length||RELEASE_NOTES[0].version!==version){
    root.textContent='更新履歴のバージョン情報を確認できません。';
    return;
  }
  root.innerHTML=RELEASE_NOTES.map((entry,index)=>{
    const title=safe(entry.title),v=safe(entry.version);
    const date=entry.date?'<time datetime="'+safe(entry.date)+'">'+safe(entry.date.replaceAll('-','/'))+'</time>':'';
    const items=entry.changes.map(change=>'<li>'+safe(change)+'</li>').join('');
    return '<details class="release-notes-entry" '+(index===0?'open':'')+'>'+
      '<summary><span class="release-notes-entry-title"><strong>'+v+'</strong><span>'+title+'</span></span>'+
      '<span class="release-notes-entry-meta">'+(index===0?'<span class="release-notes-new">最新</span>':'')+
      date+'</span></summary><ul class="release-notes-changes">'+items+'</ul></details>';
  }).join('');
}

function setKidView(view,scroll=true){
  if(isParentPage||!KID_VIEWS.includes(view))return;
  kidView=view;historyTab=view==='more'?'history':'home';
  for(const v of KID_VIEWS)$('kid-pane-'+v)?.classList.toggle('hidden',v!==view);
  document.querySelectorAll('[data-kid-view]').forEach(button=>{
    const active=button.dataset.kidView===view||(view==='updates'&&button.id==='kid-more-toggle');
    button.classList.toggle('is-active',active);
    button.setAttribute('aria-current',active?'page':'false');
  });
  const caption=$('kid-view-caption');if(caption)caption.textContent=VIEW_CAPTIONS[view];
  if(view==='more'&&model.ready){renderWeek();renderHistory();}
  if(scroll)revealNavigation();
}
function setParentNavCount(id,count){const el=$(id);if(!el)return;el.textContent=count>99?'99+':String(count);el.classList.toggle('hidden',!count);}
function setParentActionSection(section='overview',focus=false){
  if(!isParentPage||!['overview','bonus','release','honesty'].includes(section))return;
  if($('parent-actions-menu'))$('parent-actions-menu').open=false;
  $('parent-actions-overview')?.classList.toggle('hidden',section!=='overview');
  $('parent-management')?.classList.toggle('hidden',section==='overview');
  $('parent-actions-back')?.classList.toggle('hidden',section==='overview');
  document.querySelectorAll('[data-action-panel]').forEach(panel=>panel.classList.toggle('hidden',panel.dataset.actionPanel!==section));
  if(focus){revealNavigation();(section==='overview'?$('parent-actions-menu')?.querySelector('summary'):$('parent-actions-back'))?.focus({preventScroll:true});}
}
function setParentReportSection(section='overview',focus=false){
  if(!isParentPage||!['overview','day','week','calendar','weekly'].includes(section))return;
  $('parent-reports-overview')?.classList.toggle('hidden',section!=='overview');
  $('parent-reports-back')?.classList.toggle('hidden',section==='overview');
  document.querySelectorAll('[data-report-panel]').forEach(panel=>panel.classList.toggle('hidden',panel.dataset.reportPanel!==section));
  $('parent-focus-toolbar')?.classList.add('hidden');
  if(focus){revealNavigation();(section==='overview'?$('parent-reports-overview')?.querySelector('button'):$('parent-reports-back'))?.focus({preventScroll:true});}
}
function setParentMoreSection(section='overview',focus=false){
  if(!isParentPage||!['overview','family','export','google','manual','audit'].includes(section))return;
  const menu=$('parent-settings-menu');
  if(menu)menu.open=false;
  $('parent-more-overview')?.classList.toggle('hidden',section!=='overview');
  $('parent-settings-back')?.classList.toggle('hidden',section==='overview');
  $('google-home-panel')?.classList.toggle('hidden',!['google','manual'].includes(section));
  document.querySelectorAll('[data-more-panel]').forEach(panel=>panel.classList.toggle('hidden',panel.dataset.morePanel!==section));
  $('parent-focus-toolbar')?.classList.toggle('hidden',section!=='overview');
  if(focus){
    revealNavigation();
    if(section==='overview')menu?.querySelector('summary')?.focus({preventScroll:true});
    else $('parent-settings-back')?.focus({preventScroll:true});
  }
}
function setParentView(view,scroll=true,targetId=''){
  if(!isParentPage||!PARENT_VIEWS.includes(view))return;
  parentView=view;
  for(const v of PARENT_VIEWS)$('parent-pane-'+v)?.classList.toggle('hidden',v!==view);
  document.querySelectorAll('[data-parent-view]').forEach(button=>{
    if(!button.classList.contains('ui-nav-button'))return;
    const active=button.dataset.parentView===view||(view==='updates'&&button.dataset.parentView==='more');
    button.classList.toggle('is-active',active);
    button.setAttribute('aria-current',active?'page':'false');
  });
  const parentFocus=$('parent-focus-toolbar');
  // The global child selector applies to calendar, buddy and Pokédex, not to the two-child home.
  if(parentFocus)parentFocus.classList.toggle('hidden',view==='home'||view==='actions'||view==='feedback');
  if(view==='actions'){const targetSections={'bonus-admin':'bonus','pokemon-release-admin':'release','honesty-admin':'honesty'};setParentActionSection(targetSections[targetId]||'overview');}
  if(view==='reports')setParentReportSection();
  if(view==='more')setParentMoreSection();
  else if($('parent-settings-menu'))$('parent-settings-menu').open=false;
  if(view!=='actions'&&$('parent-actions-menu'))$('parent-actions-menu').open=false;
  if(view==='updates')parentFocus?.classList.add('hidden');
  if(view==='reports'&&model.ready){renderWeek();renderHistory();}
  if(view==='home')renderParentDashboard();
  if(scroll){
    if(targetId){const target=$(targetId);if(target){for(let details=target.closest('details');details;details=details.parentElement?.closest('details'))details.open=true;target.scrollIntoView({behavior:'auto',block:'start'});}else revealNavigation();}
    else revealNavigation();
  }
}
function setFocusChild(id,syncApprovals=true){
  if(!ids.includes(id))return;
  if((isParentPage?parentFocusChild:focusChild)!==id&&$('team-picker')?.open){ // A picker must not silently switch to the other child's Pokémon.
    $('team-picker').close();editingTeamSlot=null;
  }
  if(isParentPage)parentFocusChild=id;else focusChild=id;
   feedbackUi?.setChild(id);
  favoriteTeamChild=id;effortCalendarChild=id;
  for(const selectId of ['team-child','effort-calendar-child','pokedex-child','parent-focus-child']){
    const el=$(selectId);if(!el)continue;
    for(const option of el.options)if(ids.includes(option.value))option.textContent=playerLabel(option.value);
    el.value=id;
  }
  const heading=$('kid-focus-name');if(heading)heading.textContent=`${playerLabel(id)}の がんばり・ポケモン・いけん`;
  if(!isParentPage)document.querySelectorAll('#players [data-player-id]').forEach(card=>card.classList.toggle('ui-player-focused',card.dataset.playerId===id));
  document.querySelectorAll('[data-focus-child]').forEach(button=>{
    button.textContent=playerLabel(button.dataset.focusChild);
    button.setAttribute('aria-pressed',String(button.dataset.focusChild===id));
  });
  // Parent approvals default to all; switching the global child selector sets a focused filter.
  if(isParentPage){if(syncApprovals)approvalFilter=id;renderApprovals();}
  renderActivities();renderBonuses();renderBuddy();renderFavoriteTeam();renderEffortCalendar();renderPokedex();renderKidSpotlight();renderKidNextAction();renderRetroAdmin();
}
function renderKidSpotlight(){
  const box=$('kid-spotlight-message');if(!box||!model.ready)return;
  const id=focusChild,p=model.profiles[id];
  if(!model.bonusLoaded||!model.rewardsLoaded){box.textContent='ポケモンのごほうびを かくにん中…';return;}
  const count=availableBonusGrants(id).length;
  const waiting=model.activityRequests.filter(x=>x.childId===id&&x.status==='pending').length;
  const result=claimEligibility(id);
  const pieces=[];
  if(count)pieces.push(`とくべつボーナス ${count}ひき`);
  if(result.ok)pieces.push(result.candidates.some(c=>c.record)?'じかんの やくそくの ポケモンを ゲットできるよ':'ゲームのポケモンを ゲットできるよ');
  if(waiting)pieces.push(`チャレンジ ${waiting}けん かくにんまち`);
  box.textContent=pieces.length?pieces.join('　・　'):'きょうも じぶんのペースで たのしもう！';
}
// A simple, current-state explanation. It describes what to do, not what an unobserved Switch is doing.
function renderKidNextAction(now=Date.now()){
  const title=$('kid-next-action'),details=$('kid-next-detail');
  if(!title||!details||!model.ready)return;
  const p=model.profiles[focusChild];
  if(!p)return;
  const name=playerLabel(focusChild),st=status(p,now);
  let heading='',message='';
  if(!canOperate()){heading='つうしんを かくにんしよう';message='あたらしい じかんを かくにんちゅう。つながるまで ボタンを おさないでね。';}
  else if(isDailyMode(p)&&dailyPlayRemaining(p,now)<=0){
    heading='きょうの じかんは おしまい';
    const active=p.activeStart>0||videoStartedMillis(p)>0;
    message=(active?'ゲーム・どうがを とめて「おわる」を おしてね。':'')+
      (!active||dailyPlayExcess(p,now)>0?'あした あそべるじかんは '+dailyTomorrowPreview(p,now).duration+' だよ。':'');
  }
  else if(isPlayPaused(p)){heading='いちじていし しているよ';message='ゲーム・どうがも とめよう。つづけるときは「さいかい」を おしてね。';}
  else if(st==='playing'){heading='おわるときは ゲームも とめよう';message='Switchを おわってから「ゲームをおわる」を おしてね。';}
  else if(st==='watching'){heading='どうがを おえたら おそう';message='どうがを とめてから「動画をおわる」を おしてね。';}
  else if(st==='resting'){heading='いまは おやすみの じかん';message='あと '+brief(waitingRemaining(p,now))+' やすもう。やすみが おわったら また あそべるよ。';}
  else{heading='ゲームか どうがを はじめられるよ';message='どちらかの「はじめる」を おしてね。おわるときも わすれずに おそう。';}
  const nextHeading=name+'：'+heading;
  if(title.textContent!==nextHeading)title.textContent=nextHeading;
  if(details.textContent!==message)details.textContent=message;
}
function renderParentDashboard(now=Date.now()){
  if(!isParentPage||!$('parent-dashboard-cards'))return;
  const container=$('parent-dashboard-cards');
  const pending=model.activityRequests.filter(a=>a.status==='pending');
  const stale=pending.filter(a=>stampMillis(a.requestedAt)>0&&now-stampMillis(a.requestedAt)>=DAY).length;
  const total=pending.length;
  const feedbackCountText=$('feedback-open-count')?.textContent||'';
  const feedbackOpen=Number(feedbackCountText.match(/[0-9]+/)?.[0]||0);
  const retroPending=model.retroReports.filter(x=>x.reviewStatus==='pending').length;
  const thresholds=model.retroReportsLoaded?ids.filter(id=>unresolvedNotices(model.retroReports,id,now).length>=RETRO_PENALTY_THRESHOLD).length:0;
  const extensionPending=ids.filter(id=>extensionRequestFor(model.profiles[id],videoDayIndex(now))?.status==='pending').length;
  const actionCount=total+retroPending+thresholds+extensionPending;
  setParentNavCount('parent-nav-actions',actionCount);
  if($('parent-home-actions'))$('parent-home-actions').textContent=model.activityLoaded&&model.retroReportsLoaded?actionCount+'件':'確認中';
  if($('parent-home-feedback'))$('parent-home-feedback').textContent=feedbackCountText.includes('件')?feedbackOpen+'件':'確認中';
  const actionParts=[];
  if(extensionPending)actionParts.push('追加時間申請 '+extensionPending+'件');
  if(retroPending)actionParts.push('開始忘れの申告 '+retroPending+'件');
  if(thresholds)actionParts.push('指摘3回の判断 '+thresholds+'件');
  if(total)actionParts.push('活動の承認待ち '+total+'件'+(stale?'（24時間以上 '+stale+'件）':''));
  if(feedbackOpen)actionParts.push('いけんばこ・要確認 '+feedbackOpen+'件');
  $('parent-action-summary').textContent=!model.activityLoaded||!model.retroReportsLoaded||!feedbackCountText.includes('件')?'申請状況を確認中…':actionParts.length?actionParts.join(' ／ '):'現在、未対応の申請・申告・意見はありません';
  $('dashboard-sync-status').textContent=canOperate()?'クラウド確認済み':'通信・同期を確認中';
  renderDailyQuotaReport(now);parentQuotaAlerts(now);
  if(!model.ready){container.innerHTML='<p class="empty">家族の情報を読み込み中…</p>';return;}
  const opened=new Set([...container.querySelectorAll('details[data-home-actions][open]')].map(el=>el.dataset.homeActions));
  const active=document.activeElement,activeCard=active?.closest?.('[data-home-actions]');
  const activeKey=activeCard&&active.tagName==='BUTTON'?[...active.attributes].find(at=>at.name.startsWith('data-'))?.name:null;
  const activeValue=activeKey?active.getAttribute(activeKey):null;
  container.innerHTML=ids.map(id=>{
    const p=model.profiles[id]||playerBase(id),st=status(p,now);
    const names={playing:'ゲーム中',watching:'動画中',resting:'休憩中',ready:'あそべる'};
    if(isPlayPaused(p))names[st]='一時停止中';
    const state=st==='ready'&&isDailyMode(p)&&dailyPlayRemaining(p,now)<=0?'本日の上限到達':names[st]||'確認中';
    const e=p.restException;
    const restOverrideControl=st==='resting'?`<button type="button" class="btn outline" data-rest-override="${id}" ${busy||!canOperate()?'disabled':''}>残り休憩時間を上書き</button>`:'';
    const exceptionControl=st==='resting'&&!isDailyMode(p)?`<button type="button" class="btn outline" data-rest-exception-grant="${id}" ${busy||!canOperate()?'disabled':''}>🎟️ 特例で遊ぶことを許可</button>`+(e?.state==='offered'?`<button type="button" class="btn outline" data-rest-exception-cancel="${id}">未使用の特例を取り消す</button>`:''):exceptionActive(p)?'<small>🎟️ 保護者承認の特例利用中（終了後に休憩を繰り越し）</small>':'';
    const detail=st==='resting'?`残り ${brief(waitingRemaining(p,now))}`:st==='playing'?`開始から ${brief(gameDuration(p,now))}`:st==='watching'?`視聴時間 ${brief(videoElapsed(p,now))}`:isDailyMode(p)&&dailyPlayRemaining(p,now)<=0?'今日の利用時間を使い切りました':'ゲーム・動画を開始できます';
    const carry=nightCarryoverInfo(p,now);
    const retroControl=isDailyMode(p)&&st==='ready'?dailyParentStartButton(id):!isDailyMode(p)&&(st==='playing'||st==='ready')?`<button type="button" class="btn outline" data-retro-start="${id}" ${busy||!canOperate()?'disabled':''}>開始時刻を${st==='playing'?'修正':'後から入力'}</button>`:'';
    return `<article class="ui-person-summary ${id}"><div class="parent-person-head"><strong>${safe(playerLabel(id))}</strong><span class="ui-person-state ${st}">${state}</span></div><div class="parent-person-time">${safe(detail)}</div>${carry?`<small class="night-carryover-summary">${safe(carry.message)}</small>`:''}<small>今日の合計 ${brief(todayTotal(id,now))}</small>${isDailyMode(p)?`<small>日次上限 ${dailyPlayOperationalLimit(p,now)}分／残り ${hms(dailyPlayRemaining(p,now))}</small>${dailyPenaltyMinutes(p,now)?`<small>本日削減 ${dailyPenaltyMinutes(p,now)}分（通常 ${dailyScheduledLimit(p,videoDayIndex(now))}分）</small>`:''}<small class="daily-penalty-status">${safe(dailyPenaltyStatus(p,now))}</small>${dailyPlayExcess(p,now)>=30*MIN||((p.dailyRewardHistory?.[String(videoDayIndex(now)-1)]?.usedMs||0)-(p.dailyRewardHistory?.[String(videoDayIndex(now)-1)]?.limitMinutes||0)*MIN>=30*MIN)?'<strong class="daily-penalty-status">30分以上の超過あり。利用状況を確認してください。</strong>':''}`:''}${exceptionActive(p)?'<small>特例利用中（終了後に休憩を繰り越し）</small>':''}<details class="parent-person-actions" data-home-actions="${id}" ${opened.has(id)?'open':''}><summary>その他の操作</summary><div>${restOverrideControl}${exceptionControl}${retroControl}${isDailyMode(p)?dailyQuotaControls(p,id,now):''}${isDailyMode(p)&&dailyPenaltyMinutes(p,now)?`<button type="button" class="btn outline" data-daily-penalty-waive="${id}" ${busy||!canOperate()?'disabled':''}>今日の削減を一部・すべて解除</button>`:''}<button type="button" class="btn outline" data-parent-view="home" data-focus-target="players">時間の詳細・調整</button></div></details></article>`;
  }).join('');
  if(activeCard){const next=[...container.querySelectorAll('[data-home-actions]')].find(el=>el.dataset.homeActions===activeCard.dataset.homeActions);const target=activeKey?[...next?.querySelectorAll('button')||[]].find(el=>el.getAttribute(activeKey)===activeValue):next?.querySelector('summary');target?.focus({preventScroll:true});}
}
function playerLayoutSignature(now=Date.now()){
  if(!model.ready)return '';
  return JSON.stringify({online:canOperate(),busy,selfLimitChildId,day:rewardDayIndex(now),kids:ids.map(id=>{
    const p=model.profiles[id]||{};
    return [id,status(p,now),ageModeFor(p,now),p.activeStart,videoStartedMillis(p),pauseStartedMillis(p),p.pauseTotalMs,p.pauseCount,videoDueMillis(p,now)<=now,videoDayRemaining(p,now)<=0,dailyVideoLimit(model.settings),p.dailyVideoUsage?.day,p.dailyVideoUsage?.usedMs,p.videoDailyPause?.usedMs,p.playMode,p.dailyLimitMinutes,p.selfLimitMode,p.selfLimitByDay,p.selfLimitSchedule,p.dailyPenaltyEnabled,p.dailyPenaltyWaivedDay,dailyPenaltyMinutes(p,now),p.dailyCalendar,p.dailyExtra,p.dailyExtensionRequest,p.dailyPlayUsage?.day,p.dailyPlayUsage?.usedMs,p.dailyPlayPause?.usedMs,dailyPlayRemaining(p,now)<=0,
      p.restUntil,p.restStart,p.lastDuration,p.manualRestUntil,p.manualRestMinutes,
      p.lastSessionId,p.rewardLastDayIndex,p.rewardBlockedSessionId,p.rewardLastSessionId,
      p.rewardSuspendedUntil,stampMillis(p.updatedAt),
      undoKind(p,now),canEarlyResume(p,now),cycleUsedMs(p),p.restException?.state||'',p.restException?.expiresAt||0,nightCarryoverInfo(p,now)?.phase||'',claimEligibility(id,now).label];
  })});
}
function updatePlayerTimes(now=Date.now()){
  for(const id of ids){
    const p=model.profiles[id],card=document.querySelector(`[data-player-id="${id}"]`);
    if(!p||!card)continue;
    const st=status(p,now),junior=!isParentPage&&ageModeFor(p,now)==='junior',paused=isPlayPaused(p);
    const digits=card.querySelector('.big-time .digits');
    if(digits)digits.textContent=hms(summaryFor(p,now));
    const line=card.querySelector('.forecast-line');
    if(line){
      if(st==='playing'||st==='watching'){
        line.textContent=(paused?'⏸️ 計測は一時停止中 ／ ':'')+stopForecastText(p,now,st,junior);
      }else if(st==='ready'&&isDailyMode(p)&&dailyPlayRemaining(p,now)<=0){
        line.textContent='今日の利用時間はおしまい。';
      }else if(junior){
        line.textContent=st==='resting'?`あと ${brief(waitingRemaining(p,now))} おやすみ${restWasOverridden(p)?'（おうちの人が調整）':''}`:'ゲームを はじめられるよ！';
      }else{
        line.textContent=st==='resting'?(restWasOverridden(p)?'おうちの人が残り休憩を '+(p.restOverrideMinutes||0)+'分に調整したよ':(p.manualRestUntil||0)>Math.max(normalRestEnd(p),now)?'手動で設定した待ち時間だよ':`${brief(p.lastDuration)} 利用したので、同じだけ休憩中`):(p.lastDuration>0?'前の休憩はおわったよ':'最初のゲームをはじめよう');
      }
    }
    const prog=card.querySelector('.progress i');
    if(prog){
      let progress=100;
      if(st==='resting'){
        const manual=(p.manualRestUntil||0)>Math.max(normalRestEnd(p),now);
        const start=manual?(p.manualRestSetAt?.toMillis?.()||now):(p.restStart||now);
        const duration=Math.max(1,manual?(p.manualRestMinutes||1)*MIN:(p.restUntil||0)-(p.restStart||0));
        progress=Math.min(100,Math.max(0,eligibleElapsed(start,now,manual&&start<(pausePolicy()?.enabledAt||0)?null:pausePolicy(),nightResumeMillis(p),Number(p.nightResumeWindowEnd)||0)/duration*100));
      }
      prog.style.width=progress.toFixed(1)+'%';
    }
    const playDaily=card.querySelector('[data-daily-play]');if(playDaily)playDaily.textContent='今日の残り '+hms(dailyPlayRemaining(p,now));
    const penalty=card.querySelector('[data-daily-penalty]');
    if(penalty){
      penalty.hidden=!isParentPage&&dailyPlayExcess(p,now)>0;
      if(!penalty.hidden)penalty.textContent=dailyPenaltyStatus(p,now);
      updateTomorrowCard(card,p,now);
    }
    const daily=card.querySelector('[data-video-daily]');if(daily)daily.textContent='今日の残り '+hms(videoDayRemaining(p,now))+'／'+dailyVideoLimit(model.settings)+'分';
    const video=card.querySelector('.video-countdown');
    if(video){const remaining=Math.max(0,videoDueMillis(p,now)-now);video.textContent=isPlayPaused(p)?`一時停止中・残り ${hms(remaining)}`:remaining>0?`あと ${hms(remaining)}`:'時間になったよ！';}
    const undo=card.querySelector('button.undo-action');
    const kind=undoKind(p,now);
    if(undo&&kind){const sec=Math.max(1,Math.ceil((30000-(now-stampMillis(kind==='start'?p.startedAt:p.endedAt)))/1000));undo.textContent=`↩️ まちがえた！ あと${sec}秒`;}
  }
}

function render(now=Date.now()){
  // Timer labels update each second. Big cards and hidden panes are not reconstructed unnecessarily.
  if(isParentPage&&Math.floor(now/1000)%30===0)renderHonestyAdmin();
  syncPokedexLinkAccess();renderNightPolicy();renderSync();if(!model.ready)return;
  maybeSyncDailyRewards(now);
  // JSTの日付変更時にチャレンジの当日申請ボタンを更新する。
  const currentActivityDay=rewardDayIndex(now);
  if(lastActivityDayIndex!==currentActivityDay){lastActivityDayIndex=currentActivityDay;renderActivities();}
  if(Math.floor(now/1000)%5===0)renderAlerts(now);
  const signature=playerLayoutSignature(now);
  if(signature!==playerRenderSignature||now-playerRenderedAt>=30000||!$('players')?.querySelector('.player')){
    renderPlayers(now);playerRenderSignature=signature;playerRenderedAt=now;
  }
  updatePlayerTimes(now);
  if(!isParentPage)renderKidNextAction(now);
  if(isParentPage){
    if(Math.floor(now/1000)%10===0){renderParentDashboard(now);}
    if(parentView==='reports'&&Math.floor(now/1000)%10===0){renderWeek();renderHistory();renderDailyQuotaReport(now);}
  }else if(kidView==='more'&&Math.floor(now/1000)%10===0){renderWeek();renderHistory();}
  checkRestNotices(now);checkVideoNotices(now);checkDailyPlayNotices(now);showReleaseNotice();
}
function setReady(){model.ready=ids.every(id=>model.profiles[id]);$('init-panel')?.classList.toggle('hidden',model.ready);render();renderReport();renderPokedex();renderBuddy();renderFavoriteTeam();renderActivities();renderApprovals();renderBonuses();renderHonestyAdmin();renderKidSpotlight();renderParentDashboard();renderReleaseAdmin();renderRetroAdmin();showReleaseNotice();if(model.ready){renderWeek();renderHistory();setFocusChild(isParentPage?parentFocusChild:focusChild,false);}}
function showApp(){ $('login-screen').classList.add('hidden');$('app-screen').classList.remove('hidden');if(isParentPage)setParentView(parentView,false);else setKidView(kidView,false);}
function showLogin(){ $('login-screen').classList.remove('hidden');$('app-screen').classList.add('hidden');}
function listenerError(e){
  console.error('Firestore listener',e);
  model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;retryAfterError=true;
  toast('クラウドの接続が切れました。再接続して最新状態を確認してください。');render();
}
function unsubscribeListeners(){cleanups.forEach(fn=>{try{fn();}catch{}});cleanups=[];}
function disconnect(){quotaDialogChild=null;quotaDialogAction=null;$('quota-dialog')?.close();dailyParentStartChild=null;$('daily-parent-start-dialog')?.close();selfLimitChildId=null;document.getElementById('self-limit-dialog')?.close();parentIdentities=null;renderParentIdentity();unsubscribeListeners();feedbackUi?.stop();googleHomeUi?.stop();model.profiles={};model.sessions=[];model.presence=null;model.ready=false;model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;model.auditLogs=[];model.retroReports=[];model.retroReportsLoaded=false;model.retroReportsServerConfirmed=false;renderRetroAdmin();model.reportSessions=[];model.reportLoaded=false;model.reportFromCache=true;model.reportTruncated=false;model.rewards=[];model.rewardsLoaded=false;model.rewardsServerConfirmed=false;model.activityRequests=[];model.activityLoaded=false;model.activityServerConfirmed=false;model.bonusGrants=[];model.bonusLoaded=false;model.bonusServerConfirmed=false;model.pokemonReleaseEvents=[];model.pokemonReleaseLoaded=false;model.pokemonReleaseServerConfirmed=false;pokemonReleasePending=null;model.pokemonInventories={older:null,younger:null};model.inventoryLoaded={older:false,younger:false};model.inventoryError={older:'',younger:''};previousRest.clear();if($('team-picker')?.open)$('team-picker').close();editingTeamSlot=null;renderFavoriteTeam();renderBonuses();retryAfterError=false;renderReport();}
async function recheckConnection(){
  if(!navigator.onLine){model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;render();return;}
  if(reconnecting)return reconnecting;
  if(!uid||!db)return;
  reconnecting=(async()=>{
    if(!cleanups.length){await authorizeCurrentUser();return;}
    model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;render();
    try{
      if(retryAfterError){unsubscribeListeners();retryAfterError=false;listen();}
      const expectedUid=uid;
      const [snap,settingSnap]=await Promise.all([
        dbApi.getDocsFromServer(dbApi.collection(db,'households',householdId,'profiles')),
        dbApi.getDocFromServer(refSettings())
      ]);
      if(uid!==expectedUid)return;
      model.settings=settingSnap.exists()?{...defaultSettings(),...settingSnap.data()}:defaultSettings();
      model.settingsServerConfirmed=!settingSnap.metadata.hasPendingWrites;
      const next={};for(const doc of snap.docs)next[doc.id]=doc.data();
      model.profiles=next;model.profilesServerConfirmed=!snap.metadata.hasPendingWrites;
      model.fromCache=false;model.receivedAt=Date.now();
      setReady();setSettingsForm();render();
    }catch(e){model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;retryAfterError=true;console.warn('recheck',e);render();toast('最新データを確認できません。通信回復後に「接続を再確認」を押してください。');}
  })();
  try{return await reconnecting;}finally{reconnecting=null;}
}
function setSettingsForm(){if(!isParentPage)return;const hash=JSON.stringify({profiles:ids.map(i=>({name:model.profiles[i]?.name,birthDate:model.profiles[i]?.birthDate,gender:model.profiles[i]?.gender,playMode:model.profiles[i]?.playMode,dailyLimitMinutes:model.profiles[i]?.dailyLimitMinutes,dailyPenaltyEnabled:model.profiles[i]?.dailyPenaltyEnabled,dailyBonusFromDay:model.profiles[i]?.dailyBonusFromDay})),settings:model.settings});if(hash===lastSettingsHash)return;
 if(document.activeElement?.closest?.('#settings-form'))return;
  for (const id of ids) {
    $('name-'+id).value=playerLabel(id);
    $('birth-'+id).value=model.profiles[id]?.birthDate||'';
    $('gender-'+id).value=['female','male','neutral'].includes(model.profiles[id]?.gender) ? model.profiles[id].gender : 'neutral';
    $('birth-'+id).max=dateKey(Date.now());
    $('play-mode-'+id).value=isDailyMode(model.profiles[id])?'daily':'cycle';
    $('daily-play-limit-'+id).value=String(dailyPlayLimit(model.profiles[id])||120);
    $('daily-penalty-'+id).checked=model.profiles[id]?.dailyPenaltyEnabled===true;
    $('daily-time-bonus-'+id).checked=Number(model.profiles[id]?.dailyBonusFromDay)>0;
  }
  $('video-limit').value=String(model.settings.videoLimitMinutes||30);
  $('allow-kid-pokedex-links').checked=model.settings.allowKidPokedexLinks===true;
  const policy=model.settings.nightPause||defaultSettings().nightPause;
  $('night-enabled').checked=policy.enabled===true;
  $('night-start').value=policy.start||'22:00';$('night-end').value=policy.end||'07:00';
  lastSettingsHash=hash;
}
let reportUnsubscribe=null,reportPeriodKey='';
function subscribeReport(){
  if(!dbApi||!db||!uid)return;
  if(reportUnsubscribe){reportUnsubscribe();reportUnsubscribe=null;}
  reportPeriodKey=dateKey(Date.now());
  model.reportLoaded=false;renderReport();
  reportUnsubscribe=dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'sessions'),dbApi.where('end','>=',reportRange().before),dbApi.orderBy('end','desc'),dbApi.limit(REPORT_LIMIT)),{includeMetadataChanges:true},snap=>{
    model.reportSessions=snap.docs.map(d=>({...d.data(),sid:d.id}));model.reportLoaded=true;model.reportFromCache=snap.metadata.fromCache;model.reportTruncated=snap.size>=REPORT_LIMIT;renderReport();
  },e=>{console.warn('report listener',e);model.reportLoaded=false;renderReport();});
}
function listen(){
 const expectedUid=uid;
 // This directory contains only two UIDs and an effective timestamp, never email or credentials.
 const refreshParentIdentity=()=>{
   renderParentIdentity();renderAudit();renderActivities();renderApprovals();renderEffortCalendar();renderReport();feedbackUi?.refresh();
 };
 cleanups.push(dbApi.onSnapshot(dbApi.doc(db,'households',householdId,'settings','parentIdentities'),snap=>{
   if(uid!==expectedUid)return;
   parentIdentities=parseParentIdentities(snap.exists()?snap.data():null);
   refreshParentIdentity();
 },err=>{
   if(uid!==expectedUid)return;
   console.warn('parent identity directory',err);parentIdentities=null;
   refreshParentIdentity();
 }));
 for(const id of ids){
   cleanups.push(dbApi.onSnapshot(pokemonInventoryRef(id),{includeMetadataChanges:true},snap=>{
     model.pokemonInventories[id]=snap.exists()?snap.data():null;
     model.inventoryLoaded[id]=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites;
     initializePokemonInventories();renderActivities();renderBonuses();renderBuddy();renderReleaseAdmin();renderPokedex();
   },e=>{model.inventoryError=errorText(e);console.warn('Pokemon inventory listener',e);}));
 }
 cleanups.push(dbApi.onSnapshot(dbApi.collection(db,'households',householdId,'profiles'),{includeMetadataChanges:true},snap=>{
   const profiles={};for(const doc of snap.docs)profiles[doc.id]=doc.data();model.profiles=profiles;model.fromCache=snap.metadata.fromCache;model.profilesServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;model.receivedAt=Date.now();setReady();setSettingsForm();renderEffortCalendar();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.doc(db,'households',householdId,'settings','main'),{includeMetadataChanges:true},snap=>{
   model.settings=snap.exists()?{...defaultSettings(),...snap.data()}:defaultSettings();
   model.settingsServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;model.receivedAt=Date.now();render();setSettingsForm();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.collection(db,'households',householdId,'rewards'),{includeMetadataChanges:true},snap=>{
   model.rewards=snap.docs.map(d=>({...d.data(),rewardId:d.id}));
   model.rewardsLoaded=true;model.rewardsServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;
   renderPokedex();renderBuddy();renderFavoriteTeam();renderPlayers();renderEffortCalendar();renderBonuses();renderKidSpotlight();renderReleaseAdmin();renderRetroAdmin();initializePokemonInventories();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'pokemonReleases'),dbApi.orderBy('createdAt','desc'),dbApi.limit(100)),{includeMetadataChanges:true},snap=>{
   model.pokemonReleaseEvents=snap.docs.map(d=>({...d.data(),eventId:d.id}));
   model.pokemonReleaseLoaded=true;
   model.pokemonReleaseServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;
   renderReleaseAdmin();showReleaseNotice();
 },e=>{
   console.warn('Pokemon release notification listener',e);
   model.pokemonReleaseLoaded=false;model.pokemonReleaseServerConfirmed=false;
   if(isParentPage&&$('pokemon-release-actions'))$('pokemon-release-actions').textContent='Firestore Rules未適用などにより、ポケモンを逃がす機能は利用できません。';
 }));
 cleanups.push(dbApi.onSnapshot(bonusCollection(),{includeMetadataChanges:true},snap=>{
   model.bonusGrants=snap.docs.map(d=>({...d.data(),grantId:d.id}));
   model.bonusLoaded=true;model.bonusServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;
   renderBonuses();renderKidSpotlight();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.collection(db,'households',householdId,'activityRequests'),{includeMetadataChanges:true},snap=>{
   model.activityRequests=snap.docs.map(d=>({...d.data(),requestId:d.id}));
   model.activityLoaded=true;model.activityServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites;
   renderActivities();renderApprovals();renderPokedex();renderBuddy();renderEffortCalendar();renderKidSpotlight();renderParentDashboard();initializePokemonInventories();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'sessions'),dbApi.orderBy('end','desc'),dbApi.limit(500)),snap=>{
   model.sessions=snap.docs.map(d=>({...d.data(),sid:d.id}));model.historyExtra=null;renderWeek();renderHistory();render();
 },listenerError));
 cleanups.push(dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'retroReports'),dbApi.orderBy('reportedAt','desc'),dbApi.limit(150)),{includeMetadataChanges:true},snap=>{
   model.retroReports=snap.docs.map(d=>({...d.data(),reportId:d.id}));
   model.retroReportsLoaded=true;model.retroReportsServerConfirmed=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine;
   renderRetroAdmin();
 },err=>{console.error('retro reports listener',err);model.retroReportsLoaded=false;model.retroReportsServerConfirmed=false;renderRetroAdmin();}));
 subscribeReport();
 cleanups.push(()=>{if(reportUnsubscribe){reportUnsubscribe();reportUnsubscribe=null;}reportPeriodKey='';});
 if(isParentPage){
   cleanups.push(dbApi.onSnapshot(dbApi.doc(db,'households',householdId,'presence','ipad'),snap=>{model.presence=snap.exists()?snap.data():null;renderSync();},listenerError));
   // The first confirmed snapshot is a baseline, not a replay of historical notifications.
   let selfAuditReady=false;const selfAuditSeen=new Set();
   cleanups.push(dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'selfLimitAudit'),dbApi.orderBy('createdAt','desc'),dbApi.limit(50)),{includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||uid!==expectedUid)return;
     const fresh=snap.docs.filter(d=>!selfAuditSeen.has(d.id));
     selfAuditSeen.clear();for(const d of snap.docs)selfAuditSeen.add(d.id);
     if(!selfAuditReady){selfAuditReady=true;return;}
     for(const d of fresh.reverse()){
       const a=d.data();if(a.actorRole!=='kid'||!ids.includes(a.childId))continue;
       const label=playerLabel(a.childId)+'：自主時間制限を変更';
       const body=(a.action==='schedule'?'明日から毎日':a.day===videoDayIndex(Date.now())?'今日':'日付指定')+' '+String(a.after)+'分';
       toast(label+'／'+body);void systemNotice(label,body,'self-limit-'+d.id);
     }
   },e=>console.warn('self-limit audit listener',e)));
   cleanups.push(dbApi.onSnapshot(dbApi.query(dbApi.collection(db,'households',householdId,'auditLogs'),dbApi.orderBy('createdAt','desc'),dbApi.limit(50)),snap=>{model.auditLogs=snap.docs.map(d=>({...d.data(),logId:d.id}));renderAudit();},listenerError));
 }
}
function refProfile(id){return dbApi.doc(db,'households',householdId,'profiles',id)}
function refSettings(){return dbApi.doc(db,'households',householdId,'settings','main')}
function sessionsRef(){return dbApi.collection(db,'households',householdId,'sessions')}
function ensureOnline(){if(!navigator.onLine)throw Error('インターネット接続が必要です。通信を確認してから操作してください。');if(!canOperate())throw Error('クラウドの最新状態を確認中です。再接続後に操作してください。');}
async function runLocked(fn){if(busy)return;busy=true;renderBonuses();try{ensureOnline();await fn();}catch(e){console.error(e);toast(errorText(e));}finally{busy=false;renderBonuses();render();}}
/* v3.13: Backdate a forgotten start, including correction of an ongoing session. */
const RETRO_KID_MS=180*MIN,RETRO_PARENT_MS=24*60*MIN;
let retroStartChild=null;
function retroEarliest(p,now=Date.now()){
  return Math.max(now-(isParentPage?RETRO_PARENT_MS:RETRO_KID_MS),restEnd(p));
}
function openRetroStart(id){
  const p=model.profiles[id],now=Date.now();
  if(!ids.includes(id)||!p||!canOperate())return toast('最新の記録を確認できません。');
  if(isDailyMode(p))return toast('日次上限モードでは開始遡及を行えません。保護者に相談してください。');
  if(videoStartedMillis(p)>0)return toast('動画視聴中は変更できません。');
  if(!p.activeStart&&restEnd(p)>now)return toast('休憩中は開始できません。');
  const min=retroEarliest(p,now),max=p.activeStart>0?p.activeStart-1000:now-1000;
  if(min>=max)return toast('遡って設定できる時間がありません。');
  retroStartChild=id;
  const inp=$('retro-start-at'),sel=$('retro-start-device');
  $('retro-start-title').textContent=playerLabel(id)+(p.activeStart>0?'：開始時刻を訂正':'：開始忘れを記録');
  $('retro-start-help').textContent=p.activeStart>0
    ?'現在の開始時刻より前の実際の時刻を指定します。'
    :'実際にゲームを始めた時刻を指定します。終了操作はいつもどおり行ってください。';
  inp.min=preciseDateInput(min);inp.max=preciseDateInput(max);
  const suggested=p.activeStart>0?p.activeStart-5*MIN:now-5*MIN;
  inp.value=preciseDateInput(Math.max(min,Math.min(max,suggested)));
  for(const opt of sel.options)opt.textContent=model.settings.devices?.[opt.value]||({sw1:'Switch',sw2:'Switch 2'}[opt.value]);
  sel.value=p.activeStart>0?(p.deviceId||'sw1'):'sw1';sel.disabled=p.activeStart>0;
  const selfChoice=document.querySelector('[name="retro-report-origin"][value="self"]');
  if(selfChoice)selfChoice.checked=true;
  if($('retro-parent-incident'))$('retro-parent-incident').checked=false;
  updateRetroPreview();$('retro-start-dialog').showModal();
}
let quotaDialogChild=null,quotaDialogAction=null;
function dailyQuotaControls(p,id,now){
 const day=videoDayIndex(now),r=extensionRequestFor(p,day),extra=dailyExtraMinutes(p,day),disabled=busy||!canOperate()?'disabled':'';
 const info=extra?`<small>今日の追加時間：${extra}分</small>`:'';
 if(isParentPage)return info+`<button type="button" class="btn outline" data-quota-action="calendar:${id}" ${disabled}>曜日・特別日の上限</button><button type="button" class="btn outline" data-quota-action="grant:${id}" ${disabled}>今日だけ時間を追加</button>`+
 (r?.status==='pending'?`<div class="manual-info"><strong>追加時間の申請：${r.minutes}分</strong><p>${safe(r.reason||'理由なし')}</p><button type="button" class="btn primary" data-quota-action="approve:${id}" ${disabled}>承認</button> <button type="button" class="btn outline" data-quota-action="reject:${id}" ${disabled}>見送り</button></div>`:'');
 if(role!=='kid'||selfLimitChildId&&selfLimitChildId!==id)return info;
 return info+(r?.status==='pending'?'<small>おうちの人に おねがい中</small>':r?.status==='approved'?'<small>おうちの人が じかんを ふやしたよ</small>':r?.status==='rejected'?'<small>今回は ふやさないよ</small>':'')+
 `<button type="button" class="btn outline" data-quota-action="request:${id}" ${disabled||r?.status==='pending'?'disabled':''}>もうすこし あそびたい</button>`;
}
const quotaDayText=day=>new Date(day*DAY).toISOString().slice(0,10);
const quotaDateDay=value=>Math.floor(Date.parse(value+'T00:00:00Z')/DAY);
function quotaCompatibility(){
 return confirm('全端末をv3.46.0に更新し、Google Home通知・音声タイマーの自宅サーバー側も更新済みですか？\n古い版では日別上限・追加分を正しく計算できない場合があります。');
}
function openDailyQuota(action,id){
 const p=model.profiles[id],day=videoDayIndex(Date.now());
 if(!p||!isDailyMode(p)||!canOperate()||busy||!ids.includes(id))return;
 if(action==='request'?isParentPage||role!=='kid'||selfLimitChildId&&selfLimitChildId!==id:!isParentPage||role!=='parent')return;
 if(['approve','reject'].includes(action)){
  const r=extensionRequestFor(p,day);if(r?.status!=='pending')return;
  if(action==='approve'&&!quotaCompatibility())return;
  if(!confirm(playerLabel(id)+'：'+r.minutes+'分の申請を'+(action==='approve'?'承認':'見送り')+'しますか？'))return;
  return runLocked(async()=>{await syncDailyRewardProfile(id);await saveDailyQuota({db,api:dbApi,householdId,uid,id,action,expectedRequest:stampMillis(r.requestedAt)});toast('申請に反映しました。');});
 }
 quotaDialogChild=id;quotaDialogAction=action;
 $('quota-title').textContent=playerLabel(id)+'：'+(action==='calendar'?'曜日・特別日設定':action==='grant'?'今日だけ時間を追加':'もうすこし あそびたい');
 $('quota-calendar-fields').classList.toggle('hidden',action!=='calendar');
 $('quota-extension-fields').classList.toggle('hidden',action==='calendar');
 $('quota-reason-label').classList.toggle('hidden',action!=='request');
 $('quota-minutes').disabled=action==='calendar';$('quota-reason').disabled=action!=='request';
 for(const x of $('quota-calendar-fields').querySelectorAll('input,textarea'))x.disabled=action!=='calendar';
 const c=p.dailyCalendar||{},base=dailyPlayLimit(p);
 $('quota-enabled').checked=c.enabled===true;
 for(const key of ['weekday','saturday','holiday','vacationMinutes'])$('quota-'+key).value=c[key]||base;
 $('quota-vacationFrom').value=c.vacationFrom>0?quotaDayText(c.vacationFrom):'';
 $('quota-vacationTo').value=c.vacationTo>0?quotaDayText(c.vacationTo):'';
 $('quota-dates').value=Object.entries(c.dates||{}).filter(([d])=>Number(d)>day).sort((a,b)=>Number(a[0])-Number(b[0])).map(([d,n])=>quotaDayText(Number(d))+' '+n).join('\n');
 $('quota-minutes').value=15;$('quota-reason').value='';
 $('quota-help').textContent=action==='calendar'?'翌日から適用します。祝日データは'+HOLIDAY_COVERAGE_END+'まで。特別日は日付と分数を1行ずつ（最大24件）。特別日＞長期休暇＞曜日・祝日の順。':action==='grant'?'今日の合計上限に追加します。動画の個別上限・自主制限は自動解除しません。':'おうちの人がOKしたら、きょうの時間がふえるよ。';
 $('quota-dialog').showModal();
}
async function submitDailyQuota(e){
 e.preventDefault();const id=quotaDialogChild,action=quotaDialogAction;
 if(!id||!canOperate()||busy)return;
 const day=videoDayIndex(Date.now());let config;
 try{
  if(action==='calendar'){
   const dates={};
   for(const row of $('quota-dates').value.trim().split(/\n/).filter(Boolean)){
    const m=row.trim().match(/^(\d{4}-\d{2}-\d{2})\s+(\d+)$/);if(!m)throw Error('特別日は YYYY-MM-DD 分数 で入力してください。');
    const d=quotaDateDay(m[1]);if(!Number.isInteger(d)||quotaDayText(d)!==m[1]||d<=day||Object.hasOwn(dates,d))throw Error('特別日は翌日以降の重複しない日付を指定してください。');dates[d]=Number(m[2]);
   }
   const from=$('quota-vacationFrom').value,to=$('quota-vacationTo').value;
   if(!!from!==!!to)throw Error('長期休暇の開始日と終了日を両方入力してください。');
   config={enabled:$('quota-enabled').checked,weekday:Number($('quota-weekday').value),saturday:Number($('quota-saturday').value),holiday:Number($('quota-holiday').value),vacationFrom:from?quotaDateDay(from):0,vacationTo:to?quotaDateDay(to):0,vacationMinutes:Number($('quota-vacationMinutes').value),dates};
  }
 }catch(err){return toast(err.message);}
 if(action!=='request'&&!quotaCompatibility())return;
 const minutes=Number($('quota-minutes').value),reason=$('quota-reason').value.trim();
 await runLocked(async()=>{await syncDailyRewardProfile(id);await saveDailyQuota({db,api:dbApi,householdId,uid,id,action,config,minutes,reason});$('quota-dialog').close();toast(action==='request'?'おうちの人に おねがいしたよ。':'設定を反映しました。');});
}
let parentQuotaNoticeEnabled=storedFlag('asobu.parent.quota-notice',false);
function parentQuotaAlerts(now){
 const root=$('quota-alerts');if(!root||!isParentPage)return;
 const day=videoDayIndex(now),alerts=[];
 if(!canOperate()){root.innerHTML='';delete root.dataset.signature;return;}
 for(const id of ids){
  const p=model.profiles[id];if(!isDailyMode(p))continue;
  const r=extensionRequestFor(p,day),over=dailyPlayExcess(p,now);
  if(r?.status==='pending')alerts.push({id,key:'request:'+stampMillis(r.requestedAt),title:playerLabel(id)+'：追加時間 '+r.minutes+'分の申請',html:`<p>${safe(r.reason||'理由なし')}</p><button type="button" class="btn primary" data-quota-action="approve:${id}">承認</button> <button type="button" class="btn outline" data-quota-action="reject:${id}">見送り</button>`});
  if(over>=5*MIN)alerts.push({id,key:'over:'+day+':'+(over>=30*MIN?30:5),title:playerLabel(id)+'：今日の利用上限を'+(over>=30*MIN?'30分':'5分')+'以上超過'});
  const y=p.dailyRewardHistory?.[String(day-1)];if(y&&y.usedMs>y.limitMinutes*MIN)alerts.push({id,key:'yesterday:'+day,title:playerLabel(id)+'：昨日の上限超過（'+brief(y.usedMs-y.limitMinutes*MIN)+'）'});
  if(model.retroReportsLoaded){const pending=model.retroReports.filter(r=>r.childId===id&&r.reviewStatus==='pending');if(pending.length)alerts.push({id,key:'retro:'+pending.map(r=>r.reportId).sort().join(','),title:playerLabel(id)+'：開始忘れの確認待ち '+pending.length+'件'});}
 }
 if(root.dataset.signature!==JSON.stringify(alerts)){root.dataset.signature=JSON.stringify(alerts);root.innerHTML=alerts.length?'<div class="manual-info"><strong>確認が必要な利用状況</strong>'+alerts.map(a=>`<p>${safe(a.title)}</p>${a.html||''}`).join('')+'</div>':'';}
 if(parentQuotaNoticeEnabled&&!document.hidden&&typeof Notification!=='undefined'&&Notification.permission==='granted'){
  for(const a of alerts){
   const key='asobu.quota.notice:'+householdId+':'+a.id+':'+a.key;
   const yesterday=model.profiles[a.id]?.dailyRewardHistory?.[String(day-1)];
   const legacyDay=a.key==='over:'+day+':30'?day:a.key==='yesterday:'+day&&yesterday&&yesterday.usedMs-yesterday.limitMinutes*MIN>=30*MIN?day-1:null;
   const legacyKey=legacyDay===null?null:'asobu.daily-parent-over:'+householdId+':'+a.id+':'+legacyDay;
   let legacySent=false;try{legacySent=legacyKey!==null&&localStorage.getItem(legacyKey)==='1';}catch{}
   if(storedFlag(key)||noticeDedup.has(key)||legacySent)continue;
   noticeDedup.add(key);saveFlag(key,true);
   if(legacyKey)try{localStorage.setItem(legacyKey,'1');}catch{}
   systemNotice('あそぶ・やすむ：確認事項',a.title,key);
  }
 }
}
function renderDailyQuotaReport(now=Date.now()){
 const node=$('daily-quota-report');if(!node||!isParentPage)return;
 const day=videoDayIndex(now),opened=new Set([...node.querySelectorAll('details[open]')].map(x=>x.dataset.reportChild));
 node.innerHTML=ids.filter(id=>isDailyMode(model.profiles[id])).map(id=>{
  const p=model.profiles[id],used=dailyPlayUsed(p,now),video=dailyVideoRecorded(p,now)+dailyVideoActive(p,now),limit=dailyPlayEffectiveLimit(p,now);
  const records=Object.entries(p.dailyRewardHistory||{}).filter(([d])=>Number(d)>=day-7&&Number(d)<day).sort((a,b)=>Number(b[0])-Number(a[0]));
  const over=used>limit*MIN,alerts=records.filter(([,r])=>r.usedMs>r.limitMinutes*MIN);
  const total=records.reduce((sum,[,r])=>sum+r.usedMs,0),weekVideo=records.reduce((sum,[,r])=>sum+r.videoMs,0);
  const pending=extensionRequestFor(p,day)?.status==='pending';
  const incidents=model.retroReports.filter(r=>r.childId===id&&r.reviewStatus==='pending').length;
  return `<article class="report-card"><h3>${safe(playerLabel(id))}</h3><p>今日：ゲーム ${brief(Math.max(0,used-video))} ／ 動画 ${brief(video)} ／ 合計 ${brief(used)} / ${limit}分</p>${over?'<strong class="daily-penalty-status">上限超過 '+safe(brief(used-limit*MIN))+'</strong>':''}${pending?'<strong>追加時間の申請あり</strong>':''}${incidents?'<strong>開始忘れの確認待ち '+incidents+'件</strong>':''}
   <p>直近7日の確定記録：${records.length}日 ／ 上限超過 ${alerts.length}日<br>合計 ${brief(total)}（ゲーム ${brief(Math.max(0,total-weekVideo))}／動画 ${brief(weekVideo)}）</p><details data-report-child="${id}" ${opened.has(id)?'open':''}><summary>日別の実績・翌日削減</summary>${records.map(([d,r])=>`<p>${quotaDayText(Number(d))}　${brief(r.usedMs)} / ${r.limitMinutes}分　${r.eligible?'報酬対象':'報酬対象外'}${r.nextPenaltyMinutes?' ／ 超過による翌日削減候補 '+r.nextPenaltyMinutes+'分':''}</p>`).join('')||'<p>確定記録がありません</p>'}</details></article>`;
 }).join('')||'<p>制限時間モードの対象がありません。</p>';
}
let dailyParentStartChild=null;
function dailyParentStartButton(id){return `<button type="button" class="btn outline" data-daily-parent-start="${id}" ${busy||!canOperate()?'disabled':''}>開始時刻を指定して代理開始</button>`;}
const jstStartInput=t=>new Date(t+JST_OFFSET).toISOString().slice(0,19);
const readDailyParentStart=()=>Date.parse($('daily-parent-start-at').value+'+09:00');
function dailyParentLastEnd(p){return Math.max(restEnd(p),model.sessions.find(x=>x.sid===p.lastSessionId)?.end||0);}
function updateDailyParentStartPreview(){
 const p=model.profiles[dailyParentStartChild],node=$('daily-parent-start-preview');if(!p||!node)return;
 const mode=$('daily-parent-start-mode').value;
 $('daily-parent-start-device-label').style.display=mode==='game'?'':'none';
 $('daily-parent-start-device').disabled=mode!=='game';
 const submit=$('daily-parent-start-submit');
 try{
  const plan=planDailyParentStart(p,readDailyParentStart(),mode,Date.now(),model.settings,dailyParentLastEnd(p));
  const describe=(r)=>r>0?'残り '+hms(r):r<0?'超過 '+hms(-r):'残り 0分';
  node.textContent='すでに利用 '+hms(plan.elapsed)+' ／ 今日の合計：'+describe(plan.remaining)
    +(mode==='video'?' ／ 動画：'+describe(plan.videoRemaining):'')
    +(plan.remaining<=0||(mode==='video'&&plan.videoRemaining<=0)?'。上限に達しています。記録後はすぐに終了してください。':'');
  submit.disabled=false;
 }catch(e){node.textContent=e.message;submit.disabled=true;}
}
function openDailyParentStart(id){
 const p=model.profiles[id],now=Date.now();
 if(!isParentPage||role!=='parent'||!ids.includes(id)||!canOperate()||!isDailyMode(p)||status(p,now)!=='ready')return toast('現在は代理開始できません。');
 const min=Math.ceil(dailyParentStartEarliest(p,now,dailyParentLastEnd(p))/1000)*1000,max=Math.floor((now-1000)/1000)*1000;
 if(min>max)return toast('遡って設定できる時間がありません。');
 dailyParentStartChild=id;
 const inp=$('daily-parent-start-at'),sel=$('daily-parent-start-device');
 $('daily-parent-start-title').textContent=playerLabel(id)+'：代理開始';
 inp.min=jstStartInput(min);inp.max=jstStartInput(max);inp.value=jstStartInput(Math.max(min,Math.min(max,Math.floor((now-5*MIN)/1000)*1000)));
 $('daily-parent-start-mode').value='game';$('daily-parent-start-incident').checked=false;
 for(const opt of sel.options)opt.textContent=model.settings.devices?.[opt.value]||({sw1:'Switch',sw2:'Switch 2'}[opt.value]);
 sel.value='sw1';updateDailyParentStartPreview();$('daily-parent-start-dialog').showModal();
}
async function submitDailyParentStart(event){
 event.preventDefault();
 const id=dailyParentStartChild,start=readDailyParentStart(),mode=$('daily-parent-start-mode').value,deviceId=$('daily-parent-start-device').value;
 if(!isParentPage||role!=='parent'||!ids.includes(id)||!canOperate())return;
 updateDailyParentStartPreview();if($('daily-parent-start-submit').disabled)return;
 const recordIncident=$('daily-parent-start-incident').checked;
 if(!confirm(playerLabel(id)+'の'+(mode==='game'?'ゲーム':'動画')+'を指定した時刻から計測しますか？\n'+$('daily-parent-start-preview').textContent))return;
 await runLocked(async()=>{
  await syncDailyRewardProfile(id);
  await saveDailyParentStart({db,api:dbApi,householdId,uid,childId:id,mode,start,deviceId,recordIncident});
  $('daily-parent-start-dialog').close();toast('指定時刻から利用を開始しました。');
 });
}
function updateRetroPreview(){
  const p=model.profiles[retroStartChild],node=$('retro-start-preview');if(!p||!node)return;
  const start=new Date($('retro-start-at').value).getTime();
  const max=p.activeStart>0?p.activeStart-1000:Date.now()-1000;
  node.textContent=(!Number.isFinite(start)||start<retroEarliest(p)||start>max)
    ?'設定可能な開始時刻を入力してください。'
    :'開始 '+dateTime(start)+' ／ プレイ '+brief(Date.now()-start)+' ／ 今終了なら休憩 '+brief(Date.now()-start);
}
async function saveRetroStart(event){
  event.preventDefault();
  const id=retroStartChild,start=new Date($('retro-start-at').value).getTime(),deviceId=$('retro-start-device').value;
  const origin=isParentPage?'prompted':document.querySelector('[name="retro-report-origin"]:checked')?.value;
  const parentRecord=isParentPage&&$('retro-parent-incident')?.checked===true;
  if(!ids.includes(id)||!Number.isFinite(start)||!['sw1','sw2'].includes(deviceId)||
    (!isParentPage&&!['self','prompted'].includes(origin)))return toast('入力内容を確認してください。');
  const context=!isParentPage&&origin==='self'?'\n自分で正直に伝えたことにペナルティはありません。':
    parentRecord?'\n本人に指摘した履歴を残します。回数への加算は保護者画面で別途確認します。':'';
  if(!confirm(playerLabel(id)+'の開始時刻を '+dateTime(start)+' に設定しますか？'+context))return;
  const newReportRef=dbApi.doc(retroCollection());
  await runLocked(async()=>{
    const mode=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('プロフィールがありません。');
      const p=snap.data(),now=Date.now();
      if(isDailyMode(p))throw Error('日次上限モードでは開始遡及を行えません。');
      if(videoStartedMillis(p)>0)throw Error('動画視聴中のため変更できません。');
      const min=retroEarliest(p,now),max=p.activeStart>0?p.activeStart-1000:now-1000;
      if(start<min||start>max)throw Error('開始時刻が設定可能な範囲外です。');
      const reportNeeded=(!isParentPage||parentRecord)&&!sameRetroSession(p);
      const reportId=reportNeeded?newReportRef.id:(sameRetroSession(p)?p.retroReportId:'');
      const startStamp=p.activeStart>0?p.startedAt:dbApi.serverTimestamp();
      const reportFields=reportNeeded?{retroReportId:reportId,retroReportStartedAt:startStamp}:{};
      if(reportNeeded){
        tx.set(newReportRef,{childId:id,source:origin,reportedBy:uid,reportedAt:dbApi.serverTimestamp(),
          sessionStartedAt:startStamp,actualStartMs:start,reviewStatus:'pending',
          reviewedAt:null,reviewedBy:'',penaltyEventId:''});
      }
      if(p.activeStart>0){
        tx.update(ref,{activeStart:start,...reportFields,updatedAt:dbApi.serverTimestamp()});
        appendAudit(tx,'start_corrected',id,dateTime(p.activeStart),dateTime(start),reportId);
        return 'corrected';
      }
      if(restEnd(p)>now)throw Error('まだ休憩中なので開始できません。');
      tx.update(ref,{activeStart:start,deviceId,startedAt:dbApi.serverTimestamp(),
        endedAt:null,...reportFields,updatedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'start_backdated',id,'開始押し忘れ',dateTime(start)+'にゲーム開始',reportId);
      return 'started';
    });
    $('retro-start-dialog').close();retroStartChild=null;
    if(isParentPage){if($('retro-parent-incident'))$('retro-parent-incident').checked=false;}
    if(!isParentPage&&origin==='self')toast('しょうじきに おしえてくれて ありがとう！ おやすみじかんも きちんと きろくするよ。');
    else toast(mode==='corrected'?'開始時刻を修正しました。':'開始時刻を遡って記録しました。終了はいつもどおり操作してください。');
  });
}


async function startPlay(id,deviceId){return timerOperations().startPlay(id,deviceId);}
async function endPlay(id){return timerOperations().endPlay(id);}
function chooseStart(id){
  const p=model.profiles[id];
  if(isDailyMode(p)&&dailyPlayRemaining(p,Date.now())<=0)return toast('今日の利用時間はおしまい。');
  if(!p||p.activeStart||(Date.now()<restEnd(p)&&!exceptionOffer(p)))return toast('まだ休憩中だよ。おうちの人に相談してね');
  if(videoStartedMillis(p)>0)return toast('動画を見ている間はゲームを開始できません。');
  startPlay(id,'sw1'); // 旧データ・Firestoreルールとの互換性のため固定値を保持（画面には表示しない）。
}
function chooseEnd(id){const p=model.profiles[id];if(!p?.activeStart)return;pendingEnd=id;const now=Date.now(),t=gameDuration(p,now),total=specialTotalMs(p,t),rest=total+exceptionDebt(p);
 if(isDailyMode(p)){$('end-confirm-text').innerHTML=`<div>${safe(playerLabel(id))}の利用：<strong>${brief(t)}</strong></div><div>今日の残り：<strong>${hms(dailyPlayRemaining(p,now))}</strong></div>${dailyPlayExcess(p,now)>0?'<div>今終わると、明日あそべる時間は <strong>'+dailyTomorrowPreview(p,now).duration+'</strong></div>':'<div>終了後、利用枠が残っていれば再開できます。</div>'}`;$('finish-actually-stopped').checked=false;$('confirm-end').disabled=true;$('end-dialog').showModal();return;}
 $('end-confirm-text').innerHTML=`<div>${safe(playerLabel(id))}が使った合計：<strong>${brief(total)}</strong></div><div>これから休憩：<strong>${brief(rest)}</strong></div><div>つぎに遊べるのは：<strong>${dateTime(advanceEligible(now,rest))}</strong></div>`;$('finish-actually-stopped').checked=false;$('confirm-end').disabled=true;$('end-dialog').showModal();}

// 30秒以内の誤操作取り消し。終了取り消しは履歴削除とプロフィール復元を同一transactionで実行する。
async function undoRecent(id){
  if(isParentPage||!ids.includes(id)||!undoKind(model.profiles[id]))return;
  if(!confirm(`${playerLabel(id)}の直前の操作を取り消しますか？\n30秒を過ぎると取り消せません。`))return;
  await runLocked(async()=>{
    const mode=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),pSnap=await tx.get(ref);
      if(!pSnap.exists())throw Error('子どものデータがありません。');
      const p=pSnap.data(),now=Date.now();
      if(p.activeStart>0){
        if(exceptionActive(p)||cycleUsedMs(p)>0)throw Error('特例・切替中は取り消せません。終了してください。');
        if(Number(p.pauseCount)>0)throw Error('一時停止を含むプレイの開始取り消しはできません。終了操作を行ってください。');
        const at=stampMillis(p.startedAt);
        if(!at||now-at<0||now-at>=30000)throw Error('開始から30秒を過ぎたため、取り消せません。');
        tx.update(ref,{activeStart:0,deviceId:null,startedAt:null,endedAt:null,updatedAt:dbApi.serverTimestamp()});
        appendAudit(tx,'undo_start',id,'ゲーム中','開始前の状態に戻した');
        return 'start';
      }
      const at=stampMillis(p.endedAt);
      if(model.sessions.some(s=>s.sid===p.lastSessionId&&Number(s.pauseCount)>0))throw Error('一時停止を含む終了記録は取り消せません。保護者に相談してください。');
      if(!at||now-at<0||now-at>=30000||!p.lastSessionId)throw Error('終了から30秒を過ぎたため、取り消せません。');
      const sessionRef=dbApi.doc(sessionsRef(),p.lastSessionId),sSnap=await tx.get(sessionRef);
      if(!sSnap.exists())throw Error('取り消す履歴が見つかりません。');
      const s=sSnap.data(),u=s.undoPrevious;
      if(s.cycleFinal===true||s.exceptionPlay===true)throw Error('特例・切替記録は保護者に相談してください。');
      if(Number(s.pauseCount)>0)throw Error('一時停止を含む終了記録は取り消せません。');
      if(!u||s.childId!==id||s.createdBy!==uid||stampMillis(s.createdAt)!==at||s.edited)throw Error('この履歴は取り消し対象ではありません。');
      tx.update(ref,{
        activeStart:s.start,deviceId:s.deviceId,startedAt:u.startedAt||null,endedAt:null,
        restStart:u.restStart,restUntil:u.restUntil,lastDuration:u.lastDuration,
        lastSessionId:u.lastSessionId,updatedAt:dbApi.serverTimestamp()
      });
      tx.delete(sessionRef);
      appendAudit(tx,'undo_end',id,'終了済み・休憩中','終了を取り消してゲーム中に復元',p.lastSessionId);
      return 'end';
    });
    toast(mode==='start'?'ゲーム開始を取り消しました':'終了を取り消しました。ゲーム時間の計測を続けます');
  });
}

function openCorrection(id){
  if(!isParentPage||!ids.includes(id)||!canOperate())return;
  const p=model.profiles[id];if(!p?.activeStart)return;
  if(isDailyMode(p))return toast('日次上限モードでは保護者の終了ボタンを利用してください。');
  if(specialSession(p))return toast('切替・特例中は通常の終了操作で記録してください。');
  pendingCorrection=id;
  $('correct-title').textContent=`${playerLabel(id)}の終了忘れを修正`;
  $('correct-start').textContent=`ゲーム開始：${dateTime(p.activeStart)}`;
  $('correct-end').value=dateInput(Date.now());
  $('correct-end').min=dateInput(p.activeStart+1000);
  $('correct-end').max=dateInput(Date.now());
  $('correct-dialog').showModal();
}
async function correctForgottenEnd(event){
  event.preventDefault();
  const id=pendingCorrection;
  if(!isParentPage||!ids.includes(id))return;
  const end=new Date($('correct-end').value).getTime();
  if(!Number.isFinite(end))return toast('終了時刻を入力してください。');
  if(!confirm(`${playerLabel(id)}の実際の終了時刻を ${dateTime(end)} に修正しますか？`))return;
  await runLocked(async()=>{
    const sidRef=dbApi.doc(sessionsRef());
    const duration=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('家族データが見つかりません。');
      const p=snap.data(),now=Date.now();
      if(!(p.activeStart>0))throw Error('すでに終了済みです。最新状態をご確認ください。');
      if(isDailyMode(p))throw Error('日次上限モードでは保護者の終了ボタンを利用してください。');
      if(specialSession(p))throw Error('特例・切替中は通常の終了操作で記録してください。');
      if(end<=p.activeStart||end>now||end-p.activeStart>7*DAY)throw Error('終了時刻は開始後〜現在まで、かつ7日以内で入力してください。');
      const dur=end-p.activeStart;
      tx.update(ref,{activeStart:0,deviceId:null,startedAt:null,endedAt:null,restStart:end,restUntil:end+dur,lastDuration:dur,lastSessionId:sidRef.id,updatedAt:dbApi.serverTimestamp()});
      tx.set(sidRef,{childId:id,start:p.activeStart,end,duration:dur,deviceId:p.deviceId||'sw1',createdAt:dbApi.serverTimestamp(),createdBy:uid,edited:true,correctionReason:'終了忘れ（保護者修正）'});
      appendAudit(tx,'forgotten_end',id,`${dateTime(p.activeStart)}からゲーム中`,`${dateTime(end)}に終了・${brief(dur)}休憩`,sidRef.id);
      return dur;
    });
    $('correct-dialog').close();pendingCorrection=null;
    toast(`終了時刻を修正しました（プレイ ${brief(duration)}）。休憩時刻も再計算済みです。`);
  });
}

// 夜間停止中の本人操作：残量を変えず、当夜の残りの停止時間だけ消化を開始。
// 通常の休憩は原記録を維持し、既に計算済みの手動期限だけは短縮量を保存する。
async function resumeNightEarly(id){
  if(!ids.includes(id)||isParentPage)return;
  const initial=model.profiles[id];
  if(!canEarlyResume(initial))return toast('前倒し再開できる待ち時間がありません。');
  if(!hasNightResumeRuleConfig())return toast('保護者画面で夜間停止の設定を一度保存してください。');
  if(!confirm(`${playerLabel(id)}：夜間の停止をいま解除して、残りの休憩時間の消化を進めますか？\n休憩そのものは短くなりません。`))return;
  await runLocked(async()=>{
    const result=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('子どものデータがありません。');
      const p=snap.data(),now=Date.now(),policy=pausePolicy();
      if(!canEarlyResume(p,now)||!policy)throw Error('前倒し再開できる待ち時間がありません。');
      const window=nightWindow(now,policy),oldManual=Number(p.manualRestUntil)||0;
      const stoppedTime=Math.max(0,window.until-now);
      // 手動待ち時間は夜間停止を含んだ予定時刻で保存済みなので、
      // 停止解除で消化可能となった時間だけ期限を前倒しする。
      const newManual=oldManual>window.until?oldManual-stoppedTime:oldManual;
      tx.update(ref,{
        nightResumeAt:dbApi.serverTimestamp(),nightResumeWindowEnd:window.until,
        manualRestUntil:Math.round(newManual),updatedAt:dbApi.serverTimestamp()
      });
      appendAudit(tx,'night_resume',id,`夜間停止中／残り${brief(waitingRemaining(p,now))}`,
        `いまから消化再開／残り${brief(waitingRemaining(p,now))}`);
      return waitingRemaining(p,now);
    });
    toast(`${playerLabel(id)}：休憩の消化を再開しました。残り${brief(result)}です。`);
  });
}

// 手動待ち時間は通常の休憩時間とは別に保持する。子どもは延長のみ、保護者は短縮・解除可能。
function openManualWait(id){
  const p=model.profiles[id];
  if(!ids.includes(id)||!p)return;
  if(p.activeStart>0||videoStartedMillis(p)>0)return toast('利用中は待ち時間を変更できません。');
  pendingManual=id;
  $('manual-title').textContent=`${playerLabel(id)}の待ち時間を設定`;
  $('manual-current').textContent=`いまの待ち時間：${waitingRemaining(p)>0?brief(waitingRemaining(p)):'なし'} ／ 通常の休憩：${normalWaitRemaining(p)>0?brief(normalWaitRemaining(p)):'なし'}`;
  $('manual-minutes').value='30';
  $('manual-policy').textContent=isParentPage
    ?'今からの残り待ち時間を指定します。通常の休憩が長ければ、その休憩は維持されます。'
    :'今からの待ち時間を追加・延長できます。今より短くすることはできません。';
  $('manual-clear').classList.toggle('hidden',!isParentPage);
  updateManualPreview();
  $('manual-dialog').showModal();
}
function updateManualPreview(){
  if(!pendingManual)return;
  const input=$('manual-minutes'),n=Number(input.value),out=$('manual-preview');
  const p=model.profiles[pendingManual];
  if(!p)return;
  try{
    const {remaining,effectiveUntil}=manualWaitPlan(p,n,role==='parent');
    input.removeAttribute('aria-invalid');
    out.classList.remove('invalid');
    out.textContent=`保存後の待ち時間：あと${brief(remaining)}（${dateTime(effectiveUntil)}に再開予定）`;
  }catch(e){
    input.setAttribute('aria-invalid','true');
    out.classList.add('invalid');
    out.textContent=errorText(e);
  }
}
async function saveManualWait(event){
  event.preventDefault();
  const id=pendingManual,n=Number($('manual-minutes').value);
  if(!id||!ids.includes(id))return;
  if(!Number.isInteger(n)||n<1||n>1440)return toast('待ち時間は1〜1,440分の整数で入力してください。');
  await runLocked(async()=>{
    const until=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('子どものデータがありません。');
      const p=snap.data();
      // Revalidate on every transaction attempt against the latest profile.
      const {manualUntil:newUntil,effectiveUntil}=manualWaitPlan(p,n,role==='parent');
      tx.update(ref,{
        manualRestUntil:newUntil,manualRestMinutes:n,
        manualRestSetAt:dbApi.serverTimestamp(),manualRestSetBy:uid,manualRestSetRole:role,
        updatedAt:dbApi.serverTimestamp()
      });
      appendAudit(tx,'manual_set',id,p.manualRestUntil?dateTime(p.manualRestUntil):'未設定',`${n}分設定／${dateTime(newUntil)}まで`);
      return effectiveUntil;
    });
    $('manual-dialog').close();pendingManual=null;
    toast(`${playerLabel(id)}：${dateTime(until)}まで待ち時間を設定しました`);
  });
  if(pendingManual===id)updateManualPreview();
}
async function clearManualWait(){
  if(!isParentPage||role!=='parent'||!pendingManual)return;
  const id=pendingManual;
  if(!confirm(`${playerLabel(id)}の手動待ち時間を解除しますか？\nゲーム終了後の通常の休憩は残ります。`))return;
  await runLocked(async()=>{
    await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('子どものデータがありません。');
      if(snap.data().activeStart>0)throw Error('ゲーム中は変更できません。');
      tx.update(ref,{
        manualRestUntil:0,manualRestMinutes:0,
        manualRestSetAt:dbApi.serverTimestamp(),manualRestSetBy:uid,manualRestSetRole:'parent',
        updatedAt:dbApi.serverTimestamp()
      });
      appendAudit(tx,'manual_clear',id,snap.data().manualRestUntil?dateTime(snap.data().manualRestUntil):'未設定','手動待ち時間を解除');
    });
    $('manual-dialog').close();pendingManual=null;
    toast('手動待ち時間を解除しました（通常の休憩は維持します）');
  });
}

// v3.19: A parent may shorten both normal and manual rest without changing game/video history.
function openRestOverride(id){
  if(!isParentPage||role!=='parent'||!ids.includes(id)||!canOperate())return;
  const p=model.profiles[id],now=Date.now();
  if(!p||p.activeStart>0||videoStartedMillis(p)>0||waitingRemaining(p,now)<=0)return toast('現在休憩中の子どもだけ変更できます。');
  pendingRestOverride=id;
  $('rest-override-title').textContent=playerLabel(id)+'：残り休憩を短縮';
  $('rest-override-current').textContent='現在の残り休憩：'+brief(waitingRemaining(p,now))+' ／ 再開予定 '+dateTime(restEnd(p));
  $('rest-override-minutes').value=String(Math.max(0,Math.floor(waitingRemaining(p,now)/MIN)-10));
  updateRestOverridePreview();
  $('rest-override-dialog').showModal();
}
function updateRestOverridePreview(){
  const p=model.profiles[pendingRestOverride],out=$('rest-override-preview');
  if(!p||!out)return;
  const value=$('rest-override-minutes').value.trim(),n=Number(value),now=Date.now(),before=waitingRemaining(p,now);
  if(!value||!Number.isInteger(n)||n<0||n>1440){out.textContent='0〜1,440分の整数で入力してください（0分は即時解除）。';return;}
  if(n*MIN>=before){out.textContent='現在の残り休憩より短い時間を入力してください。';return;}
  const due=advanceEligible(now,n*MIN,pausePolicy(),nightResumeMillis(p),Number(p.nightResumeWindowEnd)||0);
  out.textContent='現在 '+brief(before)+' → 変更後 '+n+'分 ／ 再開予定 '+dateTime(due)+'（夜間停止は維持）';
}
async function saveRestOverride(event){
  event.preventDefault();
  if(!isParentPage||role!=='parent'||!pendingRestOverride)return;
  const id=pendingRestOverride,value=$('rest-override-minutes').value.trim(),n=Number(value),p=model.profiles[id],now=Date.now();
  if(!value||!Number.isInteger(n)||n<0||n>1440)return toast('0〜1,440分の整数を入力してください。');
  if(!p||n*MIN>=waitingRemaining(p,now))return toast('今の残り休憩より短い時間を指定してください。');
  if(!confirm(playerLabel(id)+'の残り休憩を '+brief(waitingRemaining(p,now))+' から '+n+'分 に上書きしますか？\nゲーム・動画の利用履歴は変更しません。特例の未使用許可は取り消します。'))return;
  await runLocked(async()=>{
    const until=await dbApi.runTransaction(db,async tx=>{
      const ref=refProfile(id),snap=await tx.get(ref);
      if(!snap.exists())throw Error('対象の記録がありません。');
      const current=snap.data(),changedAt=Date.now(),previous=waitingRemaining(current,changedAt);
      if(current.activeStart>0||videoStartedMillis(current)>0||previous<=0)throw Error('すでに利用中、または休憩が終了しています。');
      if(n*MIN>=previous)throw Error('現在の休憩時間より短い時間を指定してください。');
      const until=advanceEligible(changedAt,n*MIN,pausePolicy(),nightResumeMillis(current),Number(current.nightResumeWindowEnd)||0);
      tx.update(ref,{restStart:changedAt,restUntil:changedAt+n*MIN,
        manualRestUntil:0,manualRestMinutes:0,restOverrideMinutes:n,restOverrideAt:dbApi.serverTimestamp(),
        ...(current.restException?.state==='offered'?{restException:null}:{}),updatedAt:dbApi.serverTimestamp()});
      appendAudit(tx,'rest_override',id,'残り'+brief(previous)+'・再開'+dateTime(restEnd(current)),
        '残り'+n+'分に短縮・再開'+dateTime(until));
      return until;
    });
    $('rest-override-dialog').close();pendingRestOverride=null;
    toast(playerLabel(id)+'の残り休憩を '+n+'分 に変更しました。再開予定：'+dateTime(until));
  });
}

async function initFamily(){await runLocked(async()=>{const b=dbApi.writeBatch(db);b.set(refSettings(),{...defaultSettings(),createdAt:dbApi.serverTimestamp()});for(const id of ids)b.set(refProfile(id),{...playerBase(id),updatedAt:dbApi.serverTimestamp()});appendAudit(b,'family_init','all','未作成','家族データを作成');await b.commit();toast('家族データを作成しました');});}
async function saveSettings(event){event.preventDefault();await runLocked(async()=>{
  const names=ids.map(id=>$('name-'+id).value.trim());
  const births=ids.map(id=>$('birth-'+id).value);
  const genders=ids.map(id=>$('gender-'+id).value);
  if(!names.every(Boolean))throw Error('名前を入力してください');
  const videoLimitMinutes=Number($('video-limit').value);
  const allowKidPokedexLinks=$('allow-kid-pokedex-links').checked;
  if(!Number.isInteger(videoLimitMinutes)||videoLimitMinutes<1||videoLimitMinutes>240)throw Error('1日の動画上限は1〜240分で設定してください。');
  if(!births.every(validBirthDate))throw Error('生年月日を正しく入力してください（未来の日付は登録できません）。');
  if(!genders.every(g=>['female','male','neutral'].includes(g)))throw Error('性別を選択してください。');
 const enabled=$('night-enabled').checked,start=$('night-start').value,end=$('night-end').value;
  const a=clockMinute(start),z=clockMinute(end);
  if(a===null||z===null||a<=z)throw Error('夜間時間帯は日付をまたぐように入力してください（例：22:00〜07:00）。');
  const oldPause=model.settings.nightPause||defaultSettings().nightPause;
  const changed=oldPause.enabled!==enabled||oldPause.start!==start||oldPause.end!==end;
  const nightPause={enabled,start,end,startMinutes:a,endMinutes:z,enabledAt:enabled?(changed?Date.now():(oldPause.enabledAt||Date.now())):0};
  const oldDesc=`夜間 ${oldPause.enabled?'ON':'OFF'} ${oldPause.start||'22:00'}〜${oldPause.end||'07:00'}／公式図鑑リンク${model.settings.allowKidPokedexLinks===true?'ON':'OFF'}`;
  const newDesc=`夜間 ${enabled?'ON':'OFF'} ${start}〜${end}／1日の動画上限${videoLimitMinutes}分／公式図鑑リンク${allowKidPokedexLinks?'ON':'OFF'}`;

  const desired=ids.map(id=>({mode:$('play-mode-'+id).value,limit:Number($('daily-play-limit-'+id).value),penalty:$('daily-penalty-'+id).checked,bonus:$('daily-time-bonus-'+id).checked}));
  if(!desired.every(x=>['cycle','daily'].includes(x.mode)&&Number.isInteger(x.limit)&&x.limit>=1&&x.limit<=1440))throw Error('子どもごとの上限は1〜1440分で設定してください。');
  await Promise.all(ids.filter(id=>isDailyMode(model.profiles[id])).map(syncDailyRewardProfile));
  const before=await Promise.all(ids.map(id=>dbApi.getDocFromServer(refProfile(id))));
  if(before.some(s=>!s.exists()))throw Error('プロフィールがありません。');
  const changes=ids.map((id,i)=>(isDailyMode(before[i].data())?'daily':'cycle')!==desired[i].mode);
  if(changes.some((changed,i)=>changed&&(before[i].data().activeStart>0||videoStartedMillis(before[i].data())>0)))throw Error('モード変更はゲーム・動画を終了してから行ってください。');
  const seedAt=Date.now();let rows=[];
  if(changes.some((changed,i)=>changed&&desired[i].mode==='daily')){
    const q=dbApi.query(sessionsRef(),dbApi.where('end','>=',videoDayStart(seedAt)),dbApi.orderBy('end','desc'),dbApi.limit(501));
    const data=await dbApi.getDocsFromServer(q);if(data.size>500)throw Error('今日の利用履歴が多いため、日次上限モードを設定できません。');
    rows=data.docs.map(d=>d.data());
  }
  if(changes.some(Boolean)&&!confirm('時間管理モードを変更しますか？\n日次上限モードへの切替時は、当日の利用実績を引き継ぎ、通常の休憩と未使用の特例を解除します。手動待ち時間は残ります。'))return;
  await dbApi.runTransaction(db,async b=>{
    const fresh=await Promise.all(ids.map(id=>b.get(refProfile(id))));
    const now=Date.now();
    if(videoDayIndex(now)!==videoDayIndex(seedAt))throw Error('日付が変わりました。設定を保存し直してください。');
    for(const [i,id] of ids.entries()){
      const p=fresh[i].data(),old=before[i].data(),cfg=desired[i];
      if(!p||(isDailyMode(p)?'daily':'cycle')!==(isDailyMode(old)?'daily':'cycle')||changes[i]&&(p.activeStart>0||videoStartedMillis(p)>0||stampMillis(p.updatedAt)!==stampMillis(old.updatedAt)))throw Error('利用状態が変わりました。最新状態を確認して設定し直してください。');
      const patch={name:names[i].slice(0,12),birthDate:births[i],gender:genders[i],playMode:cfg.mode,dailyLimitMinutes:cfg.limit,dailyPenaltyEnabled:cfg.penalty,updatedAt:dbApi.serverTimestamp()};
      if(cfg.bonus!==(Number(p.dailyBonusFromDay)>0))patch.dailyBonusFromDay=cfg.bonus?videoDayIndex(now)+1:0;
      if(changes[i]){
        Object.assign(patch,{endedAt:null});
        if(cfg.mode==='daily')Object.assign(patch,dailyRewardInit(now,p.dailyRewardHistory),initialDailyUsage(rows,id,p,now),{dailyPlayPause:videoDailyPauseReset(),restStart:0,restUntil:0,restException:null,cycleUsedMs:0,cycleVideoUsedMs:0,pauseStartedAt:null,pauseTotalMs:0,pauseCount:0});
      }
      b.update(refProfile(id),patch);
    }
    b.set(refSettings(),{videoLimitMinutes,nightPause,allowKidPokedexLinks,updatedAt:dbApi.serverTimestamp()},{merge:true});
    appendAudit(b,'settings_update','all',oldDesc,newDesc+'／'+desired.map((x,i)=>ids[i]+':'+x.mode+' '+x.limit+'分 削減'+(x.penalty?'ON':'OFF')+' 時間ボーナス'+(x.bonus?'ON':'OFF')).join('、'));
  });
  toast('設定を保存しました');
 });}
async function editHistory(event){event.preventDefault();const sid=editingId;if(!sid)return;
 const a=new Date($('edit-start').value).getTime(),b=new Date($('edit-end').value).getTime();const orig=model.sessions.find(x=>x.sid===sid)||model.historyExtra?.items?.find(x=>x.sid===sid);
 if(!orig||!Number.isFinite(a)||!Number.isFinite(b)||b<=a||b>Date.now()+MIN||b-a>7*DAY){return toast('開始・終了日時を確認してください');}
 if(model.sessions.some(s=>s.sid!==sid&&s.childId===orig.childId&&overlap(a,b,s.start,s.end)>0))return toast('他のプレイ履歴と重なっています');
 await runLocked(async()=>{
  await dbApi.runTransaction(db,async tx=>{
    const sessionRef=dbApi.doc(sessionsRef(),sid),profRef=refProfile(orig.childId);
    const snap=await tx.get(sessionRef),pSnap=await tx.get(profRef);if(!snap.exists()||!pSnap.exists())throw Error('更新対象が見つかりません');
    const existing=snap.data(),p=pSnap.data();
    if(isDailyMode(p))throw Error('日次上限モードでは履歴修正を保留しています。利用終了後に従来モードへ戻して修正してください。');
    tx.update(sessionRef,{start:a,end:b,duration:b-a,edited:true,updatedAt:dbApi.serverTimestamp()});
    if(p.activeStart===0&&p.lastSessionId===sid){tx.update(profRef,{restStart:b,restUntil:b+(b-a),lastDuration:b-a,updatedAt:dbApi.serverTimestamp()});}
    appendAudit(tx,'history_edit',orig.childId,`${dateTime(existing.start)}〜${dateTime(existing.end)}`,`${dateTime(a)}〜${dateTime(b)}`,sid);
  });$('edit-dialog').close();toast('記録と休憩時間を修正しました');
 });
}
async function editOpen(sid){const s=model.sessions.find(x=>x.sid===sid)||model.historyExtra?.items?.find(x=>x.sid===sid);if(!s)return;
 editingId=sid;$('edit-title').textContent=`${playerLabel(s.childId)}のきろくを修正`;$('edit-start').value=dateInput(s.start);$('edit-end').value=dateInput(s.end);$('edit-dialog').showModal();
}
async function loadSelectedDay(){const begin=selectedDay,end=addDays(begin,1);try{
  const q=dbApi.query(sessionsRef(),dbApi.where('end','>=',begin),dbApi.where('end','<',end),dbApi.orderBy('end','desc'),dbApi.limit(400));
  const docs=await dbApi.getDocs(q);model.historyExtra={day:begin,items:docs.docs.map(d=>({...d.data(),sid:d.id}))};renderHistory();
 }catch(e){toast('過去の履歴取得に失敗しました：'+errorText(e));}}
function download(filename,blob){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
/* v3.13.6: Export only activity fields needed for usage analysis, excluding private profile details. */
async function exportActivityAnalysis(){
 if(!isParentPage)return;
 try{
  if(!uid||!navigator.onLine)throw Error('インターネットに接続してから操作してください。');
  const snapshot=await dbApi.getDocsFromServer(dbApi.collection(db,'households',householdId,'activityRequests'));
  const activityRequests=snapshot.docs.map(doc=>{
    const d=doc.data();
    return {childId:d.childId||'',activityKind:d.activityKind||'',status:d.status||'',
      dayIndex:Number.isInteger(d.dayIndex)?d.dayIndex:null,
      requestedAtMs:stampMillis(d.requestedAt)||null,reviewedAtMs:stampMillis(d.reviewedAt)||null,
      slotNo:Number.isInteger(d.slotNo)?d.slotNo:null};
  });
  const data={format:'asobu-yasumu-activity-analysis-v1',appVersion:version,exportedAt:new Date().toISOString(),
    recordCount:activityRequests.length,activityRequests};
  download('asobu-yasumu-activity-analysis-'+dateKey(Date.now())+'.json',
    new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));
  toast('活動実績JSONを保存しました（'+activityRequests.length+'件）');
 }catch(e){console.error('活動実績JSONの出力に失敗',e);toast('活動実績の取得に失敗：'+errorText(e));}
}
async function exportData(format){try{const result=await dbApi.getDocs(sessionsRef()),sessions=result.docs.map(d=>({...d.data(),sid:d.id,createdAt:undefined,updatedAt:undefined}));
 if(format==='json'){const auditSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'auditLogs'));const auditLogs=auditSnap.docs.map(d=>({...d.data(),createdAtIso:stampMillis(d.data().createdAt)?new Date(stampMillis(d.data().createdAt)).toISOString():null,logId:d.id}));const rewardsSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'rewards'));const rewards=rewardsSnap.docs.map(d=>({...d.data(),rewardId:d.id,claimedAtIso:stampMillis(d.data().claimedAt)?new Date(stampMillis(d.data().claimedAt)).toISOString():null}));const requestSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'activityRequests'));const activityRequests=requestSnap.docs.map(d=>({...d.data(),requestId:d.id}));const slotSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'activitySlots'));const activitySlots=slotSnap.docs.map(d=>({...d.data(),slotId:d.id}));const bonusSnap=await dbApi.getDocs(bonusCollection());const bonusGrants=bonusSnap.docs.map(d=>({...d.data(),grantId:d.id}));// Security Rules allow get only for the two known child IDs, not an unrestricted list query.
 const pokemonInventory=await loadAuthorizedPokemonInventories(dbApi,db,householdId,ids);const releaseSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'pokemonReleases'));const pokemonReleases=releaseSnap.docs.map(d=>({...d.data(),releaseEventId:d.id}));const feedbackSnap=await dbApi.getDocs(dbApi.collection(db,'households',householdId,'feedbackReports'));const feedbackReports=feedbackSnap.docs.map(d=>({...d.data(),reportId:d.id}));const retroSnap=await dbApi.getDocs(retroCollection());const retroReports=retroSnap.docs.map(d=>({...d.data(),reportId:d.id}));const data={version:7,appVersion:version,exportedAt:new Date().toISOString(),householdId,profiles:model.profiles,settings:model.settings,sessions,auditLogs,rewards,activityRequests,activitySlots,bonusGrants,pokemonInventory,pokemonReleases,feedbackReports,retroReports};download(`asobu-yasumu-v3-${dateKey(Date.now())}.json`,new Blob([JSON.stringify(data,(k,v)=>['createdAt','updatedAt'].includes(k)?undefined:v,2)],{type:'application/json'}));}
 else {const csv=v=>{let s=String(v??'');if(/^[=+@\-]/.test(s))s="'"+s;return `"${s.replace(/"/g,'""')}"`;};const rows=[['子ども','区分','開始日時','終了日時','利用時間(秒)','修正済み'],...sessions.map(s=>[playerLabel(s.childId),s.activityType==='video'?'動画':'ゲーム',new Date(s.start).toLocaleString('ja-JP'),new Date(s.end).toLocaleString('ja-JP'),Math.round(s.duration/1000),s.edited?'はい':'いいえ'])];download(`asobu-yasumu-v3-${dateKey(Date.now())}.csv`,new Blob(['\ufeff'+rows.map(row=>row.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));}
 toast('バックアップを保存しました');
 }catch(e){console.error('JSON/CSVバックアップの出力に失敗',e);toast('バックアップに失敗：'+errorText(e));}}
async function exportAuditCsv(){
 if(!isParentPage)return;
 try{
  const q=dbApi.query(dbApi.collection(db,'households',householdId,'auditLogs'),dbApi.orderBy('createdAt','desc'),dbApi.limit(50));
  const docs=await dbApi.getDocs(q);
  const esc=v=>{let s=String(v??'');if(/^[=+@\\-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const rows=[['日時','操作','対象','操作アカウント','UID','変更前','変更後','履歴ID'],
   ...docs.docs.map(doc=>{const a=doc.data();return [stampMillis(a.createdAt)?new Date(stampMillis(a.createdAt)).toLocaleString('ja-JP'):'',
    AUDIT_ACTIONS[a.action]||a.action,ids.includes(a.childId)?playerLabel(a.childId):'家族全体',a.actorRole==='parent'?parentName(a.actorUid,stampMillis(a.createdAt)):a.actorRole,a.actorUid,a.before,a.after,a.sessionId];})];
  download(`asobu-yasumu-audit-${dateKey(Date.now())}.csv`,new Blob(['\ufeff'+rows.map(row=>row.map(esc).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  toast('操作履歴CSVを保存しました（最新50件）');
 }catch(e){console.error(e);toast(errorText(e));}
}
async function heartbeat(){if(isParentPage||!uid||!document.visibilityState||document.visibilityState!=='visible'||!canOperate())return;
 try{await dbApi.setDoc(dbApi.doc(db,'households',householdId,'presence','ipad'),{lastSeenAt:dbApi.serverTimestamp(),device:'ipad'}, {merge:true});}catch(e){console.warn('heartbeat',e);}
}
function initUiEvents(){
  feedbackUi=setupFeedback({dbApi,db,householdId,canOperate,playerLabel,toast,parentName:actorUid=>parentDisplayName(parentIdentities,actorUid)});
  // Optional integration is isolated from the existing application.
  if(isParentPage)import('./google-home-ui.js?v=3.46.0').then(({setupGoogleHome})=>{
    googleHomeUi=setupGoogleHome({dbApi,db,householdId,toast,playerLabel});
    if(uid&&role==='parent')googleHomeUi.start();
  }).catch(()=>{const el=$('gh-state');if(el)el.textContent='Google Home設定画面を読み込めませんでした。';});
  renderReleaseNotes();
 $('login-form').addEventListener('submit',async e=>{e.preventDefault();$('login-error').textContent='接続中…';try{await authApi.signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);$('password').value='';}catch(err){$('login-error').textContent=errorText(err);}});
 $('logout').addEventListener('click',async()=>{await authApi.signOut(auth);});
 if(!isParentPage){
   $('notify-enabled')?.addEventListener('change',e=>{notifyEnabled=e.target.checked;saveFlag(notifyKeys.enabled,notifyEnabled);warmAudio();updateNotifyHelp();});
   $('notify-sound')?.addEventListener('change',e=>{notifySound=e.target.checked;saveFlag(notifyKeys.sound,notifySound);warmAudio();updateNotifyHelp();});
   $('notify-test')?.addEventListener('click',()=>{warmAudio();showRestNotice('お知らせのテスト','アプリを開いている間は、お知らせを表示できます。','asobu-test');});
   $('rest-notice-close')?.addEventListener('click',()=>{$('rest-notice').classList.add('hidden');});
   $('notify-permission')?.addEventListener('click',async()=>{try{const permission=await Notification.requestPermission();updateNotifyHelp();toast(permission==='granted'?'通知を許可しました。':'システム通知は許可されていません。');}catch(e){updateNotifyHelp();toast('この環境ではシステム通知を利用できません。');}});
   initNotifySettings();
 }
 // Check permission again at navigation time, even before a scheduled redraw.
 const guardPokedexNavigation=e=>{if(e.target?.closest?.('[data-pokedex-link]')&&!officialPokedexAllowed()){e.preventDefault();e.stopImmediatePropagation();syncPokedexLinkAccess();}};
 document.addEventListener('click',guardPokedexNavigation,true);
 document.addEventListener('auxclick',guardPokedexNavigation,true);
 document.addEventListener('click',e=>{
   for(const id of ['parent-settings-menu','parent-actions-menu']){const menu=$(id);if(menu?.open&&!menu.contains(e.target))menu.open=false;}
   const btn=e.target.closest('button');if(!btn)return;
   if(btn.dataset.moreSection){setParentMoreSection(btn.dataset.moreSection,true);return;}
   if(btn.dataset.actionSection){setParentActionSection(btn.dataset.actionSection,true);return;}
   if(btn.dataset.reportSection){setParentReportSection(btn.dataset.reportSection,true);return;}
   if(btn.hasAttribute('data-close')){btn.closest('dialog')?.close();return;}
   if(btn.dataset.focusChild){setFocusChild(btn.dataset.focusChild);return;}
   if(btn.dataset.kidView){setKidView(btn.dataset.kidView);return;}
   if(btn.dataset.parentView){setParentView(btn.dataset.parentView,true,btn.dataset.focusTarget);return;}
   if(btn.dataset.action==='start')chooseStart(btn.dataset.child);
   if(btn.dataset.action==='end')chooseEnd(btn.dataset.child);
   if(btn.dataset.selfLimitOpen||btn.dataset.selfLimitMode){
     const id=btn.dataset.selfLimitOpen||btn.dataset.selfLimitMode,modeOnly=!!btn.dataset.selfLimitMode,p=model.profiles[id],actor=uid;
     if(!p||!canOperate()||busy||(!isParentPage&&(modeOnly||selfLimitChildId!==id)))return;
     openSelfLimitDialog({profile:p,id,now:Date.now(),parent:isParentPage,modeOnly,notify:toast,save:async change=>{
       if(busy||!canOperate()||uid!==actor||auth.currentUser?.uid!==actor)throw Error('接続またはログインを確認してください');
       busy=true;
       try{if(change.action!=='mode')await syncDailyRewardProfile(id);
         if(uid!==actor||auth.currentUser?.uid!==actor)throw Error('ログインが変わりました');
         return await saveSelfLimit({db,api:dbApi,householdId,uid:actor,...change});
       }finally{busy=false;render();}
     }});return;
   }
   if(btn.dataset.dailyPenaltyWaive){waiveDailyPenalty(btn.dataset.dailyPenaltyWaive);return;}
   if(btn.dataset.dailyRewardClaim){const [id,day]=btn.dataset.dailyRewardClaim.split(':');claimDailyLimitReward(id,Number(day));return;}
   if(btn.dataset.pokemonClaim){const [id,day,sid]=btn.dataset.pokemonClaim.split(':');claimPokemon(id,Number(day),sid);}
   if(btn.dataset.teamSlot!==undefined)openTeamPicker(Number(btn.dataset.teamSlot));
   if(btn.dataset.teamPick!==undefined)saveTeamChoice(Number(btn.dataset.teamPick));
   if(btn.dataset.honestyOpen)openHonestyDialog(btn.dataset.honestyOpen);
   if(btn.dataset.honestyRestore)restoreHonestyDecision(btn.dataset.honestyRestore);
   if(btn.dataset.bonusGrant)grantSpecialBonus(btn.dataset.bonusGrant);
   if(btn.dataset.bonusClaim)claimSpecialBonus(btn.dataset.bonusClaim);
   if(btn.dataset.activityRequest){const [id,kind]=btn.dataset.activityRequest.split(':');requestActivity(id,kind);}
   if(btn.dataset.activityReview){const [rid,action]=btn.dataset.activityReview.split(':');reviewActivity(rid,action);}
   if(btn.dataset.effortDay){effortCalendarDay=Number(btn.dataset.effortDay);renderEffortCalendar();}
   if(btn.dataset.quotaAction){const [action,id]=btn.dataset.quotaAction.split(':');openDailyQuota(action,id);return;}
   if(btn.dataset.dailyParentStart&&isParentPage){openDailyParentStart(btn.dataset.dailyParentStart);return;}
   if(btn.dataset.dailyParentStop&&isParentPage){const [id,mode]=btn.dataset.dailyParentStop.split(':');if(confirm(playerLabel(id)+'の利用を現在時刻で終了しますか？'))dailyPlayAction(id,'end',mode);return;}
   if(btn.dataset.videoStart)startVideo(btn.dataset.videoStart);
    if(btn.dataset.switchMode){const [id,mode]=btn.dataset.switchMode.split(':');switchUseMode(id,mode);}
   if(btn.dataset.videoStop)stopVideo(btn.dataset.videoStop);
    if(btn.dataset.playPause)togglePlayPause(btn.dataset.playPause);
   if(btn.dataset.edit)editOpen(btn.dataset.edit);
   if(btn.dataset.manual)openManualWait(btn.dataset.manual);
   if(btn.dataset.undo)undoRecent(btn.dataset.undo);
   if(btn.dataset.correct)openCorrection(btn.dataset.correct);
    if(btn.dataset.retroStart)openRetroStart(btn.dataset.retroStart);
   if(btn.dataset.pokemonRelease)releasePokemon(btn.dataset.pokemonRelease,Number($('pokemon-release-count-'+btn.dataset.pokemonRelease)?.value));
   if(btn.dataset.evolutionRecover)recoverLegacyEvolution(btn.dataset.evolutionRecover);
    if(btn.dataset.retroReview){const [rid,decision]=btn.dataset.retroReview.split(':');reviewRetroReport(rid,decision);}
    if(btn.dataset.retroPenalty)applyRetroPenalty(btn.dataset.retroPenalty);
    if(btn.dataset.retroPenaltyExcuse)excuseRetroPenalty(btn.dataset.retroPenaltyExcuse);
    if(btn.dataset.restOverride)openRestOverride(btn.dataset.restOverride);
     if(btn.dataset.restExceptionGrant)grantRestException(btn.dataset.restExceptionGrant);
    if(btn.dataset.restExceptionCancel)cancelRestException(btn.dataset.restExceptionCancel);
    if(btn.dataset.buddyEvolve){const [child,no]=btn.dataset.buddyEvolve.split(':');evolveBuddy(child,Number(no));}
   if(btn.dataset.nightResume)resumeNightEarly(btn.dataset.nightResume);
   if(btn.dataset.preset){$('manual-minutes').value=btn.dataset.preset;updateManualPreview();}
 });
 document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close();}));
 $('effort-calendar-child')?.addEventListener('change',e=>{if(ids.includes(e.target.value))setFocusChild(e.target.value);});
  $('effort-calendar-prev')?.addEventListener('click',()=>effortCalendarMonthShift(-1));
  $('effort-calendar-next')?.addEventListener('click',()=>effortCalendarMonthShift(1));
  $('approval-filter')?.addEventListener('change',e=>{approvalFilter=e.target.value;if(ids.includes(e.target.value))setFocusChild(e.target.value);else renderApprovals();});
  $('honesty-kind')?.addEventListener('change',updateHonestyImpact);
  $('honesty-form')?.addEventListener('submit',saveHonestyCorrection);
  $('honesty-dialog')?.addEventListener('close',()=>{honestyPendingChild=null;});
  $('team-child')?.addEventListener('change',e=>{if(ids.includes(e.target.value))setFocusChild(e.target.value);});
 $('team-search')?.addEventListener('input',renderTeamPicker);
 $('team-remove')?.addEventListener('click',()=>saveTeamChoice(0));
 $('team-picker')?.addEventListener('close',()=>{editingTeamSlot=null;});
 $('parent-focus-child')?.addEventListener('change',e=>{if(ids.includes(e.target.value))setFocusChild(e.target.value);});
 $('pokedex-child')?.addEventListener('change',e=>{if(ids.includes(e.target.value))setFocusChild(e.target.value);});
 $('pokedex-filter')?.addEventListener('change',renderPokedex);
  document.addEventListener('change',e=>{if(e.target?.id==='buddy-select')selectBuddy(focusChild,e.target.value);});
 $('finish-actually-stopped')?.addEventListener('change',e=>{$('confirm-end').disabled=!e.target.checked;});
 $('confirm-end')?.addEventListener('click',()=>{if(!$('finish-actually-stopped')?.checked)return;pendingEnd&&endPlay(pendingEnd);});
  $('manual-form')?.addEventListener('submit',saveManualWait);
  $('manual-minutes')?.addEventListener('input',updateManualPreview);
  $('manual-clear')?.addEventListener('click',clearManualWait);
  $('manual-dialog')?.addEventListener('close',()=>{pendingManual=null;});
  $('rest-override-form')?.addEventListener('submit',saveRestOverride);
  $('rest-override-minutes')?.addEventListener('input',updateRestOverridePreview);
  $('rest-override-dialog')?.addEventListener('close',()=>{pendingRestOverride=null;});
  $('pokemon-release-ack')?.addEventListener('click',acknowledgeRelease);
   $('quota-notify')?.addEventListener('click',async()=>{
     if(parentQuotaNoticeEnabled){parentQuotaNoticeEnabled=false;saveFlag('asobu.parent.quota-notice',false);$('quota-notify').textContent='異常時の端末通知をON';return;}
     if(typeof Notification==='undefined'||!('serviceWorker' in navigator))return toast('この端末では通知に対応していません。');
     if(await Notification.requestPermission()!=='granted')return toast('通知の許可が必要です。');
     parentQuotaNoticeEnabled=true;saveFlag('asobu.parent.quota-notice',true);$('quota-notify').textContent='異常時の端末通知をOFF';parentQuotaAlerts(Date.now());
   });
   if($('quota-notify'))$('quota-notify').textContent=parentQuotaNoticeEnabled?'異常時の端末通知をOFF':'異常時の端末通知をON';
   $('quota-form')?.addEventListener('submit',submitDailyQuota);
   $('daily-parent-start-form')?.addEventListener('submit',submitDailyParentStart);
   $('daily-parent-start-at')?.addEventListener('input',updateDailyParentStartPreview);
   $('daily-parent-start-mode')?.addEventListener('change',updateDailyParentStartPreview);
   $('daily-parent-start-dialog')?.addEventListener('close',()=>{dailyParentStartChild=null;});
   $('retro-start-form')?.addEventListener('submit',saveRetroStart);
   $('retro-start-at')?.addEventListener('input',updateRetroPreview);
   $('retro-start-dialog')?.addEventListener('close',()=>{retroStartChild=null;});
   $('correct-form')?.addEventListener('submit',correctForgottenEnd);
  $('correct-dialog')?.addEventListener('close',()=>{pendingCorrection=null;});
  $('retry-connect')?.addEventListener('click',()=>recheckConnection());
  $('export-audit')?.addEventListener('click',exportAuditCsv);
  $('retry-login')?.addEventListener('click',()=>authorizeCurrentUser());
 $('init-family')?.addEventListener('click',initFamily);
 for(const id of ['parent-settings-menu','parent-actions-menu'])$(id)?.addEventListener('keydown',e=>{if(e.key==='Escape'&&$(id).open){$(id).open=false;$(id).querySelector('summary')?.focus();}});
 $('settings-form')?.addEventListener('submit',saveSettings);
 $('edit-form')?.addEventListener('submit',editHistory);
 $('export-json')?.addEventListener('click',()=>exportData('json'));
 $('export-activities')?.addEventListener('click',exportActivityAnalysis);
 $('export-csv')?.addEventListener('click',()=>exportData('csv'));

 $('history-date').value=dateKey(selectedDay);$('history-date').max=dateKey(Date.now());
 $('history-date').addEventListener('change',e=>{const d=new Date(e.target.value+'T00:00:00').getTime();if(!Number.isFinite(d)||d>dayStart(Date.now()))return;selectedDay=d;model.historyExtra=null;renderHistory();loadSelectedDay();});
 // The old in-page history tab is now the lightweight 'そのほか・きろく' pane.
 if(isParentPage){setParentView(parentView,false);setFocusChild(parentFocusChild,false);}else{setKidView(kidView,false);setFocusChild(focusChild,false);}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;render();recheckConnection().then(heartbeat);}});
 window.addEventListener('online',()=>{model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;render();recheckConnection().then(heartbeat);});
  window.addEventListener('offline',()=>{model.profilesServerConfirmed=false;model.settingsServerConfirmed=false;render();});
}
async function authorizeCurrentUser(){
  if(authCheckBusy||!auth?.currentUser||!dbApi||!db)return;
  authCheckBusy=true;
  const user=auth.currentUser;
  $('login-error').textContent='接続中…';
  try{
    const member=await dbApi.getDocFromServer(dbApi.doc(db,'households',householdId,'members',user.uid));
    if(auth.currentUser?.uid!==user.uid)return;
    if(!member.exists())throw Error('このアカウントの家族メンバー登録がありません。Firebaseのmembers設定を確認してください。');
    const memberRole=member.data().role;
    if(!['parent','kid'].includes(memberRole))throw Error('役割の設定が正しくありません。');
    if(isParentPage&&memberRole!=='parent')throw Error('この画面は保護者アカウント専用です。');
    if(!isParentPage&&memberRole!=='kid')throw Error('この画面はiPad専用アカウントでログインしてください。');
    role=memberRole;uid=user.uid;selfLimitChildId=memberRole==='kid'&&ids.includes(member.data().childId)?member.data().childId:null;renderParentIdentity();
    $('login-error').textContent='';$('retry-login')?.classList.add('hidden');showApp();
    if(!cleanups.length)listen();
    feedbackUi?.start(uid,role);
    if(isParentPage)googleHomeUi?.start();
    if(!isParentPage)heartbeat();
  }catch(e){
    if(auth.currentUser?.uid!==user.uid)return;
    $('login-error').textContent=isTransient(e)?'通信が不安定です。接続後に「再接続する」を押してください。':errorText(e);
    showLogin();
    if(isTransient(e)){$('retry-login')?.classList.remove('hidden');}
    else { $('retry-login')?.classList.add('hidden');await authApi.signOut(auth); }
  }finally{authCheckBusy=false;}
}

async function startFirebase(){
  if(!hasConfig()){$('setup-warning').innerHTML='Firebase設定が未入力です。Windowsで <code>firebase-config.js</code> を設定し、READMEの手順で公開してください。<br>この状態ではクラウドの利用状況は表示されません。';$('setup-warning').classList.remove('hidden');$('login-form').querySelector('button').disabled=true;return;}
  try{
   const v='12.19.0';const [fb,au,fs]=await Promise.all([
     import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
     import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`),
     import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`)]);
   firebase=fb;authApi=au;dbApi=fs;
   const app=fb.initializeApp(firebaseConfig);auth=au.getAuth(app);db=fs.initializeFirestore(app,{experimentalForceLongPolling:true});
   initUiEvents();
   au.onAuthStateChanged(auth,user=>{
     disconnect();if(!user){uid=null;role=null;showLogin();return;}
     uid=user.uid;authorizeCurrentUser();
   });
   if(!isParentPage){setInterval(heartbeat,60000);}
    setInterval(render,1000);
    // 停止期限が経過したらFirestoreの更新なしでも報酬ボタンを自動で再表示する。
    setInterval(()=>{if(uid&&model.ready){renderBonuses();renderApprovals();renderActivities();}},60000);
    setInterval(()=>{if(uid&&navigator.onLine&&(!model.profilesServerConfirmed||!model.settingsServerConfirmed)&&!reconnecting&&!authCheckBusy)recheckConnection();},15000);
    setInterval(()=>{if(uid&&model.ready&&navigator.onLine&&reportPeriodKey&&reportPeriodKey!==dateKey(Date.now()))subscribeReport();},60000);
    render();
   if('serviceWorker' in navigator && !isParentPage && location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }catch(e){console.error(e);$('setup-warning').textContent='Firebase SDKに接続できません。インターネット接続、ブラウザ設定、設定ファイルを確認してください。 '+errorText(e);$('setup-warning').classList.remove('hidden');}
}
currentDateTick();setInterval(currentDateTick,1000);
startFirebase();

loadExtendedPokemonNames().then(()=>{renderPokedex();renderFavoriteTeam();renderTeamPicker();}).catch(()=>{});
