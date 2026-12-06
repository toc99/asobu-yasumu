import {execFileSync} from 'node:child_process';
import {mkdirSync, copyFileSync, lstatSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {resolve,join} from 'node:path';

const output=process.argv[2];
if(!output)throw Error('Output directory required');
const dest=resolve(output);
if(existsSync(dest))throw Error('Output must be a new directory');
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0')
  .filter(name=>/^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:js|css|html|webmanifest|png|svg|ico|woff2)$/.test(name));
for(const required of ['index.html','parent.html','family-sso.html','app.js','sw.js','firebase-config.js','manifest.webmanifest','parent.webmanifest']){
  if(!files.includes(required))throw Error('Missing public asset: '+required);
}
for(const path of files){
  if(!lstatSync(path).isFile())throw Error('Non-regular public asset: '+path);
}
const sw=readFileSync('sw.js','utf8');
const list=sw.match(/const FILES=\[([^\]]*)\]/)?.[1];
if(!list)throw Error('Missing Service Worker asset list');
for(const match of list.matchAll(/['"]\.\/([^?'"]*)[^'"]*['"]/g)){
  if(match[1]&&!files.includes(match[1]))throw Error('Missing Service Worker asset: '+match[1]);
}
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid commit');
mkdirSync(dest,{mode:0o755});
for(const path of files)copyFileSync(path,join(dest,path));
writeFileSync(join(dest,'release.json'),JSON.stringify({commit})+'\n');
console.log('Packaged '+files.length+' public assets for '+commit);
