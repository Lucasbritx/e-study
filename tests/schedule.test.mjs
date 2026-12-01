import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeed} from '../src/lib/seed.ts';
import {migrateState} from '../src/lib/study.ts';
import {approveSchedule,buildSchedule,overlap,removeSession,saveAvailability} from '../src/lib/schedule.ts';
import {validateAvailability} from '../availability.mjs';
const now=new Date(2026,11,7,8,0);
const availability={windows:[{weekday:0,start:'09:00',end:'12:00'},{weekday:1,start:'09:00',end:'12:00'}],sessionMinutes:30};
const goal={id:'g',title:'Learn TypeScript',description:'Practice',status:'backlog',priority:'normal',due:'',subject:'ts',resource:'r1'};
const task=(id,extra={})=>({...goal,id,goal:'g',title:id,estimatedMinutes:60,...extra});
const session=(id,extra={})=>({id,title:id,subject:'ts',resource:'r1',date:'2026-12-07',time:'09:00',duration:30,done:false,...extra});
function state(){return {...createSeed(),sessions:[],goals:[goal],tasks:[task('practice')]}}
test('preview is read-only and approval adds split sessions exactly once',()=>{
 const original=state(),before=JSON.stringify(original),draft=buildSchedule(original,availability,2,0,now);
 assert.equal(draft.sessions.length,2);assert.equal(JSON.stringify(original),before);
 const next=approveSchedule(original,draft,availability,2,now);assert.equal(next.sessions.length,2);assert.deepEqual(next.availability,availability);assert.equal(next.weeklyGoal,2);
 assert.throws(()=>approveSchedule(next,draft,availability,2,now),/already/);assert.equal(buildSchedule(next,availability,2,0,now).sessions.length,0);
});
test('effective deadlines precede priority and completed work is excluded',()=>{
 const original=state();original.tasks=[task('no-deadline-high',{priority:'high',estimatedMinutes:30}),task('due-today',{due:'2026-12-07',estimatedMinutes:30}),task('no-deadline-low',{priority:'low',estimatedMinutes:30}),task('done',{status:'done'})];
 assert.deepEqual(buildSchedule(original,availability,2,0,now).sessions.map(s=>s.task),['due-today','no-deadline-high','no-deadline-low']);
 const withGoalDeadline={...original,goals:[{...goal,due:'2026-12-07'}]},tuesdayOnly={...availability,windows:[availability.windows[1]]};
 assert.equal(buildSchedule(withGoalDeadline,tuesdayOnly,2,0,now).sessions.length,0);
 assert.equal(buildSchedule({...original,goals:[{...goal,status:'done'}]},availability,2,0,now).sessions.length,0);
});
test('existing commitments are never moved and proposed sessions avoid partial overlaps',()=>{
 const original=state();original.sessions=[session('existing',{time:'09:15',duration:30})];
 const draft=buildSchedule(original,availability,2,0,now);for(const proposed of draft.sessions)assert.ok(!overlap(proposed,original.sessions[0]));
 assert.equal(draft.sessions[0].duration,15);assert.equal(draft.existingMinutes,30);assert.deepEqual(original.sessions,[session('existing',{time:'09:15',duration:30})]);
});
test('completed and future sessions reduce task effort while missed sessions do not',()=>{
 const original=state();original.tasks=[task('practice',{estimatedMinutes:90})];original.sessions=[session('completed',{task:'practice',date:'2026-12-01',done:true}),session('future',{task:'practice',date:'2026-12-08',time:'11:00'}),session('missed',{task:'practice',date:'2026-12-02'})];
 const draft=buildSchedule(original,availability,2,0,now);assert.equal(draft.sessions.reduce((n,s)=>n+s.duration,0),30);
});
test('existing sessions count against weekly capacity and overloads are reported',()=>{
 const original=state();original.sessions=[session('manual')];const draft=buildSchedule(original,availability,1,0,now);
 assert.equal(draft.existingMinutes,30);assert.equal(draft.sessions.reduce((n,s)=>n+s.duration,0),30);assert.equal(draft.unplanned[0].minutes,30);
 assert.equal(buildSchedule(original,availability,0.5,0,now).sessions.length,0);
 assert.match(buildSchedule({...original,sessions:[session('manual',{duration:60})]},availability,0.5,0,now).warnings.join(' '),/exceed/);
});
test('deadlines limit scheduling and overdue work is explicitly marked',()=>{
 const original=state();original.tasks=[task('deadline',{due:'2026-12-07',estimatedMinutes:120})];
 const short={windows:[{weekday:0,start:'09:00',end:'09:30'},{weekday:1,start:'09:00',end:'12:00'}],sessionMinutes:30};
 const draft=buildSchedule(original,short,5,0,now);assert.equal(draft.sessions.length,1);assert.equal(draft.unplanned[0].minutes,90);assert.match(draft.unplanned[0].reason,/deadline/);
 original.tasks[0].due='2026-12-01';assert.match(buildSchedule(original,availability,2,0,now).warnings.join(' '),/overdue/);
});
test('missed reading reviews come first and recovery coverage prevents duplicate scheduling',()=>{
 const original=state();original.reviews=[{id:'r',resource:'r1',chapter:1,questions:'Q',answer:'A',confidence:'good',date:'2026-12-01'}];original.sessions=[session('review',{date:'2026-12-03',duration:15,reviewId:'r'})];
 const draft=buildSchedule(original,availability,2,0,now);assert.equal(draft.sessions[0].sourceSession,'review');assert.equal(draft.sessions[0].reviewId,'r');
 const next=approveSchedule(original,draft,availability,2,now);assert.ok(next.sessions.some(s=>s.id==='review'));assert.equal(buildSchedule(next,availability,2,0,now).sessions.length,0);
 const later=buildSchedule({...next,tasks:[]},availability,2,1,new Date(2026,11,14,8));assert.equal(later.sessions.filter(s=>s.sourceSession==='review').reduce((n,s)=>n+s.duration,0),15);
});
test('approval revalidates edited windows, collisions, capacity and stale work',()=>{
 const original=state(),draft=buildSchedule(original,availability,2,0,now),changed=patch=>({...draft,sessions:draft.sessions.map((s,i)=>i===0?{...s,...patch}:s)});
 assert.throws(()=>approveSchedule(original,changed({time:'08:00'}),availability,2,now),/outside/);
 assert.throws(()=>approveSchedule(original,changed({date:'2026-12-20'}),availability,2,now),/displayed week/);
 assert.throws(()=>approveSchedule(original,changed({duration:45}),availability,2,now),/durations/);
 assert.throws(()=>approveSchedule(original,{...draft,sessions:draft.sessions.map(s=>({...s,time:'09:00'}))},availability,2,now),/overlaps/);
 assert.throws(()=>approveSchedule(original,draft,availability,0.5,now),/budget/);
 assert.throws(()=>approveSchedule({...original,tasks:[]},draft,availability,2,now),/changed/);
 assert.throws(()=>approveSchedule(original,draft,availability,2,new Date(2026,11,7,10)),/past/);
});
test('deselected rows stay unsaved and deleting a recovery source preserves child sessions',()=>{
 const original=state(),draft=buildSchedule(original,availability,2,0,now);draft.sessions[1].included=false;
 assert.equal(approveSchedule(original,draft,availability,2,now).sessions.length,1);
 const next=removeSession({...original,sessions:[session('source'),session('child',{sourceSession:'source'})]},'source');assert.equal(next.sessions.length,1);assert.equal(next.sessions[0].sourceSession,undefined);
});
test('invalid availability is rejected and legacy records receive empty availability',()=>{
 assert.throws(()=>validateAvailability({...availability,windows:[availability.windows[0],availability.windows[0]]}),/overlap/);
 assert.throws(()=>validateAvailability({...availability,sessionMinutes:3}),/Session length/);
 assert.throws(()=>saveAvailability(state(),{windows:[],sessionMinutes:30},3),/at least one/);
 const legacy=state();delete legacy.availability;assert.deepEqual(migrateState(legacy).availability,{windows:[],sessionMinutes:30});
});
test('late existing task sessions and existing calendar conflicts are warned about',()=>{
 const original=state();original.tasks[0].due='2026-12-07';original.sessions=[session('late',{task:'practice',date:'2026-12-08'}),session('overlap',{date:'2026-12-08',time:'09:15'})];
 const draft=buildSchedule(original,availability,3,0,now);assert.match(draft.warnings.join(' '),/after its deadline/);assert.match(draft.warnings.join(' '),/overlap/);
});

test('weekly capacity counts only the portion of overnight sessions inside that week',()=>{
 const original=state();original.sessions=[session('overnight',{date:'2026-12-06',time:'23:30',duration:60,done:true})];
 const draft=buildSchedule(original,availability,1,0,now);assert.equal(draft.existingMinutes,30);assert.equal(draft.sessions.reduce((n,s)=>n+s.duration,0),30);
});
