export function toPaise(value:string):number|null{
  const match=/^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if(!match)return null;
  const amount=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'));
  return amount>=100&&amount<=1000000?amount:null;
}
export function rupees(value:number|string){
  const paise=BigInt(value);
  return '₹'+new Intl.NumberFormat('en-IN').format(paise/100n)+'.'+(paise%100n).toString().padStart(2,'0');
}
