import test from 'node:test';
import assert from 'node:assert/strict';
import {combinedSelfLimit, plannedSelfLimit, checkSelfLimitChange} from '../self-limit-policy.js';
const M = 60000;
const base = {mode:'tighten-only',playMode:'daily',authenticatedChildId:'older',targetChildId:'older',today:20800,day:20800,active:false,parentMinutes:105,previousMinutes:90,standingMinutes:null,proposedMinutes:60,usedMs:30*M};
const check = patch => checkSelfLimitChange({...base,...patch});
test('parent cap remains authoritative, including zero and missing child plan',()=>{
  assert.equal(combinedSelfLimit(105,90),90);
  assert.equal(combinedSelfLimit(75,90),75);
  assert.equal(combinedSelfLimit(0,90),0);
  assert.equal(combinedSelfLimit(105),105);
  assert.throws(()=>combinedSelfLimit(105,-1));
  assert.throws(()=>combinedSelfLimit(NaN,90));
});
test('standing and date-specific limits use stricter value',()=>{
  assert.equal(plannedSelfLimit(90,60),60);
  assert.equal(plannedSelfLimit(60,90),60);
  assert.equal(plannedSelfLimit(null,90),90);
  assert.equal(plannedSelfLimit(90,null),90);
  assert.equal(plannedSelfLimit(),null);
});
test('tightening only, no cancellation or relaxation; bounded mode can relax within parent cap',()=>{
  assert.equal(check({}),null);
  assert.equal(check({previousMinutes:null}),null);
  assert.equal(check({proposedMinutes:100}),'relax');
  assert.equal(check({mode:'bounded',proposedMinutes:100}),null);
  assert.equal(check({mode:'bounded',proposedMinutes:106}),'parent-cap');
  assert.equal(check({proposedMinutes:null}),'invalid');
  assert.equal(check({proposedMinutes:0}),'invalid');
  assert.equal(check({proposedMinutes:60.5}),'invalid');
  assert.equal(check({standingMinutes:45,previousMinutes:null,proposedMinutes:60}),'relax');
});
test('identity, permission, idle and daily mode are mandatory',()=>{
  assert.equal(check({authenticatedChildId:null}),'identity');
  assert.equal(check({targetChildId:'younger'}),'identity');
  assert.equal(check({authenticatedChildId:'younger',targetChildId:'younger'}),null);
  assert.equal(check({mode:'parent-only'}),'disabled');
  assert.equal(check({mode:'unknown'}),'disabled');
  assert.equal(check({playMode:'cycle'}),'disabled');
  assert.equal(check({active:true}),'active');
  assert.equal(check({active:undefined}),'active');
});
test('today/tomorrow only; usage never resets and cannot be reduced below consumed time',()=>{
  assert.equal(check({proposedMinutes:30}),null);
  assert.equal(check({proposedMinutes:29}),'already-used');
  assert.equal(check({proposedMinutes:30,usedMs:30*M+1}),'already-used');
  assert.equal(check({day:20799}),'day');
  assert.equal(check({day:20802}),'day');
  assert.equal(check({day:20801,usedMs:0,proposedMinutes:15}),null);
  assert.equal(check({day:20801,usedMs:1}),'invalid');
  assert.equal(check({parentMinutes:0}),'parent-cap');
});

test('tighten-only refuses a redundant day plan above an existing standing cap',()=>{
 assert.equal(check({standingMinutes:60,previousMinutes:90,proposedMinutes:70}),'relax');
 assert.equal(check({standingMinutes:60,previousMinutes:90,proposedMinutes:60}),null);
});
