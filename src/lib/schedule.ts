import type {Availability,Session,StudyState} from '../types';
import {dateKey,weekDates} from './study';
import {validateAvailability} from '../../availability.mjs';
const MINUTE=60000;
export interface ProposedSession extends Session {reason:string;included:boolean}
export interface ScheduleDraft {weekStart:string;weekEnd:string;sessions:ProposedSession[];warnings:string[];unplanned:{title:string;minutes:number;reason:string}[];existingMinutes:number;availableMinutes:number}
interface Work {key:string;title:string;task?:string;sourceSession?:string;reviewId?:string;resource:string;subject:string;remaining:number;due:string;priority:number;inProgress:boolean;reason:string}
export const sessionStart=(session:Pick<Session,'date'|'time'>)=>new Date(`${session.date}T${session.time}:00`).getTime();
export const sessionEnd=(session:Pick<Session,'date'|'time'|'duration'>)=>sessionStart(session)+session.duration*MINUTE;
export const overlap=(a:Pick<Session,'date'|'time'|'duration'>,b:Pick<Session,'date'|'time'|'duration'>)=>sessionStart(a)<sessionEnd(b)&&sessionEnd(a)>sessionStart(b);
const roundedWork=(minutes:number)=>Math.max(0,Math.ceil(minutes/5)*5);
const active=(session:Session,now:Date)=>session.done||sessionEnd(session)>now.getTime();
export function effectiveSessions(state:StudyState,now=new Date()):Session[]{
 return state.sessions.filter(session=>!state.sessions.some(child=>child.sourceSession===session.id&&active(child,now)));
}
export function weekCommittedMinutes(state:StudyState,offset:number,now=new Date()):number {
 const days=weekDates(offset,now),start=new Date(dateKey(days[0])+'T00:00:00').getTime(),endDay=new Date(days[6]);endDay.setDate(endDay.getDate()+1);
 const end=new Date(dateKey(endDay)+'T00:00:00').getTime();
 return effectiveSessions(state,now).filter(s=>active(s,now)).reduce((n,s)=>n+Math.max(0,Math.min(sessionEnd(s),end)-Math.max(sessionStart(s),start))/MINUTE,0);
}
function taskWork(state:StudyState,now:Date,defaultMinutes:number):Work[]{
 const committed=effectiveSessions(state,now).filter(s=>active(s,now));
 return state.tasks.flatMap(task=>{
  const goal=state.goals.find(g=>g.id===task.goal);if(task.status==='done'||!goal||goal.status==='done')return [];
  const booked=committed.filter(s=>s.task===task.id).reduce((n,s)=>n+s.duration,0);
  const remaining=roundedWork((task.estimatedMinutes||defaultMinutes)-booked);if(!remaining)return [];
  const due=[task.due,goal.due].filter(Boolean).sort()[0]||'';
  return [{key:`task:${task.id}`,title:task.title,task:task.id,resource:task.resource||goal.resource,subject:task.subject||goal.subject,remaining,due,priority:task.priority==='high'?0:task.priority==='low'?2:1,inProgress:task.status==='progress',reason:[due?`Due ${due}`:'No deadline',`${task.priority} priority`,task.status==='progress'?'Already in progress':'Backlog',task.estimatedMinutes?'Remaining estimated effort':'Uses your default session length'].join(' · ')}];
 });
}
function workQueue(state:StudyState,now:Date,defaultMinutes:number):Work[]{
 const recovered=state.sessions.filter(s=>!s.task&&!s.sourceSession&&!s.done&&sessionEnd(s)<=now.getTime()).flatMap(source=>{
  const coverage=state.sessions.filter(s=>s.sourceSession===source.id&&active(s,now)).reduce((n,s)=>n+s.duration,0);
  const remaining=roundedWork(source.duration-coverage);if(!remaining)return [];
  return [{key:`missed:${source.id}`,title:source.title,sourceSession:source.id,reviewId:source.reviewId,resource:source.resource,subject:source.subject,remaining,due:source.date,priority:source.reviewId?-2:-1,inProgress:false,reason:`${source.reviewId?'Due reading review':'Missed study session'} from ${source.date} · Original kept in history`}];
 });
 return [...recovered,...taskWork(state,now,defaultMinutes)].sort((a,b)=>{
  // Recover due reviews first, then earlier deadlines, priority, and work already started.
  if(a.priority<0||b.priority<0)return a.priority-b.priority||a.due.localeCompare(b.due)||a.key.localeCompare(b.key);
  return (a.due||'9999').localeCompare(b.due||'9999')||a.priority-b.priority||Number(b.inProgress)-Number(a.inProgress)||a.key.localeCompare(b.key);
 });
}
function validateSettings(availability:Availability,weeklyHours:number){
 const result=validateAvailability(availability);
 if(!result.windows.length)throw Error('Choose at least one available study window.');
 if(!Number.isFinite(weeklyHours)||weeklyHours<0.5||weeklyHours>60||!Number.isInteger(weeklyHours*60))throw Error('Choose a weekly budget between 0.5 and 60 hours.');
 return result;
}
function timeLabel(timestamp:number){const date=new Date(timestamp);return `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`}
function windowBounds(date:string,availability:Availability){
 const weekday=(new Date(`${date}T12:00:00`).getDay()+6)%7;
 return availability.windows.filter(w=>w.weekday===weekday).map(w=>({start:new Date(`${date}T${w.start}:00`).getTime(),end:new Date(`${date}T${w.end}:00`).getTime()}));
}
export function buildSchedule(state:StudyState,availability:Availability,weeklyHours:number,offset=0,now=new Date()):ScheduleDraft {
 const settings=validateSettings(availability,weeklyHours),days=weekDates(offset,now),dates=days.map(dateKey),today=dateKey(now);
 const existing=effectiveSessions(state,now),reserved=[...existing],warnings:string[]=[];
 const existingMinutes=weekCommittedMinutes(state,offset,now);let budget=Math.max(0,Math.floor((weeklyHours*60-existingMinutes)/5)*5);
 if(existingMinutes>weeklyHours*60)warnings.push(`Existing sessions exceed this week's budget by ${existingMinutes-weeklyHours*60} minutes. They will not be moved.`);
 const weekExisting=existing.filter(s=>dates.includes(s.date));
 for(let i=0;i<weekExisting.length;i++)for(let j=i+1;j<weekExisting.length;j++)if(overlap(weekExisting[i],weekExisting[j]))warnings.push(`Existing sessions overlap: ${weekExisting[i].title} / ${weekExisting[j].title} on ${weekExisting[i].date}.`);
 for(const task of state.tasks){
  const goal=state.goals.find(g=>g.id===task.goal);if(task.status==='done'||goal?.status==='done')continue;
  const due=[task.due,goal?.due].filter((value):value is string=>!!value).sort()[0];
  if(due&&existing.some(s=>s.task===task.id&&!s.done&&s.date>due))warnings.push(task.title+' already has a session after its deadline ('+due+'). Existing sessions will not be moved.');
 }
 const work=workQueue(state,now,settings.sessionMinutes),sessions:ProposedSession[]=[];
 for(const job of work)if(job.due&&job.due<today)warnings.push(`${job.title} is overdue (${job.due}). The proposal uses the next available slot.`);
 let availableMinutes=0;
 for(const date of dates)for(const window of windowBounds(date,settings)){
  let cursor=Math.max(window.start,Math.ceil(now.getTime()/MINUTE)*MINUTE);
  if(cursor>=window.end)continue;
  while(cursor+5*MINUTE<=window.end){
   const occupying=reserved.filter(s=>sessionEnd(s)>cursor&&sessionStart(s)<window.end).sort((a,b)=>sessionStart(a)-sessionStart(b));
   const blocking=occupying.find(s=>sessionStart(s)<=cursor);
   if(blocking){cursor=sessionEnd(blocking);continue;}
   const freeEnd=Math.min(window.end,occupying[0]?sessionStart(occupying[0]):window.end);
   const freeMinutes=Math.floor((freeEnd-cursor)/MINUTE/5)*5;
   if(freeMinutes<5){cursor=freeEnd;continue;}
   availableMinutes+=freeMinutes;
   const eligible=work.find(job=>job.remaining>0&&(!job.due||job.due<today||date<=job.due));
   if(!eligible||budget<5){cursor=freeEnd;continue;}
   const duration=Math.min(settings.sessionMinutes,eligible.remaining,freeMinutes,budget);
   const time=timeLabel(cursor);
   const proposed:ProposedSession={id:crypto.randomUUID(),title:eligible.title,date,time,duration,done:false,task:eligible.task||'',resource:eligible.resource,subject:eligible.subject,...(eligible.sourceSession?{sourceSession:eligible.sourceSession}:{}),...(eligible.reviewId?{reviewId:eligible.reviewId}:{}),included:true,reason:eligible.reason};
   // Ambiguous local times during a clock change cannot be represented twice in the calendar.
   if(sessionStart(proposed)!==cursor){cursor+=5*MINUTE;continue;}
   sessions.push(proposed);reserved.push(proposed);eligible.remaining-=duration;budget-=duration;cursor+=duration*MINUTE;
   // The remaining gap will be counted on the next iteration.
   availableMinutes-=Math.max(0,freeMinutes-duration);
  }
 }
 const unplanned=work.filter(job=>job.remaining>0).map(job=>({title:job.title,minutes:job.remaining,reason:job.due&&job.due>=today?'Not enough free time before the deadline in this week.':'Not enough free time within the weekly budget.'}));
 if(!work.length)warnings.push('There is no unscheduled backlog work or missed review to plan. Existing future sessions already cover estimated work.');
 return {weekStart:dates[0],weekEnd:dates[6],sessions,warnings:[...new Set(warnings)],unplanned,existingMinutes,availableMinutes};
}
export function approveSchedule(state:StudyState,draft:ScheduleDraft,availability:Availability,weeklyHours:number,now=new Date()):StudyState {
 const settings=validateSettings(availability,weeklyHours),selected=draft.sessions.filter(s=>s.included);
 if(!selected.length)throw Error('Select at least one proposed session.');
 const jobs=new Map(workQueue(state,now,settings.sessionMinutes).map(job=>[job.key,job]));
 const ids=new Set(state.sessions.map(s=>s.id)),reserved=effectiveSessions(state,now),added:Session[]=[];
 const weekOffset=Math.round((new Date(`${draft.weekStart}T12:00:00`).getTime()-weekDates(0,now)[0].getTime())/(7*86400000));
 let budget=weeklyHours*60-weekCommittedMinutes(state,weekOffset,now);
 for(const row of selected){
  if(ids.has(row.id))throw Error('This schedule has already been added. Generate a fresh proposal.');
  ids.add(row.id);
  const job=jobs.get(row.sourceSession?`missed:${row.sourceSession}`:`task:${row.task}`);
  if(!job)throw Error('A selected task or missed session has changed. Generate a fresh proposal.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||dateKey(new Date(`${row.date}T12:00:00`))!==row.date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time))throw Error('Choose a valid session date and time.');
  if(!row.title.trim()||!Number.isInteger(row.duration)||row.duration<5||row.duration>settings.sessionMinutes||row.duration%5)throw Error('Session durations must fit your chosen length, in steps of 5 minutes.');
  if(row.date<draft.weekStart||row.date>draft.weekEnd)throw Error('Keep proposed sessions within the displayed week.');
  if(sessionStart(row)<now.getTime())throw Error('A proposed session is now in the past. Edit its time or generate a fresh proposal.');
  if(!windowBounds(row.date,settings).some(w=>sessionStart(row)>=w.start&&sessionEnd(row)<=w.end))throw Error('A session falls outside your available study windows.');
  if(reserved.concat(added).some(s=>overlap(row,s)))throw Error('A proposed session overlaps an existing or selected session. Edit its time.');
  if(job.due&&job.due>=dateKey(now)&&row.date>job.due)throw Error('A proposed session falls after its task or goal deadline.');
  if(row.duration>job.remaining)throw Error('This task already has enough scheduled time. Generate a fresh proposal.');
  if(row.duration>budget)throw Error('The selected sessions exceed your weekly study budget.');
  job.remaining-=row.duration;budget-=row.duration;
  added.push({id:row.id,title:row.title.trim(),date:row.date,time:row.time,duration:row.duration,done:false,task:job.task||'',resource:job.resource,subject:job.subject,...(job.sourceSession?{sourceSession:job.sourceSession}:{}),...(job.reviewId?{reviewId:job.reviewId}:{})});
 }
 return {...state,availability:settings,weeklyGoal:weeklyHours,sessions:[...state.sessions,...added]};
}

export function saveAvailability(state:StudyState,availability:Availability,weeklyHours:number):StudyState {
 return {...state,availability:validateSettings(availability,weeklyHours),weeklyGoal:weeklyHours};
}
export function removeSession(state:StudyState,id:string):StudyState {
 return {...state,sessions:state.sessions.filter(s=>s.id!==id).map(s=>{
  if(s.sourceSession!==id)return s;
  const {sourceSession,...rest}=s;return rest;
 })};
}
