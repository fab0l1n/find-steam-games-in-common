<script lang="ts">
  import Icon from './Icon.svelte';
  import { friendsSelection, presetSelection, sameSelection, type Preset } from '../lib/selection';
  import type { Member, SourceStatus } from '../lib/types';
  import { type IconName } from './icons';
  import PresetRow from './PresetRow.svelte';

  let {
    members,
    selected,
    allSelected,
    presets,
    friendsLoaded = false,
    onselect,
    onall,
    onpreset,
    onfriends,
    onadd,
    onremove,
    wantCounts = null,
    onwantedit,
  }: {
    members: Member[];
    selected: string[];
    allSelected: boolean;
    presets: Preset[];
    /** Your friends list has loaded (members carry isFriend). */
    friendsLoaded?: boolean;
    /** `additive` = Ctrl/⌘ held: add or remove instead of replacing the selection. */
    onselect: (steamid: string, additive: boolean) => void;
    onall: () => void;
    onpreset: (p: Preset) => void;
    /** The built-in "Friends" preset: select these members. */
    onfriends: (ids: string[]) => void;
    onadd: () => void;
    onremove: (p: Preset) => void;
    /** Games per member on their "Want to play" list; null = the group has no such list (no line). */
    wantCounts?: Map<string, number> | null;
    /** Opens your own "Want to play" list (signed in, discussion found). */
    onwantedit?: () => void;
  } = $props();

  const allIds = $derived(members.map((m) => m.steamid));
  const friendIds = $derived(friendsSelection(members));
  const FRIENDS_ID = '__friends';
  const friendsItem = $derived({
    id: FRIENDS_ID,
    name: 'Friends',
    fixed: true,
    disabled: !friendsLoaded || friendIds.length === 0,
    active: friendsLoaded && friendIds.length > 0 && !allSelected && sameSelection(friendIds, selected),
    title: !friendsLoaded
      ? 'Friends: you and the members on your Steam friends list.\nNot available: your friends list could not be read (signed in to Steam?).'
      : friendIds.length
        ? `Friends: you and the members on your Steam friends list: ${friendIds.map((id) => members.find((m) => m.steamid === id)?.name ?? id).join(', ')}`
        : 'Friends: none of your Steam friends are in this group.',
  });

  const VIA: Record<string, string> = { public: 'public', login: 'via your login', store: 'yours, via your store login' };

  function line(kind: 'Wishlist' | 'Library', s: SourceStatus): { text: string; tone: string; icon: IconName | null } {
    switch (s.state) {
      case 'ok':
        return { text: `${kind} ${s.count ?? 0}${s.stale ? ' · cached' : ''}`, tone: s.stale ? 'stale' : 'ok', icon: 'check' };
      case 'hidden':
        return { text: `${kind} hidden`, tone: 'hidden', icon: 'eyeOff' };
      case 'signin':
        return { text: `${kind}: sign in`, tone: 'hidden', icon: 'eyeOff' };
      case 'error':
        return { text: `${kind} failed`, tone: 'error', icon: 'warn' };
      case 'skipped':
        return { text: `${kind} off`, tone: 'off', icon: null };
      default:
        return { text: `${kind} …`, tone: 'loading', icon: null };
    }
  }

  function describe(kind: string, s: SourceStatus): string {
    const when = s.fetchedAt ? ` (fetched ${new Date(s.fetchedAt).toLocaleString()})` : '';
    switch (s.state) {
      case 'ok':
        return `${kind}: ${s.count} items, ${VIA[s.via ?? 'public'] ?? s.via}${when}${s.stale ? `. Refresh failed, showing cached data: ${s.error}` : ''}`;
      case 'loading':
        return `${kind}: loading…`;
      case 'skipped':
        return `${kind}: not loaded (switched off)`;
      default:
        return `${kind}: ${s.error ?? s.state}${when}`;
    }
  }

  function title(m: Member): string {
    const privacy = m.profilePrivacy === 'unknown' ? '' : `Profile: ${m.profilePrivacy}\n`;
    return `${m.name}${m.isViewer ? ' (you)' : m.isFriend ? ' (friend)' : ''}\n${privacy}${describe('Wishlist', m.wishlist)}\n${describe('Library', m.library)}${wantCounts ? `
Want to play: ${wantCounts.get(m.steamid) ? `${wantCounts.get(m.steamid)} games` : 'no list in the discussion'}` : ''}${m.wishlist.state === 'hidden' ? '\n\nFix: Steam → Edit Profile → Privacy Settings → Game details: Public.' : ''}\n\nClick: only this member. Ctrl+click (⌘ on Mac): add or remove.`;
  }
