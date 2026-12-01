export const WEEKDAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const defaultAvailability=()=>({windows:[],sessionMinutes:30});
export function validateAvailability(value){
 if(!value||typeof value!=='object'||!Array.isArray(value.windows)||value.windows.length>21)throw Error('Choose valid weekly availability.');
 if(!Number.isInteger(value.sessionMinutes)||value.sessionMinutes<5||value.sessionMinutes>120||value.sessionMinutes%5)throw Error('Session length must be 5–120 minutes, in steps of 5.');
 const time=/^([01]\d|2[0-3]):[0-5]\d$/;
 for(const window of value.windows){
  if(!window||!Number.isInteger(window.weekday)||window.weekday<0||window.weekday>6||!time.test(window.start)||!time.test(window.end)||window.start>=window.end)throw Error('Each study window needs a day and an end time after its start time.');
 }
 const sorted=[...value.windows].sort((a,b)=>a.weekday-b.weekday||a.start.localeCompare(b.start));
 for(let i=1;i<sorted.length;i++)if(sorted[i].weekday===sorted[i-1].weekday&&sorted[i].start<sorted[i-1].end)throw Error('Availability windows cannot overlap.');
 return {windows:sorted.map(({weekday,start,end})=>({weekday,start,end})),sessionMinutes:value.sessionMinutes};
}
