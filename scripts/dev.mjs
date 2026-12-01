import {spawn} from 'node:child_process';
import {watchFile,unwatchFile} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const WATCHED_FILES=['server.mjs','database.mjs','availability.mjs','codex.mjs','planning.mjs','vite.config.mjs','.env'];

// Poll only explicit source files. Vite imports and deletes generated config
// modules, so following Node's entire import graph causes a restart loop.
export function startDev({cwd=process.cwd(),interval=500}={}){
 let child=null,exited=Promise.resolve(),closing=false,restarting=false,requested=false,timer;
 const watched=[];
 function launch(){
  if(closing)return;
  child=spawn(process.execPath,['--env-file-if-exists=.env','server.mjs','--dev'],{cwd,stdio:'inherit'});
  exited=new Promise(resolveExit=>{
   child.once('error',error=>{console.error(`Could not start e-study: ${error.message}`);resolveExit()});
   child.once('exit',()=>resolveExit());
  });
 }
 async function stopChild(){
  const current=child;if(!current||current.exitCode!==null||current.signalCode!==null)return;
  const done=exited;
  current.kill('SIGTERM');
  const force=setTimeout(()=>current.kill('SIGKILL'),5000);
  try{await done}finally{clearTimeout(force)}
 }
 async function restart(){
  requested=true;if(restarting||closing)return;
  restarting=true;
  try{while(requested&&!closing){requested=false;console.log('Backend source changed. Restarting e-study…');await stopChild();launch()}}
  finally{restarting=false}
 }
 for(const file of WATCHED_FILES){
  const path=resolve(cwd,file);
  const listener=(current,previous)=>{if(closing||current.mtimeMs===previous.mtimeMs&&current.size===previous.size)return;clearTimeout(timer);timer=setTimeout(()=>void restart(),150)};
  watchFile(path,{interval},listener);watched.push([path,listener]);
 }
 launch();
 return async()=>{closing=true;clearTimeout(timer);for(const [path,listener] of watched)unwatchFile(path,listener);await stopChild()};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const stop=startDev();let stopping=false;
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(stopping)return;stopping=true;void stop().then(()=>process.exit(0))});
}
