/**
 * Orchestrates loading a group's data and reports progress as snapshots. All I/O is injected so the
 * flow can be unit-tested and reused by the UI harness.
 */
import { buildRows, unionAppids } from './aggregate';
import { mapLimit } from './util';
import { errorText, type Cache } from './cache';
import type { BgRequest, BgResponseMap, WishlistResult } from './messages';
import { parseFriendsPage, parseMembersXml, parseOwnedGamesPage, parseProfileXml, type PageContext } from './steam/community';
import type { WantThread } from './want-to-play';
import type { CoopInfo, GameInfo, LoadSnapshot, Member, SourceStatus, SteamId, ViewerStoreData, ViewerWishlistCategories, WishlistEntry } from './types';

export const TTL = {
  members: 60 * 60e3,
  profile: 24 * 60 * 60e3,
  wishlist: 60 * 60e3,
  library: 24 * 60 * 60e3,
  viewerStore: 10 * 60e3,
  storeItem: 3 * 60 * 60e3,
  tags: 7 * 24 * 60 * 60e3,
  coop: 30 * 24 * 60 * 60e3,
};

/** Co-op lookups per background call (the background runs them two at a time). */
const COOP_CHUNK = 10;

const MAX_MEMBER_PAGES = 10;

export type BgCall = <K extends BgRequest['type']>(req: Extract<BgRequest, { type: K }>) => Promise<BgResponseMap[K]>;

export interface LoaderDeps {
  groupBase: string;
  page: PageContext;
  /** Same-origin GET on steamcommunity.com, with the viewer's cookies. */
  fetchText: (url: string) => Promise<string>;
  bg: BgCall;
  cache: Cache;
  settings: { loadLibraries: boolean };
  now?: () => number;
  /** Debug log sink (the page's debug panel). */
  log?: (line: string) => void;
  /** Reads the group's "Want to play" discussion (null: there is none). Not cached: lists change often. */
  loadWants?: () => Promise<WantThread | null>;
}

export { mapLimit };

function status(state: SourceStatus['state'], extra: Partial<SourceStatus> = {}): SourceStatus {
  return { state, ...extra };
}

