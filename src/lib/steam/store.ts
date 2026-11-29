/** Steam store data: request builders and mappers for IStoreBrowseService/GetItems and friends. */
import type { GameInfo, PriceInfo, ReviewSummary, ViewerStoreData, WishlistCategory, WishlistEntry } from '../types';

export const STORE_ASSET_BASE = 'https://shared.akamai.steamstatic.com/store_item_assets/';
export const GET_ITEMS_BATCH = 200;
/** Steam store categories: 9 Co-op, 38 Online Co-op, 48 LAN Co-op, 39 Shared/Split Screen Co-op. */
export const COOP_CATEGORIES = new Set([9, 38, 48, 39]);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "3 Aug, 2023" — the format Steam search uses. */
export function formatReleaseDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
}

export function buildGetItemsUrl(appids: number[], language: string, country: string | null): string {
  const input = {
    ids: appids.map((appid) => ({ appid })),
    context: { language, ...(country ? { country_code: country } : {}) },
    data_request: {
      include_assets: true,
      include_release: true,
      include_platforms: true,
      include_reviews: true,
      include_basic_info: true,
      include_screenshots: true,
      include_tag_count: 20,
    },
  };
  return (
    'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' +
    encodeURIComponent(JSON.stringify(input))
  );
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/* Raw GetItems item, only the fields we read. */
interface RawStoreItem {
  appid?: number;
  id?: number;
  success?: number;
  visible?: boolean;
  name?: string;
  type?: number;
  is_free?: boolean;
  store_url_path?: string;
  tagids?: number[];
  assets?: { asset_url_format?: string; small_capsule?: string; header?: string };
  release?: {
    steam_release_date?: number;
    is_coming_soon?: boolean;
    custom_release_date_message?: string;
    coming_soon_display?: string;
  };
  platforms?: {
    windows?: boolean;
    mac?: boolean;
    steamos_linux?: boolean;
    linux?: boolean;
    steam_deck_compat_category?: number;
  };
  reviews?: {
    summary_filtered?: {
      review_score?: number;
      review_score_label?: string;
      percent_positive?: number;
      review_count?: number;
    };
  };
  best_purchase_option?: {
    formatted_final_price?: string;
    formatted_original_price?: string;
    discount_pct?: number;
    final_price_in_cents?: string | number;
    hide_discount_pct_for_compliance?: boolean;
  };
  basic_info?: { short_description?: string };
  categories?: { supported_player_categoryids?: number[] };
  screenshots?: { all_ages_screenshots?: { filename?: string }[] };
}

function assetUrl(fmt: string | undefined, file: string | undefined): string | null {
  if (!fmt || !file) return null;
  return STORE_ASSET_BASE + fmt.replace('${FILENAME}', file);
}

function mapReview(raw: RawStoreItem['reviews']): ReviewSummary | null {
  const s = raw?.summary_filtered;
  if (!s || !s.review_count) return null;
  return {
    score: s.review_score ?? 0,
    label: s.review_score_label ?? '',
    percent: s.percent_positive ?? 0,
    count: s.review_count ?? 0,
  };
}

function mapPrice(raw: RawStoreItem): PriceInfo | null {
  if (raw.is_free) return { isFree: true, final: 'Free', original: null, discountPct: 0, finalCents: 0 };
  const p = raw.best_purchase_option;
  if (!p || !p.formatted_final_price) return null;
  const pct = p.hide_discount_pct_for_compliance ? 0 : p.discount_pct ?? 0;
  return {
    isFree: false,
    final: p.formatted_final_price,
    original: pct > 0 ? p.formatted_original_price ?? null : null,
    discountPct: pct,
    finalCents: p.final_price_in_cents != null ? Number(p.final_price_in_cents) : null,
  };
}

/**
 * Release info the way Steam search shows it. Unreleased games can carry a planned date shown as a
 * full date, month ("December 2026"), quarter ("Q4 2026") or year ("2026"); those keep `releaseDate`
 * (for sorting and the year filter). Text-only ones ("To be announced", "Coming soon") get null.
 */
export function mapRelease(rel: NonNullable<RawStoreItem['release']>, available: boolean): { releaseDate: number | null; releaseText: string; comingSoon: boolean } {
  const date = rel.steam_release_date ?? null;
  if (!rel.is_coming_soon) {
    if (date) return { releaseDate: date, releaseText: formatReleaseDate(date), comingSoon: false };
    return { releaseDate: null, releaseText: rel.custom_release_date_message || (available ? 'Coming soon' : ''), comingSoon: available };
  }
  if (date) {
    const d = new Date(date * 1000);
    const y = d.getUTCFullYear();
    switch (rel.coming_soon_display) {
      case 'date_full':
        return { releaseDate: date, releaseText: formatReleaseDate(date), comingSoon: true };
      case 'date_month':
        return { releaseDate: date, releaseText: `${MONTHS_LONG[d.getUTCMonth()]} ${y}`, comingSoon: true };
      case 'date_quarter':
        return { releaseDate: date, releaseText: `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${y}`, comingSoon: true };
      case 'date_year':
        return { releaseDate: date, releaseText: `${y}`, comingSoon: true };
    }
  }
  return {
    releaseDate: null,
    releaseText: rel.custom_release_date_message || (rel.coming_soon_display === 'text_tba' ? 'To be announced' : 'Coming soon'),
    comingSoon: true,
  };
}

/** Maps one GetItems entry. `appid` is used when Steam returns an unavailable stub. */
export function mapStoreItem(raw: RawStoreItem, appid: number): GameInfo {
  const id = raw.appid ?? raw.id ?? appid;
  const available = raw.success === 1 && raw.visible !== false && !!raw.name;
  const { releaseDate, releaseText, comingSoon } = mapRelease(raw.release ?? {}, available);
  const fmt = raw.assets?.asset_url_format;
  const p = raw.platforms ?? {};
  return {
    appid: id,
    available,
    name: available ? (raw.name as string) : `App ${id} (not on the store)`,
    type: raw.type ?? 0,
    storeUrl: `https://store.steampowered.com/${raw.store_url_path || `app/${id}`}`,
    capsule: assetUrl(fmt, raw.assets?.small_capsule),
    header: assetUrl(fmt, raw.assets?.header),
    releaseDate,
    releaseText,
    comingSoon,
    review: mapReview(raw.reviews),
    price: mapPrice(raw),
    platforms: {
      windows: !!p.windows,
      mac: !!p.mac,
      linux: !!(p.steamos_linux || p.linux),
      deck: p.steam_deck_compat_category ?? 0,
    },
    tagids: raw.tagids ?? [],
    screenshots: (raw.screenshots?.all_ages_screenshots ?? [])
      .slice(0, 4)
      .map((s) => (s.filename ? STORE_ASSET_BASE + s.filename : ''))
      .filter(Boolean),
    shortDescription: raw.basic_info?.short_description ?? '',
    coopFlag: (raw.categories?.supported_player_categoryids ?? []).some((c) => COOP_CATEGORIES.has(c)),
  };
}

/** Maps a GetItems response; every requested appid gets an entry (unavailable stubs included). */
export function mapGetItemsResponse(json: unknown, requested: number[]): GameInfo[] {
  const items = ((json as { response?: { store_items?: RawStoreItem[] } })?.response?.store_items ?? []) as RawStoreItem[];
  const byId = new Map<number, RawStoreItem>();
  for (const it of items) {
    const id = it.appid ?? it.id;
    if (typeof id === 'number') byId.set(id, it);
  }
  return requested.map((appid) => mapStoreItem(byId.get(appid) ?? {}, appid));
}

/** Parses IWishlistService/GetWishlist. An empty `{"response":{}}` means private or empty. */
export function parseWishlistResponse(json: unknown): WishlistEntry[] {
  const items = (json as { response?: { items?: { appid?: number; date_added?: number }[] } })?.response?.items ?? [];
  return items
    .filter((i) => typeof i.appid === 'number')
    .map((i) => ({ appid: i.appid as number, addedAt: i.date_added ?? 0 }));
}

/** Parses store.steampowered.com/dynamicstore/userdata/. */
export function parseUserData(json: unknown): Required<ViewerStoreData> {
  const j = (json ?? {}) as {
    rgOwnedApps?: number[];
    rgWishlist?: number[];
    rgOwnedPackages?: number[];
    rgIgnoredApps?: Record<string, number> | number[];
  };
  const owned = Array.isArray(j.rgOwnedApps) ? j.rgOwnedApps : [];
  const wishlist = Array.isArray(j.rgWishlist) ? j.rgWishlist : [];
  const packages = Array.isArray(j.rgOwnedPackages) ? j.rgOwnedPackages : [];
  // { "<appid>": reason } (0 = not interested, 2 = played it on another platform); [] when there are
  // none. Steam's own "hide ignored" treats every reason alike, and so do we.
  const ig = j.rgIgnoredApps;
  const ignored = Array.isArray(ig)
    ? ig.filter((a) => Number.isInteger(a))
    : ig && typeof ig === 'object'
      ? Object.keys(ig).map(Number).filter((a) => Number.isInteger(a) && a > 0)
      : [];
  // Logged-out responses carry empty arrays; any owned package/app or wishlist entry means a session.
  return { loggedIn: owned.length + wishlist.length + packages.length + ignored.length > 0, owned, wishlist, ignored };
}

/** IWishlistService/GetWishlistCategories: the categories of the token owner's wishlist. */
export function parseWishlistCategories(json: unknown): WishlistCategory[] {
  const list = (json as { response?: { categories?: unknown } } | null)?.response?.categories;
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && typeof c === 'object' && (c as { categoryid?: unknown }).categoryid != null)
    .map((c) => {
      const { categoryid, name } = c as { categoryid: unknown; name?: unknown };
      return { id: String(categoryid), name: typeof name === 'string' && name ? name : `Category ${String(categoryid)}` };
    });
}

/**
 * IWishlistService/GetWishlistSortedFiltered (one page): appid → category ids. The plain GetWishlist
 * call doesn't include categories; this one, used by Steam's own wishlist page, does.
 */
export function parseWishlistItemCategories(json: unknown): { count: number; byApp: Record<number, string[]> } {
  const items = (json as { response?: { items?: unknown } } | null)?.response?.items;
  const byApp: Record<number, string[]> = {};
  if (!Array.isArray(items)) return { count: 0, byApp };
  for (const it of items as { appid?: unknown; category_ids?: unknown }[]) {
    if (Number.isInteger(it?.appid) && Array.isArray(it.category_ids) && it.category_ids.length) {
      byApp[it.appid as number] = it.category_ids.map(String);
    }
  }
  return { count: items.length, byApp };
}
