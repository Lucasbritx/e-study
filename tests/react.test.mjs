import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {createSeed} from '../src/lib/seed.ts';
import {STORAGE_KEY,dateKey} from '../src/lib/study.ts';
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost:3000'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','Event','MouseEvent','FormData','localStorage'])globalThis[key]=dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};
dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
let workspace=null,saveError=false,aiConnected=false,planRequests=0,realHandler=null;
const planFixture={title:"Learn caching",description:"Understand caching trade-offs",rationale:"Learn then practice",resourceSuggestions:["Find a cache invalidation primer"],tasks:[{title:"Explain caching",description:"Explain hits and misses",estimatedMinutes:30,resourceId:"r3"},{title:"Practice cache invalidation",description:"Work through an example",estimatedMinutes:45,resourceId:""}]};
globalThis.fetch=async(url,options={})=>{
 if(realHandler)return callRealHandler(realHandler,url,options);
 if(url==='/api/goal-plan'){planRequests++;return {ok:true,json:async()=>({proposal:structuredClone(planFixture)})};}
 if(url!=='/api/study')return {ok:true,json:async()=>({ai:aiConnected})};
 if(options.method==='POST'&&!workspace)workspace={state:JSON.parse(options.body).state,revision:1};
 if(options.method==='PUT'&&saveError)return {ok:false,status:503,json:async()=>({error:'Database unavailable'})};
 if(options.method==='PUT')workspace={state:JSON.parse(options.body).state,revision:workspace.revision+1};
 return {ok:true,json:async()=>({workspace:structuredClone(workspace)})};
};
const {createRoot}=await import('react-dom/client');
const {default:App}=await import('../src/App.tsx');
const {StudyProvider}=await import('../src/store.tsx');
const click=async element=>{assert.ok(element,'Expected an interactive element');await act(async()=>element.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})))};
const button=(text,scope=document)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===text||(b.closest('nav')&&b.textContent.trim().endsWith(text)));
const submit=async form=>{assert.ok(form,'Expected a form');await act(async()=>form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})))};
const input=(name,value)=>{const field=document.querySelector(`[name="${name}"]`);assert.ok(field,`Expected ${name} input`);field.value=value;};
async function mount(seed=createSeed(),{ai=false}={}){workspace=null;saveError=false;aiConnected=ai;planRequests=0;localStorage.clear();localStorage.setItem(STORAGE_KEY,JSON.stringify(seed));const root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(StudyProvider,null,React.createElement(App)))));return root}
async function unmount(root){await act(async()=>root.unmount())}
test('React backlog creates, edits, schedules and deletes nested tasks without losing sessions',async()=>{
 const root=await mount();try{
  await click(button('Study backlog'));await click(button('＋ Add learning goal'));
  input('title','Learn TypeScript');input('description','Write safer applications');input('due','2026-12-01');await submit(document.querySelector('dialog form'));
  assert.match(document.body.textContent,/Learn TypeScript/);
  await click(button('＋ Task'));input('title','Read narrowing chapter');input('due',dateKey(new Date()));await submit(document.querySelector('dialog form'));
  const task=JSON.parse(localStorage.getItem(STORAGE_KEY)).tasks[0];assert.equal(task.title,'Read narrowing chapter');
  const select=document.querySelector('.task-status');await act(async()=>{select.value='progress';select.dispatchEvent(new Event('change',{bubbles:true}))});
  assert.equal(JSON.parse(localStorage.getItem(STORAGE_KEY)).tasks[0].status,'progress');
  await click(button('Schedule'));assert.equal(document.querySelector('[name="title"]').value,'Read narrowing chapter');await submit(document.querySelector('dialog form'));
  let saved=JSON.parse(localStorage.getItem(STORAGE_KEY));assert.equal(saved.sessions.at(-1).task,task.id);assert.equal(saved.tasks[0].status,'progress');
  await click(button('Study calendar'));assert.match(document.body.textContent,/Due: Read narrowing chapter/);
  await click(button('Study backlog'));await click(button('Read narrowing chapter'));await click(button('Delete'));await click(button('Delete permanently'));
  saved=JSON.parse(localStorage.getItem(STORAGE_KEY));assert.equal(saved.tasks.length,0);assert.equal(saved.sessions.at(-1).task,'');assert.equal(saved.sessions.at(-1).title,'Read narrowing chapter');
 }finally{await unmount(root)}
});
test('legacy data survives React migration and all workspace screens render',async()=>{
 const legacy=createSeed();delete legacy.goals;delete legacy.tasks;legacy.resources[0].progress=5;const root=await mount(legacy);try{
  const saved=workspace.state;assert.equal(saved.resources[0].progress,5);assert.deepEqual(saved.goals,[]);assert.ok(localStorage.getItem('e-study-v1-migration-backup'));
  for(const name of ['Study backlog','My subjects','Books & courses','Study calendar','AI study coach','Overview']){await click(button(name));assert.ok(document.querySelector('h1'))}
  await click(button('Complete Type narrowing & inference')||document.querySelector('[aria-label="Complete Type narrowing & inference"]'));
  assert.equal(JSON.parse(localStorage.getItem(STORAGE_KEY)).sessions[0].done,true);
 }finally{await unmount(root)}
});
test('React escapes user titles and preserves malformed stored data',async()=>{
 const seed=createSeed();seed.goals=[{id:'g',title:'<script>alert(1)</script>',description:'',status:'backlog',priority:'normal',due:'',resource:'',subject:''}];let root=await mount(seed);try{await click(button('Study backlog'));assert.match(document.body.textContent,/<script>alert\(1\)<\/script>/);assert.equal(document.querySelectorAll('script').length,0)}finally{await unmount(root)}
 workspace=null;localStorage.setItem(STORAGE_KEY,'{invalid');root=createRoot(document.getElementById('root'));try{await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(StudyProvider,null,React.createElement(App)))));assert.match(document.querySelector('[role="alert"]').textContent,/could not be loaded/);assert.equal(localStorage.getItem(STORAGE_KEY),'{invalid')}finally{await unmount(root)}
});
test('offline reading review saves notes, reflection and follow-up session',async()=>{
 const root=await mount();try{
  await click(button('Books & courses'));await click(button('✧ Chapter review'));
  const notes=document.querySelector('dialog textarea');await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value').set.call(notes,'Type narrowing refines a union after checking a discriminant.');notes.dispatchEvent(new Event('input',{bubbles:true}))});
  await submit(document.querySelector('dialog form'));assert.match(document.body.textContent,/Offline reflection prompts/);
  const answer=[...document.querySelectorAll('dialog textarea')].at(-1);await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value').set.call(answer,'Check the kind property before using a union member.');answer.dispatchEvent(new Event('input',{bubbles:true}))});
  await submit([...document.querySelectorAll('dialog form')].at(-1));
  const saved=JSON.parse(localStorage.getItem(STORAGE_KEY));assert.equal(saved.reviews.length,1);assert.match(saved.reviews[0].answer,/Check the kind/);assert.equal(saved.resources[0].notes.length,1);assert.match(saved.sessions.at(-1).title,/Recall chapter/);assert.equal(saved.sessions.at(-1).duration,15);
 }finally{await unmount(root)}
});
test('failed saves show an error, retain the browser copy, and can retry',async()=>{
 const root=await mount();try{
  saveError=true;await click(document.querySelector('[aria-label="Complete Type narrowing & inference"]'));
  assert.match(document.querySelector('[role="alert"]').textContent,/Database unavailable/);
  assert.equal(JSON.parse(localStorage.getItem(STORAGE_KEY)).sessions[0].done,true);
  assert.equal(workspace.state.sessions[0].done,false);
  saveError=false;await click(button('Retry save'));
  assert.equal(workspace.state.sessions[0].done,true);assert.equal(document.querySelector('[role="alert"]'),null);
 }finally{await unmount(root)}
});

