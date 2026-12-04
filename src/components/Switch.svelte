<script lang="ts">
  /** Two-position switch with a label on each side; `checked` = knob on the right. */
  let {
    checked = $bindable(false),
    left,
    right,
    prefix = '',
    title = '',
    ariaLabel,
    scale = 1,
    textScale = 1,
  }: {
    checked?: boolean;
    left: string;
    right: string;
    prefix?: string;
    title?: string;
    ariaLabel: string;
    /** Size of the switch itself (1 = normal). */
    scale?: number;
    /** Size of the Any/All labels (1 = normal). */
    textScale?: number;
  } = $props();
</script>

<span class="wrap" {title} style:--s={scale} style:--t={textScale}>
  {#if prefix}<span class="prefix">{prefix}</span>{/if}
  <button class="switch" role="switch" aria-checked={checked} aria-label={ariaLabel} onclick={() => (checked = !checked)}>
    <span class="side" class:on={!checked}>{left}</span>
    <span class="track" class:right={checked}><span class="knob"></span></span>
    <span class="side" class:on={checked}>{right}</span>
  </button>
</span>

<style>
  .wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 2px 4px;
    background: none;
    border: 0;
    color: #8f98a0;
    font: inherit;
    cursor: pointer;
  }
  .side {
    font-size: calc(var(--t, 1) * 1em);
  }
  .side.on {
    color: #fff;
  }
  .track {
    position: relative;
    width: calc(var(--s, 1) * 38px);
    height: calc(var(--s, 1) * 20px);
    box-sizing: border-box;
    border-radius: calc(var(--s, 1) * 10px);
    background: #2a3f5a;
    border: 1px solid #3a5269;
    transition: background 0.15s;
  }
  .track.right {
    background: rgba(103, 193, 245, 0.35);
    border-color: #67c1f5;
  }
  .knob {
    position: absolute;
    top: calc(var(--s, 1) * 2px);
    left: calc(var(--s, 1) * 2px);
    width: calc(var(--s, 1) * 14px);
    height: calc(var(--s, 1) * 14px);
    border-radius: 50%;
    background: #c6d4df;
    transition: transform 0.15s;
  }
  .track.right .knob {
    transform: translateX(calc(var(--s, 1) * 18px));
    background: #fff;
  }
  .switch:focus-visible .track {
    outline: 2px solid #67c1f5;
    outline-offset: 2px;
  }
</style>
