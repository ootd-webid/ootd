# Instagram Reels product-tagging readiness

Requested outcome: native Shopee product attachment (name, price, purchase link) on scheduled Instagram Reels, preserving the existing Facebook publisher. This is **not** the same as adding a URL to a caption or tagging an Instagram Shopping merchant catalog.

## Provider constraint

Meta's [Product Tagging documentation](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/product-tagging) documents the `shopping_product_tag_eligibility`, `available_catalogs` and `catalog_product_search` GET checks and the `product_tags` publishing parameter for approved Instagram Shopping products. It specifically excludes shopping partner and affiliate creator catalogs from available catalogs. It documents User access tokens and the `instagram_shopping_tag_products` and `catalog_management` permissions. The [Shopee Indonesia help center](https://help.shopee.co.id/portal/10/article/200692) describes adding the Shopee link through the native Instagram composer, not a public publishing API.

The existing OOTD connection was valid at the December 17, 2026 WIB read-only check, but its stored Page token did not have either Shopping permission. Both eligibility and available-catalog GET requests returned HTTP 400, Meta code 10 (permission denied). No public send was attempted.

## Safe increment

Studio > Pengaturan > Integrasi > Meta > Tag produk Reels Instagram is a read-only, explicitly initiated capability check under the existing Owner and fixed-account authorization gates. Missing optional permissions do not affect the valid connection. With scopes present, the check makes at most two fixed GET requests; it returns only an allowlisted status, missing scope names, and time, never credentials, catalog data or provider error text. Even an accessible merchant catalog does not verify Shopee affiliate attribution or publishing.

No schema, OAuth scope requests, public publication, queue, Facebook, Story, caption, comment, or credential changes. No paid API. Never substitute an unrelated merchant catalog, guess product IDs, or send Shopee URLs as `product_id`. Do not enable automated Shopee tagging until Meta/Shopee documents or grants an applicable official integration, the fixed account has the required access, and a single explicitly authorized test verifies both the visible product tag and attribution. 
