import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessScope, constantEqual, correctOrigin, hashPassword, hashToken, isSyntheticEmail, randomToken, readCookie, validToken, verifyPassword } from '../../server/security.ts';
import { getConfig } from '../../server/config.ts';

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
  const google={GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y',GOOGLE_TEST_SUBJECT:'z',GOOGLE_REDIRECT_URI:'http://localhost:5173/api/auth/google/callback'};
  assert.equal(getConfig({...env,...google}).google?.subject,'z');
  assert.throws(()=>getConfig({...env,...google,GOOGLE_REDIRECT_URI:'https://wrong.test'}),/match/);
});

test('configuration accepts exactly one origin and rejects malformed origin lists with an actionable error',()=>{
  const env={DATABASE_URL:'postgres://localhost/pearlops_dev'};
  assert.equal(getConfig({...env,APP_ORIGIN:'http://localhost:5173'}).appOrigin,'http://localhost:5173');
  assert.equal(getConfig({...env,APP_ORIGIN:'http://127.0.0.1:5173'}).appOrigin,'http://127.0.0.1:5173');
  for(const invalid of ['http://localhost:5173 , http://127.0.0.1:5173','https://example.test/path','not a URL','http://localhost:5173/'])
    assert.throws(()=>getConfig({...env,APP_ORIGIN:invalid}),/one exact HTTP\(S\) origin/);
});