async function setControlled(element,value){assert.ok(element);await act(async()=>{const proto=element.tagName==='TEXTAREA'?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}))})}
test('AI proposal is editable and only selected tasks enter the saved backlog after approval',async()=>{
 const root=await mount(createSeed(),{ai:true});try{
  await click(button('Study backlog'));await click(button('✧ Break down a goal with AI'));
  await setControlled(document.querySelector('[name="learningGoal"]'),'Learn caching');await setControlled(document.querySelector('[name="currentLevel"]'),'Senior frontend developer');await setControlled(document.querySelector('[name="desiredOutcome"]'),'Explain caching trade-offs');
  await submit(document.querySelector('dialog form'));assert.equal(planRequests,1);assert.equal(workspace.state.goals.length,0);assert.match(document.body.textContent,/Unsaved proposal/);
  await setControlled(document.querySelector('[name="proposalTitle"]'),'Practical caching');
  await click(document.querySelectorAll('dialog input[type="checkbox"]')[1]);
  await submit(document.querySelector('dialog form'));assert.equal(workspace.state.goals[0].title,'Practical caching');assert.equal(workspace.state.tasks.length,1);assert.equal(workspace.state.tasks[0].estimatedMinutes,30);assert.equal(workspace.state.tasks[0].resource,'r3');assert.equal(workspace.state.sessions.length,3);
  await click(button('Schedule'));assert.equal(document.querySelector('[name="duration"]').value,'30');
 }finally{await unmount(root)}
});
test('discarding an AI proposal leaves the persisted workspace unchanged',async()=>{
 const root=await mount(createSeed(),{ai:true});try{await click(button('Study backlog'));await click(button('✧ Break down a goal with AI'));await setControlled(document.querySelector('[name="learningGoal"]'),'TypeScript');await setControlled(document.querySelector('[name="currentLevel"]'),'Intermediate');await setControlled(document.querySelector('[name="desiredOutcome"]'),'Build safer APIs');await submit(document.querySelector('dialog form'));await click(document.querySelector('dialog [aria-label="Close dialog"]'));assert.equal(workspace.state.goals.length,0);assert.equal(workspace.state.tasks.length,0)}finally{await unmount(root)}
});

