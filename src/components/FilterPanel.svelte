<script lang="ts">
  /** Right-hand filter sidebar, modelled on Steam search with Augmented Steam's extra filters. */
  import { boundEnd, boundStart, PLAYER_STEPS, playersLabel, priceLabel, releaseLabel, tagCounts, type Filters, type ReleaseBound } from '../lib/filters';
  import type { GameRow } from '../lib/types';
  import FilterSection from './FilterSection.svelte';
  import CategoryPicker from './CategoryPicker.svelte';
  import PresetRow from './PresetRow.svelte';
  import Switch from './Switch.svelte';
  import {
    activeSections,
    defaultFilterState,
    describeFilterState,
    fromParts,
    sameFilterState,
    type FilterPreset,
    type FilterState,
  } from '../lib/filter-presets';
  import type { WishlistCategory } from '../lib/types';

  let {
    filters = $bindable(),
    includeExtras = $bindable(false),
    includeUnlisted = $bindable(false),
    showOwned = $bindable(true),
    showWishlisted = $bindable(true),
    showWanted = $bindable(true),
    showOthers = $bindable(true),
    showIgnored = $bindable(false),
    wishlistCategories = [],
    categoryCounts = {},
    categorySelection = $bindable(null),
    collapsed = $bindable([]),
    presets = [],
    onaddpreset,
    onremovepreset,
    tagRows,
    tagNames,
    steps,
    fmt,
    years,
  }: {
    filters: Filters;
    /** Show DLC, hardware, soundtracks… (saved setting). */
    includeExtras: boolean;
    /** Show games no longer on the store (saved setting, off by default). */
    includeUnlisted: boolean;
    /** Show games you own (saved setting, on by default). */
    showOwned: boolean;
    /** Show games on your wishlist (saved setting, on by default). */
    showWishlisted: boolean;
    showWanted: boolean;
    /** Show games neither in your library nor on your wishlist (saved setting, on by default). */
    showOthers: boolean;
    /** Show games you ignore on Steam (saved setting, off by default). */
    showIgnored: boolean;
    /** Your own wishlist categories (none: no picker). */
    wishlistCategories?: WishlistCategory[];
    /** Games per category in this list. */
    categoryCounts?: Record<string, number>;
    /** Selected categories (saved setting); null = all. */
    categorySelection: string[] | null;
    /** Ids of collapsed sections (saved setting). */
    collapsed: string[];
    /** Saved filter presets (shown after the built-in "Clear"). */
    presets?: FilterPreset[];
    /** "+": save the current filters as a preset (the parent asks for a name). */
    onaddpreset: (state: FilterState) => void;
    /** Right-click on a preset (the parent asks before removing). */
    onremovepreset: (preset: FilterPreset) => void;
    /** Rows after every filter except the tag filter (for tag counts). */
    tagRows: GameRow[];
    tagNames: Record<number, string>;
    steps: number[];
    fmt: (cents: number) => string;
    /** Release years present in the list, newest first. */
    years: number[];
  } = $props();

  const TOP_TAGS = 10;
  /** Everything the sidebar sets, as one value (for presets). */
  const current = $derived(
    fromParts(filters, { includeExtras, includeUnlisted, showOwned, showWishlisted, showWanted, showOthers, showIgnored, wishlistCategories: categorySelection }),
  );
  /** Which sections differ from "Clear"; a collapsed one shows a dot then. */
  const active = $derived(activeSections(current));
  const isClear = $derived(sameFilterState(current, defaultFilterState()));

  function apply(s: FilterState) {
    const next = fromParts(s.filters, s); // a copy: editing the filters must not change the preset
    filters = next.filters;
    includeExtras = next.includeExtras;
    includeUnlisted = next.includeUnlisted;
    showOwned = next.showOwned;
    showWishlisted = next.showWishlisted;
    showWanted = next.showWanted;
    showOthers = next.showOthers;
    showIgnored = next.showIgnored;
    categorySelection = next.wishlistCategories;
  }
  const isCollapsed = (id: string) => collapsed.includes(id);
  const toggle = (id: string) => (collapsed = isCollapsed(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]);
  let tagQuery = $state('');

  const reviewLabel = $derived(
    filters.reviewMin <= 0 && filters.reviewMax >= 100 ? 'Any review score' : `${filters.reviewMin}% – ${filters.reviewMax}% positive`,
  );
  const indexOf = (cents: number) => Math.max(0, steps.findIndex((s) => s >= cents));
  const priceMinIndex = $derived(filters.priceMinCents == null ? 0 : indexOf(filters.priceMinCents));
  const priceMaxIndex = $derived(filters.priceMaxCents == null ? steps.length - 1 : indexOf(filters.priceMaxCents));
  const pctOf = (i: number) => (i / (steps.length - 1)) * 100;

  const counts = $derived(tagCounts(tagRows).filter(([t]) => tagNames[t]));
  const pinned = $derived([...filters.tagsInclude, ...filters.tagsExclude]);
  const tagList = $derived.by(() => {
    const q = tagQuery.trim().toLowerCase();
    const countOf = new Map(counts);
    const others = counts
      .filter(([t]) => !pinned.includes(t) && (!q || tagNames[t].toLowerCase().includes(q)))
      .slice(0, TOP_TAGS);
    return [...pinned.map((t) => [t, countOf.get(t) ?? 0] as [number, number]), ...others];
  });

  function num(v: string): number | null {
    if (v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  function setReview(which: 'min' | 'max', v: number) {
    if (which === 'min') filters.reviewMin = Math.min(v, filters.reviewMax);
    else filters.reviewMax = Math.max(v, filters.reviewMin);
  }
  function setPrice(which: 'min' | 'max', i: number) {
    if (which === 'min') {
      const idx = Math.min(i, priceMaxIndex);
      filters.priceMinCents = idx === 0 ? null : steps[idx];
    } else {
      const idx = Math.max(i, priceMinIndex);
      filters.priceMaxCents = steps[idx] === Infinity ? null : steps[idx];
    }
  }
  /** Player slider: 0 = Any (no minimum), 1..8 = PLAYER_STEPS, last = Any (no maximum). */
  const PLAYER_LAST = PLAYER_STEPS.length + 1;
  const playersMinIndex = $derived(filters.playersMin == null ? 0 : PLAYER_STEPS.indexOf(filters.playersMin) + 1);
  const playersMaxIndex = $derived(filters.playersMax == null ? PLAYER_LAST : PLAYER_STEPS.indexOf(filters.playersMax) + 1);
  function setPlayers(which: 'min' | 'max', i: number) {
    if (which === 'min') {
      const idx = Math.min(i, playersMaxIndex);
      filters.playersMin = idx === 0 || idx === PLAYER_LAST ? null : PLAYER_STEPS[idx - 1];
      // Both knobs on the right "Any": the minimum stays at 8.
      if (idx === PLAYER_LAST) filters.playersMin = PLAYER_STEPS.at(-1)!;
    } else {
      const idx = Math.max(i, playersMinIndex);
      filters.playersMax = idx === PLAYER_LAST || idx === 0 ? null : PLAYER_STEPS[idx - 1];
      if (idx === 0) filters.playersMax = PLAYER_STEPS[0];
    }
  }
  const bound = (v: string): ReleaseBound | null => (v === '' ? null : v === 'today' ? 'today' : Number(v));
  /** True when "from" starts after "to" ends; the field just changed wins and the other follows. */
  const crossed = (from: ReleaseBound | null, to: ReleaseBound | 'any' | null) =>
    from != null && to != null && to !== 'any' && boundStart(from) >= boundEnd(to);

  function setReleaseFrom(v: string) {
    const from = bound(v);
    filters.releaseFrom = from;
    if (crossed(from, filters.releaseTo)) filters.releaseTo = from;
  }
  function setReleaseTo(v: string) {
    const to = v === 'any' ? 'any' : bound(v);
    filters.releaseTo = to;
    if (to !== 'any' && crossed(filters.releaseFrom, to)) filters.releaseFrom = to;
  }

  function toggleInclude(t: number) {
    filters.tagsExclude = filters.tagsExclude.filter((x) => x !== t);
    filters.tagsInclude = filters.tagsInclude.includes(t) ? filters.tagsInclude.filter((x) => x !== t) : [...filters.tagsInclude, t];
  }
  function toggleExclude(t: number) {
    filters.tagsInclude = filters.tagsInclude.filter((x) => x !== t);
    filters.tagsExclude = filters.tagsExclude.includes(t) ? filters.tagsExclude.filter((x) => x !== t) : [...filters.tagsExclude, t];
  }
</script>

<aside class="panel">
  <!-- As tall as the results toolbar, so the presets line up with its middle. -->
  <div class="presetbar">
    <PresetRow
      defaultLabel="Clear"
      defaultTitle="Clear: every filter back to its default"
      defaultActive={isClear}
      items={presets.map((p) => ({
        id: p.id,
        name: p.name,
        active: sameFilterState(current, p.state),
        title: `${p.name}: sets ${describeFilterState(p.state)}`,
      }))}
      addTitle="Save the current filters as a preset"
      ondefault={() => apply(defaultFilterState())}
      onapply={(id) => {
        const p = presets.find((x) => x.id === id);
        if (p) apply(p.state);
      }}
      onadd={() => onaddpreset(current)}
      onremove={(id) => {
        const p = presets.find((x) => x.id === id);
        if (p) onremovepreset(p);
      }}
    />
  </div>

  <FilterSection title="Narrow by reviews & discount" collapsed={isCollapsed('reviews')} active={active.reviews} ontoggle={() => toggle('reviews')}>
    <div class="body">
      <div class="dual" style:--lo="{filters.reviewMin}%" style:--hi="{filters.reviewMax}%">
        <div class="track"></div>
        <input type="range" min="0" max="100" step="5" value={filters.reviewMin} style:z-index={filters.reviewMin > 50 ? 3 : 1}
          aria-label="Minimum percent positive" oninput={(e) => setReview('min', +e.currentTarget.value)} />
        <input type="range" min="0" max="100" step="5" value={filters.reviewMax}
          aria-label="Maximum percent positive" oninput={(e) => setReview('max', +e.currentTarget.value)} />
      </div>
      <div class="center">{reviewLabel}</div>

      <div class="label">Reviews count:</div>
      <div class="pair">
        <input type="number" min="0" placeholder="min count" value={filters.countMin ?? ''}
          oninput={(e) => (filters.countMin = num(e.currentTarget.value))} />
        <span>-</span>
        <input type="number" min="0" placeholder="max count" value={filters.countMax ?? ''}
          oninput={(e) => (filters.countMax = num(e.currentTarget.value))} />
      </div>

      <div class="label">Discount percent:</div>
      <div class="pair short">
        <input type="number" min="0" max="100" placeholder="Min %" value={filters.discountMin ?? ''}
          oninput={(e) => (filters.discountMin = num(e.currentTarget.value))} />
        <span>-</span>
        <input type="number" min="0" max="100" placeholder="Max %" value={filters.discountMax ?? ''}
          oninput={(e) => (filters.discountMax = num(e.currentTarget.value))} />
      </div>
    </div>
  </FilterSection>

  <FilterSection title="Narrow by Price" collapsed={isCollapsed('price')} active={active.price} ontoggle={() => toggle('price')}>
    <div class="body">
      <div class="dual" style:--lo="{pctOf(priceMinIndex)}%" style:--hi="{pctOf(priceMaxIndex)}%">
        <div class="track"></div>
        <input type="range" min="0" max={steps.length - 1} step="1" value={priceMinIndex}
          style:z-index={priceMinIndex > (steps.length - 1) / 2 ? 3 : 1}
          aria-label="Minimum price" oninput={(e) => setPrice('min', +e.currentTarget.value)} />
        <input type="range" min="0" max={steps.length - 1} step="1" value={priceMaxIndex}
          aria-label="Maximum price" oninput={(e) => setPrice('max', +e.currentTarget.value)} />
      </div>
      <div class="center">{priceLabel(filters.priceMinCents, filters.priceMaxCents, fmt)}</div>
    </div>
  </FilterSection>

  <FilterSection title="Narrow by co-op players" collapsed={isCollapsed('players')} active={active.players} ontoggle={() => toggle('players')}>
    <div class="body">
      <div class="dual" style:--lo="{(playersMinIndex / PLAYER_LAST) * 100}%" style:--hi="{(playersMaxIndex / PLAYER_LAST) * 100}%">
        <div class="track"></div>
        <input type="range" min="0" max={PLAYER_LAST} step="1" value={playersMinIndex}
          style:z-index={playersMinIndex > PLAYER_LAST / 2 ? 3 : 1}
          aria-label="Minimum co-op players" oninput={(e) => setPlayers('min', +e.currentTarget.value)} />
        <input type="range" min="0" max={PLAYER_LAST} step="1" value={playersMaxIndex}
          aria-label="Maximum co-op players" oninput={(e) => setPlayers('max', +e.currentTarget.value)} />
      </div>
      <div class="center" title="Player counts from co-optimus.com. Any slider position other than Any…Any hides games without a count.">{playersLabel(filters.playersMin, filters.playersMax)}</div>
    </div>
  </FilterSection>

  <FilterSection title="Narrow by release date" collapsed={isCollapsed('release')} active={active.release} ontoggle={() => toggle('release')}>
    <div class="body">
      <div class="pair dates">
        <label>
          <span>From</span>
          <select value={filters.releaseFrom == null ? '' : String(filters.releaseFrom)} onchange={(e) => setReleaseFrom(e.currentTarget.value)}>
            <option value="">—</option>
            <option value="today">Today</option>
            {#each years as y (y)}<option value={String(y)}>{y}</option>{/each}
          </select>
        </label>
        <span>-</span>
        <label>
          <span>To</span>
          <select value={filters.releaseTo == null ? '' : String(filters.releaseTo)} onchange={(e) => setReleaseTo(e.currentTarget.value)}
            title={'"Any": any release date, but hides "To be announced" and "Coming soon"'}>
            <option value="">—</option>
            <option value="any">Any</option>
            <option value="today">Today</option>
            {#each years as y (y)}<option value={String(y)}>{y}</option>{/each}
          </select>
        </label>
      </div>
      <div class="center">{releaseLabel(filters.releaseFrom, filters.releaseTo)}</div>
    </div>
  </FilterSection>

  <FilterSection title="Narrow by tag" collapsed={isCollapsed('tags')} active={active.tags} ontoggle={() => toggle('tags')}>
    <div class="body tags">
      {#each tagList as [t, n] (t)}
        {@const inc = filters.tagsInclude.includes(t)}
        {@const exc = filters.tagsExclude.includes(t)}
        <div class="tag" class:inc class:exc>
          <label>
            <input type="checkbox" checked={inc} onchange={() => toggleInclude(t)} />
            <span class="tname">{tagNames[t]}</span>
            <span class="tcount">{n}</span>
          </label>
          <button class="minus" title={exc ? 'Stop excluding this tag' : 'Exclude games with this tag'} onclick={() => toggleExclude(t)}>−</button>
        </div>
      {:else}
        <div class="muted">{tagQuery ? 'No matching tags' : 'Tags appear once games are loaded'}</div>
      {/each}
      <div class="tagmatch">
        <input class="search" type="search" placeholder="search tags" aria-label="Search for more tags" bind:value={tagQuery} />
        <Switch
          bind:checked={filters.tagsAll}
          scale={0.6}
          textScale={0.8}
          left="Any"
          right="All"
          ariaLabel="Games need all checked tags"
          title={'Any: games with at least one of the checked tags.\nAll: only games with every checked tag.\nExcluded tags (−) hide a game either way.'}
        />
      </div>
    </div>
  </FilterSection>

  <FilterSection title="Narrow by content" collapsed={isCollapsed('content')} active={active.content} ontoggle={() => toggle('content')}>
    <div class="body checks">
      <label><input type="checkbox" bind:checked={includeExtras} /> Include DLC &amp; hardware</label>
      <label title="Include items that are no longer listed in Steam's store"
        ><input type="checkbox" bind:checked={includeUnlisted} /> Include unlisted content</label
      >
      <label title="Green rows: games in your library"
        ><input type="checkbox" bind:checked={showOwned} /> Show games I own</label
      >
      <label title="Blue rows: games on your wishlist"
        ><input type="checkbox" bind:checked={showWishlisted} /> Show games on my wishlist</label
      >
      {#if wishlistCategories.length}
        <div class="sub">
          <CategoryPicker
            categories={wishlistCategories}
            counts={categoryCounts}
            bind:selected={categorySelection}
            disabled={!showWishlisted}
          />
        </div>
      {/if}
      <label title="Games on your &quot;Want to play&quot; list (pink heart)"
        ><input type="checkbox" bind:checked={showWanted} /> Show games I want to play</label
      >
      <label title="Rows without highlight: games neither in your library, on your wishlist nor on your &quot;Want to play&quot; list"
        ><input type="checkbox" bind:checked={showOthers} /> Show games not in library, wishlist or want to play</label
      >
      <label title="Games you clicked &quot;Ignore&quot; on in the Steam store"
        ><input type="checkbox" bind:checked={showIgnored} /> Show ignored games</label
      >
    </div>
  </FilterSection>

</aside>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    color: #c6d4df;
    font-size: 13px;
  }
  .presetbar {
    display: flex;
    align-items: center;
    min-height: 44px;
  }
  .body {
    padding: 12px 12px 14px;
  }
  .checks {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .checks label {
    display: flex;
    align-items: flex-start; /* a label that wraps keeps its box on the first line */
    gap: 8px;
    cursor: pointer;
  }
  .checks input {
    accent-color: #67c1f5;
    margin: 2px 0 0;
    flex: none;
  }
  /* Under its checkbox, lined up with the label text (13 px box + 8 px gap). */
  .sub {
    margin: -2px 0 2px 21px;
  }
  .center {
    text-align: center;
    color: #67c1f5;
    margin: 6px 0 4px;
  }
  .label {
    margin: 12px 0 6px;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pair.short input {
    width: 70px;
  }
  .dates label {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
  }
  .dates label span {
    color: #8f98a0;
  }
  select {
    flex: 1;
    min-width: 0;
    background: #10161d;
    border: 1px solid #2a3f5a;
    border-radius: 2px;
    color: #c6d4df;
    padding: 5px 6px;
    font: inherit;
  }
  option {
    background: #1b2838;
  }
  input[type='number'],
  .search {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    background: #10161d;
    border: 1px solid #2a3f5a;
    border-radius: 2px;
    color: #c6d4df;
    padding: 6px 8px;
    font: inherit;
  }
  /* no spinner arrows: they eat the room the placeholder needs */
  input[type='number'] {
    -moz-appearance: textfield;
    appearance: textfield;
  }
  input[type='number']::-webkit-inner-spin-button,
  input[type='number']::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  input[type='number']::placeholder,
  .search::placeholder {
    color: #556772;
    font-style: italic;
  }

  /* Tag search on the left, the Any/All switch on the right. */
  .tagmatch {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 8px;
  }
  .tagmatch .search {
    flex: 1;
    margin-top: 0;
  }
  /* Range sliders: two overlaid inputs for a min/max range, one for price. */
  .dual {
    position: relative;
    height: 22px;
  }
  .dual input[type='range'] {
    z-index: 2;
  }
  .track {
    position: absolute;
    left: 8px;
    right: 8px;
    top: 9px;
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      #2a3f5a var(--lo, 0%),
      #67c1f5 var(--lo, 0%),
      #67c1f5 var(--hi, 100%),
      #2a3f5a var(--hi, 100%)
    );
  }
  input[type='range'] {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    background: none;
    appearance: none;
    -webkit-appearance: none;
    pointer-events: none;
  }
  input[type='range']::-webkit-slider-runnable-track {
    background: none;
    height: 22px;
  }
  input[type='range']::-moz-range-track {
    background: none;
  }
  input[type='range']::-webkit-slider-thumb {
    -webkit-appearance: none;
    pointer-events: auto;
    width: 16px;
    height: 16px;
    margin-top: 3px;
    border-radius: 50%;
    background: #fff;
    border: 2px solid #1b2838;
    cursor: pointer;
  }
  input[type='range']:focus {
    outline: none;
  }
  input[type='range']:focus-visible::-webkit-slider-thumb {
    box-shadow: 0 0 0 3px rgba(103, 193, 245, 0.55);
  }
  input[type='range']:focus-visible::-moz-range-thumb {
    box-shadow: 0 0 0 3px rgba(103, 193, 245, 0.55);
  }
  input[type='range']::-moz-range-thumb {
    pointer-events: auto;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    border: 2px solid #1b2838;
    cursor: pointer;
  }

  .tags {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .tag {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 0;
  }
  .tag label {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    min-width: 0;
  }
  .tag input[type='checkbox'] {
    accent-color: #67c1f5;
    margin: 0;
  }
  .tname {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tcount {
    color: #8f98a0;
    font-style: italic;
  }
  .tag.inc .tname {
    color: #67c1f5;
  }
  .tag.exc .tname {
    color: #e06c5a;
    text-decoration: line-through;
  }
  .minus {
    flex: none;
    width: 20px;
    height: 18px;
    line-height: 16px;
    padding: 0;
    border: 0;
    border-radius: 2px;
    background: #3d4450;
    color: #c6d4df;
    cursor: pointer;
    font: inherit;
  }
  .tag.exc .minus {
    background: #a8392a;
    color: #fff;
  }
  .search {
    margin-top: 8px;
  }
  .muted {
    color: #8f98a0;
  }
</style>
