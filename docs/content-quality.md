# OOTD content quality
Shared content-policy instructions define factual Indonesian fashion copy, evergreen keywords and platform-specific length/CTA guidance. Trend search UI was removed because normal captions do not use web search. The server no longer carries an unreachable caption search branch.

Title validation conservatively rejects output vocabulary absent from the admin name/description (except connecting words). Description suggestions use admin facts only and are not saved until the user applies the suggestion and saves the product. If the input changed meanwhile, applying the old suggestion is disabled. AI failure or unsupported output falls back to deterministic cleaning of the original description.

This lexical guard reduces unsupported additions; it is not a full semantic proof. Inputs with negation are handled conservatively. Conflicting marketplace facts remain in the existing review flow rather than being added to optimized titles.

Gemini review extraction now requires a matching per-review source URL and short evidence, in addition to successful product retrieval. OpenAI keeps its opened-and-cited product check. Evidence supplied by a model is not independently verified review content; unavailable evidence drops the review. No live provider request is needed for caption copying or reading.

Deployment: ootd-caption v22. No database migration is required. Tests use deterministic product cases and mocked UI requests rather than spending provider quota.