async function callRealHandler(handler,url,options){
 const {Readable}=await import('node:stream');
 return new Promise((resolve,reject)=>{
  const req=Readable.from(options.body?[options.body]:[]);Object.assign(req,{method:options.method||'GET',url,headers:{host:'localhost:3000'}});
  const response={statusCode:200,setHeader(){},writeHead(status){this.statusCode=status},end(body){const data=JSON.parse(body);resolve({ok:this.statusCode<400,status:this.statusCode,json:async()=>data})}};
  handler(req,response).catch(reject);
 });
}
async function waitForUI(check){for(let i=0;i<100;i++){if(check())return;await act(async()=>new Promise(resolve=>setTimeout(resolve,5)))}assert.fail(document.body.textContent)}
test('full React study flow persists through the real study API and a SQLite reopen',async()=>{
 const {openStudyDatabase}=await import('../database.mjs'),{createHandler}=await import('../server.mjs');
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const directory=await mkdtemp(join(tmpdir(),'e-study-flow-')),filename=join(directory,'study.sqlite');let db=openStudyDatabase(filename),root;
 const useDatabase=()=>{realHandler=createHandler({database:db,status:async()=>({ai:false})})};useDatabase();
 try{
  root=await mount();await waitForUI(()=>button('Study backlog'));await click(button('Study backlog'));await click(button('＋ Add learning goal'));input('title','Understand TypeScript');await submit(document.querySelector('dialog form'));
  await click(button('＋ Task'));input('title','Read and recall narrowing');input('resource','r1');await submit(document.querySelector('dialog form'));
  await click(button('Schedule'));await submit(document.querySelector('dialog form'));await click(button('Overview'));await click(document.querySelector('[aria-label="Complete Read and recall narrowing"]'));
  await click(button('Books & courses'));await click(button('✧ Chapter review'));await setControlled(document.querySelector('dialog textarea'),'Narrow unions by checking their discriminant.');await submit(document.querySelector('dialog form'));await setControlled([...document.querySelectorAll('dialog textarea')].at(-1),'Check the kind property to select the correct union member.');await submit([...document.querySelectorAll('dialog form')].at(-1));
  await waitForUI(()=>document.querySelector('.persistence-status')?.textContent==='Saved to SQLite');const before=db.read().state;assert.equal(before.goals.length,1);assert.equal(before.tasks.length,1);assert.ok(before.sessions.find(s=>s.task===before.tasks[0].id).done);assert.equal(before.reviews.length,1);assert.match(before.sessions.at(-1).title,/Recall chapter/);
  await unmount(root);root=null;db.close();db=openStudyDatabase(filename);useDatabase();localStorage.clear();
  root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(StudyProvider,null,React.createElement(App))));await waitForUI(()=>button('Study backlog'));await click(button('Study backlog'));assert.match(document.body.textContent,/Understand TypeScript/);assert.match(document.body.textContent,/Read and recall narrowing/);assert.deepEqual(db.read().state,before);
 }finally{if(root)await unmount(root);realHandler=null;db.close();await rm(directory,{recursive:true,force:true})}
});

