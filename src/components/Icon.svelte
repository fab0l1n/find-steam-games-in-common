<script lang="ts">
  import { icons, type IconName } from './icons';

  let { name }: { name: IconName } = $props();
  const def = $derived(icons[name]);
</script>

<svg viewBox="0 0 16 16" width={def.size} height={def.size} aria-hidden="true">
  {#each def.paths as p, i (i)}
    <path
      d={p.d}
      fill={p.fill ?? 'currentColor'}
      stroke={p.fill === 'none' ? 'currentColor' : undefined}
      stroke-width={p.strokeWidth}
      stroke-linecap={p.round ? 'round' : undefined}
      stroke-linejoin={p.round ? 'round' : undefined}
    />
  {/each}
</svg>
