import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { couponPattern,newCouponCode,encryptCouponCode,decryptCouponCode } from '../../server/shared/coupon-code.ts';
import { hashToken } from '../../server/shared/security.ts';
import { issueInput,topupInput } from '../../server/modules/student/wallet.ts';
import { getConfig } from '../../server/shared/config.ts';
import { toPaise,rupees } from '../../client/shared/lib/money.ts';

test('coupon token opaque, authenticated encryption, hash integrity and identity binding',()=>{
  const key=randomBytes(32),id=randomUUID(),code=newCouponCode();
  assert.ok(couponPattern.test(code));assert.ok(code!==newCouponCode());
  const a=encryptCouponCode(code,id,key),b=encryptCouponCode(code,id,key);
  assert.notEqual(a,b);assert.ok(!a.includes(code));
  assert.ok(decryptCouponCode(a,id,key,hashToken(code))===code);
  for(const args of [[a,randomUUID(),key,hashToken(code)],[a,id,randomBytes(32),hashToken(code)],[a,id,key,hashToken(newCouponCode())]] as const){
    assert.throws(()=>decryptCouponCode(...args));
  }
  const corrupted=Buffer.from(a,'base64url');corrupted[30]^=1;
  assert.throws(()=>decryptCouponCode(corrupted.toString('base64url'),id,key,hashToken(code)));
});
test('wallet validates integer paise, bounded amounts and strict trusted fields',()=>{
  const requestId=randomUUID(),vendorId=randomUUID();
  assert.ok(topupInput.safeParse({requestId,amountPaise:100}).success);
  assert.ok(issueInput.safeParse({requestId,vendorId,amountPaise:1000000}).success);
  for(const amountPaise of [0,-1,99,1.2,1000001,'5000',Infinity])assert.equal(topupInput.safeParse({requestId,amountPaise}).success,false);
  assert.equal(issueInput.safeParse({requestId,vendorId,amountPaise:100,userId:randomUUID()}).success,false);
  assert.equal(topupInput.safeParse({requestId,amountPaise:100,balancePaise:99999}).success,false);
});
test('decimal rupees convert exactly and format lakh grouping',()=>{
  assert.equal(toPaise('12.34'),1234);assert.equal(toPaise('1.1'),110);assert.equal(toPaise('10000'),1000000);
  for(const v of ['0','1.003','1e2','-1','10000.01','12,000','abc'])assert.equal(toPaise(v),null);
  assert.equal(rupees('12345678'),'₹1,23,456.78');
});
test('invalid coupon key rejected; absent key does not break auth config',()=>{
  const env={DATABASE_URL:'postgres://localhost/pearlops_dev'};
  assert.equal(getConfig(env).couponKey,null);
  assert.throws(()=>getConfig({...env,COUPON_TOKEN_KEY:'short'}));
  assert.equal(getConfig({...env,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')}).couponKey?.length,32);
});
