import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

test('dev watcher ignores Vite temporary files, SQLite writes and frontend changes but reloads backend edits',{
 timeout:15000
},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'e-study-watch-'));
 let child,output='';
 const starts=()=>output.match(/FIXTURE_READY/g)?.length||0;
 async function waitForStarts(count){
  for(let i=0;i<100;i++){if(starts()>=count)return;await delay(50)}
  assert.fail(`Expected ${count} starts. Output: ${output}`);
 }
 try{
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(pkg.scripts.dev,'node scripts/dev.mjs');
  const args=[new URL('../scripts/dev.mjs',import.meta.url).pathname];
  await mkdir(join(directory,'data'));await mkdir(join(directory,'src'));
  for(const name of ['database.mjs','availability.mjs','codex.mjs','planning.mjs','vite.config.mjs'])await writeFile(join(directory,name),'export const value=1;\n');
  await writeFile(join(directory,'.env'),'PORT=3000\n');
  // Mirror Vite's import-then-unlink config behavior without starting an HTTP server.
  await writeFile(join(directory,'server.mjs'),`import './database.mjs';
import './codex.mjs';
import {writeFile,unlink} from 'node:fs/promises';
const temporary=new URL('./generated-config-'+Date.now()+'.mjs',import.meta.url);
await writeFile(temporary,'export default {};');
await import(temporary.href);
await unlink(temporary);
console.log('FIXTURE_READY');
setInterval(()=>{},1000);
`);
  child=spawn(process.execPath,args,{cwd:directory,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',data=>{output+=data});child.stderr.on('data',data=>{output+=data});
  await waitForStarts(1);await delay(1000);assert.equal(starts(),1,output);
  await writeFile(join(directory,'data','e-study.sqlite-wal'),'database write');
  await writeFile(join(directory,'src','App.tsx'),'frontend change');
  await delay(1000);assert.equal(starts(),1,output);
  await writeFile(join(directory,'database.mjs'),'export const value=2;\n');
  await waitForStarts(2);await delay(1000);assert.equal(starts(),2,output);
 }finally{
  if(child&&child.exitCode===null){const stopped=new Promise(resolve=>child.once('close',resolve));child.kill('SIGTERM');await stopped}
  await rm(directory,{recursive:true,force:true});
 }
});