export async function loadGroup(
  deps: LoaderDeps,
  /** `force`: ignore the Steam caches (Refresh). Co-op counts are looked up separately (lookupCoop). */
  opts: { force: boolean },
  emit: (s: LoadSnapshot) => void,
): Promise<LoadSnapshot> {
  const { cache, page, force } = { ...deps, force: opts.force };
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const t0 = now();
  const src = (r: { fromCache: boolean; stale: boolean }) => (r.stale ? 'stale cache' : r.fromCache ? 'cache' : 'Steam');
  log(`Load started (${force ? 'refresh, Steam cache ignored' : 'cache allowed'}) · viewer ${page.viewerSteamId ?? 'not signed in'} · ${page.language}/${page.country ?? 'no country'}`);
  const snap: LoadSnapshot = {
    phase: 'members',
    message: 'Loading group members…',
    groupName: '',
    members: [],
    rows: [],
    viewer: { steamid: page.viewerSteamId, loggedIn: page.loggedIn },
    updatedAt: null,
  };
  const push = () => emit(structuredClone(snap));
  push();

  // 1. Member list (same origin).
  let memberIds: SteamId[];
  try {
    const res = await cache.cached(
      `members:${deps.groupBase}`,
      TTL.members,
      async () => {
        const first = parseMembersXml(await deps.fetchText(`${deps.groupBase}/memberslistxml/?xml=1`));
        const ids = [...first.steamIds];
        for (let p = 2; p <= Math.min(first.totalPages, MAX_MEMBER_PAGES); p++) {
          ids.push(...parseMembersXml(await deps.fetchText(`${deps.groupBase}/memberslistxml/?xml=1&p=${p}`)).steamIds);
        }
        return { groupName: first.groupName, ids: [...new Set(ids)] };
      },
      force,
    );
    snap.groupName = res.value.groupName;
    memberIds = res.value.ids;
    log(`Members: ${memberIds.length} in "${res.value.groupName}" (${src(res)})`);
  } catch (e) {
    snap.phase = 'error';
    snap.error = `Couldn't load the group's member list: ${errorText(e)}`;
    log(snap.error);
    snap.message = snap.error;
    push();
    return snap;
  }

  snap.members = memberIds.map<Member>((id) => ({
    steamid: id,
    name: id,
    avatar: null,
    profilePrivacy: 'unknown',
    isViewer: id === page.viewerSteamId,
    wishlist: status('loading'),
    library: status(deps.settings.loadLibraries ? 'loading' : 'skipped'),
  }));
  // 1b. Your friends list (same origin, your login): marks friends, for the "Friends" preset.
  if (page.loggedIn && page.viewerSteamId) {
    const me = page.viewerSteamId;
    try {
      const res = await cache.cached(
        `friends:${me}`,
        TTL.members,
        async () => {
          const ids = parseFriendsPage(await deps.fetchText(`https://steamcommunity.com/profiles/${me}/friends/`));
          if (!ids) throw new Error('Steam showed no friends list (signed out?)');
          return ids;
        },
        force,
      );
      const friends = new Set(res.value);
      for (const m of snap.members) m.isFriend = friends.has(m.steamid);
      snap.viewer.friendsLoaded = true;
      log(`Your friends: ${friends.size}, ${snap.members.filter((m) => m.isFriend).length} of them in this group (${src(res)})`);
    } catch (e) {
      log(`Your friends list failed: ${errorText(e)}`);
    }
  }

  snap.phase = 'wishlists';
  snap.message = `Loading ${memberIds.length} members…`;
  push();

  // 2. Profiles (names, avatars).
  await mapLimit(snap.members, 6, async (m) => {
    try {
      const res = await cache.cached(`profile:${m.steamid}`, TTL.profile, async () => {
        const p = parseProfileXml(await deps.fetchText(`https://steamcommunity.com/profiles/${m.steamid}/?xml=1`));
        if (!p) throw new Error('profile unavailable');
        return p;
      }, force);
      m.name = res.value.name;
      m.avatar = res.value.avatar;
      m.profilePrivacy = res.value.privacy;
    } catch {
      /* keep the steamid as name */
    }
  });
  push();

  // 3. The viewer's own store data (owned + wishlist) via the background (needs store cookies).
  let viewer: ViewerStoreData = { loggedIn: false, owned: [], wishlist: [], ignored: [] };
  if (page.loggedIn) {
    try {
      const res = await cache.cached(`viewerStore2:${page.viewerSteamId}`, TTL.viewerStore, () => deps.bg({ type: 'viewerStore' }), force);
      viewer = res.value;
      log(`Your store data: ${viewer.loggedIn ? `${viewer.wishlist.length} wishlisted, ${viewer.owned.length} owned, ${viewer.ignored?.length ?? 'unknown'} ignored` : 'not signed in to the store'} (${src(res)})`);
    } catch (e) {
      log(`Your store data failed: ${errorText(e)}`);
    }
    // Steam's store web API token: the login route for friends-only wishlists and your categories.
    // Without it both come from Steam's wishlist pages instead. Never cached, never logs the token.
    try {
      const t = await deps.bg({ type: 'tokenStatus', fresh: force });
      log(
        t.ok
          ? 'Store web API token: retrieved'
          : `Store web API token: not available (${t.problem ?? 'unknown'}); reading wishlists and categories from Steam's wishlist pages`,
      );
    } catch (e) {
      log(`Store web API token: check failed: ${errorText(e)}`);
    }
  }

  // 3b. Your wishlist categories (Steam's own, only yours; needs your store login).
  let viewerCats: ViewerWishlistCategories | null = null;
  if (page.loggedIn && page.viewerSteamId && viewer.loggedIn) {
    const steamid = page.viewerSteamId;
    try {
      const res = await cache.cached(
        `wishlistCats:${steamid}`,
        TTL.viewerStore,
        () => deps.bg({ type: 'wishlistCategories', steamid, language: page.language, country: page.country }),
        force,
      );
      viewerCats = res.value;
      const sorted = viewerCats ? Object.keys(viewerCats.byApp).length : 0;
      log(
        viewerCats
          ? `Your wishlist categories: ${viewerCats.categories.length}${viewerCats.categories.length ? ` (${sorted} games sorted into them)` : ''} (${src(res)})`
          : 'Your wishlist categories: not available (store login missing)',
      );
    } catch (e) {
      log(`Your wishlist categories failed: ${errorText(e)}`);
    }
  }
  snap.wishlistCategories = viewerCats?.categories ?? [];

  // 3c. "Want to play" lists from the group's discussion of that name.
  const wants = new Map<SteamId, number[]>();
  if (deps.loadWants) {
    try {
      const thread = await deps.loadWants();
      if (thread) {
        const inGroup = new Set(memberIds);
        for (const [id, w] of thread.wants) if (inGroup.has(id)) wants.set(id, w.appids);
        snap.want = { state: 'ok', topicUrl: thread.topic.url, topicTitle: thread.topic.title, mine: (page.viewerSteamId && wants.get(page.viewerSteamId)) || [] };
        log(`Want to play: ${wants.size} members list ${new Set([...wants.values()].flat()).size} games in "${thread.topic.title}"`);
      } else {
        snap.want = { state: 'missing', mine: [] };
        log('Want to play: the group has no discussion titled "Want to play"');
      }
    } catch (e) {
      snap.want = { state: 'error', error: errorText(e), mine: [] };
      log(`Want to play failed: ${errorText(e)}`);
    }
  }

  // 4. Wishlists and libraries, per member.
  const wishlists = new Map<SteamId, WishlistEntry[]>();
  const libraries = new Map<SteamId, Map<number, number>>();
  let done = 0;

  await mapLimit(snap.members, 3, async (m) => {
    // Wishlist
    try {
      const res = await cache.cached<WishlistResult>(
        `wishlist:${m.steamid}`,
        TTL.wishlist,
        () => deps.bg({ type: 'wishlist', steamid: m.steamid, tryLogin: page.loggedIn }),
        force,
      );
      let { entries, via } = res.value;
      let viaFinal: SourceStatus['via'] = via ?? undefined;
      if (!entries.length && m.isViewer && viewer.wishlist.length) {
        entries = viewer.wishlist.map((appid) => ({ appid, addedAt: 0 }));
        viaFinal = 'store';
      }
      if (entries.length) {
        wishlists.set(m.steamid, entries);
        m.wishlist = status('ok', { count: entries.length, via: viaFinal, fetchedAt: res.fetchedAt, stale: res.stale, error: res.error });
      } else {
        m.wishlist = status('hidden', {
          fetchedAt: res.fetchedAt,
          error: page.loggedIn
            ? `Steam returned no wishlist, even with your login: private, friends-only (and you are not friends), or empty.${res.value.note ? ` (${res.value.note})` : ''}`
            : 'Steam returned no wishlist: private, friends-only or empty. Sign in to Steam to try with your login.',
        });
      }
    } catch (e) {
      m.wishlist = status('error', { error: errorText(e) });
    }

    // Library
    if (deps.settings.loadLibraries) {
      if (m.isViewer && viewer.loggedIn) {
        libraries.set(m.steamid, new Map(viewer.owned.map((a) => [a, 0])));
        m.library = status('ok', { count: viewer.owned.length, via: 'store', fetchedAt: now() });
      } else if (!page.loggedIn) {
        m.library = status('signin', { error: 'Libraries load only while you are signed in to Steam.' });
      } else {
        try {
          const res = await cache.cached<[number, number][] | null>(
            `library:${m.steamid}`,
            TTL.library,
            async () => {
              const games = parseOwnedGamesPage(await deps.fetchText(`https://steamcommunity.com/profiles/${m.steamid}/games/?tab=all`));
              return games ? games.map((g) => [g.appid, g.playtime] as [number, number]) : null;
            },
            force,
          );
          if (res.value && res.value.length) {
            libraries.set(m.steamid, new Map(res.value));
            m.library = status('ok', { count: res.value.length, via: 'login', fetchedAt: res.fetchedAt, stale: res.stale, error: res.error });
          } else {
            m.library = status('hidden', { fetchedAt: res.fetchedAt, error: 'Steam showed no games: game details are private or friends-only.' });
          }
        } catch (e) {
          m.library = status('error', { error: errorText(e) });
        }
      }
    }

    done++;
    const st = (s: SourceStatus) => (s.state === 'ok' ? `${s.count} (${s.via}${s.stale ? ', stale' : ''})` : `${s.state}${s.error ? `: ${s.error}` : ''}`);
    log(`${m.name}: wishlist ${st(m.wishlist)} · library ${st(m.library)}`);
    snap.message = `Loaded ${done} of ${snap.members.length} members…`;
    push();
  });

  // 5. Store details for every game on a wishlist, a "Want to play" list or in a library (cached per app).
  const appids = unionAppids(wishlists, wants, libraries);
  snap.phase = 'details';
  snap.message = `Loading details for ${appids.length} games…`;
  push();

  // "app4": entries carry 20 tags, the co-op flag and planned release dates; older entries are ignored.
  const keyOf = (appid: number) => `app4:${page.language}:${page.country ?? 'auto'}:${appid}`;
  const games = new Map<number, GameInfo>();
  const cachedApps = await cache.getMany<GameInfo>(appids.map(keyOf));
  const missing: number[] = [];
  for (const appid of appids) {
    const hit = cachedApps.get(keyOf(appid));
    if (hit) games.set(appid, hit.v);
    if (!hit || force || now() - hit.t >= TTL.storeItem) missing.push(appid);
  }
  if (missing.length) {
    const t = now();
    try {
      const fresh = await deps.bg({ type: 'storeItems', appids: missing, language: page.language, country: page.country });
      for (const g of fresh) games.set(g.appid, g);
      await cache.setMany(new Map(fresh.map((g) => [keyOf(g.appid), g])));
      log(`Game details: ${appids.length} games, ${appids.length - missing.length} from cache, ${missing.length} from Steam in ${now() - t} ms`);
    } catch (e) {
      snap.error = `Some game details could not be refreshed: ${errorText(e)}`;
      log(snap.error);
    }
  } else {
    log(`Game details: ${appids.length} games, all from cache`);
  }

  // 6. Rows (shown right away; co-op counts fill in afterwards).
  snap.rows = buildRows({ members: snap.members, wishlists, libraries, games, viewer, viewerCategories: viewerCats?.byApp, wants });
  for (const r of snap.rows) if (!r.info.coopFlag) r.coop = null;
  snap.phase = 'done';
  const visible = snap.members.filter((m) => m.wishlist.state === 'ok').length;
  snap.message = `${snap.rows.length} games from the wishlists, libraries and "Want to play" lists of ${snap.members.length} members`;
  snap.updatedAt = now();

  // 7. Co-op player counts: only what's cached here; the list looks up the games it shows (lookupCoop).
  const coopRows = snap.rows.filter((r) => r.info.coopFlag);
  const cachedCoop = await cache.getMany<CoopInfo | null>(coopRows.map((r) => coopKey(r.info.appid)));
  let fromCache = 0;
  for (const r of coopRows) {
    const hit = cachedCoop.get(coopKey(r.info.appid));
    // Expired entries count as missing; the list looks them up again when it shows them.
    if (hit && now() - hit.t < TTL.coop) {
      r.coop = hit.v ?? steamOnlyCoop();
      fromCache++;
    }
  }
  log(`Co-op: ${coopRows.length} games Steam lists as co-op, ${fromCache} counts from the local cache; the rest load when shown`);
  log(`Done in ${((now() - t0) / 1000).toFixed(1)} s: ${snap.rows.length} games`);
  push();
  return snap;
}