</script>

<div class="wrap">
  <PresetRow
    defaultLabel="All"
    defaultTitle="Select all members"
    defaultActive={allSelected}
    items={[friendsItem, ...presets.map((p) => {
      const sel = presetSelection(p, allIds);
      return {
        id: p.id,
        name: p.name,
        active: !allSelected && sameSelection(sel, selected),
        title: `${p.name}: ${sel.map((id) => members.find((m) => m.steamid === id)?.name ?? id).join(', ')}`,
      };
    })]}
    addTitle="Save the current selection as a preset"
    ondefault={onall}
    onapply={(id) => {
      if (id === FRIENDS_ID) return onfriends(friendIds);
      const p = presets.find((x) => x.id === id);
      if (p) onpreset(p);
    }}
    onadd={onadd}
    onremove={(id) => {
      const p = presets.find((x) => x.id === id);
      if (p) onremove(p);
    }}
  />

  <div class="strip">
    {#each members as m (m.steamid)}
      {@const w = line('Wishlist', m.wishlist)}
      {@const l = line('Library', m.library)}
      <div class="cell">
      <button
        class="chip"
        class:selected={!allSelected && selected.includes(m.steamid)}
        class:unselected={!allSelected && !selected.includes(m.steamid)}
        class:roomy={m.isViewer && !!onwantedit}
        class:dim={m.wishlist.state === 'hidden' || m.wishlist.state === 'error'}
        title={title(m)}
        onclick={(e) => onselect(m.steamid, e.ctrlKey || e.metaKey)}
      >
        {#if m.avatar}
          <img class="av" src={m.avatar} alt="" />
        {:else}
          <span class="av ph">{m.name.slice(0, 1).toUpperCase()}</span>
        {/if}
        <span class="txt">
          <span class="name">{m.name}{#if m.isViewer}<span class="you">&nbsp;(you)</span>{/if}</span>
          <span class="st {w.tone}">{#if w.icon}<Icon name={w.icon} />{/if}{w.text}</span>
          <span class="st {l.tone}">{#if l.icon}<Icon name={l.icon} />{/if}{l.text}</span>
          {#if wantCounts}{@const n = wantCounts.get(m.steamid) ?? 0}<span class="st {n ? 'ok' : 'hidden'}"><Icon name={n ? 'check' : 'eyeOff'} />Want to play {n}</span>{/if}
        </span>
      </button>
      {#if m.isViewer && onwantedit}
        <button class="edit" title="Edit your “Want to play” list" aria-label="Edit your Want to play list" onclick={onwantedit}><Icon name="heart" /></button>
      {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .strip {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cell {
    position: relative;
    display: flex;
  }
  .edit {
    position: absolute;
    top: 3px;
    right: 3px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 2px;
    background: rgba(229, 87, 122, 0.2);
    color: #e5577a;
    cursor: pointer;
    font-size: 11px;
  }
  .edit:hover {
    background: #e5577a;
    color: #fff;
  }
  .chip {
    display: flex;
    gap: 8px;
    align-items: center;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid transparent;
    border-radius: 3px;
    padding: 5px 10px 5px 5px;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    min-width: 150px;
  }
  .chip.roomy {
    padding-right: 30px;
  }
  .chip:hover {
    background: rgba(103, 193, 245, 0.12);
  }
  .chip.selected {
    border-color: #67c1f5;
    background: rgba(103, 193, 245, 0.18);
  }
  .chip.unselected {
    opacity: 0.45;
  }
  .chip.unselected:hover {
    opacity: 0.8;
  }
  .chip.dim .av {
    filter: grayscale(1);
    opacity: 0.55;
  }
  .av {
    width: 36px;
    height: 36px;
    border-radius: 2px;
    flex: none;
  }
  .ph {
    display: grid;
    place-items: center;
    background: #2a475e;
    color: #c6d4df;
    font-weight: 600;
  }
  .txt {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .name {
    color: #fff;
    font-size: 13px;
  }
  .you {
    color: #8f98a0;
  }
  .st {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    font-size: 11px;
  }
  .st.ok {
    color: #8bc53f;
  }
  .st.stale {
    color: #e0b33c;
  }
  .st.hidden {
    color: #8f98a0;
  }
  .st.error {
    color: #e06c5a;
  }
  .st.off,
  .st.loading {
    color: #556772;
  }
</style>
