import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingInput } from '../../server/modules/club/bookings.ts';
import { daysOfFest,istInstant,overlaps } from '../../client/shared/lib/booking-time.ts';

const booking={id:'00000000-0000-4000-8000-000000000040',venueId:'00000000-0000-4000-8000-000000000031',startsAt:'2026-12-28T09:00:00+05:30',endsAt:'2026-12-28T10:30:00+05:30',purpose:'Rehearsal',headcount:30,requirements:''};
test('booking schema requires offset, valid interval, integer capacity and rejects role/club injection',()=>{
  assert.ok(bookingInput.safeParse(booking).success);
  for(const invalid of [{endsAt:booking.startsAt},{startsAt:'2026-12-28T09:00:00'},{endsAt:'2026-12-28T08:00:00+05:30'},{headcount:1.2},{headcount:0},{purpose:'  '},{clubId:booking.id},{status:'approved'}]){
    assert.equal(bookingInput.safeParse({...booking,...invalid}).success,false);
  }
});
test('IST date interval conversion independent of browser timezone; end exclusive',()=>{
  assert.equal(istInstant('2026-12-28','00:00'),'2026-12-27T18:30:00.000Z');
  assert.deepEqual(daysOfFest('2026-12-27T18:30:00.000Z','2026-12-30T18:30:00.000Z'),['2026-12-28','2026-12-29','2026-12-30']);
  const [a,b,c]=['09:00','10:30','12:00'].map(t=>istInstant('2026-12-28',t));
  assert.ok(overlaps(a,b,a,b));assert.equal(overlaps(a,b,b,c),false);
});
