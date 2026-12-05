import { describe, expect, it } from 'vitest';
import {
  activeSections,
  defaultFilterState,
  describeFilterState,
  newFilterPreset,
  restoreFilterPresets,
  sameFilterState,
} from '../src/lib/filter-presets';
import { EMPTY_FILTERS } from '../src/lib/filters';

describe('filter presets', () => {
  it('"Clear" is the defaults: no filters, own/wishlist/others shown, ignored hidden', () => {
    const d = defaultFilterState();
    expect(d.filters).toEqual(EMPTY_FILTERS);
    expect([d.includeExtras, d.includeUnlisted, d.showOwned, d.showWishlisted, d.showWanted, d.showOthers, d.showIgnored, d.wishlistCategories]).toEqual([false, false, true, true, true, true, false, null]);
    expect(describeFilterState(d)).toBe('nothing (same as Clear)');
  });

  it('compares states, ignoring the order of tags and categories', () => {
    const a = { ...defaultFilterState(), filters: { ...EMPTY_FILTERS, tagsInclude: [1, 2] }, wishlistCategories: ['x', 'y'] };
    const b = { ...defaultFilterState(), filters: { ...EMPTY_FILTERS, tagsInclude: [2, 1] }, wishlistCategories: ['y', 'x'] };
    expect(sameFilterState(a, b)).toBe(true);
    expect(sameFilterState(a, { ...b, showIgnored: true })).toBe(false);
    expect(sameFilterState(a, { ...b, wishlistCategories: null })).toBe(false);
    expect(sameFilterState(a, { ...b, filters: { ...b.filters, priceMaxCents: 0 } })).toBe(false);
  });

  it('says which sections a preset sets', () => {
    const s = { ...defaultFilterState(), filters: { ...EMPTY_FILTERS, priceMaxCents: 2000, tagsInclude: [2] }, showOwned: false };
    expect(activeSections(s)).toEqual({ reviews: false, price: true, players: false, release: false, tags: true, content: true });
    expect(describeFilterState(s)).toBe('price, tags, content');
  });

  it('copies the state into a new preset, so later edits do not change it', () => {
    const s = { ...defaultFilterState(), filters: { ...EMPTY_FILTERS, tagsInclude: [5] } };
    const p = newFilterPreset('  Co-op night  ', s);
    s.filters.tagsInclude.push(6);
    expect(p.name).toBe('Co-op night');
    expect(p.state.filters.tagsInclude).toEqual([5]);
  });

  it('restores stored presets, filling in fields added later and dropping junk', () => {
    const restored = restoreFilterPresets([
      { id: 'f1', name: 'Old', state: { filters: { priceMaxCents: 999 }, showOwned: false } },
      { id: 'f2', name: 'Broken tags', state: { filters: { tagsInclude: 'nope' } } },
      { name: 'no id' },
      'junk',
    ]);
    expect(restored.map((p) => p.id)).toEqual(['f1', 'f2']);
    expect(restored[0].state.filters.priceMaxCents).toBe(999);
    expect(restored[0].state.filters.reviewMax).toBe(100);
    expect(restored[0].state.showOwned).toBe(false);
    expect(restored[0].state.showIgnored).toBe(false);
    expect(restored[1].state.filters.tagsInclude).toEqual([]);
    expect(restoreFilterPresets(undefined)).toEqual([]);
  });
});
