import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isAdmin,loginSchema} from '../lib/auth-policy';
test('only trusted app metadata grants Studio admin',()=>{
 assert.equal(isAdmin(null),false);assert.equal(isAdmin({app_metadata:{role:'user'}}),false);assert.equal(isAdmin({app_metadata:{role:'admin'}}),true);assert.equal(isAdmin({}),false);
 const spoofed={user_metadata:{role:'admin'}};assert.equal(isAdmin(spoofed as {app_metadata?:Record<string,unknown>}),false);
});
test('Studio login schema normalizes address and rejects invalid or oversized credentials',()=>{
 assert.equal(loginSchema.safeParse({email:'bad',password:'123'}).success,false);assert.equal(loginSchema.safeParse({email:'admin@example.com',password:'x'.repeat(1025)}).success,false);assert.equal(loginSchema.parse({email:' ADMIN@example.com ',password:'12345678'}).email,'admin@example.com');
});
