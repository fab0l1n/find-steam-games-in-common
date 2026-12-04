/**
 * Background-worker side: every request that needs extension privileges (cross-site cookies for
 * store.steampowered.com, the viewer's web API token) runs here. The token never leaves this module.
 */
import {
  COOPTIMUS_SITE,
  coOptimusNameUrl,
  coOptimusUrl,
  coopLabel,
  findSiteGamePath,
  parseCoOptimus,
  parseCoOptimusByName,
  parseSiteGamePage,
  slugify,
} from './coop';
import type { CoopInfo, ViewerWishlistCategories, WishlistEntry } from './types';
import type { BgRequest, BgResponseMap, CoopResult, WishlistResult } from './messages';
import { mapLimit } from './util';
import {
  GET_ITEMS_BATCH,
  buildGetItemsUrl,
  chunk,
  mapGetItemsResponse,
  parseUserData,
  parseWishlistCategories,
  parseWishlistItemCategories,
  readWishlistPage,
  type WishlistPage,
  parseWishlistResponse,
} from './steam/store';

type Fetch = typeof fetch;

/** How long a fetched wishlist page is reused (the wishlist and categories steps of one load). */
const PAGE_MEMO_MS = 60 * 1000;

const TOKEN_TTL_MS = 30 * 60 * 1000;
/** Parallel requests to the co-optimus API. They publish no limit; keep it light. */
const COOPTIMUS_CONCURRENCY = 2;
/** co-optimus.com's robots.txt asks crawlers for 1 s between requests; we honour it for the website. */
const SITE_DELAY_MS = 1000;
/** Wishlist pages for the category lookup (Steam's own page asks for fewer; 500 worked for 178 games). */
const WISHLIST_PAGE_SIZE = 500;
const WISHLIST_MAX_PAGES = 20;

