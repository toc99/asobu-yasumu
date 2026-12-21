import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyScheduledLimit,dailyExtraMinutes,dailyPlayEffectiveLimit,dailyPlayOperationalLimit,dailyRewardDayRecord,dailyTomorrowPreview,videoDayIndex} from '../video-cycle-policy.js';
import {makeCalendar,extensionRequestFor} from '../daily-quota-store.js';
const M=60000, at=d=>Date.parse(d+'T12:00:00+09:00'),day=d=>videoDayIndex(at(d)),p={playMode:'daily',dailyLimitMinutes:60,dailyPenaltyEnabled:true,dailyRewardFromDay:day('2026-12-01')};
test('calendar freezes today, honors weekdays, Japanese substitutes, vacation and dated exceptions',()=>{
 const date=day('2026-12-21'),c=makeCalendar(p,date,{enabled:true,weekday:70,saturday:100,holiday:120,vacationFrom:day('2026-12-28'),vacationTo:day('2027-01-03'),vacationMinutes:90,dates:{[day('2027-01-01')]:180}});
 const q={...p,dailyCalendar:c};
 for(const [d,n] of [['2026-12-21',60],['2026-12-22',70],['2026-12-26',100],['2026-12-27',120],['2026-12-28',90],['2027-01-01',180],['2027-03-22',120]])assert.equal(dailyScheduledLimit(q,day(d)),n,d);
 assert.equal(makeCalendar(q,date,{...c,weekday:40}).priorMinutes,60);
 assert.throws(()=>makeCalendar(p,date,{...c,dates:{[date]:100}}));
});
test('extensions add to reward cap, preserve prior penalty and autonomous limit, expire at midnight',()=>{
 const d=day('2026-12-21'),now=at('2026-12-21'),q={...p,dailyRewardCursor:d,dailyRewardHistory:{[d-1]:{nextPenaltyMinutes:20}},dailyExtra:{day:d,minutes:30},dailyPlayUsage:{day:d,usedMs:70*M},dailyVideoUsage:{day:d,usedMs:20*M}};
 assert.equal(dailyPlayEffectiveLimit(q,now),70);assert.equal(dailyExtraMinutes(q,d+1),0);assert.equal(dailyPlayOperationalLimit({...q,selfLimitSchedule:{fromDay:d,minutes:45}},now),45);
 const r=dailyRewardDayRecord(q,d);assert.equal(r.limitMinutes,70);assert.equal(r.eligible,true);assert.equal(r.nextPenaltyMinutes,0);
 assert.equal(extensionRequestFor({dailyExtensionRequest:{day:d,status:'pending'}},d+1),null);
});
test('weekday overrun projects the full deduction against a greater weekend limit',()=>{
 const d=day('2026-12-25'),now=at('2026-12-25'),q={...p,dailyRewardCursor:d,dailyCalendar:{...makeCalendar(p,d-1,{enabled:true,weekday:60,saturday:180,holiday:120}),fromDay:d},dailyPlayUsage:{day:d,usedMs:160*M}};
 assert.equal(dailyRewardDayRecord(q,d).nextPenaltyMinutes,100);assert.equal(dailyTomorrowPreview(q,now).minutes,80);
});
