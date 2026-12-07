import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('app.js'),css=read('style.css');
const MIN=60000;
const at=(d,h=0,m=0)=>new Date(2026,11,d,h,m).getTime();
const dayStart=t=>{const d=new Date(t);d.setHours(0,0,0,0);return +d;};
const addDays=(t,n)=>{const d=new Date(t);d.setDate(d.getDate()+n);return +d;};
const overlap=(s,e,a,b)=>Math.max(0,Math.min(e,b)-Math.max(s,a));
const segment=(childId,start,end,duration,activityType)=>({childId,start,end,duration,activityType});
function setup(sessions=[],profiles={},ordered=['older','younger']){
 const root={innerHTML:''};
 const code=[app.slice(app.indexOf('function activeSessionOverlap('),app.indexOf('async function togglePlayPause(')),app.slice(app.indexOf('function reportDateLabel('),app.indexOf('function renderReport(')),app.slice(app.indexOf('function weekData('),app.indexOf('function renderParentTodayUsage(')),app.slice(app.indexOf('function renderWeek('),app.indexOf('function daySessions('))].join('\n');
 return new Function('model','dayStart','addDays','overlap','displayIds','gameDuration','videoStartedMillis','videoElapsed','renderParentTodayUsage','$','MIN','safe','brief','themeFor','playerLabel','Date',code+'\nreturn {weekData,reportDateLabel,renderWeek,root:$(\'week-chart\')};')(
 {sessions,profiles:{older:{gender:'female'},younger:{gender:'male'},...profiles}},dayStart,addDays,overlap,()=>ordered,
 (p,n)=>n-p.activeStart-(p.pause||0),p=>p?.videoStart||0,(p,n)=>n-p.videoStart-(p.pause||0),()=>{},()=>root,MIN,
 s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),n=>Math.floor(n/MIN)+'分',p=>p.gender==='female'?'sis':'bro',id=>id,class extends Date{static now(){return at(7,12);}});
}
test('game, video, legacy game, zero-use and sibling totals use one common day and scale',()=>{
 const {weekData}=setup([segment('older',at(7,8),at(7,9),40*MIN),segment('older',at(7,10),at(7,10,30),20*MIN,'video'),segment('younger',at(7,8),at(7,9),60*MIN,'game'),segment('younger',at(6,8),at(6,8,30),30*MIN,'video')]);
 const {days,ordered,totals}=weekData(at(7,12));
 assert.equal(days.length,7);assert.deepEqual(ordered,['older','younger']);
 assert.deepEqual(totals[6],[{game:40*MIN,video:20*MIN,total:60*MIN},{game:60*MIN,video:0,total:60*MIN}]);
 assert.deepEqual(totals[5],[{game:0,video:0,total:0},{game:0,video:30*MIN,total:30*MIN}]);
 assert.equal(totals[6].reduce((n,v)=>n+v.total,0),120*MIN);
 assert.deepEqual(totals[0],[{game:0,video:0,total:0},{game:0,video:0,total:0}]);
});
test('ongoing paused activity and midnight history preserve the existing prorated totals',()=>{
 const {weekData}=setup([segment('older',at(6,23,30),at(7,0,30),40*MIN,'video')],{older:{gender:'female',activeStart:at(7,11),pause:20*MIN},younger:{gender:'male',videoStart:at(7,11,30),pause:10*MIN}});
 const {totals}=weekData(at(7,12));
 assert.deepEqual(totals[5][0],{game:0,video:20*MIN,total:20*MIN});
 assert.deepEqual(totals[6][0],{game:40*MIN,video:20*MIN,total:60*MIN});
 assert.deepEqual(totals[6][1],{game:0,video:20*MIN,total:20*MIN});
});
test('weekday labels and rendering include individual totals and game/video breakdown but not a combined total',()=>{
 const h=setup([segment('older',at(7,8),at(7,9),60*MIN,'game'),segment('older',at(7,10),at(7,10,30),30*MIN,'video')]);
 assert.equal(h.reportDateLabel(at(7)),'12/7(月)');
 assert.equal(h.reportDateLabel(new Date(2026,10,30).getTime()),'11/30(月)');
 assert.equal(h.reportDateLabel(at(1)),'12/1(火)');
 h.renderWeek();
 assert.match(h.root.innerHTML,/week-segment game/);
 assert.match(h.root.innerHTML,/week-segment video/);
 assert.match(h.root.innerHTML,/ゲーム 60分 ／ 動画 30分/);
 assert.match(h.root.innerHTML,/olderの合計 90分/);
 assert.doesNotMatch(h.root.innerHTML,/2人合計|class="week-total"/);
 assert.doesNotMatch(css,/\.week-total\b/);
 assert.match(css,/\.week-row\{grid-template-columns:80px minmax\(0,1fr\);gap:10px/);
 assert.equal((h.root.innerHTML.match(/class="track week-stacked/g)||[]).length,14);
 assert.match(app,/reportDateLabel\(stats\.days\[i\]\)/);
 assert.doesNotMatch(read('parent.html'),/週間レポートと達成バッジ/);
 assert.match(css,/\.week-stacked\{display:flex/);
 assert.match(css,/\.week-bars\{grid-column:1\/-1;grid-row:2\}/);
});
