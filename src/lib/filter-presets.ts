/**
 * Filter presets: named snapshots of everything the filter sidebar sets. "Clear" (the defaults) is
 * built in and can't be removed. Presets are stored once for all groups.
 */
import { EMPTY_FILTERS, type Filters } from './filters';
import { DEFAULT_SETTINGS, type UiSettings } from './source';

/** The sidebar's state: the filters plus the "Narrow by content" options. */
export interface FilterState {
  filters: Filters;
  includeExtras: boolean;
  includeUnlisted: boolean;
  showOwned: boolean;
  showWishlisted: boolean;
  showWanted: boolean;
  showOthers: boolean;
  showIgnored: boolean;
  /** Wishlist categories to show; null = all. */
  wishlistCategories: string[] | null;
}

export interface FilterPreset {
  id: string;
  name: string;
  state: FilterState;
}

export const CONTENT_KEYS = ['includeExtras', 'includeUnlisted', 'showOwned', 'showWishlisted', 'showWanted', 'showOthers', 'showIgnored', 'wishlistCategories'] as const;
type ContentKey = (typeof CONTENT_KEYS)[number];

/** What "Clear" applies. */
export function defaultFilterState(): FilterState {
  return fromParts(EMPTY_FILTERS, DEFAULT_SETTINGS);
}

export function fromParts(filters: Filters, settings: Pick<UiSettings, ContentKey>): FilterState {
  return {
    filters: { ...filters, tagsInclude: [...filters.tagsInclude], tagsExclude: [...filters.tagsExclude] },
    includeExtras: settings.includeExtras,
    includeUnlisted: settings.includeUnlisted,
    showOwned: settings.showOwned,
    showWishlisted: settings.showWishlisted,
    showWanted: settings.showWanted,
    showOthers: settings.showOthers,
    showIgnored: settings.showIgnored,
    wishlistCategories: settings.wishlistCategories ? [...settings.wishlistCategories] : null,
  };
}

const sameSet = <T>(a: T[] | null, b: T[] | null) =>
  a === null || b === null ? a === b : a.length === b.length && a.every((x) => b.includes(x));

/** Equal filter states; the order of tags and categories doesn't matter. */
export function sameFilterState(a: FilterState, b: FilterState): boolean {
  const fa = a.filters;
  const fb = b.filters;
  const scalar = (Object.keys(EMPTY_FILTERS) as (keyof Filters)[]).filter((k) => !Array.isArray(EMPTY_FILTERS[k]));
  return (
    scalar.every((k) => fa[k] === fb[k]) &&
    sameSet(fa.tagsInclude, fb.tagsInclude) &&
    sameSet(fa.tagsExclude, fb.tagsExclude) &&
    CONTENT_KEYS.every((k) => (k === 'wishlistCategories' ? sameSet(a[k], b[k]) : a[k] === b[k]))
  );
}

/** Which sidebar sections differ from "Clear" (a collapsed one shows a dot then). */
export function activeSections(s: FilterState) {
  const f = s.filters;
  return {
    reviews:
      f.reviewMin > 0 || f.reviewMax < 100 || f.countMin != null || f.countMax != null || f.discountMin != null || f.discountMax != null,
    price: f.priceMinCents != null || f.priceMaxCents != null,
    players: f.playersMin != null || f.playersMax != null,
    release: f.releaseFrom != null || f.releaseTo != null,
    tags: f.tagsInclude.length > 0 || f.tagsExclude.length > 0 || !f.tagsAll,
    content:
      s.includeExtras || s.includeUnlisted || !s.showOwned || !s.showWishlisted || !s.showWanted || !s.showOthers || s.showIgnored || s.wishlistCategories != null,
  };
}

const SECTION_NAMES = { reviews: 'reviews & discount', price: 'price', players: 'co-op players', release: 'release date', tags: 'tags', content: 'content' };

/** "price, tags, content" or "nothing (same as Clear)". */
export function describeFilterState(s: FilterState): string {
  const set = Object.entries(activeSections(s))
    .filter(([, on]) => on)
    .map(([k]) => SECTION_NAMES[k as keyof typeof SECTION_NAMES]);
  return set.length ? set.join(', ') : 'nothing (same as Clear)';
}

export function newFilterPreset(name: string, state: FilterState, now = Date.now()): FilterPreset {
  return {
    id: `f${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 40),
    state: fromParts(state.filters, state),
  };
}

/** A preset read from storage: defaults fill in fields added by later versions; junk is dropped. */
export function restoreFilterPresets(raw: unknown): FilterPreset[] {
  if (!Array.isArray(raw)) return [];
  const base = defaultFilterState();
  return raw.flatMap((p) => {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.name !== 'string') return [];
    const st = (p.state ?? {}) as Partial<FilterState>;
    const filters = { ...base.filters, ...(st.filters ?? {}) } as Filters;
    if (!Array.isArray(filters.tagsInclude)) filters.tagsInclude = [];
    if (!Array.isArray(filters.tagsExclude)) filters.tagsExclude = [];
    const content = Object.fromEntries(CONTENT_KEYS.map((k) => [k, st[k] ?? base[k]])) as Pick<UiSettings, ContentKey>;
    return [{ id: p.id, name: p.name, state: fromParts(filters, content) }];
  });
}
