# Contact delivery

Cloudflare handles same-origin /api/contact, honeypot, per-IP/global rate limits, bounded multipart parsing and attachment verification. It sends a validated JSON payload to the Supabase ootd-contact Edge Function over HTTPS with a server-only relay credential. Supabase checks that credential and validates again, then uses Resend. The browser never receives either key or destination.

## Configure
- Supabase Edge Function secrets: existing RESEND_API_KEY, CONTACT_FROM_EMAIL (verified Resend sender), CONTACT_TO_EMAIL (private inbox).
- Generate a new random secret of at least 32 characters (e.g. 32 random bytes encoded as hex), named CONTACT_RELAY_SECRET. Set the exact same secret in Supabase and Cloudflare Worker **Secrets**, never a frontend/public variable. Do not reuse a service role key or Resend key.
- Deploy ootd-contact with verify_jwt=false; its independent server-only credential is checked before reading any body. Deploy the updated Cloudflare Worker. Disable the route by removing the relay secret.
- Test via the public form with an authorized real mailbox. API acceptance is not proof of inbox delivery; verify the email in Resend logs. Rate limiting reduces abuse but does not guarantee a strict daily quota; retain Free Tier and disable the route if abused.

Attachments: max three JPG/PNG/WebP/PDF, total 5 MiB. No message body or recipient is logged. No automatic retries to avoid duplicate emails.

## Diagnose production failures
Cloudflare logs JSON events under `ootd-contact-worker`, and Supabase function logs under `ootd-contact-relay`. Match the server-generated `request_id` across the two logs. Search for the component name and inspect the last stage:
- `configuration_missing`: check runtime Worker bindings or required Supabase secrets.
- `rate_limit_exception`: inspect Cloudflare rate limiter bindings.
- `relay_fetch_exception`: inspect Worker outbound fetch/DNS/timeout; no provider response was received.
- `relay_http` 401 / `authorization_rejected`: check matching relay secrets. Other status codes distinguish gateway and relay rejection.
- `resend_start` followed by `resend_fetch_exception`: check upstream connectivity. `resend_http` 401/403 indicates provider authorization or sender/domain restrictions; 429 indicates quota/rate limits.
- `completed`: provider accepted a message ID; confirm delivery in Resend logs.
Only stage names, numeric response status and a random correlation ID are logged. Never log headers, form payloads, addresses, secrets, provider bodies or exception messages. The public form keeps generic failure messages. No automatic retries.

Cloudflare's Worker compatibility date is 2026-11-27. The `fetch_redirect_error` flag is not enabled; `redirect: 'error'` may reject before initiating an outbound request. Use `redirect: 'manual'` and reject all non-2xx statuses. Never follow redirects carrying the relay credential.
