# P5-B — Photo-assisted discovery, marketplace choices, Journal

Photo-assisted discovery is deliberately local-only and optional inside Fashion Finder. The retired image search API remains disabled. A user-selected JPEG/PNG/WebP up to 8 MiB is decoded and sampled at reduced resolution; only up to three coarse central-image color families are suggested. User confirms a color before filtering explicit catalog variants. Lighting and background may distort estimates. This is not visual similarity by garment shape, motif or identity; no recognition model, photo upload, persistence or additional provider request. Normal Finder budget and segment constraints remain. Unsupported formats/browsers fail gracefully.

Shop The Look now exposes the configured primary and additional marketplace buttons for active items through existing purchase resolver. No fabricated marketplace-specific prices, savings or price history. Current catalog price is a reference, not an independent live price comparison.

Journal detail adds at most three related published articles ranked by shared explicit product IDs then topic from the recent 19-item published list. One additional bounded list fetch, in parallel with existing product fetch; errors omit recommendations. No new DB, cron, AI, audio generation or tracking. Main header, product grid, detail layout, narration and SEO canonical remain unchanged.

Unit and connected-browser regression tests included. Production verification and real device photo testing remain necessary. Price Watch requires a legitimate dated per-marketplace price source and is not implemented. Full image similarity search remains out of scope for this local color feature.
