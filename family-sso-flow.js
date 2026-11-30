// Explicit parent-only popup protocol. Never transfer credentials in URLs.
const nonceValid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function trustedOrigin(raw){
 try{const u=new URL(raw);return u.origin===raw&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/^[a-z0-9.-]+\.ts\.net$/.test(u.hostname)?u.origin:null;}catch{return null;}
}
export function requestFromHash(hash){
 const q=new URLSearchParams(hash.replace(/^#/,'')),nonce=q.get('fos'),origin=trustedOrigin(q.get('origin')),mode=q.get('mode');
 if(q.size!==3||!nonceValid(nonce)||!origin||!['link','login'].includes(mode))return null;
 return {nonce,origin,mode};
}
export function matchesMessage(event,source,request,type){
 return !!source&&event.source===source&&event.origin===request.origin&&event.data?.nonce===request.nonce&&event.data?.type===type;
}
export async function runFamilySso(root,{appName,pinKey,normalPath,paired=()=>false,existing,prove,login}){
 const request=requestFromHash(location.hash),opener=window.opener;
 history.replaceState(null,'',location.pathname);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const add=(p,...nodes)=>{p.append(...nodes);return p;};
 const status=el('p');status.setAttribute('role','status');
 const panel=el('section');panel.className='fos-panel';
 const normal=el('a','通常のアプリを開く');normal.href=normalPath;
 add(panel,el('h1',appName+' 共通ログイン'),status,normal);root.replaceChildren(panel);
 const error=t=>{status.textContent=t;};
 if(!request||!opener){error('Family OSの共通ログイン画面から開いてください。別ウィンドウ連携が使えない場合は通常ログインをご利用ください。');return;}
 if(paired()){error('共用端末は共通ログインの対象外です。従来のログインをご利用ください。');return;}
 const controls=el('div');panel.insertBefore(controls,normal);
 let pin;try{pin=localStorage.getItem(pinKey);}catch{error('ブラウザーの保存領域を利用できません。通常ログインをご利用ください。');return;}
 function btn(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b;}
 function field(title,type){const l=el('label',title),i=el('input');i.type=type;l.append(i);return [l,i];}
 function clear(){controls.replaceChildren();}
 const cancel=btn('中止して閉じる',()=>{window.close();});
 panel.append(cancel);
 let done=false,armed=false,timer;
 function finish(){done=true;clearTimeout(timer);window.removeEventListener('message',receive);clear();}
 function receive(e){
  if(done||!armed)return;
  if(matchesMessage(e,opener,request,'fos-error')){finish();error('Family OSで認証が拒否されました。Family OS側の表示を確認してください。');return;}
  if(request.mode==='link'&&matchesMessage(e,opener,request,'fos-linked')){finish();error('本人確認が完了しました。この画面を閉じてください。');return;}
  if(request.mode!=='login'||!matchesMessage(e,opener,request,'fos-token'))return;
  const {customToken,uid}=e.data;finish();
  if(typeof customToken!=='string'||customToken.length>16000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(customToken)||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)){error('認証応答が不正です。');return;}
  void (async()=>{try{if(paired()||await existing())throw Error();await login(customToken,uid);location.replace(normalPath);}catch{error('共通ログインに失敗しました。既存ログイン状態もご確認ください。');}})();
 }
 function start(){
  clear();add(controls,el('p','連携先：'+request.origin),el('p','連携先がご自宅のFamily OSであることを確認してください。'));
  if(request.mode==='link'){
   add(controls,el('p','既存の保護者アカウントで本人確認します。パスワードはこのアプリのFirebase認証にのみ送信します。'));
   const [em,ei]=field('メールアドレス','email'),[pw,pi]=field('パスワード','password');ei.autocomplete='username';pi.autocomplete='current-password';
   const b=btn('本人確認を実行',async()=>{
    if(armed||done)return;b.disabled=true;
    try{
     if(paired())throw Error();
     const idToken=await prove(ei.value.trim(),pi.value);pi.value='';
     if(done||!opener||opener.closed)throw Error();
     armed=true;clear();error('Family OSで本人確認中…');opener.postMessage({type:'fos-proof',nonce:request.nonce,idToken},request.origin);
    }catch{pi.value='';b.disabled=false;error('本人確認に失敗しました。対象の保護者アカウントを確認してください。');}
   });add(controls,em,pw,b);
  }else{
   add(controls,el('p','このウィンドウで保護者としてログインします。既存のログイン済みアカウントを上書きしません。'),btn('Family OSでログインする',async()=>{
    if(armed||done)return;
    try{if(paired()||await existing()){finish();error('既にログイン済みです。通常のアプリを開いてください。別の人で使う場合は通常画面からログアウトしてください。');return;}
     if(done||armed||opener.closed)throw Error();
     armed=true;clear();error('Family OSで認証中…');opener.postMessage({type:'fos-ready',nonce:request.nonce},request.origin);
    }catch{finish();error('連携できません。Family OSから再試行してください。');}
   }));
  }
  controls.append(btn('連携先登録を解除',()=>{if(armed||done)return;localStorage.removeItem(pinKey);finish();error('連携先を解除しました。Family OSから開き直してください。');}));
 }
 if(pin!==request.origin){
  add(controls,el('p',pin?'登録済みの連携先と一致しません。変更する場合は正しいFamily OS URLを確認してください。':'初回のみ、Family OS画面に表示されたご自宅のURLを自分で入力してください。'));
  const [l,i]=field('Family OSのHTTPS URL','url');i.autocomplete='off';i.spellcheck=false;
  add(controls,l,btn('連携先を登録',()=>{if(done)return;if(i.value.trim()!==request.origin){error('入力したURLと連携先が一致しません。');return;}try{localStorage.setItem(pinKey,request.origin);error('');start();}catch{error('連携先を保存できません。');}}));
 }else start();
 window.addEventListener('message',receive);timer=setTimeout(()=>{if(!done){finish();error('連携の有効時間を過ぎました。Family OSから開き直してください。');}},170000);
}
