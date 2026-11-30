import {test} from 'node:test';import assert from 'node:assert/strict';import {trustedOrigin,requestFromHash,matchesMessage} from '../family-sso-flow.js';
test('SSO origin and state are strict and cross-window messages scoped',()=>{
 const origin='https://home.example.ts.net',nonce='a'.repeat(64),source={};
 for(const v of ['http://home.example.ts.net','https://evil.test','https://home.example.ts.net/','https://home.example.ts.net:123','https://home.example.ts.net.evil.test','https://user@home.example.ts.net'])assert.equal(trustedOrigin(v),null);
 const q=requestFromHash('#'+new URLSearchParams({fos:nonce,origin,mode:'login'}));assert.deepEqual(q,{nonce,origin,mode:'login'});
 const e={source,origin,data:{type:'fos-token',nonce}};assert.equal(matchesMessage(e,source,q,'fos-token'),true);assert.equal(matchesMessage({...e,source:{}},source,q,'fos-token'),false);assert.equal(matchesMessage({...e,origin:'https://evil.test'},source,q,'fos-token'),false);assert.equal(matchesMessage({...e,data:{type:'fos-token',nonce:'b'.repeat(64)}},source,q,'fos-token'),false);
 assert.equal(requestFromHash('#'+new URLSearchParams({fos:nonce,origin,mode:'other'})),null);
});
