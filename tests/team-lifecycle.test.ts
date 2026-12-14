import test from 'node:test';
import assert from 'node:assert/strict';
import {canResend,canRestore,isListed,isManagedContributor,invitationLink,canManuallyActivate,validInitialPassword} from '../supabase/functions/ootd-team/member-lifecycle';
const ownerId='owner',ownerEmail='owner@example.com';
const pending={id:'member',email:'member@example.com',app_metadata:{role:'admin'},email_confirmed_at:null};
test('only listed active unconfirmed contributors can receive renewed activation links',()=>{
 assert.equal(canResend(pending,ownerId,ownerEmail),true);
 assert.equal(canResend({...pending,email_confirmed_at:'2026-12-01'},ownerId,ownerEmail),false);
 assert.equal(canResend({...pending,app_metadata:{role:'disabled_admin'}},ownerId,ownerEmail),false);
 assert.equal(canResend({...pending,app_metadata:{role:'admin',team_removed:true}},ownerId,ownerEmail),false);
 assert.equal(canResend({...pending,id:ownerId},ownerId,ownerEmail),false);
 assert.equal(canResend({...pending,email:'OWNER@example.com'},ownerId,ownerEmail),false);
 assert.equal(canResend({...pending,app_metadata:{role:'member'}},ownerId,ownerEmail),false);
});
test('removal hides membership, preserves restore boundary and does not include unrelated accounts',()=>{
 const removed={...pending,app_metadata:{role:'disabled_admin',team_removed:true}};
 assert.equal(isListed(removed),false);
 assert.equal(canRestore(removed,ownerId,ownerEmail),true);
 assert.equal(canRestore({...removed,id:ownerId},ownerId,ownerEmail),false);
 assert.equal(canRestore({...removed,email:'OWNER@example.com'},ownerId,ownerEmail),false);
 assert.equal(canRestore({...pending,app_metadata:{role:'admin',team_removed:true}},ownerId,ownerEmail),false);
 assert.equal(canRestore(pending,ownerId,ownerEmail),false);
 assert.equal(isListed({...pending,app_metadata:{role:'disabled_admin'}}),true);
 assert.equal(isManagedContributor({...pending,app_metadata:{role:'authenticated'}},ownerId,ownerEmail),false);
});
test('private invitation link retains invite token and trusted Studio origin',()=>{
 assert.equal(invitationLink('abc&def'),'https://studio.ootd.web.id/#aktivasi=abc%26def');
 for(const value of [null,'','   ',42,'a'.repeat(1025)])assert.throws(()=>invitationLink(value));
});

test('manual activation is limited to active pending never-signed-in members',()=>{
 const now=Date.parse('2026-12-14T00:00:00Z');
 const allowed=(user:Parameters<typeof canManuallyActivate>[0])=>canManuallyActivate(user,ownerId,ownerEmail,now);
 assert.equal(allowed(pending),true);
 assert.equal(allowed({...pending,id:ownerId}),false);
 assert.equal(allowed({...pending,email:'OWNER@example.com'}),false);
 assert.equal(allowed({...pending,email_confirmed_at:'2026-12-01'}),false);
 assert.equal(allowed({...pending,last_sign_in_at:'2026-12-01'}),false);
 assert.equal(allowed({...pending,banned_until:'2026-12-15'}),false);
 assert.equal(allowed({...pending,banned_until:'invalid'}),false);
 assert.equal(allowed({...pending,app_metadata:{role:'disabled_admin'}}),false);
 assert.equal(allowed({...pending,app_metadata:{role:'admin',team_removed:true}}),false);
 assert.equal(allowed({...pending,app_metadata:{role:'authenticated'}}),false);
});
test('initial password permits eight characters but rejects malformed and bcrypt-overflow input',()=>{
 assert.equal(validInitialPassword('abcdefgh'),true);
 assert.equal(validInitialPassword('a'.repeat(72)),true);
 assert.equal(validInitialPassword('é'.repeat(36)),true);
 for(const invalid of [null,12345678,'abcdefg','        ',' abcdefg','a'.repeat(73),'é'.repeat(37),'abcd\nefgh','abcd\u0000efgh'])assert.equal(validInitialPassword(invalid),false);
});
