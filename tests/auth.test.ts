import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdmin, isAllowedEmail, isAuthorizedAdmin, loginSchema } from '../lib/auth-policy';
import { isProjectAuthCookie } from '../lib/supabase/config';
import { adminCsp } from '../lib/security-headers';

test('only trusted app metadata grants admin', () => {
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin({app_metadata:{role:'user'}}), false);
  assert.equal(isAdmin({app_metadata:{role:'admin'}}), true);
  assert.equal(isAdmin({}), false);
  const spoofed = {user_metadata:{role:'admin'}};
  assert.equal(isAdmin(spoofed as {app_metadata?: Record<string,unknown>}), false);
});
test('admin requires both trusted role and configured owner email', () => {
  const user = {email:'OWNER@example.com',app_metadata:{role:'admin'}};
  assert.equal(isAuthorizedAdmin(user,'owner@example.com'),true);
  assert.equal(isAuthorizedAdmin(user,'other@example.com'),false);
  assert.equal(isAuthorizedAdmin(user,undefined),false);
  assert.equal(isAuthorizedAdmin({email:'owner@example.com'},'owner@example.com'),false);
  assert.equal(isAllowedEmail(' other@example.com ','owner@example.com'),false);
});
test('login validation normalizes address, rejects malformed and oversized input', () => {
  assert.equal(loginSchema.safeParse({email:'bad',password:'123'}).success,false);
  assert.equal(loginSchema.safeParse({email:'admin@example.com',password:'x'.repeat(1025)}).success,false);
  assert.equal(loginSchema.parse({email:' ADMIN@example.com ',password:'12345678'}).email,'admin@example.com');
});
test('logout cookie cleanup is scoped to the project', () => {
  const url='https://project.supabase.co';
  for(const name of ['sb-project-auth-token','sb-project-auth-token.0','sb-project-auth-token-code-verifier']) assert.equal(isProjectAuthCookie(name,url),true);
  for(const name of ['sb-other-auth-token','sb-project-auth-token.backup','theme']) assert.equal(isProjectAuthCookie(name,url),false);
});
test('admin CSP forbids arbitrary inline scripts in production and clickjacking', () => {
  const policy=adminCsp('testNonce');
  assert.ok(policy.includes("'nonce-testNonce'"));
  assert.ok(policy.includes("frame-ancestors 'none'"));
  assert.ok(!policy.split('; ').find(x=>x.startsWith('script-src'))?.includes('unsafe-inline'));
  assert.ok(!policy.includes('unsafe-eval'));
});
