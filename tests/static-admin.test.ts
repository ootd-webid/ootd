import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminStage,owner} from '../admin-client/auth';
test('admin client fails closed without the trusted administrator role and MFA',()=>{
 assert.equal(adminStage(null,'aal2'),'login');
 assert.equal(adminStage({email:'other@example.com',app_metadata:{role:'admin'}},'aal2'),'ready');
 assert.equal(adminStage({email:owner,app_metadata:{}},'aal2'),'login');
 assert.equal(adminStage({email:owner,app_metadata:{role:'admin'}},null),'mfa');
 assert.equal(adminStage({email:owner,app_metadata:{role:'admin'}},'aal1'),'mfa');
 assert.equal(adminStage({email:owner,app_metadata:{role:'admin'}},'aal2'),'ready');
});
