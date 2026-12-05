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
- **Publish in the Chrome Web Store and publicly on addons.mozilla.org.**
  - Reviewers: a throwaway Steam account (never your own), a public test group with public
    members, steps that work signed out, and a test group of your own for "Want to play" posts.
  - AMO listed: remove `update_url` from `wxt.config.ts`; publish a last `updates.json` pointing
    at the listed version to move current users over; the release workflow signs with
    `--channel unlisted` and waits 30 minutes, which a listed review would exceed; check that
    `data_collection_permissions: none` still fits (co-optimus.com gets app IDs).
  - Chrome Web Store: $5 account with 2-step verification, non-trader declaration, privacy tab
    (single purpose, a reason for each permission and host, privacy policy URL, e.g. the README's
    Privacy section), icon 128px, screenshots 1280×800 or 640×400, promo tile 440×280; unlisted
    visibility is possible.
  - Both: "not affiliated with Valve" in the description, no Steam logo, screenshots from the
    harness or with names blurred, no unused permissions.

## Done

- Search bar to filter the list by text (right side of the toolbar; matches game names).
