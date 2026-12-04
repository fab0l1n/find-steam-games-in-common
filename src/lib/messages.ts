/** Typed messages between the content script and the background worker. */
import type { CoopInfo, GameInfo, ViewerStoreData, ViewerWishlistCategories, WishlistEntry } from './types';

export type BgRequest =
  | { type: 'viewerStore' }
  | { type: 'wishlist'; steamid: string; tryLogin: boolean }
  | { type: 'storeItems'; appids: number[]; language: string; country: string | null }
  | { type: 'tags'; language: string }
  | { type: 'coop'; items: { appid: number; name: string }[] }
  /** The viewer's own wishlist categories (needs their store login). */
  | { type: 'wishlistCategories'; steamid: string; language: string; country: string | null }
  /** Whether Steam's store hands out the viewer's web API token (for the debug log; never the token). */
  | { type: 'tokenStatus'; fresh: boolean };

export interface CoopResult {
  /** appid -> counts, or null when co-optimus doesn't list it. */
  found: Record<number, CoopInfo | null>;
  /** appids whose lookup failed (not cached, retried next time). */
  failed: number[];
  lastError?: string;
  /** One line per app describing which source answered (for the debug log). */
  trace: string[];
}

export interface WishlistResult {
  entries: WishlistEntry[];
  /** 'public' = keyless call worked, 'login' = needed the viewer's Steam login, null = nothing visible. */
  via: 'public' | 'login' | null;
  /** Whether a logged-in attempt was possible (viewer signed in to the store). */
  loginAvailable: boolean;
  /** What the wishlist-page fallback saw, for the debug log. */
  note?: string;
}

export type BgResponseMap = {
  viewerStore: ViewerStoreData;
  wishlist: WishlistResult;
  storeItems: GameInfo[];
  tags: Record<number, string>;
  coop: CoopResult;
  /** null: not signed in to the store. */
  wishlistCategories: ViewerWishlistCategories | null;
  tokenStatus: { ok: boolean; problem?: string };
};

export type BgEnvelope<T> = { ok: true; data: T } | { ok: false; error: string };
