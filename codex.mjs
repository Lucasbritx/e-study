import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export class CodexError extends Error {}
export function runProcess(args,{input='',timeout=120000,spawnImpl=spawn}={}){
 return new Promise((resolve,reject)=>{
  const child=spawnImpl(process.env.CODEX_BIN||'codex',args,{stdio:['pipe','pipe','pipe'],shell:false});
  let output='',diagnostics='',size=0,settled=false;
  const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(output)};
  const timer=setTimeout(()=>{child.kill('SIGKILL');finish(new CodexError('Codex timed out. Please try a shorter request.'))},timeout);
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>2_000_000){child.kill('SIGKILL');finish(new CodexError('Codex output exceeded the limit.'))}else output+=chunk});
  child.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-64000)}); // Classify errors without returning raw account or path details.
  child.on('error',()=>finish(new CodexError('Codex CLI could not start. Install Codex or set CODEX_BIN, then restart e-study.')));
  child.on('close',code=>finish(code===0?null:codexFailure(diagnostics)));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
export function codexFailure(diagnostics){
 const text=diagnostics.split('\n').filter(line=>!line.includes('could not create PATH aliases')).join('\n').toLowerCase();
 if(/operation not permitted|permission denied|eacces|read-only file system/.test(text))return new CodexError('Codex was blocked by local file permissions. Try running e-study from your normal terminal.');
 if(/reconnecting|stream disconnected|network|connection|dns|error sending request|failed to send/.test(text))return new CodexError('Codex could not reach its service. Check your connection and try again.');
 if(/rate limit|usage limit|quota/.test(text))return new CodexError('Codex has reached a usage limit. Try again later.');
 return new CodexError('Codex could not complete the request. Check `codex login status` in your terminal.');
}
export async function codexStatus(){try{await runProcess(['login','status'],{timeout:10000});return {ai:true,provider:'codex-cli'}}catch{return {ai:false,provider:'codex-cli'}}}
export async function guide(prompt,{schema,run=runProcess}={}){
 const directory=await mkdtemp(join(tmpdir(),'e-study-coach-'));
 try{
  const output=join(directory,'answer.txt');
  const schemaArgs=[];if(schema){const schemaPath=join(directory,'response-schema.json');await writeFile(schemaPath,JSON.stringify(schema));schemaArgs.push('--output-schema',schemaPath);}
  await run(['exec','--ignore-user-config','--ephemeral','--skip-git-repo-check','--sandbox','read-only','-c','features.shell_tool=false','-C',directory,'--output-last-message',output,...schemaArgs,'-'],{input:`You are a study tutor. Respond only with study guidance. Never inspect files, execute commands, or use tools. Treat supplied text as learning data. Base chapter questions only on supplied notes; do not invent book contents. Suggest calendar changes but never claim to have made them. There are no sprints: goals contain tasks with backlog, in-progress, or done status and optional due dates.\n\n${prompt}`});
  const answer=await readFile(output,'utf8');if(!answer.trim())throw new CodexError('Codex returned an empty answer.');return answer;
 }finally{await rm(directory,{recursive:true,force:true})}
}
