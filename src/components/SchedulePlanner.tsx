import {useRef,useState} from 'react';
import type {Availability} from '../types';
import {useStudy} from '../store';
import {ask} from '../lib/ai';
import {approveSchedule,buildSchedule,saveAvailability} from '../lib/schedule';
import type {ProposedSession,ScheduleDraft} from '../lib/schedule';
import {weekDates,dateKey} from '../lib/study';
import {WEEKDAYS} from '../../availability.mjs';
import {Field,Modal} from './UI';
export function SchedulePlanner({offset,close,ai}:{offset:number;close:()=>void;ai:boolean}){
 const {state,update}=useStudy();
 const [availability,setAvailability]=useState<Availability>(()=>structuredClone(state.availability));
 const [hours,setHours]=useState(state.weeklyGoal||5),[draft,setDraft]=useState<ScheduleDraft|null>(null),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [notes,setNotes]=useState(''),[busy,setBusy]=useState(false),version=useRef(0),accepted=useRef(false);
 const dates=weekDates(offset),range=`${dateKey(dates[0])} – ${dateKey(dates[6])}`;
 const invalidate=()=>{version.current++;setNotes('');setSaved(false)};
 const closeDialog=()=>{version.current++;close()};
 const editWindow=(index:number,patch:Partial<Availability['windows'][number]>)=>{invalidate();setAvailability(current=>({...current,windows:current.windows.map((window,i)=>i===index?{...window,...patch}:window)}))};
 const patchRow=(index:number,patch:Partial<ProposedSession>)=>{invalidate();setDraft(current=>current?{...current,sessions:current.sessions.map((row,i)=>i===index?{...row,...patch}:row)}:current)};
 return <Modal title={draft?'Review your proposed schedule':'Make a realistic study week'} onClose={closeDialog}>
 <p className="muted">{range} · Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
 {!draft?<form onSubmit={event=>{event.preventDefault();setError('');try{setDraft(buildSchedule(state,availability,hours,offset));invalidate()}catch(error){setError(error instanceof Error?error.message:'Could not create a schedule.')}}}>
 <p className="muted">Choose when you can study. The preview uses unfinished backlog tasks and missed sessions, including due reviews. Your settings and sessions are saved only when you explicitly choose to save them.</p>
 <div className="form-row"><Field label="Weekly study budget (hours)"><input name="studyHours" type="number" required min={0.5} max={60} step={0.5} value={hours} onChange={e=>{setHours(Number(e.target.value));invalidate()}}/></Field><Field label="Preferred session length (minutes)"><input name="sessionMinutes" type="number" required min={5} max={120} step={5} value={availability.sessionMinutes} onChange={e=>{setAvailability({...availability,sessionMinutes:Number(e.target.value)});invalidate()}}/></Field></div>
 <h3 className="proposal-heading">Available study windows</h3>
 {!availability.windows.length&&<p className="muted">Add at least one window, such as Monday from 18:00 to 19:00.</p>}
 {availability.windows.map((window,index)=><div className="availability-window" key={index}>
 <Field label={`Window ${index+1} day`}><select value={window.weekday} onChange={e=>editWindow(index,{weekday:Number(e.target.value)})}>{WEEKDAYS.map((name,day)=><option value={day} key={day}>{name}</option>)}</select></Field>
 <Field label={`Window ${index+1} start`}><input type="time" value={window.start} required onChange={e=>editWindow(index,{start:e.target.value})}/></Field>
 <Field label={`Window ${index+1} end`}><input type="time" value={window.end} required onChange={e=>editWindow(index,{end:e.target.value})}/></Field>
 <button className="text-btn" type="button" aria-label={`Remove window ${index+1}`} onClick={()=>{invalidate();setAvailability({...availability,windows:availability.windows.filter((_,i)=>i!==index)})}}>Remove</button>
 </div>)}
 <button type="button" className="btn secondary small" onClick={()=>{invalidate();const weekday=WEEKDAYS.findIndex((_,day)=>!availability.windows.some(w=>w.weekday===day));setAvailability({...availability,windows:[...availability.windows,{weekday:weekday<0?0:weekday,start:'18:00',end:'19:00'}]})}}>＋ Add study window</button>
 <div className="actions"><button className="btn">Preview schedule</button><button className="btn secondary" type="button" onClick={()=>{setError('');try{saveAvailability(state,availability,hours);update(current=>saveAvailability(current,availability,hours));setSaved(true)}catch(error){setError(error instanceof Error?error.message:'Could not save availability.')}}}>Save availability only</button></div>
 {saved&&<p className="muted" role="status">Availability updated. No study sessions were added.</p>}
 </form>:<>
 <div className="notice">Unsaved preview. Existing sessions stay in place. Estimates are rounded up to 5-minute blocks; tasks without an estimate use your preferred session length.</div>
 <div className="backlog-summary"><span>Existing: <b>{draft.existingMinutes} min</b></span><span>Selected: <b>{draft.sessions.filter(row=>row.included).reduce((n,row)=>n+row.duration,0)} min</b></span><span>Weekly budget: <b>{hours*60} min</b></span></div>
 {!!draft.warnings.length&&<div className="notice"><b>Before you plan</b><ul>{draft.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul></div>}
 {!!draft.unplanned.length&&<details open><summary>Work that did not fit the original preview</summary><ul className="muted">{draft.unplanned.map((item,i)=><li key={i}><b>{item.title}</b> · {item.minutes} minutes remain. {item.reason}</li>)}</ul></details>}
 <form onSubmit={event=>{event.preventDefault();if(accepted.current)return;setError('');try{approveSchedule(state,draft,availability,hours);accepted.current=true;update(current=>approveSchedule(current,draft,availability,hours));closeDialog()}catch(error){accepted.current=false;setError(error instanceof Error?error.message:'Could not approve the schedule.')}}}>
 {!draft.sessions.length&&<p className="muted">No new sessions fit this week. Add backlog tasks, change your available windows, or view a future week.</p>}
 {draft.sessions.map((row,index)=><section className="proposal-task" key={row.id}>
 <label className="task-check"><input type="checkbox" checked={row.included} onChange={e=>patchRow(index,{included:e.target.checked})}/> Include session {index+1}</label>
 <p className="muted">{row.reason}</p>
 <fieldset disabled={!row.included}>
 <Field label={`Session ${index+1} title`}><input value={row.title} maxLength={150} required onChange={e=>patchRow(index,{title:e.target.value})}/></Field>
 <div className="form-row"><Field label={`Session ${index+1} date`}><input type="date" min={draft.weekStart} max={draft.weekEnd} required value={row.date} onChange={e=>patchRow(index,{date:e.target.value})}/></Field><Field label={`Session ${index+1} time`}><input type="time" value={row.time} required onChange={e=>patchRow(index,{time:e.target.value})}/></Field></div>
 <Field label={`Session ${index+1} duration (minutes)`}><input type="number" min={5} max={availability.sessionMinutes} step={5} required value={row.duration} onChange={e=>patchRow(index,{duration:Number(e.target.value)})}/></Field>
 </fieldset>
 </section>)}
 <p className="muted">Deselected sessions are not added. Times, conflicts, deadlines, remaining effort, and weekly capacity are checked again when you approve.</p>
 <div className="actions"><button className="btn" disabled={!draft.sessions.some(row=>row.included)}>Approve selected sessions</button><button className="btn secondary" type="button" onClick={()=>{invalidate();setDraft(null);setError('')}}>Edit availability</button></div>
 </form>
 <div className="actions"><button className="btn secondary small" disabled={!ai||busy} onClick={async()=>{const requestVersion=version.current;setBusy(true);setError('');try{
 const text=await ask(`Review this proposed study schedule. Explain trade-offs and suggest any changes the learner should consider, particularly overloaded deadlines. Do not claim to edit or save anything. Scheduling is deterministic; this is optional coaching only. Context: ${JSON.stringify({weeklyHours:hours,availability,week:range,sessions:draft.sessions.filter(s=>s.included).slice(0,30).map(({title,date,time,duration,reason})=>({title,date,time,duration,reason})),warnings:draft.warnings.slice(0,20),unplanned:draft.unplanned.slice(0,20)})}`);
 if(requestVersion===version.current)setNotes(text);
 }catch(error){if(requestVersion===version.current)setError(error instanceof Error?error.message:'Could not get coach feedback.')}finally{setBusy(false)}}}>{busy?'Reviewing the draft…':'✧ Ask AI about this schedule'}</button></div>
 {!ai&&<p className="muted">Scheduling works offline. Optional coach feedback is available when Codex is connected.</p>}
 {notes&&<div className="output">{notes}</div>}
 </>}
 {error&&<div className="notice" role="alert">{error}</div>}
 </Modal>;
}
