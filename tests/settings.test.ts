import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, restoreSettings } from '../src/lib/source';

describe('restoreSettings', () => {
  it('fills in defaults: own / wishlist / others shown, ignored games hidden', () => {
    const s = restoreSettings({});
    expect(s).toEqual(DEFAULT_SETTINGS);
    expect([s.showOwned, s.showWishlisted, s.showOthers, s.showIgnored]).toEqual([true, true, true, false]);
  });
  it('carries over the old "Hide …" switches', () => {
    const s = restoreSettings({ hideOwned: true, hideWishlisted: false, hideIgnored: false } as never);
    expect([s.showOwned, s.showWishlisted, s.showIgnored]).toEqual([false, true, true]);
    expect(s).not.toHaveProperty('hideOwned');
  });
  it('prefers the new switches when both are saved', () => {
    expect(restoreSettings({ hideOwned: true, showOwned: true } as never).showOwned).toBe(true);
  });
  it('starts every visit with the default sort, keeps the rest', () => {
    const s = restoreSettings({ sort: 'price', sortReverse: true, debugOpen: true, matchAll: true });
    expect([s.sort, s.sortReverse, s.debugOpen, s.matchAll]).toEqual(['interest', false, true, true]);
  });
  it('keeps a valid page size and falls back to 200 otherwise', () => {
    expect(restoreSettings({}).pageSize).toBe(200);
    expect(restoreSettings({ pageSize: 800 }).pageSize).toBe(800);
    expect(restoreSettings({ pageSize: 123 }).pageSize).toBe(200);
  });
});

describe('restoreSettings: dropped keys', () => {
  it('forgets the member-strip switch saved by 0.1.28 test builds', () => {
    expect(restoreSettings({ collapseMembers: false } as never)).not.toHaveProperty('collapseMembers');
  });
});
