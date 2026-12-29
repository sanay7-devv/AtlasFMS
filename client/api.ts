export class RequestError extends Error {
  constructor(public status:number,message:string,public code?:string){super(message);}
}
export async function api<T>(path:string,body?:unknown,method?:'GET'|'POST'|'PATCH'|'DELETE'):Promise<T>{
  const resolvedMethod=method??(body===undefined?'GET':'POST');
  const init:RequestInit=resolvedMethod==='GET'||resolvedMethod==='DELETE'&&body===undefined
    ?{method:resolvedMethod,credentials:'same-origin'}
    :{
      method:resolvedMethod,
      credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body??{}),
    };
  let response:Response,data;
  try{
    response=await fetch('/api'+path,{...init,signal:AbortSignal.timeout(15_000)});
    data=await response.json();
  }catch{
    throw new Error(body===undefined?'No response from server. Please retry.':'No response from server. The action may or may not have completed.');
  }
  if(!response.ok)throw new RequestError(response.status,data?.error?.message??'Server unavailable. Please try again.',data?.error?.code);
  if(!data)throw new Error('Unexpected server response.');
  return data as T;
}
export const message=(error:unknown)=>error instanceof Error?error.message:'Something went wrong.';
export type Fest={name:string;starts_at:string;ends_at:string;closed_at?:string|null;entry_paused_at?:string|null};
