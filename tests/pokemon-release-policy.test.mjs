import {APP_VERSION} from '../release-notes.js';
const releaseVersion=APP_VERSION.slice(1);
const versionPattern=releaseVersion.replaceAll('.','\\.');
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseCountOptions,chooseRandomPokemon} from '../pokemon-release-policy.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('manual release offers only 1–5 and never exceeds ownership',()=>{
 assert.deepEqual(releaseCountOptions(0),[]);
 assert.deepEqual(releaseCountOptions(2),[1,2]);
 assert.deepEqual(releaseCountOptions(5),[1,2,3,4,5]);
 assert.deepEqual(releaseCountOptions(500),[1,2,3,4,5]);
 for(const n of [-1,1.5,NaN,'5'])assert.deepEqual(releaseCountOptions(n),[]);
});
test('draws exactly the requested number of distinct entries without changing input',()=>{
 const pool=Array.from({length:8},(_,i)=>({rewardId:'r'+i,no:i+1}));
 const original=structuredClone(pool);
 for(let n=1;n<=5;n++){
  const result=chooseRandomPokemon(pool,n,()=>0);
  assert.equal(result.length,n);
  assert.equal(new Set(result.map(p=>p.rewardId)).size,n);
  assert.ok(result.every(p=>pool.includes(p)));
 }
 assert.deepEqual(pool,original);
 for(const n of [0,6,1.5,'3',NaN])assert.throws(()=>chooseRandomPokemon(pool,n),RangeError);
 assert.throws(()=>chooseRandomPokemon(pool.slice(0,2),3),RangeError);
});
test('manual selection wired to confirmation and transaction, penalty stays one',()=>{
 const app=read('app.js'),parent=read('parent.html'),sw=read('sw.js');
 assert.match(app,/chooseRandomPokemon\(choices,requestedCount\)/);
 assert.match(app,/chooseRandomPokemon\(choices,1\)\[0\]/);
 assert.match(app,/releaseCountOptions\(choices.length\).includes\(requestedCount\)/);
 assert.match(app,/data-pokemon-release-count/);
 assert.match(app,/count:selected.length/);
 assert.match(parent,/所持ポケモンから1〜5匹/);
 assert.match(sw,new RegExp(String.raw`pokemon-release-policy\.js\?v=${versionPattern}`));
});
