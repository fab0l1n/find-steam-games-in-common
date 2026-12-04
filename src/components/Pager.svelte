<script lang="ts">
  /**
   * Page navigation: |< < [page] > >|. The arrows sit at fixed places at both ends; the middle shows
   * the current page, or every page number after a click on it (a click on the current one again
   * goes back).
   */
  let {
    page = $bindable(1),
    count,
    showAll = $bindable(false),
  }: {
    /** 1-based. */
    page: number;
    /** Number of pages (at least 1). */
    count: number;
    showAll: boolean;
  } = $props();

  const go = (p: number) => (page = Math.min(count, Math.max(1, p)));
  const pages = $derived(Array.from({ length: count }, (_, i) => i + 1));
</script>

<nav class="pager" aria-label="Pages">
  <span class="ends">
    <button class="arrow" disabled={page <= 1} onclick={() => go(1)} aria-label="First page" title="First page">|&lt;</button>
    <button class="arrow" disabled={page <= 1} onclick={() => go(page - 1)} aria-label="Previous page" title="Previous page">&lt;</button>
  </span>
  <span class="middle">
    {#if showAll}
      {#each pages as p (p)}
        <button
          class="num"
          class:current={p === page}
          aria-current={p === page ? 'page' : undefined}
          title={p === page ? 'Show only the current page number' : `Page ${p}`}
          onclick={() => (p === page ? (showAll = false) : go(p))}>{p}</button
        >
      {/each}
    {:else}
      <button class="num current" aria-current="page" title={`Page ${page} of ${count}. Click to show all page numbers.`} onclick={() => (showAll = true)}
        >{page}</button
      >
    {/if}
  </span>
  <span class="ends">
    <button class="arrow" disabled={page >= count} onclick={() => go(page + 1)} aria-label="Next page" title="Next page">&gt;</button>
    <button class="arrow" disabled={page >= count} onclick={() => go(count)} aria-label="Last page" title="Last page">&gt;|</button>
  </span>
</nav>

<style>
  .pager {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    margin: 6px 0;
  }
  .ends {
    display: inline-flex;
    gap: 4px;
    flex: none;
  }
  .middle {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    flex: 1;
  }
  button {
    box-sizing: border-box;
    min-width: 34px;
    height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 2px;
    background: rgba(103, 193, 245, 0.15);
    color: #67c1f5;
    font: inherit;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    background: linear-gradient(-60deg, #417a9b 5%, #67c1f5 95%);
    color: #fff;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .num.current {
    background: #67c1f5;
    color: #1b2838;
    font-weight: 600;
  }
</style>