/** "coop2": lookups fall back to title search and the website; older "not listed" results are retried. */
const COOP_PREFIX = 'coop2:';
const coopKey = (appid: number) => `${COOP_PREFIX}${appid}`;

/**
 * Looks up co-op counts on co-optimus for these games (the ones the list shows that have none yet),
 * in small batches; `onBatch` gets each batch's results (null = co-optimus has no entry).
 */
export async function lookupCoop(
  deps: Pick<LoaderDeps, 'bg' | 'cache'>,
  items: { appid: number; name: string }[],
  log: (line: string) => void,
  onBatch: (found: Map<number, CoopInfo>, failed: number[]) => void,
): Promise<void> {
  for (let i = 0; i < items.length; i += COOP_CHUNK) {
    const batch = items.slice(i, i + COOP_CHUNK);
    try {
      const res = await deps.bg({ type: 'coop', items: batch });
      for (const line of res.trace) log(`Co-op ${line}`);
      const found = new Map<number, CoopInfo>();
      const fresh = new Map<string, CoopInfo | null>();
      for (const { appid } of batch) {
        if (appid in res.found) {
          found.set(appid, res.found[appid] ?? steamOnlyCoop());
          fresh.set(coopKey(appid), res.found[appid]);
        }
      }
      await deps.cache.setMany(fresh);
      if (res.failed.length) log(`Co-op: ${res.failed.length} lookups failed: ${res.lastError ?? 'unknown error'}`);
      onBatch(found, res.failed);
    } catch (e) {
      log(`Co-op lookups failed: ${errorText(e)}`);
      onBatch(new Map(), batch.map((b) => b.appid));
    }
  }
}

/** Forgets every cached co-op count; returns how many. */
export function clearCoopCache(cache: Cache): Promise<number> {
  return cache.removePrefix(COOP_PREFIX);
}

export function steamOnlyCoop(): CoopInfo {
  return { source: 'steam', online: 0, local: 0, lan: 0, splitscreen: false, dropIn: false, campaign: false, url: null };
}

export async function loadTags(deps: Pick<LoaderDeps, 'bg' | 'cache' | 'page'>): Promise<Record<number, string>> {
  try {
    return (await deps.cache.cached(`tags:${deps.page.language}`, TTL.tags, () => deps.bg({ type: 'tags', language: deps.page.language }))).value;
  } catch {
    return {};
  }
}
