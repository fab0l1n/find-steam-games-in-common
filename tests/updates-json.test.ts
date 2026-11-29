import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDON_ID, NAME, REPO, updatesJson, xpiUrl } from '../scripts/updates-json.mjs';

const root = join(__dirname, '..');

describe('Firefox update manifest (updates.json)', () => {
  it('names the version, its release download and the file hash', () => {
    const bytes = new TextEncoder().encode('fake xpi');
    const sha = createHash('sha256').update(bytes).digest('hex');
    expect(updatesJson('0.1.25', bytes)).toEqual({
      addons: {
        'find-steam-games-in-common@fab0l1n': {
          updates: [
            {
              version: '0.1.25',
              update_link:
                'https://github.com/fab0l1n/find-steam-games-in-common/releases/download/v0.1.25/find-steam-games-in-common-0.1.25.xpi',
              update_hash: `sha256:${sha}`,
            },
          ],
        },
      },
    });
    expect(() => updatesJson('v0.1.25', bytes)).toThrow();
  });

  it('agrees with the extension: add-on ID, update address, package name', () => {
    const config = readFileSync(join(root, 'wxt.config.ts'), 'utf8');
    expect(config).toContain(`id: '${ADDON_ID}'`);
    expect(config).toContain(`update_url: 'https://github.com/${REPO}/releases/latest/download/updates.json'`);
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name).toBe(NAME);
    const workflow = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
    expect(workflow).toContain(`NAME: ${NAME}`);
    expect(xpiUrl('1.2.3')).toBe(`https://github.com/${REPO}/releases/download/v1.2.3/${NAME}-1.2.3.xpi`);
  });

  it('works from the command line, as the release workflow calls it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xpi-'));
    const xpi = join(dir, 'signed.xpi');
    writeFileSync(xpi, 'signed bytes');
    const out = execFileSync('node', [join(root, 'scripts/updates-json.mjs'), '0.2.0', xpi], { encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual(updatesJson('0.2.0', readFileSync(xpi)));
  });
});
