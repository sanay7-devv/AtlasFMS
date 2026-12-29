import type { Response } from 'express';
import type { z } from 'zod';
import type { Role } from './security.ts';

export type Principal = { id:string; displayName:string; email:string; festId:string; role:Role; clubId:string|null; vendorId:string|null; bio:string|null; avatarDataUrl:string|null };
export class ApiError extends Error {
  status:number; code:string; constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code;}
}
export const forbidden=()=>new ApiError(403,'FORBIDDEN','You do not have permission.');
export const principal=(res:Response):Principal=>res.locals.principal as Principal;
export const parse=<T>(schema:z.ZodType<T>,value:unknown):T=>{
  const result=schema.safeParse(value);
  if(!result.success) throw new ApiError(400,'INVALID_INPUT',result.error.issues.map(i=>i.message).join('; '));
  return result.data;
};

