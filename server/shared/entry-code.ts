import { createCipheriv,createDecipheriv,createHmac,randomBytes } from 'node:crypto';
import { constantEqual,hashToken,randomToken } from './security.ts';
export type EntryKind='pass'|'invite'|'show';
const prefixes:Record<EntryKind,string>={pass:'POP1:',invite:'POI1:',show:'POS1:'};
export const passPattern=/^POP1:[A-Za-z0-9_-]{43}$/;
export const invitePattern=/^POI1:[A-Za-z0-9_-]{43}$/;
export const showPassPattern=/^POS1:[A-Za-z0-9_-]{43}$/;
const pattern=(kind:EntryKind)=>kind==='pass'?passPattern:kind==='invite'?invitePattern:showPassPattern;
export const newEntryCode=(kind:EntryKind)=>prefixes[kind]+randomToken();
const derived=(key:Buffer,kind:EntryKind)=>createHmac('sha256',key).update('pearlops:entry:'+kind+':v1').digest();
const aad=(id:string,kind:EntryKind)=>Buffer.from('pearlops:'+kind+':v1:'+id);
export function encryptEntryCode(code:string,id:string,kind:EntryKind,key:Buffer){
  if(key.length!==32||!pattern(kind).test(code))throw new Error('Invalid entry code');
  const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',derived(key,kind),nonce);
  cipher.setAAD(aad(id,kind));const encrypted=Buffer.concat([cipher.update(code,'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
}
export function decryptEntryCode(ciphertext:string,id:string,kind:EntryKind,key:Buffer,hash:string){
  const data=Buffer.from(ciphertext,'base64url');if(key.length!==32||data.length!==76)throw new Error('Invalid entry ciphertext');
  const cipher=createDecipheriv('aes-256-gcm',derived(key,kind),data.subarray(0,12));cipher.setAAD(aad(id,kind));cipher.setAuthTag(data.subarray(12,28));
  const code=Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8');
  if(!pattern(kind).test(code)||!constantEqual(hashToken(code),hash))throw new Error('Invalid entry integrity');
  return code;
}
