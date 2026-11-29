#!/usr/bin/env node
/**
 * Writes the Firefox update manifest for a release. Installed copies find it through
 * browser_specific_settings.gecko.update_url (…/releases/latest/download/updates.json) and install
 * the version it names, from that release's download link.
 *
 * Usage: node scripts/updates-json.mjs <version> <signed .xpi> > updates.json
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ADDON_ID = 'find-steam-games-in-common@fab0l1n';
export const REPO = 'fab0l1n/find-steam-games-in-common';
export const NAME = 'find-steam-games-in-common';

/** The download link of a release's signed .xpi (versioned, so it always matches the version). */
export const xpiUrl = (version) => `https://github.com/${REPO}/releases/download/v${version}/${NAME}-${version}.xpi`;

/** updates.json content: one entry, the release's version, with the file's SHA-256 for Firefox to check. */
export function updatesJson(version, xpiBytes) {
  if (!/^\d+(\.\d+)*$/.test(version)) throw new Error(`Not a version: ${version}`);
  const hash = createHash('sha256').update(xpiBytes).digest('hex');
  return {
    addons: {
      [ADDON_ID]: {
        updates: [{ version, update_link: xpiUrl(version), update_hash: `sha256:${hash}` }],
      },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, xpi] = process.argv.slice(2);
  if (!version || !xpi) {
    console.error('Usage: node scripts/updates-json.mjs <version> <signed .xpi>');
    process.exit(1);
  }
  process.stdout.write(`${JSON.stringify(updatesJson(version, readFileSync(xpi)), null, 2)}\n`);
}
