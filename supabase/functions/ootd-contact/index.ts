import {relayContact} from './relay.ts';
Deno.serve(request=>relayContact(request,{secret:Deno.env.get('CONTACT_RELAY_SECRET')??'',apiKey:Deno.env.get('RESEND_API_KEY')??'',from:Deno.env.get('CONTACT_FROM_EMAIL')??'',to:Deno.env.get('CONTACT_TO_EMAIL')??''}));
