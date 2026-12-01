import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {runProcess} from '../codex.mjs';
function fakeProcess(callback){return (bin,args,options)=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};queueMicrotask(()=>callback(child,{bin,args,options}));return child}}
test('CLI inputs go to stdin with no shell interpolation',async()=>{const payload='$(touch unexpected); `echo unsafe`';let seen='';const output=await runProcess(['exec','-'],{input:payload,spawnImpl:fakeProcess((child,{options,args})=>{assert.equal(options.shell,false);assert.deepEqual(args,['exec','-']);seen=child.stdin.read().toString();child.stdout.write('Tutor response');child.emit('close',0)})});assert.equal(seen,payload);assert.equal(output,'Tutor response')});
test('CLI exit failures hide raw diagnostics',async()=>{await assert.rejects(runProcess([],{spawnImpl:fakeProcess(child=>{child.stderr.write('private-account-details');child.emit('close',1)})}),error=>!error.message.includes('private-account-details')&&error.message.includes('login status'))});
test('missing executable returns actionable failure',async()=>{await assert.rejects(runProcess([],{spawnImpl:fakeProcess(child=>child.emit('error',Error('ENOENT')))}),/Install Codex/)});

test('structured CLI output uses a schema, read-only workspace and removes temporary files',async()=>{
 const {guide}=await import('../codex.mjs');const {readFile,writeFile,access}=await import('node:fs/promises');let directory;
 const schema={type:'object',properties:{title:{type:'string'}},required:['title']};
 const result=await guide('Plan a learning goal',{schema,run:async(args,options)=>{
  directory=args[args.indexOf('-C')+1];const schemaFile=args[args.indexOf('--output-schema')+1];assert.deepEqual(JSON.parse(await readFile(schemaFile,'utf8')),schema);
  assert.equal(args[args.indexOf('--sandbox')+1],'read-only');assert.ok(args.includes('--ignore-user-config'));assert.match(options.input,/Plan a learning goal/);
  await writeFile(args[args.indexOf('--output-last-message')+1],JSON.stringify({title:'Goal'}));
 }});
 assert.equal(JSON.parse(result).title,'Goal');await assert.rejects(access(directory));
});