const scheduleGoal={id:'schedule-goal',title:'Plan TypeScript practice',description:'Learn through practice',status:'backlog',priority:'normal',due:'',subject:'ts',resource:'r1'};
function schedulingSeed(){const seed=createSeed();seed.sessions=[];seed.goals=[scheduleGoal];seed.tasks=[{...scheduleGoal,id:'schedule-task',goal:scheduleGoal.id,title:'Practice narrowing',estimatedMinutes:60}];seed.weeklyGoal=1;seed.availability={sessionMinutes:30,windows:Array.from({length:7},(_,weekday)=>({weekday,start:'09:00',end:'10:00'}))};return seed}
function labelledField(text){return [...document.querySelectorAll('dialog label.field')].find(label=>label.querySelector('span')?.textContent===text)?.querySelector('input,select,textarea')}
test('calendar preview requires approval, validates edits and replans only remaining backlog work',async()=>{
 const root=await mount(schedulingSeed());try{
  await click(button('Study calendar'));await click(document.querySelector('[aria-label="Next week"]'));await click(button('Plan from backlog'));await submit(document.querySelector('dialog form'));
  assert.match(document.body.textContent,/Unsaved preview/);assert.equal(workspace.state.sessions.length,0);assert.equal(document.querySelectorAll('dialog input[type="checkbox"]').length,2);
  await setControlled(labelledField('Session 1 time'),'08:00');await submit(document.querySelector('dialog form'));assert.match(document.querySelector('dialog [role="alert"]').textContent,/outside/);assert.equal(workspace.state.sessions.length,0);
  await setControlled(labelledField('Session 1 time'),'09:00');await click(document.querySelectorAll('dialog input[type="checkbox"]')[1]);await submit(document.querySelector('dialog form'));
  assert.equal(workspace.state.sessions.length,1);assert.equal(workspace.state.sessions[0].task,'schedule-task');assert.equal(workspace.state.sessions[0].duration,30);
  await click(button('Plan from backlog'));await submit(document.querySelector('dialog form'));assert.equal(document.querySelectorAll('dialog input[type="checkbox"]').length,1);assert.equal(labelledField('Session 1 time').value,'09:30');await submit(document.querySelector('dialog form'));assert.equal(workspace.state.sessions.length,2);
  await click(button('Plan from backlog'));await submit(document.querySelector('dialog form'));assert.equal(document.querySelectorAll('dialog input[type="checkbox"]').length,0);assert.equal(workspace.state.sessions.length,2);
 }finally{await unmount(root)}
});
test('availability can be saved without scheduling and reopening restores its values',async()=>{
 const seed=schedulingSeed();seed.availability={windows:[],sessionMinutes:30};const root=await mount(seed);try{
  await click(button('Study calendar'));await click(button('Plan from backlog'));await click(button('＋ Add study window'));await setControlled(document.querySelector('[name="studyHours"]'),'2');await click(button('Save availability only'));
  assert.equal(workspace.state.weeklyGoal,2);assert.equal(workspace.state.availability.windows.length,1);assert.equal(workspace.state.sessions.length,0);
  await click(document.querySelector('dialog [aria-label="Close dialog"]'));await click(button('Plan from backlog'));assert.equal(document.querySelector('[name="studyHours"]').value,'2');assert.ok(labelledField('Window 1 start'));
 }finally{await unmount(root)}
});
test('discarding a calendar preview does not persist unsaved settings or sessions',async()=>{
 const root=await mount(schedulingSeed());try{
  await click(button('Study calendar'));await click(document.querySelector('[aria-label="Next week"]'));await click(button('Plan from backlog'));await setControlled(document.querySelector('[name="studyHours"]'),'2');await submit(document.querySelector('dialog form'));await click(document.querySelector('dialog [aria-label="Close dialog"]'));
  assert.equal(workspace.state.weeklyGoal,1);assert.equal(workspace.state.sessions.length,0);
 }finally{await unmount(root)}
});
