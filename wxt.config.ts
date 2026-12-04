import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  // The sources zip for addons.mozilla.org: the built test page isn't part of the extension.
  zip: { excludeSources: ['harness-dist/**'] },
  svelte: {
    vite: {
      compilerOptions: {
        // Build component templates element by element instead of through innerHTML: addons.mozilla.org
        // flags innerHTML assignments ("Unsafe assignment to innerHTML").
        fragments: 'tree',
      },
    },
  },
  manifest: ({ browser }) => ({
    name: 'Find Steam games in common',
    description:
      "Adds a Wishlists tab to Steam community groups: every member's wishlist in one list, with prices, reviews and who owns what.",
    // Chrome caps extension storage at 10 MB without unlimitedStorage, and the cache holds every game of
    // every library (~7 MB for a 15-member group). Firefox has no such cap, and would ask every user to
    // approve the permission on update, so it only goes into the Chrome build.
    permissions: browser === 'firefox' ? ['storage'] : ['storage', 'unlimitedStorage'],
    host_permissions: [
      'https://steamcommunity.com/*',
      'https://store.steampowered.com/*',
      'https://api.steampowered.com/*',
      'https://api.co-optimus.com/*',
      'https://www.co-optimus.com/*',
    ],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              // A new ID: addons.mozilla.org never reuses one, and the first was taken by a deleted submission.
              id: 'find-steam-games-in-common@fab0l1n',
              // Self-distributed (unlisted on addons.mozilla.org): Firefox checks this daily. Every GitHub
              // release carries an updates.json naming its version; see .github/workflows/release.yml.
              // A version listed on addons.mozilla.org must not have this key.
              update_url: 'https://github.com/fab0l1n/find-steam-games-in-common/releases/latest/download/updates.json',
              // data_collection_permissions (required by addons.mozilla.org) exists since Firefox 140.
              strict_min_version: '140.0',
              // Required by addons.mozilla.org for new extensions; we collect nothing.
              data_collection_permissions: { required: ['none'] },
            },
            // ...and since 142 on Android.
            gecko_android: { strict_min_version: '142.0' },
          },
        }
      : {}),
  }),
});
