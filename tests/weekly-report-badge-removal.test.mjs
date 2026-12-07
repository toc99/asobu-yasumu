import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('weekly badges removed from calculation, rendering and CSS; report metrics and activity rewards remain',()=>{
 const app=read('app.js'),css=read('style.css');
 const report=app.slice(app.indexOf('function reportStats('),app.indexOf('// v3.5: iPad'));
 assert.ok(report.includes('function renderReport()'));
 assert.doesNotMatch(report,/今週のバッジ|selfEnded|stats\.badges|report-badges|badge-item|おしまい上手|やすむ名人/);
 assert.doesNotMatch(css,/\.report-badges|\.badge-item/);
 for(const word of ['7日間の合計','1日平均','前週比','日別の合計利用時間','記録上の休憩間隔'])assert.ok(report.includes(word),word);
 assert.match(app,/activity-complete-badge/);
 assert.match(app,/function rewardActionFor\(/);
 assert.match(app,/function claimEligibility\(/);
});
