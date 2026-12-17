import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

// Keep both Pi discovery and the extension's model preferences out of the real home.
const home = mkdtempSync(join(tmpdir(), 'pi-orchestrate-'));
process.env.HOME = process.env.USERPROFILE = home;
process.env.PI_CODING_AGENT_DIR = join(home, '.pi', 'agent');
delete process.env.PI_ORCHESTRATE_CHILD;
const { discoverAndLoadExtensions } = await import('@earendil-works/pi-coding-agent');

const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', home], { encoding: 'utf8' }));
execFileSync('tar', ['-xzf', join(home, pack.filename), '-C', home]);

// A stand-in `pi` keeps these checks offline: it reports one assistant message once the test signals completion.
const stub = `#!/usr/bin/env node
const fs = require("node:fs");
const dir = process.env.PI_ORCHESTRATE_TEST_DIR;
const newline = String.fromCharCode(10);
fs.writeFileSync(dir + "/started", String(process.pid));
process.stdin.resume();
setInterval(() => {
	if (!fs.existsSync(dir + "/go")) return;
	const events = [
		{ type: "message_end", message: { role: "assistant", content: [{ type: "text", text: "Long task finished" }], stopReason: "stop", usage: { totalTokens: 12, cost: { total: 0.0025 } } } },
		{ type: "agent_settled", aborted: false },
	];
	process.stdin.pause();
	process.stdout.write(events.map(event => JSON.stringify(event)).join(newline) + newline, () => process.exit(0));
}, 10);
`;
const bin = join(home, 'bin');
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, 'pi'), stub, { mode: 0o755 });
process.env.PATH = [bin, process.env.PATH].filter(Boolean).join(delimiter);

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

const executor = { provider: 'deepseek', id: 'deepseek-v4.1-flash', api: 'openai-completions', reasoning: true };

function executorContext(cwd) {
  return {
    cwd,
    model: { provider: 'orchestrate', id: 'Orchestrate' },
    modelRegistry: {
      find: (provider, id) => (provider === executor.provider && id === executor.id ? executor : undefined),
      getAvailableOfType: async (type, provider) =>
        type === 'chat' && provider === executor.provider ? [executor] : [],
    },
  };
}

async function waitForStart(work) {
  for (let attempt = 0; attempt < 500; attempt++) {
    if (existsSync(join(work, 'started'))) return;
    await delay(10);
  }
  throw new Error('The stub pi process never started');
}

const replyText = output => output.content.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('\n');

test('execute_task keeps a healthy executor running past ten minutes', async (t) => {
  const extension = await load();
  const work = mkdtempSync(join(home, 'long-'));
  process.env.PI_ORCHESTRATE_TEST_DIR = work;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const pending = extension.tools
      .get('execute_task')
      .definition.execute('call-long', { task: 'Keep working' }, undefined, undefined, executorContext(work));
    await waitForStart(work);
    t.mock.timers.tick(25 * 60 * 1000);
    writeFileSync(join(work, 'go'), '');
    const output = await pending;
    const text = replyText(output);
    assert.match(text, /^success \(exit 0\)/);
    assert.match(text, /Long task finished/);
    assert.doesNotMatch(text, /Timed out/);
    assert.equal(output.isError, false, text);
  } finally {
    t.mock.timers.reset();
  }
});

test('execute_task still stops when the caller cancels', async () => {
  const extension = await load();
  const work = mkdtempSync(join(home, 'cancel-'));
  process.env.PI_ORCHESTRATE_TEST_DIR = work;
  const controller = new AbortController();
  const pending = extension.tools
    .get('execute_task')
    .definition.execute('call-cancel', { task: 'Stop me' }, controller.signal, undefined, executorContext(work));
  await waitForStart(work);
  controller.abort();
  const output = await pending;
  const text = replyText(output);
  assert.match(text, /Cancelled/);
  assert.equal(output.isError, true, text);
});

test('child Pi processes cannot recursively register the executor', async () => {
  process.env.PI_ORCHESTRATE_CHILD = '1';
  const extension = await load();
  assert.equal(extension.tools.has('execute_task'), false);
  assert.equal(extension.commands.has('orchestrate'), false);
});
