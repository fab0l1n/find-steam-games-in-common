<script lang="ts">
  /**
   * A dropdown with a checkbox per wishlist category. Plain <select> elements can't pick several
   * entries (only the always-open Ctrl+click list box), hence this small popup.
   */
  import { UNCATEGORIZED } from '../lib/aggregate';
  import type { WishlistCategory } from '../lib/types';

  let {
    categories,
    counts,
    selected = $bindable(null),
    disabled = false,
  }: {
    categories: WishlistCategory[];
    /** Games per category id (and UNCATEGORIZED) in this group's list. */
    counts: Record<string, number>;
    /** null = all categories. */
    selected: string[] | null;
    disabled?: boolean;
  } = $props();

  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();

  const options = $derived([...categories, { id: UNCATEGORIZED, name: 'Uncategorized' }]);
  const label = $derived(
    !selected
      ? 'All categories'
      : selected.length === 1
        ? (options.find((o) => o.id === selected![0])?.name ?? '1 category')
        : `${selected.length} categories`,
  );

  function toggle(id: string) {
    const cur = selected ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    selected = next.length ? next : null; // nothing ticked = all categories again
  }

  function all(e: MouseEvent) {
    if (!selected) e.preventDefault(); // already "all": keep it ticked
    else selected = null;
  }

  // Close on a click outside (the UI lives in a shadow root, so compare the event path) or Escape.
  $effect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root && !e.composedPath().includes(root)) open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        open = false;
        trigger?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    root?.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      root?.removeEventListener('keydown', onKey);
    };
  });
  $effect(() => {
    if (disabled) open = false;
  });
</script>

<div class="picker" bind:this={root}>
  <button
    bind:this={trigger}
    type="button"
    class="trigger"
    class:open
    {disabled}
    aria-haspopup="true"
    aria-expanded={open}
    title={disabled ? 'Turn on "Show games on my wishlist" to pick categories' : 'Which of your wishlist categories to show'}
    onclick={() => (open = !open)}
  >
    <span class="label">{label}</span>
    <span class="chev" aria-hidden="true"></span>
  </button>
  {#if open}
    <div class="menu" role="group" aria-label="Wishlist categories">
      <label class="all">
        <input type="checkbox" checked={!selected} onclick={all} />
        <span class="name">All categories</span>
      </label>
      {#each options as o (o.id)}
        <label>
          <input type="checkbox" checked={!!selected?.includes(o.id)} onchange={() => toggle(o.id)} />
          <span class="name" class:muted={o.id === UNCATEGORIZED} title={o.name}>{o.name}</span>
          <span class="n">{counts[o.id] ?? 0}</span>
        </label>
      {/each}
    </div>
  {/if}
</div>

<style>
  .picker {
    position: relative;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 8px;
    background: #10161d;
    border: 1px solid #2a3f5a;
    border-radius: 2px;
    color: #c6d4df;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .trigger:hover:not(:disabled),
  .trigger.open {
    border-color: #67c1f5;
  }
  .trigger:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chev {
    flex: none;
    width: 6px;
    height: 6px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: translateY(-2px) rotate(45deg);
  }
  .trigger.open .chev {
    transform: translateY(1px) rotate(-135deg);
  }
  .menu {
    position: absolute;
    z-index: 20;
    top: calc(100% + 2px);
    left: 0;
    right: 0;
    max-height: 260px;
    overflow-y: auto;
    padding: 4px 0;
    background: #1f2b39;
    border: 1px solid #3a4b5f;
    border-radius: 2px;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.55);
  }
  .menu label {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 10px;
    cursor: pointer;
  }
  .menu label:hover {
    background: rgba(103, 193, 245, 0.12);
  }
  .menu label.all {
    border-bottom: 1px solid #2a3f5a;
    margin-bottom: 2px;
  }
  .menu input {
    accent-color: #67c1f5;
    margin: 0;
    flex: none;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name.muted {
    color: #8f98a0;
  }
  .n {
    color: #8f98a0;
    font-size: 12px;
  }
</style>
