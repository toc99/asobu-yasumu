import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ops=read('timer-operations.js');
const app=read('app.js'),rules=read('firestore.rules'),parent=read('parent.html'),kid=read('index.html');
test('ゲーム→動画の再開では残り動画枠を確認する',()=>{
  assert.match(app,/videoDayRemaining\(current\)<=0/);
  assert.match(app,/videoDayRemaining\(p,end,configured,prior\)<=0/);
  assert.match(app,/cycleVideoUsedMs:nextVideoUseMs/);
  assert.match(app,/videoDueMillis\(p,now=Date\.now\(\)\).*dailyVideoDeadline/);
  assert.match(rules,/m\.usedMs<configured\*60000/);
  assert.match(rules,/next\.get\('cycleVideoUsedMs',0\)==prev\.get\('cycleVideoUsedMs',0\)/);
});
test('サイクルの終了で動画枠をリセットする',()=>{
  assert.match(ops,/cycleVideoUsedMs:0,\.\.\.\(special/);
  assert.match(ops,/\(special\?\{cycleUsedMs:0,cycleVideoUsedMs:0/);
  assert.match(app,/return timerOperations\(\)\.endPlay\(id\)/);
  assert.match(rules,/next\.get\('cycleUsedMs',0\)==0 && next\.get\('cycleVideoUsedMs',0\)==0/);
});
test('休憩上書きは保護者専用ダイアログで実行し利用履歴に触れない',()=>{
  assert.match(parent,/id="rest-override-dialog"/);
  assert.match(parent,/id="rest-override-minutes"/);
  assert.doesNotMatch(kid,/id="rest-override-dialog"/);
  assert.match(app,/if\(!isParentPage\|\|role!=='parent'\|\|!pendingRestOverride\)return;/);
  assert.match(app,/tx\.update\(ref,\{restStart:changedAt,restUntil:changedAt\+n\*MIN,/);
  assert.match(app,/manualRestUntil:0,manualRestMinutes:0/);
  assert.match(app,/appendAudit\(tx,'rest_override'/);
  assert.match(rules,/'rest_override'/);
});
