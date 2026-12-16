import {APP_VERSION} from '../release-notes.js';
const releaseVersion=APP_VERSION.slice(1);
const versionPattern=releaseVersion.replaceAll('.','\\.');
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canOpenOfficialPokedex} from '../pokedex-link-policy.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('child links are off by default and only enabled after confirmed online setting',()=>{
 const state={authenticated:true,confirmed:true,online:true,enabled:true,isParent:false};
 assert.equal(canOpenOfficialPokedex(state),true);
 for(const key of ['authenticated','confirmed','online','enabled']){
  assert.equal(canOpenOfficialPokedex({...state,[key]:false}),false);
  assert.equal(canOpenOfficialPokedex({...state,[key]:undefined}),false);
 }
 for(const enabled of ['true',1,null])assert.equal(canOpenOfficialPokedex({...state,enabled}),false);
 assert.equal(canOpenOfficialPokedex({}),false);
});
test('authenticated parent links remain usable independently of child restriction',()=>{
 assert.equal(canOpenOfficialPokedex({isParent:true,authenticated:true,enabled:false}),true);
 assert.equal(canOpenOfficialPokedex({isParent:true,authenticated:false,enabled:true}),false);
});
test('all four official destinations share the guard, including already open dialogs',()=>{
 const app=read('app.js');
 assert.match(app,/allowKidPokedexLinks:false/);
 assert.match(app,/settingsServerConfirmed,online:navigator.onLine,enabled:model.settings.allowKidPokedexLinks/);
 assert.match(app,/updatePokedexDialogLink\('pokemon-result-link',number\)/);
 assert.match(app,/updatePokedexDialogLink\('buddy-evolution-link',ev.to\)/);
 assert.match(app,/const tag=linksAllowed\?'a':'div'/);
 assert.match(app,/pokemon=r.status==='approved'\?\(officialPokedexAllowed\(\)/);
 assert.match(app,/link.removeAttribute\('href'\)/);
 assert.match(app,/syncPokedexLinkAccess\(\);renderNightPolicy/);
 assert.match(app,/b.set\(refSettings\(\),\{videoLimitMinutes,nightPause,allowKidPokedexLinks,/);
 assert.match(app,/document.addEventListener\('click',guardPokedexNavigation,true\)/);
 assert.match(read('parent.html'),/id="allow-kid-pokedex-links" type="checkbox"/);
 for(const file of ['parent.html','index.html']){
  const html=read(file);
  assert.doesNotMatch(html,/href="https:\/\/zukan\.pokemon\.co\.jp/);
  assert.equal((html.match(/data-pokedex-link hidden/g)||[]).length,2);
 }
 assert.match(read('sw.js'),new RegExp(String.raw`pokedex-link-policy\.js\?v=${versionPattern}`));
});