export function createBackgroundHandlers(
  fetchImpl: Fetch = (input, init) => fetch(input, init),
  opts: { siteDelayMs?: number } = {},
) {
  let token: { value: string | null; at: number } | null = null;
  const pages = new Map<string, { at: number; page: WishlistPage & { entries: WishlistEntry[] } }>();
  const siteDelay = opts.siteDelayMs ?? SITE_DELAY_MS;

  /** Website requests run one at a time, at least `siteDelay` apart. */
  let siteChain: Promise<unknown> = Promise.resolve();
  let siteNextAt = 0;
  function siteFetch(url: string): Promise<Response> {
    const run = siteChain.then(async () => {
      const wait = siteNextAt - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      siteNextAt = Date.now() + siteDelay;
      return fetchImpl(url, { credentials: 'include' });
    });
    siteChain = run.catch(() => undefined);
    return run;
  }

  async function text(res: Response, what: string): Promise<string> {
    if (!res.ok) throw new Error(`${what}: HTTP ${res.status}`);
    return res.text();
  }

  /** API by AppID → API by name → website (verified by the Steam link on the game page). */
  async function lookupCoop(appid: number, name: string, trace: string[]): Promise<CoopInfo | null> {
    const label = `${appid} ${name}`;
    const byId = parseCoOptimus(await text(await fetchImpl(coOptimusUrl(appid), { credentials: 'omit' }), 'API'), appid);
    if (byId) {
      trace.push(`${label}: API by AppID → ${coopLabel(byId)}`);
      return byId;
    }
    if (name) {
      const byName = parseCoOptimusByName(await text(await fetchImpl(coOptimusNameUrl(name), { credentials: 'omit' }), 'API name search'), name);
      if (byName) {
        trace.push(`${label}: API by name → ${coopLabel(byName)}`);
        return byName;
      }
    }
    const slug = slugify(name);
    if (!slug) {
      trace.push(`${label}: not in the API, no title to search the website`);
      return null;
    }
    const related = await siteFetch(`${COOPTIMUS_SITE}/related-news/${slug}`);
    const path = related.status === 404 ? null : findSiteGamePath(await text(related, 'website'), slug);
    if (!path) {
      trace.push(`${label}: not in the API; website has no page for "${slug}"`);
      return null;
    }
    const url = COOPTIMUS_SITE + path;
    const page = parseSiteGamePage(await text(await siteFetch(url), 'website game page'), appid, url);
    if (page.steamId != null && page.steamId !== appid) {
      trace.push(`${label}: website ${path} belongs to Steam app ${page.steamId}, ignored`);
      return null;
    }
    trace.push(`${label}: website ${path} → ${page.coop ? coopLabel(page.coop) : 'no co-op counts on the page'}`);
    return page.coop;
  }

  async function getJson(url: string, init?: RequestInit): Promise<unknown> {
    const res = await fetchImpl(url, init);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
    return res.json();
  }

  /** Why the last token request gave none (for the debug log; never the token itself). */
  let tokenProblem = '';

  /** The viewer's store web API token (null when logged out). Same source Steam's own pages use. */
  async function webApiToken(forceRefresh = false): Promise<string | null> {
    if (!forceRefresh && token && Date.now() - token.at < TOKEN_TTL_MS) return token.value;
    try {
      const j = (await getJson('https://store.steampowered.com/pointssummary/ajaxgetasyncconfig', {
        credentials: 'include',
        cache: 'no-store',
      })) as { success?: number | boolean; data?: Record<string, unknown> };
      const v = j?.data?.webapi_token;
      token = { value: typeof v === 'string' && v ? v : null, at: Date.now() };
      tokenProblem = token.value ? '' : `no token in the store's answer (success: ${String(j?.success)})`;
    } catch (e) {
      token = { value: null, at: Date.now() };
      tokenProblem =
        e instanceof SyntaxError
          ? 'the store answered with a web page instead of JSON (endpoint changed, or not signed in)'
          : e instanceof Error
            ? e.message
            : String(e);
    }
    return token.value;
  }

  async function wishlist(steamid: string, tryLogin: boolean): Promise<WishlistResult> {
    const base = 'https://api.steampowered.com/IWishlistService/GetWishlist/v1/';
    const anon = parseWishlistResponse(await getJson(`${base}?steamid=${steamid}`, { credentials: 'omit' }));
    if (anon.length > 0) return { entries: anon, via: 'public', loginAvailable: false };
    if (!tryLogin) return { entries: [], via: null, loginAvailable: false };

    // 1. GetWishlist with the viewer's store token.
    const notes: string[] = [];
    let t = await webApiToken();
    if (t) {
      const call = (tok: string) =>
        fetchImpl(`${base}?steamid=${steamid}&access_token=${encodeURIComponent(tok)}`, { credentials: 'omit' });
      let res: Response | null = await call(t);
      if (res.status === 401 || res.status === 403) {
        t = await webApiToken(true);
        res = t ? await call(t) : null;
      }
      if (res && res.ok) {
        const entries = parseWishlistResponse(await res.json());
        if (entries.length) return { entries, via: 'login', loginAvailable: true };
        notes.push('API with your login: empty');
      } else {
        notes.push(res ? `API with your login: HTTP ${res.status}` : `store token: ${tokenProblem || 'none'}`);
      }
    } else {
      notes.push(`store token: ${tokenProblem || 'none'}`);
    }

    // 2. Steam's own wishlist page, which shows friends-only wishlists to friends (session cookie).
    const page = await wishlistPage(steamid);
    notes.push(`wishlist page: ${page.note}`);
    return { entries: page.entries, via: page.entries.length ? 'login' : null, loginAvailable: true, note: notes.join('; ') };
  }

  /** The list embedded in the viewer's view of store.steampowered.com/wishlist/profiles/<id>/; [] on failure. */
  async function wishlistPage(steamid: string): Promise<WishlistPage & { entries: WishlistEntry[] }> {
    // The viewer's own page serves both their wishlist and their categories; fetch it once per load.
    const hit = pages.get(steamid);
    if (hit && Date.now() - hit.at < PAGE_MEMO_MS) return hit.page;
    const page = await fetchWishlistPage(steamid);
    pages.set(steamid, { at: Date.now(), page });
    return page;
  }

  async function fetchWishlistPage(steamid: string): Promise<WishlistPage & { entries: WishlistEntry[] }> {
    const url = `https://store.steampowered.com/wishlist/profiles/${steamid}/`;
    const fail = (note: string) => ({ entries: [], categories: null, byApp: {}, note });
    try {
      const res = await fetchImpl(url, { credentials: 'include', cache: 'no-store' });
      const moved = res.redirected && res.url ? ` (redirected to ${new URL(res.url).pathname})` : '';
      if (!res.ok) return fail(`HTTP ${res.status}${moved}`);
      const r = readWishlistPage(await res.text(), steamid);
      return { ...r, entries: r.entries ?? [], note: r.note + moved };
    } catch (e) {
      return fail(`failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** GET with the viewer's token, renewing it once if Steam rejects it; null when not signed in. */
  async function withToken(url: (tok: string) => string, what: string): Promise<unknown | null> {
    let t = await webApiToken();
    if (!t) return null;
    let res = await fetchImpl(url(t), { credentials: 'omit' });
    if (res.status === 401 || res.status === 403) {
      t = await webApiToken(true);
      if (!t) return null;
      res = await fetchImpl(url(t), { credentials: 'omit' });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${what}`);
    return res.json();
  }

  /** The viewer's wishlist categories and which games are in them (only the token owner's own). */
  async function wishlistCategories(steamid: string, language: string, country: string | null): Promise<ViewerWishlistCategories | null> {
    const api = 'https://api.steampowered.com/IWishlistService/';
    const enc = encodeURIComponent;
    const cats = await withToken((t) => `${api}GetWishlistCategories/v1/?steamid=${steamid}&access_token=${enc(t)}`, 'GetWishlistCategories');
    if (cats == null) {
      // No store token (Steam stopped handing it out): your own wishlist page carries the same data.
      const page = await wishlistPage(steamid);
      return page.categories ? { categories: page.categories, byApp: page.byApp } : null;
    }
    const categories = parseWishlistCategories(cats);
    const byApp: Record<number, string[]> = {};
    if (!categories.length) return { categories, byApp };
    const context = country ? { language, country_code: country } : { language };
    // Page until Steam returns an empty page (it may cap the page size below ours).
    for (let start = 0, page = 0; page < WISHLIST_MAX_PAGES; page++) {
      const input = { steamid, context, start_index: start, page_size: WISHLIST_PAGE_SIZE };
      const json = await withToken(
        (t) => `${api}GetWishlistSortedFiltered/v1/?access_token=${enc(t)}&input_json=${enc(JSON.stringify(input))}`,
        'GetWishlistSortedFiltered',
      );
      const { count, byApp: part } = parseWishlistItemCategories(json);
      Object.assign(byApp, part);
      if (count === 0) break;
      start += count;
    }
    return { categories, byApp };
  }

  async function coop(items: { appid: number; name: string }[]): Promise<CoopResult> {
    const result: CoopResult = { found: {}, failed: [], trace: [] };
    await mapLimit(items, COOPTIMUS_CONCURRENCY, async ({ appid, name }) => {
      try {
        result.found[appid] = await lookupCoop(appid, name, result.trace);
      } catch (e) {
        result.failed.push(appid);
        result.lastError = e instanceof Error ? e.message : String(e);
        result.trace.push(`${appid} ${name}: failed (${result.lastError})`);
      }
    });
    return result;
  }

  async function handle<K extends BgRequest['type']>(req: Extract<BgRequest, { type: K }>): Promise<BgResponseMap[K]>;
  async function handle(req: BgRequest): Promise<BgResponseMap[BgRequest['type']]> {
    switch (req.type) {
      case 'viewerStore': {
        const json = await getJson(`https://store.steampowered.com/dynamicstore/userdata/?t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        return parseUserData(json);
      }
      case 'wishlist':
        return wishlist(req.steamid, req.tryLogin);
      case 'storeItems': {
        const out = [];
        for (const batch of chunk(req.appids, GET_ITEMS_BATCH)) {
          const json = await getJson(buildGetItemsUrl(batch, req.language, req.country), { credentials: 'omit' });
          out.push(...mapGetItemsResponse(json, batch));
        }
        return out;
      }
      case 'coop':
        return coop(req.items);
      case 'tokenStatus': {
        const ok = (await webApiToken(req.fresh)) != null;
        return ok ? { ok } : { ok, problem: tokenProblem || 'unknown' };
      }
      case 'wishlistCategories':
        return wishlistCategories(req.steamid, req.language, req.country);
      case 'tags': {
        const json = (await getJson(
          `https://store.steampowered.com/tagdata/populartags/${encodeURIComponent(req.language)}`,
          { credentials: 'omit' },
        )) as { tagid: number; name: string }[];
        const map: Record<number, string> = {};
        for (const t of json ?? []) map[t.tagid] = t.name;
        return map;
      }
    }
  }

  return { handle };
}
