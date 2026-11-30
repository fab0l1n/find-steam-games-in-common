/** Shared data model. Everything here is plain data so it can cross the extension message boundary. */

export type SteamId = string;

/** Load state of one data source (wishlist or library) for one member. */
export type SourceState =
  | 'loading'
  | 'ok'
  /** Steam returned nothing: private / friends-only, or genuinely empty. */
  | 'hidden'
  /** Needs the viewer to be signed in to Steam. */
  | 'signin'
  | 'error'
  /** Not requested (e.g. library loading switched off). */
  | 'skipped';

export interface SourceStatus {
  state: SourceState;
  count?: number;
  /** How the data was obtained. */
  via?: 'public' | 'login' | 'store';
  fetchedAt?: number;
  /** Served from cache because the refresh failed. */
  stale?: boolean;
  error?: string;
}

export interface Member {
  steamid: SteamId;
  name: string;
  avatar: string | null;
  profilePrivacy: 'public' | 'friendsonly' | 'private' | 'unknown';
  isViewer: boolean;
  /** On your Steam friends list (undefined until your friends list has loaded). */
  isFriend?: boolean;
  wishlist: SourceStatus;
  library: SourceStatus;
}

export interface WishlistEntry {
  appid: number;
  /** Unix seconds; 0 when unknown (e.g. taken from the viewer's store data). */
  addedAt: number;
}

export interface OwnedGame {
  appid: number;
  name: string;
  /** Minutes. */
  playtime: number;
}

/** Steam store item type (EStoreAppType). */
export const StoreAppType = {
  Game: 0,
  Demo: 1,
  Mod: 2,
  Movie: 3,
  Dlc: 4,
  Guide: 5,
  Software: 6,
  Video: 7,
  Series: 8,
  Episode: 9,
  Hardware: 10,
  Music: 11,
  Beta: 12,
  Tool: 13,
  Advertising: 14,
} as const;

export interface ReviewSummary {
  /** 1 (overwhelmingly negative) .. 9 (overwhelmingly positive); 0 = no score. */
  score: number;
  label: string;
  percent: number;
  count: number;
}

export interface PriceInfo {
  isFree: boolean;
  final: string | null;
  original: string | null;
  discountPct: number;
  /** For sorting, in the currency's minor unit. */
  finalCents: number | null;
}

/** Compact, display-ready store data for one app. */
export interface GameInfo {
  appid: number;
  available: boolean;
  name: string;
  type: number;
  storeUrl: string;
  capsule: string | null;
  header: string | null;
  /** Unix seconds; null when unreleased. */
  releaseDate: number | null;
  releaseText: string;
  comingSoon: boolean;
  review: ReviewSummary | null;
  price: PriceInfo | null;
  platforms: { windows: boolean; mac: boolean; linux: boolean; deck: number };
  tagids: number[];
  screenshots: string[];
  shortDescription: string;
  /** Steam lists a co-op category (Co-op, Online/LAN/Split Screen Co-op). */
  coopFlag: boolean;
}

/** Co-op player counts. `source: 'steam'` = Steam says co-op but co-optimus has no entry (counts 0). */
export interface CoopInfo {
  source: 'co-optimus' | 'steam';
  online: number;
  local: number;
  lan: number;
  splitscreen: boolean;
  dropIn: boolean;
  campaign: boolean;
  url: string | null;
}

/** One of the viewer's own wishlist categories (Steam, since July 2026). */
export interface WishlistCategory {
  id: string;
  name: string;
}

export interface ViewerWishlistCategories {
  categories: WishlistCategory[];
  /** appid → category ids, for the viewer's wishlist games that have any. */
  byApp: Record<number, string[]>;
}

export interface ViewerStoreData {
  loggedIn: boolean;
  owned: number[];
  wishlist: number[];
  /** Games you ignore on Steam (any reason). Missing in data cached before v0.1.18. */
  ignored?: number[];
}

export interface GameRow {
  info: GameInfo;
  wishlistedBy: { steamid: SteamId; addedAt: number }[];
  /** Playtime in minutes (0 when unknown, e.g. the viewer's own store data). */
  ownedBy: { steamid: SteamId; playtime: number }[];
  /** Members who listed the game in the group's "Want to play" discussion. */
  wantedBy: SteamId[];
  viewerOwns: boolean;
  viewerWishlisted: boolean;
  /** You listed it as "Want to play". */
  viewerWants: boolean;
  /** You ignore this game on Steam (store "Ignore" button). */
  viewerIgnored: boolean;
  /** Your wishlist categories for this game (empty or missing: uncategorized / not on your wishlist). */
  viewerCategories?: string[];
  /** undefined = not looked up (yet), null = not a co-op game. */
  coop?: CoopInfo | null;
}

export interface LoadSnapshot {
  phase: 'members' | 'wishlists' | 'details' | 'done' | 'error';
  message: string;
  groupName: string;
  members: Member[];
  rows: GameRow[];
  viewer: { steamid: SteamId | null; loggedIn: boolean; friendsLoaded?: boolean };
  updatedAt: number | null;
  error?: string;
  /** Co-op lookups for co-op games, filled in after the list is shown. */
  coopProgress?: { done: number; total: number; failed: number };
  /** The viewer's own wishlist categories (empty: none, or couldn't be read). */
  wishlistCategories?: WishlistCategory[];
  /** The group's "Want to play" discussion. */
  want?: WantStatus;
}

export interface WantStatus {
  /** ok: read; missing: the group has no "Want to play" discussion; error: it couldn't be read. */
  state: 'ok' | 'missing' | 'error';
  topicUrl?: string;
  topicTitle?: string;
  error?: string;
  /** Your list, in order (empty when you have none). */
  mine: number[];
}
