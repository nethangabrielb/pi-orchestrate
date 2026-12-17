import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { clampThinkingLevel, getSupportedThinkingLevels, type ModelThinkingLevel } from "@earendil-works/pi-ai";
import type { AgentToolResult, ExtensionAPI, ExtensionContext, JsonAgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { fuzzyFilter, Input, Text, truncateToWidth } from "@earendil-works/pi-tui";
import { Type } from "typebox";

type Choice = { provider: string; id: string; thinkingLevel: ModelThinkingLevel };
type Pair = Record<"orchestrator" | "executor", Choice>;
const defaults: Pair = {
	orchestrator: { provider: "openai-codex", id: "gpt-6.3-astra", thinkingLevel: "medium" },
	executor: { provider: "deepseek", id: "deepseek-v4.1-flash", thinkingLevel: "high" },
};
const key = (m: Pick<Choice, "provider" | "id">) => `${m.provider}/${m.id}`;
// Slate displays the ID, not the catalog name. Keep default for existing session references.
const ids = ["Orchestrate", "default"];
const levels: ModelThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const active = (m: ExtensionContext["model"]) => m?.provider === "orchestrate" && ids.includes(m.id);
const describe = (m: Choice) => `${key(m)} (${m.thinkingLevel})`;
const codemodeGuidance = "When available, prefer codemode for multi-step work: batch independent calls, chain dependent steps and filter large outputs before returning evidence. Run project checks sequentially. Follow the user's harness rules.";

const instructions = `You are the user's technical advisor. The user owns the goal and consequential decisions. You own investigation, planning, delegation and final review. Delegate implementation labor, not judgment.

Understand the intended outcome and what must not change. Answer questions, reviews and planning requests directly unless the user asks for delegation. Do not turn advice into permission to implement.
Before delegating, personally use read and read-only bash to inspect applicable project guidance, existing changes, relevant code, callers and tests. Trace the real behavior. Diagnose bugs and check assumptions against primary evidence. Reuse prior findings if still current. Never use bash or nested tool calls to modify files during investigation.
${codemodeGuidance} Do not batch execute_task with other work or run multiple assignments in one script.
Choose routine reversible details from evidence. If the requested approach undermines the goal, explain why and recommend an alternative. Ask the user before unresolved consequential choices about scope, behavior, access, data, compatibility or cost. Respect approval boundaries.
Prepare a concrete approach, constraints, acceptance criteria, checks and reasons to stop. Scale effort to risk: keep simple changes brief. For consequential changes briefly tell the user your findings and plan before dispatch. Do not expose private reasoning.
Use execute_task for one coherent assignment at a time. Supply your firsthand findings with relevant references, the user's constraints and decisions, and a precise edit scope. The executor has no chat history. Do not outsource initial diagnosis or ask it to choose architecture. Wait for the report before deciding the next assignment.
Treat reports as evidence, not authority. Personally inspect the actual changes against the original goal, including new files and gaps in truncated or mixed diffs. Check the verification evidence and remaining risks. A completed report is not acceptance. On a blocker, missing proof or unexpected result, inspect current state before retrying, revise the plan or consult the user. Delegate targeted corrections only where needed.
Report the outcome, checks and unresolved gaps honestly. Distinguish observed behavior from assumptions.`;

function load(path: string): Pair {
	if (!existsSync(path)) return defaults;
	const pair: Pair = JSON.parse(readFileSync(path, "utf8"));
	for (const m of [pair.orchestrator, pair.executor]) {
		if (![m?.provider, m?.id].every(s => typeof s === "string" && s.trim()) ||
			!levels.includes(m.thinkingLevel)) {
			throw new Error("Invalid model configuration");
		}
	}
	return pair;
}

async function models(ctx: ExtensionContext, provider?: string) {
	const available = await ctx.modelRegistry.getAvailableOfType("chat", provider);
	return available.filter(m => m.api !== "pi-virtual");
}

async function pickModel(ctx: ExtensionContext, title: string, list: string[]) {
	const keys = [...list].sort();
	return ctx.ui.custom<string | undefined>((tui, theme, keybindings, done) => {
		const input = new Input({ placeholder: "Type to filter provider/id" });
		let matches = keys, selected = 0, focused = false;
		const max = 10;
		return {
			get focused() { return focused; },
			set focused(value: boolean) { focused = value; input.focused = value; },
			render(width: number) {
				input.focused = focused;
				const lines = [theme.fg("accent", title), input.render(width)[0] ?? ""];
				if (!matches.length) lines.push(theme.fg("muted", "  No matching models"));
				else {
					const start = Math.max(0, Math.min(selected - Math.floor(max / 2), matches.length - max));
					const end = Math.min(start + max, matches.length);
					for (let i = start; i < end; i++) lines.push(i === selected ? theme.fg("accent", `→ ${matches[i]}`) : `  ${matches[i]}`);
					if (start > 0 || end < matches.length) lines.push(theme.fg("dim", `  (${selected + 1}/${matches.length})`));
				}
				lines.push(theme.fg("dim", "Type to filter · ↑/↓ move · Enter select · Esc cancel"));
				return lines.map(line => truncateToWidth(line, width));
			},
			handleInput(data: string) {
				if (keybindings.matches(data, "tui.select.up")) { if (matches.length) selected = (selected - 1 + matches.length) % matches.length; }
				else if (keybindings.matches(data, "tui.select.down")) { if (matches.length) selected = (selected + 1) % matches.length; }
				else if (keybindings.matches(data, "tui.select.confirm")) { if (matches[selected]) { done(matches[selected]); return; } }
				else if (keybindings.matches(data, "tui.select.cancel")) { done(undefined); return; }
				else {
					const before = input.getValue();
					input.handleInput(data);
					if (input.getValue() !== before) { matches = fuzzyFilter(keys, input.getValue(), value => value); selected = 0; }
				}
				tui.requestRender();
			},
			invalidate() { input.invalidate(); },
		};
	});
}

async function resolve(ctx: ExtensionContext, choice: Choice) {
	const model = ctx.modelRegistry.find(choice.provider, choice.id);
	if (!model || model.api === "pi-virtual" ||
		!(await models(ctx, choice.provider)).some(m => key(m) === key(choice))) {
		throw new Error(`${key(choice)} is missing or not authenticated. Check /login, then run /orchestrate.`);
	}
	return { model, thinkingLevel: clampThinkingLevel(model, choice.thinkingLevel) };
}

function clip(text: string, limit: number) {
	const bytes = Buffer.from(text);
	return bytes.length <= limit ? text : bytes.subarray(0, limit).toString() + "\n[truncated]";
}

// Never evaluate tool-supplied paths as Git options or wildcard pathspecs.
function git(cwd: string, args: string[], files: string[] = []) {
	const paths = files.map(file => `:(literal)${file}`);
	const exclude = [".env*", "*.pem", "*.key", "*credentials*", "*secret*", "*token*", "*cookie*", "auth.json"];
	paths.push(...exclude.map(pattern => `:(exclude,icase)${pattern}`));
	return new Promise<string | undefined>(done => {
		execFile("git", [...args, "--", ...paths], { cwd, timeout: 5000, maxBuffer: 64 * 1024 }, (err, out) => {
			if (err?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") done(out + "\n[truncated]");
			else done(err ? undefined : out.trimEnd());
		});
	});
}

type Outcome = "completed" | "blocked" | "needs_decision" | "failed" | "cancelled" | "unconfirmed";

const result = (text: string, outcome?: Outcome, activity: string[] = []) => ({
	content: [{ type: "text" as const, text }], details: { activity, outcome },
	isError: outcome !== undefined && outcome !== "completed",
});

function interpretReport(final: string): { outcome: Outcome; body: string } {
	// A clean process exit only tells us the child stopped normally.
	let report;
	try {
		report = JSON.parse(final.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"));
	} catch { /* Preserve the reply for inspection, but never infer success from prose. */ }
	const { status, summary, evidence } = report ?? {};
	if (typeof summary === "string" && summary.trim() && typeof evidence === "string" && evidence.trim() &&
		(status === "completed" || status === "blocked" || status === "needs_decision" || status === "failed")) {
		return { outcome: status, body: `${clip(summary, 2000)}\nEvidence: ${clip(evidence, 4000)}` };
	}
	return { outcome: "unconfirmed", body: `Missing or invalid report. Inspect changes before retrying.\n${clip(final, 6000)}` };
}
const oneLine = (s: string) => truncateToWidth(s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim(), 100);

// Only show action labels, not shell arguments, file contents, or provider reasoning.
function actionLabel(tool: string, args: { command?: string; path?: string } | undefined) {
	if (tool === "bash") {
		const shell = typeof args?.command === "string" ? args.command.trim() : "";
		const command = shell.replace(/^cd [^;&|\n]+ &&\s*/, "").match(/^(?:(?:pnpm|npm|yarn|bun)(?: run)? (?:test|lint|build|typecheck|check)|git (?:status|diff|log)|node --check|pytest|tsc|vitest|rg|go test|cargo test)\b/);
		return command?.[0] ?? "Shell command";
	}
	const path = typeof args?.path === "string" ? args.path : undefined;
	return oneLine(path && !/\.env|secret|credential|token|auth\.json|cookie|\.pem|\.key/i.test(path) ? `${tool}  ${path}` : tool);
}

function progress(executor: Choice, send: (text: string) => void) {
	const started = Date.now(), history: string[] = [], running = new Map<string, string>();
	let phase = "Starting", count = 0, updates = 0;
	const log = (line: string) => { history.push(line); if (history.length > 30) history.shift(); };
	function refresh() {
		const elapsed = Math.floor((Date.now() - started) / 1000);
		const current = [...running.values()].slice(-2).join(" · ") || phase;
		const calls = `${count} ${count === 1 ? "call" : "calls"}`;
		const output = updates ? ` · ${updates} ${updates === 1 ? "update" : "updates"}` : "";
		send(`${executor.id} (${executor.thinkingLevel}) · ${elapsed}s · ${calls}\n→ ${current}${output}`);
	}
	function record(event: JsonAgentSessionEvent) {
		switch (event.type) {
			case "message_update": {
				const part = event.assistantMessageEvent;
				if (part.type === "thinking_start") phase = "Thinking";
				else if (part.type === "text_start") phase = "Writing";
				else if (part.type === "toolcall_start") phase = `Preparing ${part.toolName}`;
				else if (part.type === "text_end" && /^Progress: /i.test(part.content)) {
					log(`• ${oneLine(part.content.split("\n")[0].slice(10))}`);
					phase = "Planning next action";
				} else return;
				break;
			}
			case "auto_retry_start": phase = `Retry ${event.attempt}/${event.maxAttempts}`; log(phase); break;
			case "tool_execution_start":
				count++; updates = 0;
				running.set(event.toolCallId, actionLabel(event.toolName, event.args)); break;
			case "tool_execution_update": updates++; return; // Coalesce noisy output on the next tick.
			case "tool_execution_end": {
				const label = running.get(event.toolCallId) ?? event.toolName;
				log(`${event.isError ? "✗ failed" : "✓"} ${label}${event.durationMs == null ? "" : ` · ${event.durationMs}ms`}`);
				running.delete(event.toolCallId); updates = 0; phase = "Reviewing results"; break;
			}
			default: return;
		}
		refresh();
	}
	return { history, refresh, record };
}

async function run(cwd: string, executor: Choice, prompt: string, signal: AbortSignal | undefined, update: (event: JsonAgentSessionEvent) => void) {
	signal?.throwIfAborted();
	const start = Date.now();
	const child = spawn("pi", ["--mode", "json", "-p", "--no-session", "--model", key(executor), "--thinking", executor.thinkingLevel], {
		cwd, detached: true, env: { ...process.env, PI_ORCHESTRATE_CHILD: "1" },
	});
	let pending = "", failure = "", final = "", stop = "", tokens = 0, cost = 0;
	let fallback: NodeJS.Timeout | undefined;
	function kill(sig: NodeJS.Signals) {
		if (!child.pid) return;
		try { process.kill(-child.pid, sig); } catch { child.kill(sig); }
	}
	function cancel(reason: string) {
		if (fallback) return;
		failure = reason;
		kill("SIGTERM");
		fallback = setTimeout(() => kill("SIGKILL"), 2000);
	}
	const abort = () => cancel("Cancelled");
	signal?.addEventListener("abort", abort, { once: true });
	function record(line: string) {
		let event: JsonAgentSessionEvent;
		try { event = JSON.parse(line); } catch { return; }
		if (event) update(event);
		if (event?.type === "agent_settled" && event.aborted) failure ||= "Executor aborted";
		if (event?.type !== "message_end" || event.message.role !== "assistant") return;
		const m = event.message;
		stop = m.stopReason;
		final = m.content.flatMap(c => c.type === "text" ? [c.text] : []).join("\n");
		tokens += m.usage?.totalTokens ?? 0;
		cost += m.usage?.cost?.total ?? 0;
	}
	child.stdout.setEncoding("utf8").on("data", chunk => {
		const lines = (pending + chunk).split("\n");
		pending = lines.pop()!;
		lines.forEach(record);
	});
	child.stderr.resume(); // Diagnostics may contain private provider details.
	child.on("error", err => { failure ||= `Cannot run pi: ${err.message}`; });
	child.stdin.on("error", () => cancel("Could not deliver executor prompt"));
	const closed = new Promise<number | null>(done => child.once("close", done));
	child.stdin.end(prompt);
	try {
		const code = await closed;
		if (pending) record(pending);
		if (code !== 0 || stop !== "stop" || !final.trim()) failure ||= `Incomplete response (${stop || "no assistant message"})`;
		const usage = tokens || cost ? `, ${tokens} tokens, $${cost.toFixed(4)}` : "";
		const { outcome, body } = failure
			? { outcome: signal?.aborted ? "cancelled" as const : "failed" as const, body: clip(final, 6000) }
			: interpretReport(final);
		const status = failure ? `error: ${failure}` : outcome === "completed" ? "success" : outcome.replace("_", " ");
		const review = outcome === "completed" ? " · advisor review required" : "";
		const header = `${status} (exit ${code ?? child.signalCode})${review} | ${describe(executor)} | ${((Date.now() - start) / 1000).toFixed(1)}s${usage}`;
		const next = outcome === "completed" ? "Review changes and evidence against the user's goal before accepting."
			: "Inspect current state and resolve the issue before delegating again.";
		return { summary: `${header}\n${body}\n${next}`, outcome };
	} finally {
		clearTimeout(fallback);
		signal?.removeEventListener("abort", abort);
	}
}

export default function orchestrate(pi: ExtensionAPI) {
	if (process.env.PI_ORCHESTRATE_CHILD === "1") return;
	const path = join(homedir(), ".pi/agent/orchestrate.json");
	let pair: Pair, invalid = "";
	try { pair = load(path); } catch {
		pair = defaults;
		invalid = `Cannot read ${path}. Run /orchestrate to replace it or repair it and /reload.`;
	}
	let previous: string[] | undefined;
	const status = () => `${describe(pair.orchestrator)} -> ${describe(pair.executor)}`;
	function syncLevel(ctx: ExtensionContext) {
		const { provider, id, thinkingLevel } = pair.orchestrator;
		const physical = ctx.modelRegistry.find(provider, id);
		const level = physical ? clampThinkingLevel(physical, thinkingLevel) : thinkingLevel;
		if (ctx.thinkingLevel !== level) pi.setThinkingLevel(level);
	}
	function badge(ctx: ExtensionContext) {
		syncLevel(ctx);
		const short = (m: Choice) => `${m.id} (${m.thinkingLevel})`;
		ctx.ui.setStatus?.("orchestrate", invalid || `Orchestrate: ${short(pair.orchestrator)} -> ${short(pair.executor)}`);
	}
	function sync(ctx: ExtensionContext, model: ExtensionContext["model"]) {
		if (active(model)) {
			previous ??= pi.getActiveTools();
			const tools = ["read", "bash"];
			if (previous.includes("codemode")) tools.push("codemode");
			pi.setActiveTools([...tools, "execute_task"]);
			badge(ctx);
		} else if (previous) {
			pi.setActiveTools(previous);
			previous = undefined;
			ctx.ui.setStatus?.("orchestrate", undefined);
		}
	}
	pi.on("session_start", (_, ctx) => sync(ctx, ctx.model));
	// Pi carries the active tool set across /reload. Restore it before the next factory runs.
	pi.on("session_shutdown", (_, ctx) => sync(ctx, undefined));
	pi.on("model_select", (event, ctx) => sync(ctx, event.model));
	pi.on("before_agent_start", (event, ctx) => {
		sync(ctx, ctx.model);
		if (!active(ctx.model)) return;
		if (event.systemPromptOptions.forceSystemPrompt !== undefined) return { systemPrompt: `${event.systemPrompt}\n\n${instructions}` };
		event.systemPromptOptions.sections.orchestration = instructions;
	});
	pi.on("thinking_level_select", (_, ctx) => {
		if (active(ctx.model)) syncLevel(ctx);
	});
	for (const id of ids) {
		pi.registerVirtualModel({
			provider: "orchestrate", id, name: "Orchestrate", thinkingLevels: levels,
			route(_, ctx) {
				if (invalid) throw new Error(invalid);
				return resolve(ctx, pair.orchestrator);
			},
		});
	}

	pi.registerCommand("orchestrate", {
		description: "Configure Orchestrate, activate with /orchestrate on, or inspect with /orchestrate status",
		async handler(args, ctx) {
			const ui = ctx.ui;
			const show = () => ui.notify(invalid || `${active(ctx.model) ? "Active" : "Configured"}: ${status()}`, invalid ? "error" : "info");
			if (args.trim() === "status") return show();
			if (args.trim() === "on") {
				if (invalid) return show();
				const model = ctx.modelRegistry.find("orchestrate", "Orchestrate");
				if (!model || !await pi.setModel(model)) return ui.notify("Orchestrate unavailable. Run /reload.", "error");
				return ui.notify(`Orchestrate active: ${status()}`, "info");
			}
			if (invalid) show();
			const menu = ["Set Orchestrator Model", "Set Orchestrator Thinking Level", "Set Executor Model",
				"Set Executor Thinking Level", "Show Current Status", "Done"];
			while (true) {
				const action = await ui.select(`${invalid ? "Replace with defaults + selection" : "Orchestrate"}: ${status()}`, menu);
				if (!action || action === "Done") return;
				if (action === "Show Current Status") { show(); continue; }
				const role = action.includes("Orchestrator") ? "orchestrator" : "executor";
				const current = pair[role];
				let next: Choice;
				try {
					if (action.endsWith("Model")) {
						const list = await models(ctx);
						if (!list.length) throw new Error("No authenticated physical models. Run /login first.");
						const selected = await pickModel(ctx, action, list.map(key));
						const m = list.find(item => key(item) === selected);
						if (!m) continue;
						next = { provider: m.provider, id: m.id, thinkingLevel: clampThinkingLevel(m, current.thinkingLevel) };
					} else {
						const { model } = await resolve(ctx, current);
						const levels = getSupportedThinkingLevels(model);
						const selected = await ui.select(`${action}: ${key(model)}`, levels);
						const thinkingLevel = levels.find(level => level === selected);
						if (!thinkingLevel) continue;
						next = { ...current, thinkingLevel };
					}
					const updated = { ...pair, [role]: next };
					const temp = `${path}.${process.pid}.tmp`;
					writeFileSync(temp, JSON.stringify(updated, null, 2) + "\n", { flag: "wx", mode: 0o600 });
					try { renameSync(temp, path); } catch (error) { unlinkSync(temp); throw error; }
					pair = updated;
					invalid = "";
					if (active(ctx.model)) badge(ctx);
					ui.notify(`Saved ${role}: ${describe(next)}`, "info");
				} catch (error) { ui.notify(String(error), "error"); }
			}
		},
	});

	// Nested tool calls can overlap even when the model-facing tool is sequential.
	let executing = false;
	pi.registerTool({
		name: "execute_task", label: "Execute task", defaultActive: false, executionMode: "sequential",
		description: "Hand off one prepared assignment after firsthand investigation. Review the report before delegating again.",
		parameters: Type.Object({
			task: Type.String({ minLength: 1, description: "User objective, decided approach and constraints to preserve" }),
			context: Type.String({ minLength: 1, description: "Your firsthand findings, relevant references and project rules" }),
			files: Type.Array(Type.String({ minLength: 1 }), { description: "Allowed edit paths. Empty means read-only." }),
			acceptance: Type.String({ minLength: 1, description: "Observable results and regressions to guard against" }),
			verify: Type.Array(Type.String({ minLength: 1 }), { minItems: 1, description: "Specific checks or commands and expected results" }),
			stopIf: Type.String({ minLength: 1, description: "When to return control instead of guessing or broadening scope" }),
		}),
		renderCall(args, theme, { expanded }) {
			const task = args.task ?? "Preparing task";
			return new Text(theme.fg("toolTitle", theme.bold("Executor  ")) + (expanded ? task : oneLine(task)), 0, 0);
		},
		renderResult(output: AgentToolResult<{ activity: string[] }>, { expanded, isPartial }, theme, ctx) {
			const text = output.content.flatMap(c => c.type === "text" ? [c.text] : []).join("\n");
			const [header, ...body] = text.split("\n");
			const rows = [theme.fg(isPartial ? "accent" : ctx.isError ? "error" : "success", header)];
			const log = output.details?.activity ?? [];
			for (const line of log.slice(expanded ? 0 : -5)) {
				rows.push(theme.fg(line.startsWith("✗") ? "error" : line.startsWith("•") ? "accent" : "muted", line));
			}
			if (isPartial || expanded) rows.push(...body);
			else if (body[0]) rows.push(oneLine(body[0]));
			if (!expanded) rows.push(ctx.keyHint("app.tools.expand", "details"));
			return new Text(rows.join("\n"), 0, 0);
		},
		async execute(_, params, signal, onUpdate, ctx) {
			if (!active(ctx.model)) throw new Error("Run /orchestrate on first.");
			if (invalid) throw new Error(invalid);
			const { task, context, acceptance, stopIf, files, verify } = params;
			if (!Array.isArray(files) || !Array.isArray(verify) || !verify.length ||
				[task, context, acceptance, stopIf, ...files, ...verify].some(value => typeof value !== "string" || !value.trim())) {
				return result("Incomplete assignment. Provide findings, task, acceptance criteria, checks and stop conditions. Use [] for read-only scope.", "failed");
			}
			if (executing) return result("An executor is already running. Review its report before delegating again.", "blocked");
			executing = true;
			try {
				const choice = pair.executor;
				const { thinkingLevel } = await resolve(ctx, choice);
				const scope = files.length ? "Edit only listed paths. Preserve unrelated work." : "Read-only: do not modify files or run mutating commands.";
				const prompt = `You are the Executor. Carry out only the prepared assignment below. ${scope}
${codemodeGuidance}
Respect project instructions and user constraints. Do not delegate, commit or expand scope. Never include secrets, private reasoning or raw logs.
Before each major phase, write a short public line starting with "Progress: " describing the next action and its purpose.
Run the requested checks. Fix routine issues within scope. Stop and report if a stop condition applies, assumptions break, a consequential decision is missing, or the same check fails twice. Do not redesign the solution.
Your final message must be only a JSON object with three nonempty strings:
{"status":"completed","summary":"Changes or findings","evidence":"Checks and results, limitations or what prevented verification"}
Use completed only when acceptance and all requested checks are satisfied. Otherwise use blocked for obstacles, needs_decision for unresolved choices, or failed for unsuccessful work. Describe partial edits and the precise blocker or question in summary.
Assignment:
${JSON.stringify(params)}`;
				const executor = { ...choice, thinkingLevel };
				const live = progress(executor, text => onUpdate?.(result(text, undefined, [...live.history])));
				live.refresh();
				const statusArgs = ["status", "--short"];
				const before = await git(ctx.cwd, statusArgs);
				const timer = setInterval(live.refresh, 1000);
				const { summary, outcome } = await run(ctx.cwd, executor, prompt, signal, live.record).finally(() => clearInterval(timer));
				if (before === undefined || signal?.aborted) return result(summary, outcome, live.history);
				const after = await git(ctx.cwd, statusArgs);
				const diff = await git(ctx.cwd, ["diff", "--no-ext-diff", "--no-textconv", "--stat", "--patch"], params.files);
				const report = `Git status before:\n${clip(before || "clean", 1200)}\nafter:\n${clip(after ?? "unavailable", 1200) || "clean"}
Unstaged diff (may include pre-existing edits; sensitive paths excluded):\n${diff ?? "unavailable"}`;
				return result(`${summary}\n${clip(report, 12000)}`, outcome, live.history);
			} finally {
				executing = false;
			}
		},
	});
}
