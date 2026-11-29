import { describe, expect, it, vi } from 'vitest';
import { createBackgroundHandlers } from '../src/lib/background-handlers';

const ME = '76561190000000001';
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

/** A fake Steam: token endpoint, GetWishlistCategories, and GetWishlistSortedFiltered in pages. */
function fakeSteam(opts: { token?: string | null; categories?: unknown[]; items?: { appid: number; category_ids?: string[] }[]; pageCap?: number; rejectFirstToken?: boolean } = {}) {
  const items = opts.items ?? [];
  let tokenCalls = 0;
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url.replace(/access_token=[^&]+/, 'access_token=T'));
    if (url.includes('ajaxgetasyncconfig')) {
      tokenCalls++;
      const token = opts.token === undefined ? `tok${tokenCalls}` : opts.token;
      return json({ success: 1, data: token ? { webapi_token: token } : {} });
    }
    if (opts.rejectFirstToken && url.includes('access_token=tok1')) return new Response('Unauthorized', { status: 401 });
    if (url.includes('GetWishlistCategories')) return json({ response: { categories: opts.categories ?? [] } });
    if (url.includes('GetWishlistSortedFiltered')) {
      const input = JSON.parse(new URL(url).searchParams.get('input_json')!);
      const size = Math.min(input.page_size, opts.pageCap ?? Infinity);
      return json({ response: { items: items.slice(input.start_index, input.start_index + size) } });
    }
    return new Response('nope', { status: 404 });
  });
  return { fetchImpl, calls };
}

const req = { type: 'wishlistCategories' as const, steamid: ME, language: 'english', country: 'DE' };

describe('wishlist categories (background)', () => {
  it('reads the categories and pages through the wishlist, even when Steam caps the page size', async () => {
    const items = Array.from({ length: 250 }, (_, i) => ({ appid: i + 1, ...(i % 100 === 0 ? { category_ids: ['7'] } : {}) }));
    const { fetchImpl, calls } = fakeSteam({ categories: [{ categoryid: '7', name: 'Co-op night', item_count: 3 }], items, pageCap: 100 });
    const { handle } = createBackgroundHandlers(fetchImpl as unknown as typeof fetch);
    const res = await handle(req);
    expect(res).toEqual({ categories: [{ id: '7', name: 'Co-op night' }], byApp: { 1: ['7'], 101: ['7'], 201: ['7'] } });
    const pages = calls.filter((c) => c.includes('GetWishlistSortedFiltered'));
    expect(pages).toHaveLength(4); // 100 + 100 + 50 + an empty page
    expect(decodeURIComponent(pages[0])).toContain('"context":{"language":"english","country_code":"DE"}');
  });

  it('skips the wishlist pages when you have no categories', async () => {
    const { fetchImpl, calls } = fakeSteam({ categories: [] });
    const { handle } = createBackgroundHandlers(fetchImpl as unknown as typeof fetch);
    expect(await handle(req)).toEqual({ categories: [], byApp: {} });
    expect(calls.some((c) => c.includes('GetWishlistSortedFiltered'))).toBe(false);
  });

  it('returns null when not signed in to the store', async () => {
    const { fetchImpl } = fakeSteam({ token: null });
    const { handle } = createBackgroundHandlers(fetchImpl as unknown as typeof fetch);
    expect(await handle(req)).toBeNull();
  });

  it('renews a rejected token once', async () => {
    const { fetchImpl } = fakeSteam({ categories: [{ categoryid: '7', name: 'X' }], items: [{ appid: 5, category_ids: ['7'] }], rejectFirstToken: true });
    const { handle } = createBackgroundHandlers(fetchImpl as unknown as typeof fetch);
    expect(await handle(req)).toEqual({ categories: [{ id: '7', name: 'X' }], byApp: { 5: ['7'] } });
  });
});
