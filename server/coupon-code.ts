import { createCipheriv,createDecipheriv,randomBytes } from 'node:crypto';
import { randomToken,hashToken,constantEqual } from './security.ts';

export const couponPattern=/^POC1:[A-Za-z0-9_-]{43}$/;
export function newCouponCode(){return 'POC1:'+randomToken();}
export function encryptCouponCode(code:string,id:string,key:Buffer){
  if(key.length!==32||!couponPattern.test(code))throw new Error('Invalid coupon encryption input');
  const nonce=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from('pearlops:coupon:v1:'+id));
  const encrypted=Buffer.concat([cipher.update(code,'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
}
export function decryptCouponCode(encoded:string,id:string,key:Buffer,expectedHash:string){
  const data=Buffer.from(encoded,'base64url');
  if(key.length!==32||data.length!==76)throw new Error('Invalid encrypted coupon');
  const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  decipher.setAAD(Buffer.from('pearlops:coupon:v1:'+id));
  decipher.setAuthTag(data.subarray(12,28));
  const code=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');
  if(!couponPattern.test(code)||!constantEqual(hashToken(code),expectedHash))throw new Error('Invalid coupon integrity');
  return code;
}
