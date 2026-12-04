# To do later

- **Recheck for a Steam web API token (around 2026-12-11).** Steam's December 2026 store
  redesign retired `store.steampowered.com/pointssummary/ajaxgetasyncconfig`: it now returns the
  account page instead of `{ data: { webapi_token } }`. Since then friends-only wishlists and your
  wishlist categories come from Steam's wishlist page (`/wishlist/profiles/<id>/`, the embedded
  `valve-ssr-data`), and the API route with the token is skipped.
  - Look at the debug log line "Store web API token": `retrieved` means the old route works again.
  - Check whether Steam pages carry a token again: `strWebAPIToken` in the SSR `loaderData`,
    `webapi_token` in `#application_config` (`data-store_user_config`), or
    `data-loyalty_webapi_token` on steamcommunity.com.
  - Check how other extensions handle it, e.g. Augmented Steam (`src/js/Core/User/LegacyUser.ts`,
    `src/js/Core/AppConfig/AppConfigFactory.ts`) and csfloat/extension.
  - Decided against for now: reading the token from the `steamLoginSecure` cookie (needs the
    `cookies` permission and handles the login credential).

## Done

- Search bar to filter the list by text (right side of the toolbar; matches game names).
