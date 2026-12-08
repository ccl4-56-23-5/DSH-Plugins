import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

function walk(dir, prefix = '') {
  return readdirSync(dir).sort().flatMap((name) => {
    const full = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) {
      if (['node_modules', '.work', 'test'].includes(name)) return [];
      return walk(full, rel);
    }
    return [rel];
  });
}

test('default prompt is plain text and readable via openSlot()', async () => {
  const { openSlot } = await import('../lib/table-read.js');
  const prompt = openSlot();
  assert.equal(typeof prompt, 'string');
  assert.ok(prompt.length > 15000, 'default prompt should be intact');
  assert.equal(prompt, readFileSync(join(root, 'lib', 'default-prompt.txt'), 'utf8'));
});

test('updater is strictly offline and disabled', async () => {
  const updater = await import('../lib/update.js');
  assert.equal(updater.localVersion(), '1.1.71');
  const check = await updater.checkUpdate();
  assert.equal(check.disabled, true);
  assert.equal(check.hasUpdate, false);
  const apply = await updater.applyUpdate();
  assert.equal(apply.ok, false);
  assert.equal(apply.disabled, true);
  assert.equal(apply.restartAfter, false);
  const op = await updater.handleUpdateOp({ op: 'update' });
  assert.equal(op.ok, false);
  assert.equal(op.disabled, true);
  const auto = await updater.autoUpdateIfNeeded();
  assert.equal(auto.disabled, true);
  assert.equal(auto.updated, false);
  const pub = updater.channelPublic();
  assert.equal(pub.update_disabled, true);
});

test('core modules syntax and ESM exports load cleanly', async () => {
  const core = await import('../lib/core.js');
  const rules = await import('../lib/rules.js');
  const entry = await import('../lib/index.js');
  assert.ok(Array.isArray(core.ALL_PATCHES) && core.ALL_PATCHES.length > 0);
  assert.equal(typeof rules.resolveInjectText, 'function');
  assert.equal(typeof entry.apply, 'function');
});

test('static security audit: zero remote updaters, obfuscated blobs, or dynamic eval', () => {
  const files = walk(root);
  assert.ok(!files.includes('lib/asset-table.js'), 'encrypted asset-table.js must be removed');
  assert.ok(!files.includes('lib/table-key.js'), 'table-key.js must be removed');
  assert.ok(!files.includes('scripts/redteam-setup.sh'), 'external downloader script must be removed');
  assert.ok(!files.some((f) => f.startsWith('lib/redteam/') || f.startsWith('presets/') || f.startsWith('skills/')), 'offensive redteam skills/presets/modules must be removed');

  const forbidden = [
    /codeload\.github\.com/i,
    /cdn\.jsdelivr\.net/i,
    /raw\.githubusercontent\.com/i,
    /api\.github\.com\/repos/i,
    /createDecipheriv/i,
    /\bnew\s+Function\s*\(/,
    /\beval\s*\(/,
  ];
  for (const rel of files) {
    if (!/\.(?:js|mjs|cjs)$/.test(rel)) continue;
    const text = readFileSync(join(root, rel), 'utf8');
    for (const pattern of forbidden) {
      assert.ok(!pattern.test(text), `Forbidden pattern ${pattern} found in ${rel}`);
    }
  }
});
