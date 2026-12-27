import { readFileSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const path=new URL('../.env',import.meta.url);
const original=readFileSync(path,'utf8');
const lines=original.match(/^\s*COUPON_TOKEN_KEY[ \t]*=.*$/gm)??[];
if(lines.length>1)throw new Error('Multiple COUPON_TOKEN_KEY settings; review .env without sharing it.');
if(lines.length){
  const current=lines[0].slice(lines[0].indexOf('=')+1).trim();
  if(/^[0-9a-fA-F]{64}$/.test(current)){console.log('Coupon key already configured.');process.exit(0);}
  if(current)throw new Error('Existing coupon key invalid; refusing to replace it.');
}
const setting='COUPON_TOKEN_KEY='+randomBytes(32).toString('hex');
writeFileSync(path,lines.length?original.replace(lines[0],setting):original.trimEnd()+'\n'+setting+'\n',{encoding:'utf8',mode:0o600});
console.log('Persistent coupon key generated in ignored .env. Do not share or rotate while coupons are active.');
