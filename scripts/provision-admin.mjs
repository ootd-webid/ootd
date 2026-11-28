// Run locally with explicit owner consent and secrets in the process environment.
import { createClient } from '@supabase/supabase-js';
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, OOTD_ADMIN_EMAIL: email, OOTD_ADMIN_PASSWORD: password } = process.env;
if (!url || !key || !email || !password || password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Set the confirmed OOTD owner email and a password of at least 12 characters, plus project URL and server secret.');
  process.exit(1);
}
if (new URL(url).hostname !== 'iwpnvfoyjxhgaiegnaza.supabase.co') {
  console.error('Refusing to provision a user in a different project.');
  process.exit(1);
}
const client = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const { data, error } = await client.auth.admin.createUser({
  email:email.trim().toLowerCase(),password,email_confirm:true,app_metadata:{role:'admin'},
});
if (error || !data.user) {
  console.error('Admin creation failed. Check Supabase Authentication; existing accounts are not automatically promoted.');
  process.exit(1);
}
console.log('Admin created successfully. Remove OOTD_ADMIN_PASSWORD from your environment.');
