import test from 'node:test';
import assert from 'node:assert/strict';
import {canResend,canRestore,isListed,isManagedContributor,invitationLink} from '../supabase/functions/ootd-team/member-lifecycle';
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
