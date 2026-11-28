# P0-D — Refactoring and UI foundation

- Reusable wordmark SVG using currentColor, exact four-star hanger from prototype, header/hero/footer, shared theme and form primitives. CSS split into four focused files, removed !important and duplicated layout styles. Placeholder color tokens intentionally preserved for product phase.
- LocalStorage manual theme bootstrap before paint; graceful handling if storage unavailable; admin CSP hash authorizes only static bootstrap. Theme toggle on storefront, login and admin.
- Public read uses anon client and five-minute ISR plus cache; no admin session or secret. Typed hero/disclosure settings; no cached errors from the data loader. Route fallback may remain until ISR refresh. Invalidate storefront tag and path after writes in later phases.
- Admin dashboard active count now filters visible categories and click count excludes bots. UI foundation only; product CRUD, catalog filters, real outfit sets and full analytics remain later phases.
- Accessibility: skip link, labelled form, current navigation, min-height 44px for interactive controls, visible focus, reduced motion, accessible theme toggle. Verify browser before claiming WCAG compliance.
- No new database migration or dependencies. No public nonce CSP added: Next.js ISR and per-request nonce are incompatible without changing rendering strategy. Existing admin nonce protection remains.
