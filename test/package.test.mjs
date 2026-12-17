import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
const prompt = fs.readFileSync(0, "utf8");
fs.writeFileSync(dir + "/prompt", prompt);
setInterval(() => {
	if (!fs.existsSync(dir + "/go")) return;
	const text = fs.readFileSync(dir + "/go", "utf8") || JSON.stringify({
		status: "completed", summary: "Long task finished", evidence: "Checked fixture output"
	});
	const events = [
		{ type: "message_end", message: { role: "assistant", content: [{ type: "text", text }], stopReason: "stop", usage: { totalTokens: 12, cost: { total: 0.0025 } } } },
		{ type: "agent_settled", aborted: false },
	];
	process.stdout.write(events.map(event => JSON.stringify(event)).join(newline) + newline, () => process.exit(fs.existsSync(dir + "/exit") ? Number(fs.readFileSync(dir + "/exit")) : 0));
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

async function load(bindRuntime) {
  const { extensions, errors, runtime } = await discoverAndLoadExtensions([join(home, 'package')], home, process.env.PI_CODING_AGENT_DIR);
  assert.deepEqual(errors, []);
  assert.equal(extensions.length, 1);
  bindRuntime?.(runtime);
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

test('advisor instructions preserve project guidance and stay local to Orchestrate', async () => {
  let tools = ['read', 'edit'];
  const extension = await load(runtime => {
    runtime.getActiveTools = () => tools;
    runtime.setActiveTools = names => { tools = names; };
    runtime.setThinkingLevel = () => {};
  });
  const [start] = extension.handlers.get('before_agent_start');
  const ctx = { ...executorContext(home), ui: {} };
  const options = { sections: { project: 'Keep local conventions' } };
  await start({ systemPromptOptions: options }, ctx);
  assert.deepEqual(tools, ['read', 'bash', 'execute_task']);
  assert.equal(options.sections.project, 'Keep local conventions');
  const advice = options.sections.orchestration;
  assert.match(advice, /personally use read/i);
  assert.match(advice, /ask the user/i);
  assert.match(advice, /personally inspect/i);
  const custom = await start({ systemPrompt: 'Custom', systemPromptOptions: { forceSystemPrompt: 'Custom' } }, ctx);
  assert.equal(custom.systemPrompt, 'Custom\n\n' + advice);
  const ordinary = { systemPromptOptions: { sections: {} } };
  await start(ordinary, { ...ctx, model: executor });
  assert.deepEqual(ordinary.systemPromptOptions.sections, {});
  assert.deepEqual(tools, ['read', 'edit']);
});

test('Codemode survives activation and subsequent turns without enabling direct edits', async () => {
  const original = ['read', 'bash', 'edit', 'write', 'codemode'];
  let tools = original;
  const extension = await load(runtime => {
    runtime.getActiveTools = () => tools;
    runtime.setActiveTools = names => { tools = names; };
    runtime.setThinkingLevel = () => {};
  });
  const ctx = { ...executorContext(home), ui: {} };
  const [start] = extension.handlers.get('before_agent_start');
  for (let turn = 0; turn < 2; turn++) {
    const sections = {};
    await start({ systemPromptOptions: { sections } }, ctx);
    assert.deepEqual(tools, ['read', 'bash', 'codemode', 'execute_task']);
    assert.match(sections.orchestration, /prefer codemode/i);
  }
  const [shutdown] = extension.handlers.get('session_shutdown');
  await shutdown({}, ctx);
  assert.deepEqual(tools, original);
});

const brief = {
  task: 'Fix the parser without changing its public API.',
  context: 'Reviewed parser.ts: invalid dates roll over.',
  files: ['parser.ts'],
  acceptance: 'Reject February 30 and preserve valid leap days.',
  verify: ['Run date tests'],
  stopIf: 'The public API must change.',
};

async function delegate(reply, params = brief, exitCode = 0) {
  const extension = await load();
  const tool = extension.tools.get('execute_task').definition;
  const work = mkdtempSync(join(home, 'assignment-'));
  process.env.PI_ORCHESTRATE_TEST_DIR = work;
  writeFileSync(join(work, 'exit'), String(exitCode));
  writeFileSync(join(work, 'go'), typeof reply === 'string' ? reply : JSON.stringify(reply));
  const result = await tool.execute('assignment', params, undefined, undefined, executorContext(work));
  const prompt = join(work, 'prompt');
  return { result, prompt: existsSync(prompt) ? readFileSync(prompt, 'utf8') : undefined };
}

test('a sequential assignment requires firsthand context, scope, acceptance, checks and escalation', async () => {
  const tool = (await load()).tools.get('execute_task').definition;
  assert.equal(tool.executionMode, 'sequential');
  for (const field of Object.keys(brief)) assert.ok(tool.parameters.required.includes(field), field);
  for (const invalid of [{ context: ' ' }, { verify: [] }, { files: [' '] }, { files: undefined }, { stopIf: undefined }]) {
    const { result, prompt } = await delegate('unexpected', { ...brief, ...invalid });
    assert.equal(result.isError, true);
    assert.equal(prompt, undefined);
  }
});

test('read-only assignment conveys the prepared brief and requires advisor review', async () => {
  const assignment = { ...brief, task: 'Check parser behavior only.', files: [] };
  const { result, prompt } = await delegate({
    status: 'completed', summary: 'Checked dates', evidence: 'Leap day test passed',
  }, assignment);
  assert.match(prompt, /read.only/i);
  assert.match(prompt, /prefer codemode/i);
  assert.ok(prompt.includes(JSON.stringify(assignment)));
  assert.equal(result.details.outcome, 'completed');
  assert.equal(result.isError, false);
  assert.match(replyText(result), /Leap day test passed/);
  assert.match(replyText(result), /review/i);
});

test('a fenced report is readable but a failed process cannot claim completion', async () => {
  const report = JSON.stringify({ status: 'completed', summary: 'Fixed', evidence: 'Tests passed' });
  const fenced = await delegate('```json\n' + report + '\n```');
  assert.equal(fenced.result.details.outcome, 'completed');
  const failed = await delegate(report, brief, 1);
  assert.equal(failed.result.details.outcome, 'failed');
  assert.equal(failed.result.isError, true);
});

test('normal process exit does not turn a blocker or missing evidence into success', async () => {
  for (const status of ['blocked', 'needs_decision', 'failed']) {
    const { result, prompt } = await delegate({ status, summary: 'Unexpected API', evidence: 'See parser.ts' });
    assert.ok(prompt.includes(JSON.stringify(brief)));
    assert.equal(result.details.outcome, status);
    assert.equal(result.isError, true);
    assert.match(replyText(result), /Unexpected API/);
    assert.doesNotMatch(replyText(result), /^success/);
  }
  for (const reply of ['Cannot finish', { status: 'completed', summary: 'Done', evidence: ' ' }]) {
    const { result } = await delegate(reply);
    assert.equal(result.details.outcome, 'unconfirmed');
    assert.equal(result.isError, true);
    assert.match(replyText(result), /inspect/i);
  }
});

test('nested calls cannot launch overlapping executors in the same session', async () => {
  const extension = await load();
  const tool = extension.tools.get('execute_task').definition;
  const work = mkdtempSync(join(home, 'overlap-'));
  process.env.PI_ORCHESTRATE_TEST_DIR = work;
  writeFileSync(join(work, 'go'), '');
  const results = await Promise.all(['first', 'second'].map(id =>
    tool.execute(id, brief, undefined, undefined, executorContext(work))));
  assert.deepEqual(results.map(r => r.details.outcome).sort(), ['blocked', 'completed']);
  const next = await tool.execute('next', brief, undefined, undefined, executorContext(work));
  assert.equal(next.details.outcome, 'completed');
});

test('execute_task keeps a healthy executor running past ten minutes', async (t) => {
  const extension = await load();
  const work = mkdtempSync(join(home, 'long-'));
  process.env.PI_ORCHESTRATE_TEST_DIR = work;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const pending = extension.tools
      .get('execute_task')
      .definition.execute('call-long', { ...brief, task: 'Keep working' }, undefined, undefined, executorContext(work));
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
    .definition.execute('call-cancel', { ...brief, task: 'Stop me' }, controller.signal, undefined, executorContext(work));
  await waitForStart(work);
  controller.abort();
  const output = await pending;
  const text = replyText(output);
  assert.match(text, /Cancelled/);
  assert.equal(output.details.outcome, 'cancelled');
  assert.equal(output.isError, true, text);
});

test('child Pi processes cannot recursively register the executor', async () => {
  process.env.PI_ORCHESTRATE_CHILD = '1';
  const extension = await load();
  assert.equal(extension.tools.has('execute_task'), false);
  assert.equal(extension.commands.has('orchestrate'), false);
});
