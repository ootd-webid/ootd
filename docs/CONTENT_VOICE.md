# Outfit Of The Deen — content voice and ready-copy contract

Slogan: **Wear Your Values.** Everyday Indonesian: casual, natural, warm, concise and respectful. Write like talking to a friend; use concrete fashion advice and occasional everyday words, not corporate prose. Avoid repetitive hooks, fake experience, invented product facts, forced slang and unverified promotions.

Studio: Shopee Video first, Komentar second, then Facebook, Instagram and TikTok. Prepare six local variants per loaded product before a dialog opens. Opening and changing tabs never invokes AI. After successful clipboard copy, rotate instantly and opportunistically request one extra AI spare for future use (at most two concurrent refills); errors keep the local ready variant. No background generation for the whole catalog, no promise of unlimited unique wording. Keep the copy activity audit and affiliate disclosure. The local variants cycle if spare generation is unavailable; comment tags can recur because they reflect the same product.

Hashtags: actual title/model, specific type, known product attributes and relevant category, then the Outfit Of The Deen brand. No generic hashtag padding or fake trends. Preserve Shopee's current 150-character application limit and the existing Instagram 2 caption + 3 comment allocation. Threads uses the relevant platform topic and existing affiliate disclosure.

New scheduled catalog fallback copy uses conversational wording, not the raw catalog description. All AI editorial generators use shared naturalVoice. Existing queue entries, schedules, credentials, manual captions and historical publications are not rewritten by the migration.

Studio colors follow approved brand tokens; status colors and platform logos remain distinct. Release only after CI and verify deployed frontend, migration and caption Edge Function separately.

## P3-B — content quality and variation

Generated product captions, Threads drafts and Facebook/Instagram editorial copy receive a shared local quality check before storage. It rejects normalized exact repeats and near-repeats with at least eight unique words and word-set Jaccard similarity of at least 0.85, ignoring punctuation, URLs and hashtags. Compare only the first twelve available recent captions (string or caption/body object); this is a bounded heuristic, not a semantic originality guarantee. Reject a small explicit list of unsupported promotional phrases. Do not infer facts or performance from this check.

Prompts request a genuinely different angle instead of synonym changes. Editorial template fallback uses the same quality gate and keeps its existing provider policy. Product caption generation retains its existing two-attempt limit and local ready-copy UI; Threads uses its existing generation failure handling rather than sending a rejected draft. No extra provider calls beyond existing retry limits, no changes to the publication calendar, permissions, or historical posts. Review rejection rates after deployment, especially where little catalog context is available. Release after CI; deploy and verify the caption Edge Function separately.
