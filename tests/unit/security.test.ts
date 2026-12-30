import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessScope,
  constantEqual,
  correctOrigin,
  deriveDisplayNameFromGoogle,
  hashGoogleEmail,
  hashPassword,
  hashToken,
  isSyntheticEmail,
  isValidGoogleEmail,
  isVerifiedBitsHyderabadEmail,
  maskGoogleEmail,
  randomToken,
  readCookie,
  syntheticEmailForGoogle,
  validToken,
  verifyPassword,
} from '../../server/shared/security.ts';
import { getConfig } from '../../server/shared/config.ts';

test('random session secrets are high-entropy URL-safe tokens and hash to fixed-length digests', () => {
  const tokens=Array.from({length:100},randomToken);
  assert.equal(new Set(tokens).size,100);
  assert.ok(tokens.every(validToken));
  assert.match(hashToken(tokens[0]!),/^[a-f0-9]{64}$/);
  assert.notEqual(hashToken(tokens[0]!),tokens[0]);
  assert.equal(validToken('short'),false);
});
test('scrypt hashes are salted, and reject wrong or malformed passwords', async()=>{
  const first=await hashPassword('PearlDemo!2026'),second=await hashPassword('PearlDemo!2026');
  assert.notEqual(first,second);
  assert.ok(await verifyPassword('PearlDemo!2026',first));
  assert.equal(await verifyPassword('wrong',first),false);
  assert.equal(await verifyPassword('x','scrypt-v1$bad$bad'),false);
});
test('cookies refuse duplicate names and do not confuse similar names',()=>{
  assert.equal(readCookie('x=1; pearl_session=abc','pearl_session'),'abc');
  assert.equal(readCookie('pearl_session=abc; pearl_session=def','pearl_session'),undefined);
  assert.equal(readCookie('xpearl_session=abc','pearl_session'),undefined);
  assert.equal(constantEqual('same','same'),true);
  assert.equal(constantEqual('same','else'),false);
  assert.equal(constantEqual('x','xx'),false);
});
test('exact Origin required for mutation, including missing or deceptive origins',()=>{
  assert.equal(correctOrigin('http://localhost:5173','http://localhost:5173'),true);
  for(const origin of [undefined,'null','http://localhost:5173.evil.test','http://127.0.0.1:5173'])
    assert.equal(correctOrigin(origin,'http://localhost:5173'),false);
});
test('organiser and vendor access only their own scopes; admin access is further fest-scoped by SQL',()=>{
  const organiser={role:'organiser' as const,clubId:'club-a',vendorId:null};
  const vendor={role:'vendor' as const,clubId:null,vendorId:'vendor-a'};
  assert.equal(canAccessScope(organiser,'club','club-a'),true);
  assert.equal(canAccessScope(organiser,'club','club-b'),false);
  assert.equal(canAccessScope(organiser,'vendor','vendor-a'),false);
  assert.equal(canAccessScope(vendor,'vendor','vendor-a'),true);
  assert.equal(canAccessScope(vendor,'vendor','vendor-b'),false);
  assert.equal(canAccessScope({role:'gate',clubId:null,vendorId:null},'club','club-a'),false);
  assert.equal(canAccessScope({role:'attendee',clubId:null,vendorId:null},'vendor','vendor-a'),false);
  assert.equal(canAccessScope({role:'admin',clubId:null,vendorId:null},'club','club-a'),true);
});
test('only fictional example.test demo email domains accepted',()=>{
  assert.ok(isSyntheticEmail('test@example.test'));
  for(const input of ['person@gmail.com','x@example.test.evil.test','x@other.test','@example.test','x x@example.test']) assert.equal(isSyntheticEmail(input),false);
});
test('configuration refuses partial Google settings and unsafe production origin',()=>{
  const env={DATABASE_URL:'postgres://localhost/pearlops_dev',APP_ORIGIN:'http://localhost:5173'};
  assert.equal(getConfig(env).google,null);
  assert.throws(()=>getConfig({...env,GOOGLE_CLIENT_ID:'x'}),/incomplete/);
  assert.throws(()=>getConfig({...env,NODE_ENV:'production'}),/HTTPS/);
  assert.throws(()=>getConfig({...env,APP_ORIGIN:'http://localhost:5173/'}),/exact/);
  const google={GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y',GOOGLE_REDIRECT_URI:'http://localhost:5173/api/auth/google/callback'};
  assert.equal(getConfig({...env,...google}).google?.subject,null);
  assert.equal(getConfig({...env,...google,GOOGLE_TEST_SUBJECT:'z'}).google?.subject,'z');
  assert.throws(()=>getConfig({...env,...google,GOOGLE_REDIRECT_URI:'https://wrong.test'}),/match/);
});

test('Google allowlist and identity helpers validate domain, hash, mask, and synthesize safely',()=>{
  assert.ok(isValidGoogleEmail('student.name@hyderabad.bits-pilani.ac.in'));
  assert.equal(isValidGoogleEmail('not-an-email'),false);
  assert.equal(isValidGoogleEmail('bad @gmail.com'),false);

  assert.equal(hashGoogleEmail('  Student@Example.COM '),hashGoogleEmail('student@example.com'));
  assert.match(hashGoogleEmail('student@example.com'),/^[a-f0-9]{64}$/);
  assert.equal(maskGoogleEmail('rohan.verma@hyderabad.bits-pilani.ac.in'),'ro***@hyderabad.bits-pilani.ac.in');
  assert.equal(maskGoogleEmail('a@gmail.com'),'a***@gmail.com');

  assert.equal(deriveDisplayNameFromGoogle('Priya Sharma','p@gmail.com'),'Priya Sharma');
  assert.equal(deriveDisplayNameFromGoogle(undefined,'rohan.verma_12@hyderabad.bits-pilani.ac.in'),'Rohan Verma 12');
  assert.equal(deriveDisplayNameFromGoogle('',''),'Student');

  const first=syntheticEmailForGoogle('sub-1','rohan@hyderabad.bits-pilani.ac.in');
  const firstAgain=syntheticEmailForGoogle('sub-1','rohan@hyderabad.bits-pilani.ac.in');
  const second=syntheticEmailForGoogle('sub-2','rohan@hyderabad.bits-pilani.ac.in');
  assert.equal(first,firstAgain);
  assert.notEqual(first,second);
  assert.ok(isSyntheticEmail(first));
  assert.ok(isSyntheticEmail(second));

  assert.equal(isVerifiedBitsHyderabadEmail('f20240001@hyderabad.bits-pilani.ac.in','hyderabad.bits-pilani.ac.in',true),true);
  assert.equal(isVerifiedBitsHyderabadEmail('f20240001@hyderabad.bits-pilani.ac.in','hyderabad.bits-pilani.ac.in',false),false);
  assert.equal(isVerifiedBitsHyderabadEmail('f20240001@hyderabad.bits-pilani.ac.in',undefined,true),false);
  assert.equal(isVerifiedBitsHyderabadEmail('person@gmail.com','gmail.com',true),false);
});

test('configuration accepts exactly one origin and rejects malformed origin lists with an actionable error',()=>{
  const env={DATABASE_URL:'postgres://localhost/pearlops_dev'};
  assert.equal(getConfig({...env,APP_ORIGIN:'http://localhost:5173'}).appOrigin,'http://localhost:5173');
  assert.equal(getConfig({...env,APP_ORIGIN:'http://127.0.0.1:5173'}).appOrigin,'http://127.0.0.1:5173');
  for(const invalid of ['http://localhost:5173 , http://127.0.0.1:5173','https://example.test/path','not a URL','http://localhost:5173/'])
    assert.throws(()=>getConfig({...env,APP_ORIGIN:invalid}),/one exact HTTP\(S\) origin/);
});
