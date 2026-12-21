import {selfLimitAt,selfLimitStanding,selfLimitForDay} from './self-limit-store.js';
import {videoDayIndex,dailyPlayEffectiveLimit,dailyScheduledLimit,dailyPlayRecorded} from './video-cycle-policy.js';
const modes=[['parent-only','保護者のみ'],['tighten-only','自主制限のみ'],['bounded','範囲内で自由設定']];
const modeName=p=>modes.find(([key])=>key===p?.selfLimitMode)?.[1]??modes[0][1];
const fmt=n=>n===null?'未設定':n+'分';
export function selfLimitCard(p,id,now,{parent,own,enabled}){
 if(p.playMode!=='daily')return '';
 const today=videoDayIndex(now),active=p.activeStart>0||p.videoStartedAt!=null||p.pauseStartedAt!=null;
 const canEdit=parent||own===id&&['tighten-only','bounded'].includes(p.selfLimitMode);
 const disabled=(!enabled||active)?'disabled':'';
 return '<div class="video-box self-limit-box"><div class="video-head">自分で決める時間 <small>'+fmt(selfLimitForDay(p,today))+'</small></div>'
  +'<p class="video-note">おうちの人の上限 '+dailyPlayEffectiveLimit(p,now)+'分 ／ 自主設定 '+modeName(p)+'</p>'
  +'<p class="video-note">明日の自主上限 '+fmt(selfLimitForDay(p,today+1))+' ／ 毎日の設定 '+fmt(selfLimitStanding(p,today+1))+'</p>'
  +(parent?'<button type="button" class="btn outline" data-self-limit-mode="'+id+'" '+(!enabled?'disabled':'')+'>自主設定の権限</button>':'')
  +(canEdit?'<button type="button" class="btn outline" data-self-limit-open="'+id+'" '+disabled+'>自分の時間制限を設定</button>':!parent&&own!==id?'<p class="video-note">設定するには本人のアカウントでログインしてね。</p>':'')
  +(active&&canEdit?'<p class="video-note">ゲーム・動画を終了してから変更できます。</p>':'')+'</div>';
}
export function openSelfLimitDialog({profile:p,id,now,parent,modeOnly,save,notify}){
 const existing=document.getElementById('self-limit-dialog');if(existing)existing.remove();
 const dlg=document.createElement('dialog');dlg.id='self-limit-dialog';
 const form=document.createElement('form');form.method='dialog';
 const title=document.createElement('h2');title.textContent=modeOnly?'自主設定の権限':'自分で決める時間';form.append(title);
 const info=document.createElement('p');info.className='video-note';form.append(info);
 const scope=document.createElement('select');scope.setAttribute('aria-label',modeOnly?'設定権限':'設定期間');
 for(const [v,label] of modeOnly?modes:[['today','今日だけ'],['tomorrow','明日だけ'],['schedule','明日から毎日']]){
  const o=document.createElement('option');o.value=v;o.textContent=label;scope.append(o);
 }
 form.append(scope);
 const field=document.createElement('input');field.type='number';field.inputMode='numeric';field.step='1';field.required=true;field.setAttribute('aria-label','制限時間（分）');
 if(!modeOnly)form.append(field);
 const today=videoDayIndex(now);
 let previous=null,cap=0;
 function refresh(){
  if(modeOnly){info.textContent='権限を変更しても設定済みの時間は解除されません。';return;}
  const day=scope.value==='today'?today:today+1;
  previous=scope.value==='schedule'?selfLimitStanding(p,day):selfLimitAt(p,day);
  cap=scope.value==='today'?dailyPlayEffectiveLimit(p,now):dailyScheduledLimit(p,videoDayIndex(now)+1);
  const standing=scope.value==='schedule'?null:selfLimitStanding(p,day);
  if(!parent&&p.selfLimitMode==='tighten-only'){if(previous!==null)cap=Math.min(cap,previous);if(standing!==null)cap=Math.min(cap,standing);}
  const min=day===today?Math.max(1,Math.ceil(dailyPlayRecorded(p,now)/60000)):1;
  field.min=String(min);field.max=String(cap);field.value=String(Math.max(min,Math.min(cap,previous??cap)));
  info.textContent='現在 '+fmt(previous)+'。設定できる範囲：'+min+'〜'+cap+'分。'+(standing!==null?' 毎日の設定も適用されます。':'')+(scope.value==='schedule'?' 今日の設定は変わりません。':'');
  submit.disabled=min>cap;
 }
 const buttons=document.createElement('div');buttons.className='dialog-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='btn outline';cancel.textContent='閉じる';cancel.onclick=()=>dlg.close();
 const submit=document.createElement('button');submit.type='submit';submit.className='btn';submit.textContent='保存';buttons.append(cancel,submit);
 const clear=document.createElement('button');clear.type='button';clear.className='btn outline';clear.textContent='解除';
 if(parent&&!modeOnly)buttons.append(clear);
 form.append(buttons);dlg.append(form);document.body.append(dlg);
 let saving=false;
 const commit=async value=>{
  if(saving)return;
  if(videoDayIndex(Date.now())!==today){notify('日付が変わりました。設定を開き直してください。');dlg.close();return;}
  const day=modeOnly?-1:scope.value==='today'?today:today+1,action=modeOnly?'mode':scope.value==='schedule'?'schedule':'day';
  if(!confirm(value===null?'この自主設定を解除しますか？':modeOnly?'権限を変更しますか？':value+'分に設定しますか？'))return;
  saving=true;submit.disabled=true;clear.disabled=true;scope.disabled=true;field.disabled=true;cancel.disabled=true;
  try{await save({childId:id,action,day,value});dlg.close();notify('設定を保存しました');}
  catch(e){notify(String(e?.message||e));}
  finally{saving=false;scope.disabled=false;field.disabled=false;cancel.disabled=false;clear.disabled=false;submit.disabled=!modeOnly&&Number(field.min)>Number(field.max);}
 };
 form.addEventListener('submit',e=>{e.preventDefault();if(form.reportValidity())void commit(modeOnly?scope.value:Number(field.value));});
 clear.onclick=()=>void commit(null);
 scope.onchange=refresh;dlg.addEventListener('cancel',e=>{if(saving)e.preventDefault();});dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 if(modeOnly)scope.value=p.selfLimitMode??'parent-only';
 refresh();dlg.showModal();
}
