<script lang="ts">
  /** Your "Want to play" list: search your library (or paste a store link / app id) to add, × to remove. */
  import Icon from './Icon.svelte';
  import { MAX_WANT_GAMES, type WantGame } from '../lib/want-to-play';

  let {
    mine,
    owned,
    busy,
    error,
    topicUrl,
    missing = false,
    oncreate,
    onadd,
    onremove,
    onclose,
  }: {
    mine: WantGame[];
    /** null while loading. */
    owned: WantGame[] | null;
    busy: boolean;
    error: string | null;
    topicUrl?: string;
    /** The group has no "Want to play" discussion: offer to start one instead of the list. */
    missing?: boolean;
    oncreate?: () => void;
    onadd: (g: WantGame) => void;
    onremove: (appid: number) => void;
    onclose: () => void;
  } = $props();

  let query = $state('');
  /** "Create discussion" was clicked once; the next click starts it. */
  let confirming = $state(false);
  let inputEl = $state<HTMLInputElement>();
  $effect(() => inputEl?.focus());

  /** A store link or a bare app id. */
  const pastedId = $derived.by(() => {
    const q = query.trim();
    const m = q.match(/store\.steampowered\.com\/app\/(\d+)/) ?? q.match(/^(\d{1,9})$/);
    return m ? Number(m[1]) : null;
  });
  const mineIds = $derived(new Set(mine.map((g) => g.appid)));
  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q || !owned) return [];
    if (pastedId) {
      const hit = owned.find((g) => g.appid === pastedId);
      return [hit ?? { appid: pastedId, name: '' }];
    }
    return owned.filter((g) => g.name.toLowerCase().includes(q)).slice(0, 12);
  });
  const full = $derived(mine.length >= MAX_WANT_GAMES);

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onclose();
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
  <div class="dialog" role="dialog" aria-modal="true" aria-label="Want to play" onclick={(e) => e.stopPropagation()} {onkeydown}>
    <h4>Want to play</h4>
    {#if missing}
    <p>Unable to find a “Want to play” discussion. Make sure a discussion exists in this group with the title “Want to play”.</p>
    {#if confirming}
      <p class="confirm">
        Start a new discussion titled “Want to play” in this group? Every member can see it; it explains
        what the lists are, and each member's list becomes one comment in it.
      </p>
    {/if}
    {#if error}<div class="error">{error}</div>{/if}
    <div class="actions">
      {#if busy}<span class="muted">Creating…</span>{/if}
      {#if confirming}
        <button class="ok" disabled={busy} onclick={() => oncreate?.()}>Yes, create it</button>
        <button class="secondary" disabled={busy} onclick={() => (confirming = false)}>Cancel</button>
      {:else}
        <button class="ok" onclick={() => (confirming = true)}>Create discussion</button>
        <button class="secondary" onclick={onclose}>Close</button>
      {/if}
    </div>
    {:else}
    <p>
      Games you'd like to play now, owned or not. Your list is a comment in the group's
      {#if topicUrl}<a href={topicUrl} target="_blank" rel="noopener noreferrer">“Want to play” discussion</a>{:else}“Want to play” discussion{/if},
      so everyone in the group sees it.
    </p>

    <input
      bind:this={inputEl}
      bind:value={query}
      placeholder={owned === null ? 'Loading your library…' : 'Search your library, or paste a store link'}
      disabled={full}
    />
    {#if matches.length}
      <ul class="matches">
        {#each matches as g (g.appid)}
          <li>
            <button
              disabled={busy || mineIds.has(g.appid)}
              onclick={() => {
                onadd(g);
                query = '';
              }}
            >
              <Icon name="plus" />
              <span>{g.name || `App ${g.appid}`}</span>
              {#if mineIds.has(g.appid)}<span class="muted">already listed</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else if query.trim() && owned}
      <div class="muted pad">No game in your library matches. Paste a store link to add any game.</div>
    {/if}

    <div class="label">Your list ({mine.length}{full ? `, at most ${MAX_WANT_GAMES}` : ''})</div>
    {#if mine.length}
      <ul class="mine">
        {#each mine as g (g.appid)}
          <li>
            <span>{g.name || `App ${g.appid}`}</span>
            <button class="x" disabled={busy} aria-label={`Remove ${g.name}`} title="Remove" onclick={() => onremove(g.appid)}>×</button>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="muted pad">Nothing yet. You can also use the <Icon name="heart" /> button on a game in the list.</div>
    {/if}

    {#if error}<div class="error">{error}</div>{/if}
    <div class="actions">
      {#if busy}<span class="muted">Saving…</span>{/if}
      <button class="ok" onclick={onclose}>Done</button>
    </div>
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 10001;
    background: rgba(0, 0, 0, 0.6);
    display: grid;
    place-items: center;
  }
  .dialog {
    width: min(480px, calc(100vw - 32px));
    max-height: calc(100vh - 80px);
    overflow: auto;
    box-sizing: border-box;
    background: radial-gradient(circle at top left, rgba(74, 81, 92, 0.4) 0%, rgba(75, 81, 92, 0) 60%), #25282e;
    box-shadow: 0 0 12px #000;
    padding: 18px 20px;
    color: #c6d4df;
    font-size: 13px;
  }
  h4 {
    margin: 0 0 8px;
    color: #fff;
    font-size: 18px;
    font-weight: 400;
  }
  p {
    margin: 0 0 12px;
    color: #acb2b8;
  }
  a {
    color: #67c1f5;
  }
  input {
    box-sizing: border-box;
    width: 100%;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid #000;
    border-radius: 3px;
    color: #fff;
    padding: 8px 10px;
    font: inherit;
  }
  ul {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
  }
  .matches button {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    background: none;
    border: 0;
    color: #c6d4df;
    padding: 6px 8px;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .matches button:hover:not(:disabled) {
    background: rgba(229, 87, 122, 0.25);
    color: #fff;
  }
  .matches button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  .label {
    margin: 14px 0 4px;
    color: #8f98a0;
    text-transform: uppercase;
    font-size: 11px;
    letter-spacing: 0.05em;
  }
  .mine li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 4px 8px;
    background: rgba(0, 0, 0, 0.2);
    margin-bottom: 2px;
  }
  .x {
    background: none;
    border: 0;
    color: #8f98a0;
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    padding: 0 4px;
  }
  .x:hover:not(:disabled) {
    color: #fff;
  }
  .muted {
    color: #8f98a0;
  }
  .pad {
    padding: 6px 8px;
  }
  .error {
    margin-top: 10px;
    color: #e0b33c;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    margin-top: 16px;
  }
  .ok {
    background: linear-gradient(to right, #47bfff 0%, #1a44c2 60%);
    color: #fff;
    border: 0;
    border-radius: 2px;
    padding: 6px 16px;
    font: inherit;
    cursor: pointer;
  }
  .ok:disabled,
  .secondary:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .secondary {
    background: rgba(103, 193, 245, 0.15);
    color: #67c1f5;
    border: 0;
    border-radius: 2px;
    padding: 6px 16px;
    font: inherit;
    cursor: pointer;
  }
  .secondary:hover:not(:disabled) {
    background: rgba(103, 193, 245, 0.3);
  }
  .confirm {
    padding: 8px 10px;
    border-left: 2px solid #67c1f5;
    background: rgba(103, 193, 245, 0.08);
  }
</style>
