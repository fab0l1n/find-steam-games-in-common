<script lang="ts">
  /**
   * A row of preset buttons: a built-in default first (can't be removed), then the saved presets
   * (click to apply, right-click to remove), then "+" to save the current state. Used for members
   * and for filters.
   */
  let {
    defaultLabel,
    defaultTitle,
    defaultActive,
    items,
    addTitle,
    ondefault,
    onapply,
    onadd,
    onremove,
  }: {
    defaultLabel: string;
    defaultTitle: string;
    defaultActive: boolean;
    /** `fixed`: built in, can't be removed (no right-click); `disabled`: greyed out. */
    items: { id: string; name: string; title: string; active: boolean; fixed?: boolean; disabled?: boolean }[];
    addTitle: string;
    ondefault: () => void;
    onapply: (id: string) => void;
    onadd: () => void;
    onremove: (id: string) => void;
  } = $props();
</script>

<div class="presets">
  <button class="preset" class:active={defaultActive} onclick={ondefault} title={defaultTitle}>{defaultLabel}</button>
  {#each items as p (p.id)}
    <button
      class="preset"
      class:active={p.active}
      disabled={p.disabled}
      title={p.fixed ? p.title : `${p.title}\nRight-click to remove`}
      onclick={() => onapply(p.id)}
      oncontextmenu={(e) => {
        e.preventDefault();
        if (!p.fixed) onremove(p.id);
      }}>{p.name}</button
    >
  {/each}
  <button class="preset add" onclick={onadd} title={addTitle}>+</button>
</div>

<style>
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  /* 28px tall, like the pager buttons. */
  .preset {
    box-sizing: border-box;
    height: 28px;
    padding: 0 8px;
    line-height: 26px;
    border: 1px solid #3a5269;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.25);
    color: #c6d4df;
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .preset:hover:not(:disabled) {
    border-color: #67c1f5;
    color: #fff;
  }
  .preset:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .preset.active {
    border-color: #67c1f5;
    background: rgba(103, 193, 245, 0.18);
    color: #fff;
  }
  .preset.add {
    min-width: 28px;
    font-weight: 600;
    color: #67c1f5;
  }
</style>
