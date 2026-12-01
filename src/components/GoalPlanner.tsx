import {useRef,useState} from 'react';
import type {Goal,GoalPlanInput,GoalProposal,Task} from '../types';
import {useStudy} from '../store';
import {proposeGoal} from '../lib/ai';
import {applyGoalDraft} from '../lib/study';
import {Field,Modal,Options} from './UI';
type DraftTask=GoalProposal['tasks'][number]&{included:boolean;due:string};
export function GoalPlanner({close,ai}:{close:()=>void;ai:boolean}){
 const {state,update}=useStudy();
 const [input,setInput]=useState<GoalPlanInput>({goal:'',level:'',outcome:'',weeklyHours:state.weeklyGoal||3});
 const [proposal,setProposal]=useState<GoalProposal|null>(null),[tasks,setTasks]=useState<DraftTask[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [subject,setSubject]=useState(''),[resource,setResource]=useState(''),[due,setDue]=useState(''),[priority,setPriority]=useState<Goal['priority']>('normal');
 const accepted=useRef(false),alive=useRef(true);
 // Requests can finish after the dialog is closed, but only approval saves data.
 const closeDialog=()=>{alive.current=false;close()};
 const patchTask=(index:number,patch:Partial<DraftTask>)=>setTasks(current=>current.map((task,i)=>i===index?{...task,...patch}:task));
 return <Modal title={proposal?'Review your learning plan':'Turn a goal into next steps'} onClose={closeDialog}>
 {!proposal?<form onSubmit={async e=>{e.preventDefault();setError('');setBusy(true);try{const result=await proposeGoal(input);if(alive.current){setProposal(result);setTasks(result.tasks.map(t=>({...t,included:true,due:''})))}}catch(error){if(alive.current)setError(error instanceof Error?error.message:'Could not generate a plan.')}finally{if(alive.current)setBusy(false)}}}>
 <p className="muted">Tell your study coach where you are starting and what success looks like. You will review every task before saving.</p>
 {!ai&&<div className="notice">Codex is not connected. Install Codex CLI and run <code>codex login</code>, then reload the app to generate a personalized proposal.</div>}
 <fieldset disabled={busy}>
 <Field label="What do you want to learn?"><input name="learningGoal" required maxLength={150} value={input.goal} onChange={e=>setInput({...input,goal:e.target.value})} placeholder="e.g. Become confident with system design"/></Field>
 <Field label="Your current level / experience"><textarea name="currentLevel" required maxLength={1000} value={input.level} onChange={e=>setInput({...input,level:e.target.value})} placeholder="What can you already do? What feels difficult?"/></Field>
 <Field label="What would you like to be able to do?"><textarea name="desiredOutcome" required maxLength={2000} value={input.outcome} onChange={e=>setInput({...input,outcome:e.target.value})} placeholder="e.g. Explain trade-offs and design a small service independently"/></Field>
 <Field label="Available study hours per week"><input name="weeklyHours" type="number" min={0.5} max={60} step={0.5} required value={input.weeklyHours} onChange={e=>setInput({...input,weeklyHours:Number(e.target.value)})}/></Field>
 <div className="actions"><button className="btn" disabled={!ai}>{busy?'Preparing your proposal…':'Generate proposal'}</button></div>
 </fieldset></form>:<form onSubmit={e=>{
  e.preventDefault();if(accepted.current)return;setError('');
  try{
   const goal:Goal={id:crypto.randomUUID(),title:proposal.title,description:`${proposal.description}\n\nStarting point: ${input.level}\nDesired outcome: ${input.outcome}\nWeekly availability: ${input.weeklyHours} hours.`,status:'backlog',priority,due,subject,resource};
   const selected:Task[]=tasks.filter(t=>t.included).map(t=>({id:crypto.randomUUID(),goal:goal.id,title:t.title,description:t.description,status:'backlog',priority,subject,resource:t.resourceId||resource,due:t.due,estimatedMinutes:t.estimatedMinutes}));
   applyGoalDraft(state,goal,selected);
   accepted.current=true;update(current=>applyGoalDraft(current,goal,selected));closeDialog();
  }catch(error){setError(error instanceof Error?error.message:'Could not save this proposal.')}
 }}>
 <div className="notice">Unsaved proposal. Edit the details and select the tasks you want to add. Closing this dialog discards the draft.</div>
 <Field label="Learning goal title"><input name="proposalTitle" required maxLength={150} value={proposal.title} onChange={e=>setProposal({...proposal,title:e.target.value})}/></Field>
 <Field label="Goal description"><textarea name="proposalDescription" required maxLength={2000} value={proposal.description} onChange={e=>setProposal({...proposal,description:e.target.value})}/></Field>
 <div className="form-row"><Field label="Subject"><select value={subject} onChange={e=>setSubject(e.target.value)}><option value="">Unassigned</option><Options items={state.subjects}/></select></Field><Field label="Goal due date (optional)"><input name="goalDue" type="date" value={due} onChange={e=>setDue(e.target.value)}/></Field></div>
 <div className="form-row"><Field label="Priority"><select value={priority} onChange={e=>setPriority(e.target.value as Goal['priority'])}><option>low</option><option>normal</option><option>high</option></select></Field><Field label="Default linked resource"><select value={resource} onChange={e=>setResource(e.target.value)}><option value="">No resource</option><Options items={state.resources}/></select></Field></div>
 <details><summary>Why this order?</summary><p className="muted">{proposal.rationale}</p></details>
 <h3 className="proposal-heading">Suggested tasks · {tasks.filter(t=>t.included).reduce((n,t)=>n+t.estimatedMinutes,0)} estimated minutes</h3>
 {tasks.map((t,index)=><section className="proposal-task" key={index}>
 <label className="task-check"><input type="checkbox" checked={t.included} onChange={e=>patchTask(index,{included:e.target.checked})}/> Include task {index+1}</label>
 <fieldset disabled={!t.included}>
 <Field label={`Task ${index+1} title`}><input required maxLength={150} value={t.title} onChange={e=>patchTask(index,{title:e.target.value})}/></Field>
 <Field label={`Task ${index+1} outcome / practice`}><textarea required maxLength={3000} value={t.description} onChange={e=>patchTask(index,{description:e.target.value})}/></Field>
 <div className="form-row"><Field label={`Task ${index+1} estimated minutes`}><input type="number" min={5} max={480} step={1} required value={t.estimatedMinutes} onChange={e=>patchTask(index,{estimatedMinutes:Number(e.target.value)})}/></Field><Field label={`Task ${index+1} due date (optional)`}><input type="date" value={t.due} onChange={e=>patchTask(index,{due:e.target.value})}/></Field></div>
 <Field label={`Task ${index+1} resource`}><select value={t.resourceId} onChange={e=>patchTask(index,{resourceId:e.target.value})}><option value="">Use goal's default resource</option><Options items={state.resources}/></select></Field>
 </fieldset></section>)}
 {!!proposal.resourceSuggestions.length&&<details><summary>Ideas for additional resources</summary><ul className="muted">{proposal.resourceSuggestions.map((suggestion,i)=><li key={i}>{suggestion}</li>)}</ul><p className="muted">These are search ideas, not verified links or automatically added resources.</p></details>}
 <div className="actions"><button className="btn">Add selected tasks to backlog</button><button className="btn secondary" type="button" onClick={()=>{setProposal(null);setTasks([]);setError('')}}>Revise learning context</button></div>
 </form>}
 {error&&<p className="notice" role="alert">{error}</p>}
 </Modal>;
}
