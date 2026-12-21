import {APP_VERSION} from '../release-notes.js';
const releaseVersion=APP_VERSION.slice(1);
const versionPattern=releaseVersion.replaceAll('.','\\.');
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const rules=read('../firestore.rules'),app=read('../app.js'),notes=read('../release-notes.js');
test('night resume permission route precedes expensive general profile validators',()=>{
  // Follow the active profile rule through its dispatcher to the member branch.
  const profileRules=rules.slice(rules.indexOf('match /profiles/{playerId}'),rules.indexOf('match /sessions/{sid}'));
  assert.match(profileRules,/allow update: if validProfileWrite\(h,playerId\);/);
  const dispatcher=rules.slice(rules.indexOf('function validProfileWrite('),rules.indexOf('function validMemberCycleSession('));
  assert.match(dispatcher,/role in \['parent','kid'\] \? \(/);
  assert.match(dispatcher,/: validMemberProfileWrite\(h,id,role,changed\)\)\)/);
  assert.match(dispatcher,/: validVoiceTimerUpdate\(h,id,changed\)/);
  const memberRules=rules.slice(rules.indexOf('function validMemberProfileWrite('),rules.indexOf('function validProfileWrite('));
  const early=memberRules.indexOf('validKidNightResume(h, playerId)');
  const general=memberRules.indexOf('validKidFavoriteTeamUpdate()');
  assert.match(memberRules,/changed\.hasAny\(\['nightResumeAt','nightResumeWindowEnd'\]\)\s*&& validKidNightResume\(h, playerId\)/);
  assert.ok(early>=0 && general>early);
  assert.match(rules,/prev\.get\('videoStartedAt',null\) == null\s*&& inConfiguredNight\(h,now\)/);
});
test('night resume keeps audit, morning-only and anti-shortening validation',()=>{
  assert.match(app,/appendAudit\(tx,'night_resume'/);
  assert.match(rules,/localMillisOfDay\(now\) >= 18000000/);
  assert.match(rules,/next\.manualRestUntil >= manualExpected - 30000/);
  assert.match(rules,/prev\.get\('nightResumeWindowEnd',0\) != morning/);
});
test('both app entry points are versioned and release notes are updated',()=>{
  for(const path of ['../index.html','../parent.html','../sw.js']){
    assert.match(read(path),new RegExp(String.raw`${versionPattern}`));
  }
  assert.match(notes,new RegExp(String.raw`APP_VERSION = 'v${versionPattern}'`));
});
