import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { newEntryCode,encryptEntryCode,decryptEntryCode,invitePattern,passPattern } from '../../server/shared/entry-code.ts';
import { newCouponCode } from '../../server/shared/coupon-code.ts';
import { hashToken } from '../../server/shared/security.ts';
import { guestInput } from '../../server/modules/attendance/attendance.ts';
test('entry/invitation/coupon namespaces are distinct and ciphertext bound to id and kind',()=>{
  const id=randomUUID(),key=randomBytes(32),p=newEntryCode('pass'),i=newEntryCode('invite');
  assert.ok(passPattern.test(p)&&invitePattern.test(i)&&!passPattern.test(i)&&!invitePattern.test(p)&&!passPattern.test(newCouponCode()));
  const c=encryptEntryCode(p,id,'pass',key);assert.ok(!c.includes(p));assert.ok(decryptEntryCode(c,id,'pass',key,hashToken(p))===p);
  assert.throws(()=>decryptEntryCode(c,id,'invite',key,hashToken(p)));assert.throws(()=>decryptEntryCode(c,randomUUID(),'pass',key,hashToken(p)));
});
test('guest details strictly validate timestamps, order, bounds and injected fields',()=>{
  const data={requestId:randomUUID(),alias:'Demo Guest',eventName:'Demo performance',venueId:randomUUID(),reportingAt:'2026-12-26T10:00:00+05:30',eventAt:'2026-12-26T11:00:00+05:30',logistics:'Demo instructions'};
  assert.ok(guestInput.safeParse(data).success);
  for(const v of [{...data,festId:randomUUID()},{...data,reportingAt:'2026-12-26T10:00:00'},{...data,eventAt:'2026-12-26T09:00:00+05:30'},{...data,alias:''}])assert.equal(guestInput.safeParse(v).success,false);
});
