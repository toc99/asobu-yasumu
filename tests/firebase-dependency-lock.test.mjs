import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Firebase SDK shares a single app component registry',()=>{
  const {packages}=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
  const path='node_modules/@firebase/app';
  assert.deepEqual(Object.keys(packages).filter(key=>/(^|\\/)node_modules\\/@firebase\\/app$/.test(key)),[path]);
  assert.equal(packages[path].version,packages['node_modules/firebase'].dependencies['@firebase/app']);
  assert.equal(packages[path].version,packages['node_modules/@firebase/app-compat'].dependencies['@firebase/app']);
});
