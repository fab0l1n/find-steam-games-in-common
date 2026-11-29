import type { FilterPreset } from './filter-presets';
/** What the UI needs from the outside world. The extension and the UI harness each provide one. */
import type { SortKey } from './aggregate';
import type { Preset } from './selection';
import type { LoadSnapshot } from './types';

export interface UiSettings {
  sort: SortKey;
  includeExtras: boolean;
  /** Show games you own (on by default). */
  showOwned: boolean;
  /** Show games on your wishlist (on by default). */
  showWishlisted: boolean;
  /** Show games neither in your library nor on your wishlist (on by default). */
  showOthers: boolean;
  /** Show games you ignore on Steam (off by default). */
  showIgnored: boolean;
  /** Your wishlist categories to show (ids, or UNCATEGORIZED); null = all categories. */
  wishlistCategories: string[] | null;
  /** Reverse the sort order. */
  sortReverse: boolean;
  /** Ids of collapsed filter sections. */
  filtersCollapsed: string[];
  loadLibraries: boolean;
  /** Debug log panel expanded. */
  debugOpen: boolean;
  /** Member filter: false = games any selected member has, true = games all of them have. */
  matchAll: boolean;
}

export const DEFAULT_SETTINGS: UiSettings = {
  sort: 'interest',
  includeExtras: false,
  showOwned: true,
  showWishlisted: true,
  showOthers: true,
  showIgnored: false,
  wishlistCategories: null,
  sortReverse: false,
  filtersCollapsed: [],
  loadLibraries: true,
  debugOpen: false,
  matchAll: false,
};

export interface DataSource {
  load(
    force: boolean,
    settings: UiSettings,
    emit: (s: LoadSnapshot) => void,
    log: (line: string) => void,
    opts?: { recheckCoop?: boolean },
  ): Promise<void>;
  tags(): Promise<Record<number, string>>;
  getSettings(): Promise<UiSettings>;
  saveSettings(s: UiSettings): Promise<void>;
  /** Member presets for this group. */
  getPresets(): Promise<Preset[]>;
  savePresets(p: Preset[]): Promise<void>;
  /** Filter presets, shared by all groups (raw from storage; restoreFilterPresets checks them). */
  getFilterPresets(): Promise<unknown>;
  saveFilterPresets(p: FilterPreset[]): Promise<void>;
}

/** Settings saved by versions up to 0.1.18 used "Hide …" switches. */
interface LegacySettings {
  hideOwned?: boolean;
  hideWishlisted?: boolean;
  hideIgnored?: boolean;
}

/**
 * Saved settings → the settings a visit starts with: defaults for anything missing, old "Hide …"
 * switches carried over, and the sort reset to "Most wishlisted+owned" (↓) on every visit.
 */
export function restoreSettings(saved: Partial<UiSettings> & LegacySettings): UiSettings {
  const { hideOwned, hideWishlisted, hideIgnored, ...rest } = saved;
  const out: UiSettings = { ...DEFAULT_SETTINGS, ...rest, sort: DEFAULT_SETTINGS.sort, sortReverse: false };
  if (saved.showOwned === undefined && typeof hideOwned === 'boolean') out.showOwned = !hideOwned;
  if (saved.showWishlisted === undefined && typeof hideWishlisted === 'boolean') out.showWishlisted = !hideWishlisted;
  if (saved.showIgnored === undefined && typeof hideIgnored === 'boolean') out.showIgnored = !hideIgnored;
  return out;
}
