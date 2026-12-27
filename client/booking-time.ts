const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export function istDay(value:string|Date){
  const parts=dateFormatter.formatToParts(new Date(value));
  return ['year','month','day'].map(key=>parts.find(p=>p.type===key)!.value).join('-');
}
export function istInstant(day:string,time:string){
  return new Date(day+'T'+time+':00+05:30').toISOString();
}
export const showDay=(date:string)=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',weekday:'short'}).format(new Date(date+'T00:00:00+05:30'));
export const showInstant=(value:string)=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
export function overlaps(a:string,b:string,c:string,d:string){return Date.parse(a)<Date.parse(d)&&Date.parse(b)>Date.parse(c);}
export function daysOfFest(start:string,end:string){
  const first=Date.parse(istDay(start)+'T00:00:00+05:30');
  const finish=Date.parse(end);
  const days:string[]=[];
  for(let t=first;t<finish;t+=86400000){days.push(istDay(new Date(t)));}
  return days;
}
