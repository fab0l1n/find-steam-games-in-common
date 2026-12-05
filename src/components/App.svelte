<script lang="ts">
  import Icon from './Icon.svelte';
  import { onMount, untrack } from 'svelte';
  import { applyView, UNCATEGORIZED, SORT_LABELS, SORT_ORDER, type SortKey } from '../lib/aggregate';
  import { EMPTY_FILTERS, matchesFilters, matchesSearch, priceFormatter, priceSteps, releaseYears, type Filters } from '../lib/filters';
  import { DEFAULT_SETTINGS, PAGE_SIZES, restoreSettings, type DataSource, type UiSettings } from '../lib/source';
  import type { GameRow, LoadSnapshot, Member } from '../lib/types';
  import { atMost, preloadImage, previewImages } from '../lib/images';
  import MemberStrip from './MemberStrip.svelte';
  import GameRowView from './GameRow.svelte';
  import HoverPreview from './HoverPreview.svelte';
  import FilterPanel from './FilterPanel.svelte';
  import Dialog from './Dialog.svelte';
  import WantPicker from './WantPicker.svelte';
  import type { WantGame } from '../lib/want-to-play';
  import {
    defaultFilterState,
    describeFilterState,
    fromParts,
    newFilterPreset,
    restoreFilterPresets,
    sameFilterState,
    type FilterPreset,
    type FilterState,
  } from '../lib/filter-presets';
  import DebugLog from './DebugLog.svelte';
  import Pager from './Pager.svelte';
  import Switch from './Switch.svelte';
  import { clickMember, isAllSelected, newPreset, presetSelection, type Preset } from '../lib/selection';

  let { source }: { source: DataSource } = $props();

  let snap = $state<LoadSnapshot | null>(null);
  let settings = $state<UiSettings>({ ...DEFAULT_SETTINGS });
  let settingsReady = $state(false);
  /** Selected members; empty = all. */
  let selection = $state<string[]>([]);
  let presets = $state<Preset[]>([]);
  let logLines = $state<string[]>([]);
  let dialog = $state<
    | { kind: 'add' }
    | { kind: 'remove'; preset: Preset }
    | { kind: 'addFilter'; state: FilterState }
    | { kind: 'removeFilter'; preset: FilterPreset }
    | null
  >(null);
  let filterPresets = $state<FilterPreset[]>([]);
  let busy = $state(false);
  /** Member strip: only members with data, until expanded; every load collapses it again. */
  let membersCollapsed = $state(true);
  let tags = $state<Record<number, string>>({});
  let hover = $state<{ row: GameRow; rect: DOMRect } | null>(null);
  let now = $state(Date.now());
  let filters = $state<Filters>({ ...EMPTY_FILTERS });
  /** The search box (game names); not saved. */
  let search = $state('');
  let searchEl = $state<HTMLInputElement>();
  /** "Want to play": a save in progress, its last error, the picker and your library for it. */
  let wantBusy = $state(false);
  let wantError = $state<string | null>(null);
  let pickerOpen = $state(false);
  let owned = $state<WantGame[] | null>(null);

  const members = $derived(new Map<string, Member>((snap?.members ?? []).map((m) => [m.steamid, m])));
  const allIds = $derived((snap?.members ?? []).map((m) => m.steamid));
  const effective = $derived(selection.length ? allIds.filter((id) => selection.includes(id)) : allIds);
  const allSelected = $derived(effective.length === 0 || isAllSelected(effective, allIds));
  /** "Vitu and Kai both", "A, B and C all", "all 7 members" for the "All" summary. */
  const allPhrase = $derived.by(() => {
    if (allSelected) return `all ${allIds.length} members`;
    const names = effective.map((id) => members.get(id)?.name ?? id);
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} and ${names[1]} both`;
    const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
    return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)} all`;
  });
  const selectedNames = $derived.by(() => {
    const names = effective.map((id) => members.get(id)?.name ?? id);
    return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
  });
  /** Sorted rows after the toolbar options and member filter. */
  // "Any" with everyone selected needs no filter; "All" with everyone selected = games every member has.
  const memberFilterIds = $derived(settings.matchAll ? (allSelected ? allIds : effective) : allSelected ? null : effective);
  /** Your own wishlist categories (none, or not signed in: no picker, no category filter). */
  const wishlistCats = $derived(snap?.wishlistCategories ?? []);
  const catSelection = $derived(wishlistCats.length ? settings.wishlistCategories : null);
  /** Games per category in this list, for the picker. */
  const catCounts = $derived.by(() => {
    const n: Record<string, number> = {};
    for (const r of snap?.rows ?? []) {
      if (!r.viewerWishlisted) continue;
      const cats = r.viewerCategories?.length ? r.viewerCategories : [UNCATEGORIZED];
      for (const c of cats) n[c] = (n[c] ?? 0) + 1;
    }
    return n;
  });
  // A saved category that was deleted or renamed away on Steam drops out of the selection.
  $effect(() => {
    const sel = settings.wishlistCategories;
    if (!sel || !wishlistCats.length) return;
    const ok = sel.filter((id) => id === UNCATEGORIZED || wishlistCats.some((c) => c.id === id));
    if (ok.length !== sel.length) settings.wishlistCategories = ok.length ? ok : null;
  });
  const viewOpts = $derived({
    ...settings,
    reverse: settings.sortReverse,
    members: memberFilterIds,
    wishlistCategories: catSelection,
  });
  const baseRows = $derived(snap ? applyView(snap.rows, viewOpts).filter((r) => matchesSearch(r.info.name, search)) : []);
  /** Ignored games the list would show if they weren't hidden (mentioned in the summary). */
  const ignoredHidden = $derived(
    snap && !settings.showIgnored
      ? applyView(snap.rows, { ...viewOpts, showIgnored: true }).filter(
          (r) => r.viewerIgnored && matchesFilters(r, filters) && matchesSearch(r.info.name, search),
        ).length
      : 0,
  );
  const order = $derived(SORT_ORDER[settings.sort]);
  /** Rows for the tag counts: every sidebar filter except tags. */
  const tagRows = $derived(baseRows.filter((r) => matchesFilters(r, filters, { ignoreTags: true })));
  const rows = $derived(tagRows.filter((r) => matchesFilters(r, filters)));

  /** Paging: the list shows one page of `rows`; any change to what's listed goes back to page 1. */
  let page = $state(1);
  let showAllPages = $state(false);
  const pageCount = $derived(Math.max(1, Math.ceil(rows.length / settings.pageSize)));
  const pageNow = $derived(Math.min(page, pageCount));
  const pageStart = $derived((pageNow - 1) * settings.pageSize);
  const pageRows = $derived(rows.slice(pageStart, pageStart + settings.pageSize));
  /** "Showing 201–400 of 1,234" (or "Showing 12" on a single page). */
  const range = $derived(
    rows.length > settings.pageSize
      ? `Showing ${pageStart + 1}–${pageStart + pageRows.length} of ${rows.length}`
      : `Showing ${rows.length}`,
  );
  let listTop = $state<HTMLElement>();
  const viewKey = $derived(
    JSON.stringify([
      settings.sort, settings.sortReverse, settings.includeExtras, settings.includeUnlisted, settings.showOwned, settings.showWishlisted,
      settings.showWanted, settings.showOthers, settings.showIgnored, settings.matchAll, settings.pageSize,
      catSelection, memberFilterIds, filters, search,
    ]),
  );
  $effect(() => {
    void viewKey;
    page = 1;
  });

  /**
   * Co-op counts load for the games on the current page only (co-optimus is slow and asks for
   * restraint); cached ones arrived with the list.
   */
  const coopAsked = new Set<number>();
  let coopLoading = $state(0);
  $effect(() => {
    const want = pageRows.filter((r) => r.info.coopFlag && r.coop === undefined && !coopAsked.has(r.info.appid));
    if (want.length) untrack(() => lookUpCoop(want));
  });
  function lookUpCoop(want: GameRow[]) {
    for (const r of want) coopAsked.add(r.info.appid);
    coopLoading += want.length;
    let left = want.length;
    const items = want.map((r) => ({ appid: r.info.appid, name: r.info.available ? r.info.name : '' }));
    source
      .coop(items, log, (found, failed) => {
        for (const r of snap?.rows ?? []) {
          const c = found.get(r.info.appid);
          if (c) r.coop = c;
        }
        // Failed lookups are tried again the next time a page shows them.
        for (const id of failed) coopAsked.delete(id);
        const n = Math.min(left, found.size + failed.length);
        left -= n;
        coopLoading -= n;
      })
      .catch((e) => log(`Co-op lookups failed: ${String(e)}`))
      .finally(() => (coopLoading -= left));
  }
  async function clearCoopCache() {
    const n = await source.clearCoopCache();
    log(`Co-op cache cleared: ${n} entries removed. Counts already shown stay until the next load.`);
  }
  const steps = $derived(priceSteps(snap?.rows ?? []));
  const fmt = $derived(priceFormatter(snap?.rows ?? []));
  const years = $derived(releaseYears(snap?.rows ?? []));
  const sortKeys = Object.keys(SORT_LABELS) as SortKey[];

  const want = $derived(snap?.want);
  /** You can change your list: the discussion was read and you're signed in. */
  const canWant = $derived(want?.state === 'ok' && !!snap?.viewer.loggedIn && !!snap?.viewer.steamid);
  /** Signed in, but the group has no "Want to play" discussion: the picker offers to start one. */
  const wantMissing = $derived(want?.state === 'missing' && !!snap?.viewer.loggedIn && !!snap?.viewer.steamid);
  function gameName(appid: number): string {
    const r = snap?.rows.find((x) => x.info.appid === appid);
    if (r?.info.available && r.info.name) return r.info.name;
    return owned?.find((g) => g.appid === appid)?.name ?? '';
  }
  /** Games on each member's "Want to play" list (for the member cards). */
  const wantCounts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const r of snap?.rows ?? []) for (const id of r.wantedBy ?? []) out.set(id, (out.get(id) ?? 0) + 1);
    return out;
  });
  const mineGames = $derived((want?.mine ?? []).map((appid) => ({ appid, name: gameName(appid) })));

  /** Saves your list; rows already in the list update in place, a new game needs a reload for its details. */
  async function saveWants(next: WantGame[]) {
    if (!snap || wantBusy) return;
    wantBusy = true;
    wantError = null;
    try {
      const lists = await source.saveWants(next);
      const me = snap.viewer.steamid;
      const inGroup = new Set(snap.members.map((m) => m.steamid));
      const known = new Set(snap.rows.map((r) => r.info.appid));
      const byApp = new Map<number, string[]>();
      for (const [id, appids] of lists) {
        if (!inGroup.has(id)) continue;
        for (const a of appids) byApp.set(a, [...(byApp.get(a) ?? []), id]);
      }
      for (const r of snap.rows) {
        r.wantedBy = byApp.get(r.info.appid) ?? [];
        r.viewerWants = !!me && r.wantedBy.includes(me);
      }
      if (snap.want) snap.want.mine = (me && lists.get(me)) || [];
      if ([...byApp.keys()].some((a) => !known.has(a))) run(false);
    } catch (e) {
      wantError = `Couldn't save your "Want to play" list: ${e instanceof Error ? e.message : String(e)}`;
      log(wantError);
    } finally {
      wantBusy = false;
    }
  }
  function toggleWant(row: GameRow) {
    const id = row.info.appid;
    saveWants(row.viewerWants ? mineGames.filter((g) => g.appid !== id) : [...mineGames, { appid: id, name: row.info.name }]);
  }
  /** Starts the group's "Want to play" discussion; your list can be filled in right away. */
  async function createWantTopic() {
    if (!snap || wantBusy) return;
    wantBusy = true;
    wantError = null;
    try {
      const t = await source.createWantTopic();
      snap.want = { state: 'ok', topicUrl: t.topicUrl, topicTitle: t.topicTitle, mine: [] };
      log(`Want to play: started the discussion "${t.topicTitle}"`);
      loadOwned();
    } catch (e) {
      wantError = `Couldn't start the discussion: ${e instanceof Error ? e.message : String(e)}`;
      log(wantError);
    } finally {
      wantBusy = false;
    }
  }
  function loadOwned() {
    if (owned === null) source.ownedGames().then((g) => (owned = g.sort((a, b) => a.name.localeCompare(b.name))));
  }
  function openPicker() {
    pickerOpen = true;
    wantError = null;
    if (canWant) loadOwned();
  }

  function ago(t: number | null): string {
    if (!t) return '';
    const min = Math.round((now - t) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
  }

  function log(line: string) {
    const t = new Date().toTimeString().slice(0, 8);
    logLines.push(`${t}  ${line}`);
    if (logLines.length > 3000) logLines.splice(0, logLines.length - 3000);
  }

  /** A reload asked for while one is running; started as soon as it finishes. */
  let pending: { force: boolean } | null = null;
  /** The list itself is still loading (co-op counts filling in afterwards don't count). */
  const listBusy = $derived(busy && snap?.phase !== 'done' && snap?.phase !== 'error');

  async function run(force: boolean) {
    if (busy) {
      pending = { force: force || !!pending?.force };
      log(`Reload queued (${force ? 'refresh' : 'settings changed'}); starts when the current load finishes`);
      return;
    }
    busy = true;
    membersCollapsed = true;
    hover = null;
    try {
      coopAsked.clear();
      await source.load(force, $state.snapshot(settings), (s) => (snap = s), log);
    } catch (e) {
      log(`Load failed: ${String(e)}`);
      snap = snap
        ? { ...snap, phase: 'error', error: String(e) }
        : { phase: 'error', message: String(e), error: String(e), groupName: '', members: [], rows: [], viewer: { steamid: null, loggedIn: false }, updatedAt: null };
    } finally {
      busy = false;
      if (pending) {
        const next = pending;
        pending = null;
        run(next.force);
      }
    }
  }

  function select(next: string[]) {
    selection = isAllSelected(next, allIds) ? [] : next;
  }
  /** Same as the "Clear" filter preset. */
  const filtersClear = $derived(sameFilterState(fromParts(filters, settings), defaultFilterState()));
  function clearFilters() {
    const d = defaultFilterState();
    filters = d.filters;
    settings.includeExtras = d.includeExtras;
    settings.includeUnlisted = d.includeUnlisted;
    settings.showOwned = d.showOwned;
    settings.showWishlisted = d.showWishlisted;
    settings.showWanted = d.showWanted;
    settings.showOthers = d.showOthers;
    settings.showIgnored = d.showIgnored;
    settings.wishlistCategories = d.wishlistCategories;
  }
  function saveFilterPresets(next: FilterPreset[]) {
    filterPresets = next;
    source.saveFilterPresets($state.snapshot(next));
  }
  function savePresets(next: Preset[]) {
    presets = next;
    source.savePresets($state.snapshot(next));
  }

  function setLoadLibraries(v: boolean) {
    settings.loadLibraries = v;
    run(false);
  }

  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped on every enter/leave, so a preview whose screenshot arrives late doesn't open. */
  let hoverSeq = 0;
  const HOVER_DELAY_MS = 250;
  /** Longest wait for the first screenshot; after that the preview opens and it fades in. */
  const HOVER_IMAGE_WAIT_MS = 1200;
  function onRowEnter(row: GameRow, el: HTMLElement) {
    clearTimeout(hoverTimer);
    const seq = ++hoverSeq;
    // Start loading the first screenshot now, so it is there when the preview opens.
    const first = previewImages(row.info)[0];
    const image = first ? atMost(preloadImage(first), HOVER_IMAGE_WAIT_MS) : Promise.resolve();
    const delay = new Promise<void>((r) => (hoverTimer = setTimeout(r, HOVER_DELAY_MS)));
    Promise.all([delay, image]).then(() => {
      if (seq === hoverSeq) hover = { row, rect: el.getBoundingClientRect() };
    });
  }
  function onRowLeave() {
    clearTimeout(hoverTimer);
    hoverSeq++;
    hover = null;
  }

  $effect(() => {
    const s = $state.snapshot(settings);
    if (settingsReady) source.saveSettings(s);
  });

  onMount(() => {
    const tick = setInterval(() => (now = Date.now()), 30_000);
    source.getSettings().then((s) => {
      settings = restoreSettings(s);
      settingsReady = true;
      run(false);
    });
    source.tags().then((t) => (tags = t));
    source.getPresets().then((p) => (presets = p));
    source.getFilterPresets().then((p) => (filterPresets = restoreFilterPresets(p)));
    return () => clearInterval(tick);
  });
</script>

<div class="sgf" onscroll={onRowLeave}>
  <DebugLog
    lines={logLines}
    onclear={() => (logLines = [])}
    onclearcoop={clearCoopCache}
    busy={listBusy}
    loadLibraries={settings.loadLibraries}
    onlibraries={setLoadLibraries}
    bind:open={settings.debugOpen}
  />

  <div class="head">
    <h2>Wishlists{#if snap?.groupName}<span class="group">&nbsp;· {snap.groupName}</span>{/if}</h2>
    <div class="updated">
      {#if snap?.updatedAt}Updated {ago(snap.updatedAt)}{/if}
      <button class="btn" onclick={() => run(true)} disabled={listBusy} title="Reload everything from Steam, ignoring the cache. Co-op counts stay cached (30 days); re-check them from the debug log.">
        <Icon name="refresh" /> Refresh
      </button>
    </div>
  </div>

  {#if snap && snap.members.length}
    <MemberStrip
      members={snap.members}
      selected={effective}
      {allSelected}
      {presets}
      onselect={(id, additive) => select(clickMember(effective, id, additive, allIds))}
      onall={() => select([])}
      onpreset={(p) => select(presetSelection(p, allIds))}
      onfriends={(ids) => select(ids)}
      friendsLoaded={!!snap?.viewer.friendsLoaded}
      wantCounts={want?.state === 'ok' ? wantCounts : null}
      onwantedit={canWant || wantMissing ? openPicker : undefined}
      {wantMissing}
      onadd={() => (dialog = { kind: 'add' })}
      onremove={(p) => (dialog = { kind: 'remove', preset: p })}
      bind:hideEmpty={membersCollapsed}
      loading={listBusy}
    />
  {/if}

  <div class="layout">
  <div class="results">
  <div class="toolbar">
    <span class="sort">
      <label>
        Sort by
        <!-- A newly picked option starts in its default direction. -->
        <select bind:value={settings.sort} onchange={() => (settings.sortReverse = false)}>
          {#each sortKeys as k (k)}<option value={k}>{SORT_LABELS[k]}</option>{/each}
        </select>
      </label>
      <button
        class="dir"
        class:up={settings.sortReverse}
        aria-label="Reverse the order"
        aria-pressed={settings.sortReverse}
        title={`Showing ${order[settings.sortReverse ? 1 : 0]}. Click for ${order[settings.sortReverse ? 0 : 1]}.`}
        onclick={() => (settings.sortReverse = !settings.sortReverse)}
      >
        <Icon name="arrowDown" />
      </button>
    </span>
    {#if want?.state === 'missing'}
      <span class="hint-inline" title="Each member's list is a comment in that discussion, written by this extension">
        Tip: create a discussion titled “Want to play” in this group to share what everyone wants to play.
      </span>
    {:else if want?.state === 'error'}
      <span class="warn" title={want.error}>“Want to play” couldn't be read</span>
    {/if}
    <Switch
      bind:checked={settings.matchAll}
      prefix="Match:"
      left="Any"
      right="All"
      ariaLabel="Only games all selected members have"
      title={'Any: games at least one selected member has on their wishlist, in their library or on their "Want to play" list.\nAll: only games every selected member has.'}
    />
    <span class="right">
    <select class="perpage" bind:value={settings.pageSize} aria-label="Games per page" title="Games per page">
      {#each PAGE_SIZES as n (n)}<option value={n}>{n} per page</option>{/each}
    </select>
    <span class="searchbox">
      <input class="search" type="search" placeholder="Search by name" aria-label="Search games by name" bind:value={search} bind:this={searchEl} />
      {#if search}
        <button
          class="clear"
          aria-label="Clear the search"
          title="Clear the search"
          onclick={() => {
            search = '';
            searchEl?.focus();
          }}>×</button
        >
      {/if}
    </span>
    </span>
  </div>

  <div class="summary" class:error={snap?.phase === 'error'} bind:this={listTop}>
    {#if !snap}
      Starting…
    {:else if snap.phase === 'done'}
      {#if settings.matchAll}
        {range} games that {allPhrase} have on their wishlist, in their library or want to play
        {#if !allSelected}· <button class="link" onclick={() => select([])}>show all</button>{/if}
      {:else if !allSelected}
        {range} games wishlisted, owned or wanted by {selectedNames} ·
        <button class="link" onclick={() => select([])}>show all</button>
      {:else}
        {range} games (of {snap.rows.length} aggregated from {snap.members.length} members)
      {/if}
      {#if ignoredHidden}
        <span>&nbsp;· {ignoredHidden} ignored {ignoredHidden === 1 ? 'game' : 'games'} hidden</span>
      {/if}
      {#if coopLoading > 0}
        <span>&nbsp;· loading co-op counts for this page ({coopLoading} left)</span>
      {/if}
      {#if snap.error}<span class="warn">&nbsp;· {snap.error}</span>{/if}
      {#if wantError && !pickerOpen}<span class="warn">&nbsp;· {wantError}</span>{/if}
    {:else}
      {snap.message}
    {/if}
  </div>

  {#if snap?.phase === 'done' && rows.length === 0}
    {@const fm = !allSelected && effective.length === 1 ? members.get(effective[0]) : undefined}
    <div class="empty">
      {#if fm && fm.wishlist.state !== 'ok'}
        <strong>{fm.name}'s wishlist couldn't be read.</strong><br />
        {fm.wishlist.error ?? 'Steam returned nothing.'}<br />
        <span class="hint">To share it: Steam → Edit Profile → Privacy Settings → Game details: Public.</span>
      {:else if snap.rows.length}
        No games match {search.trim() ? `“${search.trim()}” and ` : ''}the current options.
        {#if search.trim()}<button class="link" onclick={() => (search = '')}>Clear search</button>{/if}
        {#if !filtersClear}<button class="link" onclick={clearFilters}>Clear filters</button>{/if}
      {:else}
        No wishlists could be read. The member strip above shows why for each member.
      {/if}
    </div>
  {/if}

  {#if rows.length}<Pager bind:page={() => pageNow, (p) => (page = p)} count={pageCount} bind:showAll={showAllPages} />{/if}
  <div class="list">
    {#each pageRows as row (row.info.appid)}
      <GameRowView {row} {members} onenter={onRowEnter} onleave={onRowLeave} onwant={canWant ? toggleWant : undefined} {wantBusy} />
    {/each}
  </div>
  {#if rows.length}
    <Pager
      bind:page={() => pageNow, (p) => {
        page = p;
        listTop?.scrollIntoView({ block: 'start' });
      }}
      count={pageCount}
      bind:showAll={showAllPages}
    />
  {/if}

  {#if busy && snap?.phase !== 'done'}
    <div class="loading"><span class="spinner"></span> {snap?.message ?? 'Loading…'}</div>
  {/if}
  </div>

  <FilterPanel
    bind:filters
    bind:includeExtras={settings.includeExtras}
    bind:includeUnlisted={settings.includeUnlisted}
    bind:showOwned={settings.showOwned}
    bind:showWishlisted={settings.showWishlisted}
    bind:showWanted={settings.showWanted}
    bind:showOthers={settings.showOthers}
    bind:showIgnored={settings.showIgnored}
    wishlistCategories={wishlistCats}
    categoryCounts={catCounts}
    bind:categorySelection={settings.wishlistCategories}
    presets={filterPresets}
    onaddpreset={(state) => (dialog = { kind: 'addFilter', state })}
    onremovepreset={(preset) => (dialog = { kind: 'removeFilter', preset })}
    bind:collapsed={settings.filtersCollapsed}
    {tagRows}
    tagNames={tags}
    {steps}
    {fmt}
    {years}
  />
  </div>

  {#if hover}
    <HoverPreview row={hover.row} rect={hover.rect} {members} {tags} />
  {/if}

  {#if pickerOpen}
    <WantPicker
      mine={mineGames}
      {owned}
      busy={wantBusy}
      error={wantError}
      topicUrl={want?.topicUrl}
      missing={want?.state === 'missing'}
      oncreate={createWantTopic}
      onadd={(g) => saveWants([...mineGames, g])}
      onremove={(appid) => saveWants(mineGames.filter((g) => g.appid !== appid))}
      onclose={() => (pickerOpen = false)}
    />
  {/if}

  {#if dialog?.kind === 'add'}
    <Dialog
      title="New preset"
      message={`Save the current selection (${allSelected ? 'all members' : selectedNames}) as a preset.`}
      input
      placeholder="Preset name, e.g. Friday co-op"
      confirmLabel="Save"
      onconfirm={(name) => {
        savePresets([...presets, newPreset(name, allSelected ? allIds : effective)]);
        dialog = null;
      }}
      oncancel={() => (dialog = null)}
    />
  {:else if dialog?.kind === 'addFilter'}
    {@const st = dialog.state}
    <Dialog
      title="New filter preset"
      message={`Save the current filters as a preset. It sets ${describeFilterState(st)}.`}
      input
      placeholder="Preset name, e.g. Cheap co-op"
      confirmLabel="Save"
      onconfirm={(name) => {
        saveFilterPresets([...filterPresets, newFilterPreset(name, st)]);
        dialog = null;
      }}
      oncancel={() => (dialog = null)}
    />
  {:else if dialog?.kind === 'removeFilter'}
    {@const p = dialog.preset}
    <Dialog
      title="Remove filter preset"
      message={`Remove the filter preset “${p.name}”? This can't be undone.`}
      confirmLabel="Remove"
      danger
      onconfirm={() => {
        saveFilterPresets(filterPresets.filter((x) => x.id !== p.id));
        dialog = null;
      }}
      oncancel={() => (dialog = null)}
    />
  {:else if dialog?.kind === 'remove'}
    {@const p = dialog.preset}
    <Dialog
      title="Remove preset"
      message={`Remove the preset “${p.name}”? This can't be undone.`}
      confirmLabel="Remove"
      danger
      onconfirm={() => {
        savePresets(presets.filter((x) => x.id !== p.id));
        dialog = null;
      }}
      oncancel={() => (dialog = null)}
    />
  {/if}

  <div class="footer">
    Find Steam games in common · game data from Steam (prices for your store region) · co-op player counts from
    <a href="https://www.co-optimus.com/" target="_blank" rel="noopener noreferrer">co-optimus.com</a>
  </div>
</div>

<style>
  .sgf {
    --owned: 0, 206, 103;
    --wish: 4, 145, 191;
    font-family: 'Motiva Sans', Arial, Helvetica, sans-serif;
    font-size: 13px;
    color: #c6d4df;
    display: block;
    padding: 14px 0 24px;
    line-height: 1.35;
    /* Wider than Steam's 948px group column (room for the filter sidebar), centred on the page.
       Margins instead of transform, so the fixed-position hover preview keeps the viewport as reference. */
    box-sizing: border-box;
    width: min(1240px, calc(100vw - 40px));
    margin-left: calc(50% - min(620px, calc(50vw - 20px)));
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 250px;
    gap: 16px;
    align-items: start;
    margin-top: 10px;
  }
  .results {
    min-width: 0;
  }
  @media (max-width: 1100px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .layout > :global(.panel) {
      order: -1;
    }
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 300;
    color: #fff;
    letter-spacing: 0.02em;
  }
  .group {
    color: #8f98a0;
    font-size: 16px;
  }
  .updated {
    color: #8f98a0;
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .btn {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    background: rgba(103, 193, 245, 0.2);
    color: #67c1f5;
    border: 0;
    border-radius: 2px;
    padding: 5px 10px;
    font: inherit;
    cursor: pointer;
  }
  .btn:hover:not(:disabled) {
    background: linear-gradient(-60deg, #417a9b 5%, #67c1f5 95%);
    color: #fff;
  }
  .hint-inline {
    color: #8f98a0;
    font-size: 12px;
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 28px;
    align-items: center;
    background: rgba(0, 0, 0, 0.2);
    padding: 8px 10px;
    margin: 0 0 6px;
    color: #8f98a0;
  }
  .right {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    margin-left: auto;
    max-width: 100%;
  }
  .perpage {
    background: rgba(103, 193, 245, 0.15);
    color: #67c1f5;
    border: 1px solid transparent;
    border-radius: 2px;
    padding: 4px 6px;
    font: inherit;
    cursor: pointer;
  }
  .perpage option {
    background: #1b2838;
    color: #c6d4df;
  }
  .searchbox {
    position: relative;
    width: 220px;
    max-width: 100%;
  }
  .search {
    width: 100%;
    box-sizing: border-box;
    background: rgba(103, 193, 245, 0.15);
    color: #fff;
    border: 1px solid transparent;
    border-radius: 2px;
    padding: 4px 26px 4px 8px;
    font: inherit;
  }
  /* Chrome's own clear button; ours works in every browser. */
  .search::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }
  .clear {
    position: absolute;
    top: 50%;
    right: 4px;
    transform: translateY(-50%);
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 2px;
    background: none;
    color: #67c1f5;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
  }
  .clear:hover {
    background: rgba(103, 193, 245, 0.25);
    color: #fff;
  }
  .search::placeholder {
    color: #67c1f5;
    opacity: 0.7;
  }
  .search:focus {
    outline: none;
    border-color: #67c1f5;
  }
  .sort {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .dir {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 2px;
    background: rgba(103, 193, 245, 0.15);
    color: #67c1f5;
    cursor: pointer;
  }
  .dir:hover {
    background: rgba(103, 193, 245, 0.3);
    color: #fff;
  }
  .dir :global(svg) {
    transition: transform 0.15s ease;
  }
  .dir.up :global(svg) {
    transform: rotate(180deg);
  }
  .toolbar label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    cursor: pointer;
  }
  select {
    background: rgba(103, 193, 245, 0.15);
    color: #67c1f5;
    border: 0;
    border-radius: 2px;
    padding: 4px 6px;
    font: inherit;
  }
  option {
    background: #1b2838;
    color: #c6d4df;
  }
  .summary {
    color: #8f98a0;
    margin: 6px 2px 8px;
    min-height: 18px;
  }
  .summary.error,
  .warn {
    color: #e0b33c;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: #67c1f5;
    font: inherit;
    cursor: pointer;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .empty {
    padding: 30px;
    text-align: center;
    color: #8f98a0;
    background: rgba(0, 0, 0, 0.2);
  }
  .empty strong {
    color: #c6d4df;
    font-weight: 500;
  }
  .hint {
    display: inline-block;
    margin-top: 8px;
    color: #67c1f5;
  }
  .loading {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 18px 4px;
    color: #8f98a0;
  }
  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid rgba(103, 193, 245, 0.3);
    border-top-color: #67c1f5;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .footer {
    margin-top: 16px;
    color: #556772;
    font-size: 11px;
  }
  .footer a {
    color: #8f98a0;
  }
</style>
