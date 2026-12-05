# Find Steam games in common

A browser extension for Firefox and Chromium-based browsers. It adds a **Wishlists** tab to Steam community
group pages that merges all members' wishlists and libraries into one list styled like Steam search: who
wants which game, who already owns it, what's on sale, and how many can play it together.

![The Wishlists tab on a group page: member cards with wishlist, library and "Want to play" counts, and the merged game list](docs/screenshot.webp)

> **AI disclosure:** This extension was built with the help of AI tools, which wrote most of the code, tests
> and documentation under the maintainer's direction. It may contain mistakes; please report problems as an
> issue.

## Install

- **Firefox (140 or newer):** open `find-steam-games-in-common.xpi` from the
  [latest release](https://github.com/fab0l1n/find-steam-games-in-common/releases/latest). It is signed by
  Mozilla and updates itself.
- **Chrome, Edge, Brave, Vivaldi:** download the `-chrome.zip` from the same release and unzip it. Then go
  to `chrome://extensions`, turn on *Developer mode*, click *Load unpacked* and pick the folder. Keep the
  folder and Developer mode; to update, replace the folder's contents and click the extension's reload button.

Then open a group page (`steamcommunity.com/groups/<name>`) and click **Wishlists**.

## Features

- **One list** of every member's wishlist and library games: cover, co-op player count (from
  co-optimus.com), release date, reviews, discount and price in your store region. Hover a row for
  screenshots, tags, and who wishlisted or owns it.
- **Pages:** 50 to 800 games per page (200 by default, next to the search box), with |< < > >| above and
  below the list; click the page number to see all pages.
- **Your games at a glance:** green rows are in your library, blue ones on your wishlist; every row shows
  avatar stacks of the members who own or want it.
- **Want to play:** mark games you'd like to play now, owned or not, with the ♥ button on a row, or the
  ♥ on your own member card, which opens your list (search your library or paste a store link). The lists are shared through a group
  discussion whose title contains "Want to play" (if the group has none, the ♥ on your card is grey and
  offers to start it; pinning it helps): each member's list is
  one comment there, readable without the extension, e.g. `892970 - Valheim` with a store link. Pink
  avatar stacks show who wants to play a game.
- **Members:** shows what could be loaded for each member (and why not). Click to filter, Ctrl+click to
  combine, *Match: Any / All* for games any or all of the selected members have (wishlist, library or "Want to play"). Presets: *All*, *Friends*
  (you and your Steam friends in the group) and your own. Cards are sorted: you, then members with games loaded,
  then those without, each by name. Members without games loaded (wishlist, library or "Want to play") are
  hidden after every load; the ˅/˄ button left of the presets shows or hides them. Cards appear
  once loading has finished.
- **Sorting:** most in Wishlist or Library (default), most in Wishlist, most in Library, most in Want to play, discount, price, reviews,
  release date, name. The arrow reverses the order.
- **Search** box (right of *Match*): filters the list by game name, words in any order.
- **Filters** in collapsible sections: reviews, review count, discount, price, co-op players (1–8 from
  co-optimus; moving a knob off *Any* hides games without a count), release date, tags (*Any / All* next to the tag search
  for games with one or every checked tag; excluded tags always hide), and
  content: DLC & hardware; unlisted content (items no longer listed in Steam's store, hidden by
  default); games you own, have wishlisted (optionally only some of your Steam wishlist
  categories), want to play, or none of these; ignored games (hidden by default). Filter presets: *Clear* and your own.
- **Debug log** (collapsed, at the top): what was loaded from where, to copy into bug reports.

## Privacy

- The extension runs entirely in your browser and only contacts Steam and co-optimus.com (which only
  receives Steam app IDs). No analytics, no data collection. Settings and a cache stay in the browser's
  extension storage.
- Where Steam needs it, your existing Steam login is used: Friends-only wishlists, libraries, your friends
  list, wishlist categories and ignored games (the last three are read only for you). Your Steam web token
  stays in the extension's background script and is only sent to Steam. Since Steam's December 2026 store
  update hands out no such token, friends-only wishlists and your categories are read from Steam's own
  wishlist pages instead; the debug log says which way was used.
- Your *Want to play* list is posted, edited or deleted as your comment in the group's "Want to play"
  discussion, only when you change it. The discussion itself is only started when you click *Create
  discussion* and confirm. It is as visible as that discussion.
- Members' wishlists and libraries follow their Steam **Game details** privacy setting: public works for
  everyone, Friends only works if you're friends, private stays hidden (the member strip says so).

## Build

Made with [WXT](https://wxt.dev) (Vite), TypeScript and Svelte. Requirements: Node.js 22 (releases are built
with 22.23.5) and npm 10 (10.9), on any operating system.

```sh
npm ci                 # installs the exact dependency versions from package-lock.json
npm run zip:firefox    # .output/find-steam-games-in-common-<version>-firefox.zip (+ sources zip)
npm run zip            # .output/find-steam-games-in-common-<version>-chrome.zip
```

**For addons.mozilla.org reviewers:** `npm ci` followed by `npm run zip:firefox` reproduces the submitted
Firefox package from this source code (unpacked in `.output/firefox-mv2/`). The build needs no network
access apart from `npm ci`, and the extension loads no remote code.

Development:

```sh
npm run dev            # Chrome with the extension loaded and hot reload (dev:firefox for Firefox)
npm test               # unit tests
npm run check          # svelte-check / TypeScript
npm run harness        # the UI with mock data in harness-dist/, no Steam needed
```

## Releasing

Bump `version` in `package.json`; merging that into `main` releases it. The release workflow tests and
builds, has addons.mozilla.org sign the Firefox package (unlisted), creates the tag and publishes a GitHub
release with the signed `.xpi`, the Chrome zip, the sources zip and `updates.json`, which installed Firefox
copies check daily. Merges that don't change the version only run a quick check. It needs the repository secrets
`AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (addons.mozilla.org → Developer Hub → Tools → Manage API Keys).

## How it works

- A content script adds the tab to the group page and renders the UI (Svelte, in a shadow root) as an
  overlay over Steam's own tabs, so switching tabs needs no reload.
- Requests to steamcommunity.com run in the page: member list, profiles, libraries, your friends list, and
  the "Want to play" discussion (read through Steam's comment endpoints; your comment is written with the
  page's own session, like Steam's comment form).
- The background script makes the cross-site calls: your store data (`dynamicstore/userdata`), game details
  (`IStoreBrowseService/GetItems`), wishlists and wishlist categories (`IWishlistService`), and co-op counts
  (co-optimus.com's API, falling back to its website at one request per second).
- Results are cached, from 10 minutes (your store data) to 30 days (co-op counts); *Refresh* reloads the
  Steam data. Co-op counts are looked up only for the games on the page you're viewing and not cached yet;
  *Clear co-op cache* in the debug log forgets them. The co-op player filter can only use counts already
  loaded.

Code: `src/entrypoints/` (background and content scripts), `src/components/` (UI), `src/lib/` (loading,
Steam parsers, filters, sorting), `tests/` (Vitest), `harness/` (mock-data page).
