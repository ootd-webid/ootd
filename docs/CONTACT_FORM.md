# Contact delivery

Cloudflare handles same-origin /api/contact, honeypot, per-IP/global rate limits, bounded multipart parsing and attachment verification. It sends a validated JSON payload to the Supabase ootd-contact Edge Function over HTTPS with a server-only relay credential. Supabase checks that credential and validates again, then uses Resend. The browser never receives either key or destination.

## Configure
- Supabase Edge Function secrets: existing RESEND_API_KEY, CONTACT_FROM_EMAIL (verified Resend sender), CONTACT_TO_EMAIL (private inbox).
- Generate a new random secret of at least 32 characters (e.g. 32 random bytes encoded as hex), named CONTACT_RELAY_SECRET. Set the exact same secret in Supabase and Cloudflare Worker **Secrets**, never a frontend/public variable. Do not reuse a service role key or Resend key.
- Deploy ootd-contact with verify_jwt=false; its independent server-only credential is checked before reading any body. Deploy the updated Cloudflare Worker. Disable the route by removing the relay secret.
- Test via the public form with an authorized real mailbox. API acceptance is not proof of inbox delivery; verify the email in Resend logs. Rate limiting reduces abuse but does not guarantee a strict daily quota; retain Free Tier and disable the route if abused.

Attachments: max three JPG/PNG/WebP/PDF, total 5 MiB. No message body or recipient is logged. No automatic retries to avoid duplicate emails.
