// Separate parent-only configuration; never silently enable voice writes.
const children=['older','younger'];
const defaultChild=()=>({enabled:false,device:'sw1',speaker:''});
const defaults=()=>({enabled:false,children:{older:defaultChild(),younger:defaultChild()}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function setupVoiceTimerConfig({root,dbApi,db,householdId,toast,getSpeakers,playerLabel}){
 const ref=dbApi.doc(db,'households',householdId,'googleHome','timerInput');
 const section=document.createElement('section');section.className='card';
 const heading=document.createElement('h3');heading.textContent='Google Homeからタイマーを操作';
 const description=document.createElement('p');description.className='tiny';
 description.textContent='音声の名前は操作対象を示すだけで、発話者本人の認証ではありません。初期OFF。ゲーム機・動画アプリ自体は停止しません。';
 const form=document.createElement('form'),enabled=document.createElement('input');enabled.type='checkbox';
 const label=document.createElement('label');label.append(enabled,document.createTextNode(' 音声タイマー操作を有効にする'));
 form.append(label);
 const fields={};
 for(const id of children){
  const row=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=id==='older'?'子ども1':'子ども2';
  const on=document.createElement('input');on.type='checkbox';
  const onLabel=document.createElement('label');onLabel.append(on,document.createTextNode(' 音声操作を許可'));
  const device=document.createElement('select');
  for(const [value,text] of [['sw1','Switch'],['sw2','Switch 2']]){const option=document.createElement('option');option.value=value;option.textContent=text;device.append(option);}
  const deviceLabel=document.createElement('label');deviceLabel.append(document.createTextNode('ゲーム機（従来モード）'),device);
  const speaker=document.createElement('select');const speakerLabel=document.createElement('label');speakerLabel.append(document.createTextNode('結果を通知するスピーカー'),speaker);
  row.append(legend,onLabel,deviceLabel,speakerLabel);form.append(row);fields[id]={legend,on,device,speaker};
 }
 const note=document.createElement('p');note.className='tiny';note.textContent='日次上限モードのゲーム機は既存仕様と同じです。通知は静音・ミュート・再生中などにより省略される場合があります。';
 const button=document.createElement('button');button.type='submit';button.className='btn primary';button.textContent='音声操作設定を保存';
 const result=document.createElement('p');result.className='tiny';result.setAttribute('role','status');
 form.append(note,button,result);section.append(heading,description,form);root.append(section);
 let unsubscribe=null,active=false,ready=false,saving=false,dirty=false,config=defaults();
 function refresh(){
  for(const id of children){
   const f=fields[id];f.legend.textContent=playerLabel?.(id)||(id==='older'?'子ども1':'子ども2');
   const selected=f.speaker.value||(!dirty?config.children[id].speaker:'');
   const choices=new Map([['','選択してください']]);
   for(const s of getSpeakers()||[])if(uuid.test(s.id)&&typeof s.name==='string')choices.set(s.id,s.name);
   if(selected&&!choices.has(selected))choices.set(selected,'登録済み・未検出');
   const key=JSON.stringify([...choices]);if(f.speaker.dataset.choices!==key){f.speaker.replaceChildren();for(const [value,text] of choices){const o=document.createElement('option');o.value=value;o.textContent=text;f.speaker.append(o);}f.speaker.dataset.choices=key;}
   f.speaker.value=selected;
   for(const input of [f.on,f.device,f.speaker])input.disabled=!ready||saving;
  }
  enabled.disabled=!ready||saving;button.disabled=!ready||saving||!dirty;
 }
 function fill(){
  enabled.checked=config.enabled;
  for(const id of children){const f=fields[id],c=config.children[id];f.on.checked=c.enabled;f.device.value=c.device;f.speaker.value='';}
  refresh();
 }
 form.addEventListener('input',()=>{dirty=true;refresh();});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!active||!ready||!dirty||saving)return;
  const data={enabled:enabled.checked,children:{}};
  for(const id of children){
   const f=fields[id];data.children[id]={enabled:f.on.checked,device:f.device.value,speaker:f.speaker.value};
   if(f.on.checked&&!uuid.test(f.speaker.value)){result.textContent='許可する子どもの通知先を選択してください。';return;}
  }
  saving=true;refresh();result.textContent='保存中…';
  try{await dbApi.setDoc(ref,data);config=data;dirty=false;result.textContent='音声操作設定を保存しました。';toast(result.textContent);}
  catch{result.textContent='保存できませんでした。通信状態とFirestoreルールを確認してください。';}
  finally{saving=false;refresh();}
 });
 return {
  start(){if(active)return;active=true;unsubscribe=dbApi.onSnapshot(ref,{includeMetadataChanges:true},s=>{
   if(!active||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
   config=defaults();const raw=s.exists()?s.data():{};config.enabled=raw.enabled===true;
   for(const id of children){const c=raw.children?.[id];config.children[id]={enabled:c?.enabled===true,device:c?.device==='sw2'?'sw2':'sw1',speaker:uuid.test(c?.speaker||'')?c.speaker:''};}
   ready=true;if(!dirty)fill();else refresh();
  },()=>{ready=false;result.textContent='設定を読み込めません。';refresh();});},
  stop(){active=false;unsubscribe?.();unsubscribe=null;ready=false;dirty=false;saving=false;config=defaults();result.textContent='';fill();},
  refresh
 };
}
