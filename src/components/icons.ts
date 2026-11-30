/**
 * Inline SVG icons as data (no external assets, and no HTML strings: Icon.svelte draws them with
 * plain SVG elements, so nothing is ever assigned to innerHTML).
 */

interface IconPath {
  d: string;
  /** Default: filled with the text colour. */
  fill?: 'currentColor' | 'none';
  strokeWidth?: number;
  round?: boolean;
}

export interface IconDef {
  size: number;
  paths: IconPath[];
}

const filled = (d: string): IconPath => ({ d });
const line = (d: string, strokeWidth: number, round = false): IconPath => ({ d, fill: 'none', strokeWidth, round });

export const icons = {
  thumbUp: { size: 16, paths: [filled('M1 7h3v8H1zm4 0 3.2-6c1.3 0 2 .9 1.8 2.2L9.5 6H14c1 0 1.7.9 1.5 1.9l-1.3 5.8c-.2.8-.9 1.3-1.7 1.3H5z')] },
  thumbDown: { size: 16, paths: [filled('M15 9h-3V1h3zm-4 0-3.2 6c-1.3 0-2-.9-1.8-2.2L6.5 10H2c-1 0-1.7-.9-1.5-1.9L1.8 2.3C2 1.5 2.7 1 3.5 1H11z')] },
  /** Mixed reviews: a tilde, like Steam's "~" rating. */
  tilde: { size: 16, paths: [line('M2 10.2c1.3-2.6 3-3.4 4.7-2.1 1.7 1.3 3.4 2.6 5.1.4.6-.7 1-1.4 1.2-2.2', 2.4, true)] },
  star: { size: 12, paths: [filled('m8 .8 2.2 4.6 5 .7-3.6 3.5.9 5L8 12.2l-4.5 2.4.9-5L.8 6.1l5-.7z')] },
  library: { size: 12, paths: [filled('M1 2h14v2.5H1zm0 4.75h14v2.5H1zM1 11.5h14V14H1z')] },
  /** "Want to play". */
  heart: { size: 12, paths: [filled('M8 14.5 1.9 8.6C.2 6.9.3 4.2 2 2.7c1.6-1.4 4-1.2 5.4.4L8 3.7l.6-.6c1.4-1.6 3.8-1.8 5.4-.4 1.7 1.5 1.8 4.2.1 5.9z')] },
  plus: { size: 12, paths: [line('M8 2.5v11M2.5 8h11', 2)] },
  eyeOff: { size: 12, paths: [line('M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8zM2 2l12 12', 1.5)] },
  /** Sort direction; the toolbar rotates it for "up". */
  arrowDown: { size: 14, paths: [line('M8 2.5v10M3.5 8.5 8 13l4.5-4.5', 2, true)] },
  check: { size: 12, paths: [line('m2.5 8.5 3.5 3.5 7.5-8', 2)] },
  warn: { size: 12, paths: [filled('M8 1 15.5 14.5H.5zm-.9 5v4.5h1.8V6zm0 5.6v1.8h1.8v-1.8z')] },
  refresh: { size: 12, paths: [line('M13.5 6.5A5.6 5.6 0 0 0 3 5M2.5 9.5A5.6 5.6 0 0 0 13 11', 1.6), filled('M2 1.5v4.5h4.5zM14 14.5V10H9.5z')] },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;

export function reviewTone(score: number): 'positive' | 'mixed' | 'negative' | 'none' {
  if (score >= 7) return 'positive';
  if (score >= 5) return 'mixed';
  if (score >= 1) return 'negative';
  return 'none';
}
