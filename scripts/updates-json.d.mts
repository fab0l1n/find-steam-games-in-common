export const ADDON_ID: string;
export const REPO: string;
export const NAME: string;
export function xpiUrl(version: string): string;
export function updatesJson(
  version: string,
  xpiBytes: Uint8Array,
): { addons: Record<string, { updates: { version: string; update_link: string; update_hash: string }[] }> };
