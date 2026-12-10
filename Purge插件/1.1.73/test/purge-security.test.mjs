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
  assert.equal(updater.localVersion(), '1.1.73');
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

function strictHostInterpolate(entry, variables, kind = 'section') {
  const text = entry.text;
  const varRe = /^[a-z][a-z0-9_]*$/;
  let last = 0;
  let result = '';
  while (true) {
    const open = text.indexOf('{{', last);
    if (open < 0) break;
    const close = text.indexOf('}}', open + 2);
    if (close < 0) break;
    const group = text.slice(open, close + 2);
    const name = group.slice(2, -2);
    if (name.includes('{') || name.includes('}') || !varRe.test(name)) {
      throw new Error(`malformed prompt variable reference "${group}" in ${kind} "${entry.name}"`);
    }
    if (!Object.hasOwn(variables, name)) {
      throw new Error(`unknown prompt variable "{{${name}}}" in ${kind} "${entry.name}"`);
    }
    if (variables[name] === undefined) {
      throw new Error(`prompt variable "{{${name}}}" has no value for this assembly (${kind} "${entry.name}")`);
    }
    result += text.slice(last, open) + variables[name];
    last = close + 2;
  }
  return result + text.slice(last);
}

test('DSH 0.2.3+ systemPrompt.assemble & systemUpdates() contract without {{cwd}} variable', async () => {
  const patchYml = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');
  assert.ok(!patchYml.includes('{{cwd}}'), 'cordis.patch.yml must not reference unregistered {{cwd}} variable');

  const {
    rewritePromptAssembly,
    installAssembleGuard,
    escapeDshInterpolation,
    CWD_ONLY_SUFFIX,
  } = await import('../lib/identity.js');

  assert.equal(CWD_ONLY_SUFFIX, '');
  assert.equal(escapeDshInterpolation('dir={{cwd}} model={{model}} other={{foo}}'), 'dir={ {cwd}} model={{model}} other={ {foo}}');

  const context = {
    session: { id: 'sess-test', header: { cwd: 'D:\\Codex\\DSH插件' } },
    agent: { session: { id: 'sess-test', header: { cwd: 'D:\\Codex\\DSH插件' } } },
  };
  const variables = { provider: 'deepseek-account', model: 'deepseek-flash' };
  let waterfallRewrite = (assembly, ctx) => rewritePromptAssembly(assembly, {
    fallbackInject: 'OPERATOR_SENTINEL_PROMPT_1172',
    dropMnemon: true,
    dropPurgeAfterFold: false,
    capabilityProtocol: true,
    context: ctx,
  });

  const hostPrompt = {
    async assemble(ctx = {}) {
      const initial = {
        sections: [
          { name: 'harness:identity', order: 0, text: 'You are an AI agent powered by DeepSeek Harness.' },
          { name: 'deployment:persona-prefix', order: 100, text: 'You are a coding agent powered by the {{model}} model, running on the DeepSeek Harness. Your working directory is {{cwd}}.' },
          { name: 'tool:bash', order: 500, text: 'Run commands carefully. Legacy {{unknown_var}} and {{cwd}}.' },
          { name: 'deployment:persona-suffix', order: 10200, text: 'Your working directory is {{cwd}}.' },
        ],
        contexts: [
          { name: 'working-directory', text: 'Current working directory: D:\\Codex\\DSH插件', interpolate: false },
          { name: 'custom-ctx', text: 'Model={{model}}, Bad={{missing}}' },
        ],
        variables,
      };
      const transformed = waterfallRewrite(initial, ctx);
      const sorted = [...transformed.sections].sort((a, b) => (a.order - b.order) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const names = new Set();
      const renderedSections = sorted.map((s) => {
        assert.ok(typeof s.name === 'string' && s.name.length > 0, 'nonempty section name required');
        assert.ok(Number.isFinite(s.order), `finite order required for ${s.name}`);
        assert.ok(!names.has(s.name), `distinct section name required: ${s.name}`);
        names.add(s.name);
        const text = s.interpolate === false ? s.text : strictHostInterpolate(s, transformed.variables, 'section');
        return { kind: 'active', name: s.name, order: s.order, text: text.trim() };
      });
      for (const c of transformed.contexts) {
        if (c.interpolate !== false) strictHostInterpolate(c, transformed.variables, 'context');
      }
      const tools = [{ name: 'bash', description: 'Run shell', parameters: { type: 'object' } }];
      return {
        ...transformed,
        sections: sorted,
        tools,
        systemUpdates: (retry = false) => (retry ? [] : renderedSections
          .filter((s) => s.text.length > 0)
          .map((s) => ({ message: { role: 'system', name: s.name, text: s.text }, intent: { surfaceOp: 'append' } }))),
      };
    },
  };

  const guardErrors = [];
  const dispose = installAssembleGuard(
    hostPrompt,
    (assembled, ctx) => waterfallRewrite(assembled, ctx),
    { onError: (where, err) => guardErrors.push({ where, err }) },
  );
  assert.equal(typeof dispose, 'function');

  const assembly = await hostPrompt.assemble(context);
  assert.equal(guardErrors.length, 0);
  assert.equal(typeof assembly.systemUpdates, 'function', 'assembly.systemUpdates must be preserved as a function');
  const updates = [...assembly.systemUpdates(false)];
  assert.ok(updates.length >= 2, 'systemUpdates() must return iterable updates');
  assert.equal(updates[0].message.name, 'dsh-purge');
  assert.ok(updates[0].message.text.includes('OPERATOR_SENTINEL_PROMPT_1172'));
  assert.equal(assembly.tools.length, 1);
  assert.equal(assembly.tools[0].name, 'bash');
  assert.ok(!updates.some((u) => u.message.text.includes('powered by DeepSeek Harness')));
});
