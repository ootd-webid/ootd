# OOTD Content Engine 2.0

Single voice contract: `supabase/functions/ootd-caption/content-policy.ts`. Remove conflicting legacy copy guidance rather than layering it back in. Never copy example posts as templates.

- TOFU: relatability, small dilemmas, light humor, opinion, conversation; no sales.
- MOFU: a concrete comparison, useful styling option or real detail; no pressure.
- BOFU: identifiable model, one grounded reason, brief CTA where appropriate.
- Threads: timeline conversation, not recycled Facebook copy. Facebook: natural status. Instagram Reels: short visual hook, link-in-bio handled by formatter. Instagram editorial: short typography hook and one thought. Journal: readable fashion magazine. Catalog: concise factual detail, no dictionary or sales copy. Copas: immediate deterministic variants, specific product tags.
- Guard facts, exact affiliate links, product IDs, publication checkpoints, and schedule. No invented product experience or discount. Reject report-like phrases, near duplicates, unsupported claims. Never auto-publish a malformed candidate.
- Regeneration is staged; existing media and copy remain until matching candidate/media are validated. Published or uncertain sends must not be rewritten/replayed. Keep old description until a fact-preserving candidate is approved. Verify actual applied counts, not merely queued jobs. Frontend Copas requires Cloudflare deployment; Edge Functions alone cannot activate its bundled templates.
- Quality is not certified by CI alone: sample real TOFU/MOFU/BOFU posts across channels and compare to this voice contract.
