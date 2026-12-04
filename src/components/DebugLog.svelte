<script lang="ts">
  /** Debug panel: a read-only text box with everything the loader logged, plus copy/clear. */
  let {
    lines,
    onclear,
    onclearcoop,
    busy = false,
    loadLibraries,
    onlibraries,
    open = $bindable(false),
  }: {
    lines: string[];
    onclear: () => void;
    /** Forgets the cached co-op counts (they're looked up again when shown). */
    onclearcoop: () => void;
    busy?: boolean;
    loadLibraries: boolean;
    onlibraries: (v: boolean) => void;
    open?: boolean;
  } = $props();

  let box = $state<HTMLTextAreaElement>();
  let copied = $state(false);

  $effect(() => {
    void lines.length;
    if (box) box.scrollTop = box.scrollHeight;
  });

  async function copy() {
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      box?.select();
      document.execCommand?.('copy');
    }
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }
</script>

<section class="debug">
  <header>
    <button class="toggle" onclick={() => (open = !open)} aria-expanded={open}>
      {open ? '▾' : '▸'} Debug log <span class="n">({lines.length} lines)</span>
    </button>
    {#if open}
      <span class="actions">
        <label
          class="lib"
          title="Read each member's Steam games page (about 1 MB each, cached for a day; needs you signed in to Steam). Adds every owned game to the list and powers the owner stacks, 'Owned by' in the preview and the library part of the member filter."
        >
          <input type="checkbox" checked={loadLibraries} disabled={busy} onchange={(e) => onlibraries(e.currentTarget.checked)} />
          Load libraries
        </label>
        <button onclick={onclearcoop} title="Forget the co-op player counts cached from co-optimus (normally kept 30 days). Games look them up again the next time the list shows them.">Clear co-op cache</button>
        <button onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button onclick={onclear}>Clear</button>
      </span>
    {/if}
  </header>
  {#if open}
    <textarea bind:this={box} readonly spellcheck="false" value={lines.join('\n')}></textarea>
  {/if}
</section>

<style>
  .debug {
    margin: 0 0 12px;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid #2a3f5a;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 4px 8px;
  }
  button {
    background: none;
    border: 0;
    color: #8f98a0;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    padding: 2px 4px;
  }
  button:hover:not(:disabled) {
    color: #fff;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .n {
    color: #556772;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lib {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-right: 8px;
    color: #8f98a0;
    font-size: 12px;
    cursor: pointer;
  }
  .lib input {
    accent-color: #67c1f5;
    margin: 0;
  }
  textarea {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 200px;
    margin: 0;
    padding: 8px;
    resize: vertical;
    border: 0;
    border-top: 1px solid #2a3f5a;
    background: #0b1016;
    color: #a9c0d3;
    font: 11px/1.45 Consolas, 'Courier New', monospace;
    white-space: pre;
  }
</style>
