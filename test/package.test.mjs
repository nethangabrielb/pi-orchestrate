import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// Keep both Pi discovery and the extension's model preferences out of the real home.
const home = mkdtempSync(join(tmpdir(), 'pi-orchestrate-'));
process.env.HOME = process.env.USERPROFILE = home;
process.env.PI_CODING_AGENT_DIR = join(home, '.pi', 'agent');
delete process.env.PI_ORCHESTRATE_CHILD;
const { discoverAndLoadExtensions } = await import('@earendil-works/pi-coding-agent');

const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', home], { encoding: 'utf8' }));
execFileSync('tar', ['-xzf', join(home, pack.filename), '-C', home]);

test('public package contains only the extension and release documentation', () => {
  assert.equal(pack.name, '@nethangabrielb/pi-orchestrate');
  assert.deepEqual(pack.files.map(file => file.path).sort(), [
    'CHANGELOG.md', 'LICENSE', 'README.md', 'package.json', 'src/orchestrate.ts',
  ]);
});

async function load() {
  const { extensions, errors } = await discoverAndLoadExtensions([join(home, 'package')], home, process.env.PI_CODING_AGENT_DIR);
  assert.deepEqual(errors, []);
  assert.equal(extensions.length, 1);
  return extensions[0];
}

test('Pi discovers the packed extension and reports status without a config', async () => {
  const extension = await load();
  assert.ok(extension.tools.has('execute_task'));
  const notices = [];
  await extension.commands.get('orchestrate').handler('status', {
    ui: { notify: (message, level) => notices.push({ message, level }) },
  });
  assert.equal(notices.length, 1);
  assert.equal(notices[0].level, 'info');
  assert.match(notices[0].message, /^Configured: .+ -> .+/);
});

test('child Pi processes cannot recursively register the executor', async () => {
  process.env.PI_ORCHESTRATE_CHILD = '1';
  const extension = await load();
  assert.equal(extension.tools.has('execute_task'), false);
  assert.equal(extension.commands.has('orchestrate'), false);
});
