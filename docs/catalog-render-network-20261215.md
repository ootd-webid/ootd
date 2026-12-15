# P1 catalog interaction efficiency

Keep all existing product fields, sorting, filtering, SEO links, favorites, responsive layouts, media quality and bounded 12/24-card reveal behavior. No new cache TTL, database migration, provider, or scheduled task.

- Identical outstanding public REST reads share one promise; different offsets, slugs, filters and tables remain isolated. Completed/failed requests are released, so this does not serve stale data or change freshness.
- Memoize product cards with stable open and toggle callbacks. Appending a batch, opening a modal or changing one bookmark no longer requires every unchanged mounted card to render again. Membership uses the existing Set. Keep the same DOM structure and classes.
- Favorites use a synchronous reference for rapid toggles and ignore unchanged storage notifications. Keep the existing storage key and cross-tab event behavior.
- Purchase controls lock synchronously against repeated clicks, expose their busy state, and ignore late results after unmount or destination change. The existing marketplace validation and click accounting remain.

Unit tests cover request sharing, failure and freshness. Connected browser regression includes rapid favorite toggles and the existing mobile/tablet/desktop, scroll, purchase and video flows. Production timing, network waterfall and deployment still need separate verification. Full server-side filtered pagination is not included: the existing complete catalog continues to support local search, compare, favorites and discovery.
