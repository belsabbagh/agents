/**
 * omp-statusline — omp's chrome: a hairline rule with one plain coloured line,
 * both **above** the prompt, foreground-only (no filled background blocks).
 *
 * Why not a footer: pi's footer sits *below* the editor, while omp draws its
 * status line above the composer with the prompt underneath. pi places that with
 * `ctx.ui.setWidget(..., { placement: "aboveEditor" })`, so the built-in footer is
 * emptied to stop it duplicating the same facts at the bottom of the screen.
 *
 * Layout follows the user's omp settings (`~/.omp/agent/config.yml → statusLine`):
 * preset custom, separator none, transparent, compactThinkingLevel, and a git
 * segment that shows change counters instead of the branch name.
 *
 * Glyphs are omp's `nerd` preset verbatim (`pi-tui/src/theme/symbols.ts`): model
 * `\uec19`, thinking `\u{F0A9E} \u{F0A9F} \u{F0AA1} \u{F0AA3} \u{F0AA5} \u{F06D}`.
 * `PI_FOOTER_GLYPHS=unicode` swaps in a font-independent set.
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	type Color,
	foregroundAnsi,
	rgbColor,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";

/** gruvbox-omp; keep in sync with ~/.pi/agent/themes/gruvbox-omp.json. */
const C = {
	gray: "#928374",
	fg0: "#fbf1c7",
	fg2: "#d5c4a1",
	red: "#fb4934",
	green: "#b8bb26",
	yellow: "#fabd2f",
	darkYellow: "#d79921",
	blue: "#83a598",
	purple: "#d3869b",
	aqua: "#8ec07c",
	neutralGreen: "#98971a",
	rule: "#504945",
};

const NERD: Record<string, string> = {
	off: "\uec19",
	minimal: "\u{F0A9E}",
	low: "\u{F0A9F}",
	medium: "\u{F0AA1}",
	high: "\u{F0AA3}",
	xhigh: "\u{F0AA5}",
	max: "\u{F06D}",
};

const UNICODE: Record<string, string> = {
	off: "◌",
	minimal: "◔",
	low: "◑",
	medium: "◕",
	high: "●",
	xhigh: "◉",
	max: "✦",
};

const GLYPHS = process.env.PI_FOOTER_GLYPHS === "unicode" ? UNICODE : NERD;

const GLYPH_TOKEN: Record<string, string> = {
	off: "thinkingOff",
	minimal: "thinkingMinimal",
	low: "thinkingLow",
	medium: "thinkingMedium",
	high: "thinkingHigh",
	xhigh: "thinkingXhigh",
	max: "thinkingMax",
};

/** pi's own CLI, used only to borrow the provider key for the quota segment. */
const PI_BIN = process.env.PI_BIN ?? `${process.env.HOME ?? ""}/.pi/agent/bin/pi`;
const WIDGET_KEY = "omp-statusline";
const TICK_MS = 30_000;
const GIT_POLL_MS = 4_000;

interface GitCounts {
	staged: number;
	unstaged: number;
	untracked: number;
}

const colorCache = new Map<string, Color>();
function color(hex: string): Color {
	const cached = colorCache.get(hex);
	if (cached) return cached;
	const value = hex.replace("#", "");
	const rgb = rgbColor(
		Number.parseInt(value.slice(0, 2), 16),
		Number.parseInt(value.slice(2, 4), 16),
		Number.parseInt(value.slice(4, 6), 16),
	);
	colorCache.set(hex, rgb);
	return rgb;
}

function compact(count: number): string {
	if (count < 1000) return `${Math.round(count)}`;
	if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0)}k`;
	return `${(count / 1_000_000).toFixed(1)}m`;
}

function elapsed(ms: number): string {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 60) return `${minutes}m`;
	return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Path as omp draws it: repo name plus the cwd's sub-path (`repo/src/lib`), which
 * also names the worktree when the checkout is one. Falls back to `~/…` outside git.
 */
function formatPath(cwd: string, root: string | undefined): string {
	// Outside a repo there is no name to shorten against: keep the full (~-collapsed) path.
	if (!root) return shortPath(cwd);
	const relative = cwd.startsWith(root) ? cwd.slice(root.length).replace(/^\/+/, "") : "";
	const base = shortPath(root).split("/").filter(Boolean).pop() ?? shortPath(root);
	return relative ? `${base}/${relative}` : base;
}

function shortPath(cwd: string): string {
	const home = process.env.HOME;
	if (home && cwd.startsWith(home)) return `~${cwd.slice(home.length)}`;
	return cwd;
}

/** `git status --porcelain`, counted the way omp's git segment counts it. */
function parseStatus(output: string): GitCounts {
	let staged = 0;
	let unstaged = 0;
	let untracked = 0;
	for (const line of output.split("\n")) {
		if (line.length < 3) continue;
		if (line.startsWith("??")) {
			untracked += 1;
			continue;
		}
		if (line[0] !== " " && line[0] !== "!") staged += 1;
		if (line[1] !== " " && line[1] !== "!") unstaged += 1;
	}
	return { staged, unstaged, untracked };
}

interface UsageWindow {
	percent: number;
	resetsAt?: string;
}

interface UsageSnapshot {
	rolling?: UsageWindow;
	weekly?: UsageWindow;
	monthly?: UsageWindow;
}

function log(message: string): void {
	if (process.env.PI_STATUSLINE_DEBUG === "1") process.stderr.write(`[omp-statusline] ${message}\n`);
}

const USAGE_URL = "https://opencode.ai/zen/go/v1/usage";
const USAGE_POLL_MS = 180_000;

/** "2h14m" / "3d4h" — compact time remaining until a quota window resets. */
function until(resetsAt: string | undefined, now: number): string | undefined {
	if (!resetsAt) return undefined;
	const target = Date.parse(resetsAt);
	if (Number.isNaN(target)) return undefined;
	const ms = target - now;
	if (ms <= 0) return "now";
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 60) return `${Math.max(1, minutes)}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h${String(minutes % 60).padStart(2, "0")}m`;
	return `${Math.floor(hours / 24)}d${hours % 24}h`;
}

interface QuotaEntry {
	label: string;
	percent: number;
	remaining?: string;
}

/** omp's three Go windows, each with the time left before it resets. */
function formatUsage(usage: UsageSnapshot | undefined, now: number): QuotaEntry[] {
	if (!usage) return [];
	const windows: [string, UsageWindow | undefined][] = [
		["5h", usage.rolling],
		["7d", usage.weekly],
		["30d", usage.monthly],
	];
	return windows
		.filter(([, window]) => typeof window?.percent === "number")
		.map(([label, window]) => ({
			label,
			percent: Math.round(window!.percent),
			remaining: until(window!.resetsAt, now),
		}));
}

export default function (pi: ExtensionAPI): void {
	let startedAt = Date.now();
	let requestRender: (() => void) | undefined;
	let gitCounts: GitCounts = { staged: 0, unstaged: 0, untracked: 0 };
	let branch = "";
	let repoRoot: string | undefined;

	const install = (ctx: ExtensionContext): void => {
		if (!ctx.hasUI) return;
		startedAt = Date.now();
		gitCounts = { staged: 0, unstaged: 0, untracked: 0 };

		// One `rev-parse` per install: the toplevel names the repo (and the
		// worktree), while the 4 s poll only needs `status`.
		void (async () => {
			try {
				const top = await pi.exec("git", ["rev-parse", "--show-toplevel"], { timeout: 4000, cwd: ctx.cwd });
				if (top.code === 0) {
					repoRoot = top.stdout.trim() || undefined;
					requestRender?.();
				}
			} catch {
				// outside git
			}
		})();

		let apiKey: string | undefined;
		let quota: UsageSnapshot | undefined;
		const refreshUsage = async (): Promise<void> => {
			try {
				if (!apiKey) {
					const auth = await pi.exec(PI_BIN, ["auth", "print-api-key", "--provider", "opencode-go"], { timeout: 12_000 });
					apiKey = auth.stdout.trim().split("\n")[0]?.trim();
					log(`key ${apiKey ? "ok" : "missing"}`);
					if (!apiKey) return;
				}
				const response = await fetch(USAGE_URL, {
					headers: { Authorization: `Bearer ${apiKey}`, "x-opencode-session": crypto.randomUUID() },
					signal: AbortSignal.timeout(8000),
				});
				if (!response.ok) {
					log(`usage HTTP ${response.status}`);
					return;
				}
				const payload = (await response.json()) as { usage?: UsageSnapshot };
				log(`usage ${JSON.stringify(payload.usage ?? null)}`);
				if (payload.usage) {
					quota = payload.usage;
					requestRender?.();
				}
			} catch (error) {
				// quota is best-effort: keep the last good values
				log(`usage failed: ${error instanceof Error ? error.message : String(error)}`);
			}
		};

		const refreshGit = async (): Promise<void> => {
			try {
				// `--branch` gives the branch name in the first `## …` line, so the
				// clean-tree fallback does not need a second git call.
				const result = await pi.exec("git", ["status", "--porcelain", "--branch"], { timeout: 4000, cwd: ctx.cwd });
				if (result.code !== 0) return;
				const first = result.stdout.split("\n")[0] ?? "";
				if (first.startsWith("## ")) {
					const head = first.slice(3).split("...")[0]?.trim();
					branch = head && head !== "HEAD (no branch)" ? head : "";
				}
				gitCounts = parseStatus(result.stdout);
				requestRender?.();
			} catch {
				// not a repo, or git missing: the segment falls back to no-git
			}
		};

		ctx.ui.setWidget(
			WIDGET_KEY,
			(tui, theme) => {
				const mode = theme.getColorMode();
				const fg = (hex: string, text: string) => `${foregroundAnsi(color(hex), mode)}${text}\x1b[39m`;
				// omp's `separator: none` glues segments with a plain space; a dot
				// reads better on wide terminals if you prefer it (PI_STATUSLINE_SEP=dot).
				// Breathing room between segments; omp's own separator: none is a single
				// space, which reads cramped for this palette.
				const style = process.env.PI_STATUSLINE_SEP ?? "wide";
				const sep = () =>
					style === "dot" ? fg(C.rule, "  ·  ") : style === "tight" ? " " : "  ";

				const tick = setInterval(() => tui.requestRender(), TICK_MS);
				const poll = setInterval(() => void refreshGit(), GIT_POLL_MS);
				const usagePoll = setInterval(() => void refreshUsage(), USAGE_POLL_MS);
				requestRender = () => tui.requestRender();
				void refreshGit();
				void refreshUsage();

				return {
					dispose() {
						clearInterval(tick);
						clearInterval(poll);
						clearInterval(usagePoll);
						requestRender = undefined;
					},
					invalidate() {},
					render(width: number): string[] {
						if (width < 8) return [];

						let cacheRead = 0;
						let cost = 0;
						for (const entry of ctx.sessionManager.getBranch()) {
							if (entry.type !== "message" || entry.message.role !== "assistant") continue;
							const message = entry.message as AssistantMessage;
							cacheRead += message.usage?.cacheRead ?? 0;
							cost += message.usage?.cost?.total ?? 0;
						}

						const level = pi.getThinkingLevel() ?? "off";
						const glyph = GLYPHS[level] ?? GLYPHS.off;
						const usage = ctx.getContextUsage();
						const percent = usage?.percent ?? 0;
						const windowSize = usage?.contextWindow ?? 0;

						const { staged, unstaged, untracked } = gitCounts;
						const gitParts: string[] = [];
						if (staged > 0) gitParts.push(fg(C.neutralGreen, `+${staged}`));
						if (unstaged > 0) gitParts.push(fg(C.darkYellow, `~${unstaged}`));
						if (untracked > 0) gitParts.push(fg(C.blue, `?${untracked}`));

						const segments: string[] = [
							// The thinking level lives in the model-icon slot, as omp's
							// compactThinkingLevel does.
							`${theme.fg(GLYPH_TOKEN[level] ?? "thinkingHigh", glyph)} ${fg(C.purple, ctx.model?.id ?? "no-model")}`,
							// Path directly after the model, repo-relative (worktree aware).
							fg(C.aqua, formatPath(ctx.cwd, repoRoot)),
						];
						if (gitParts.length > 0) segments.push(gitParts.join(" "));
						else if (branch) segments.push(fg(C.green, branch));
						// Context window without a label, per request.
						segments.push(fg(percent >= 80 ? C.red : percent >= 60 ? C.yellow : C.blue, `${percent.toFixed(1)}%/${compact(windowSize)}`));

						// Provider quota: percent plus time left before each window resets.
						const windows = formatUsage(quota, Date.now());
						if (windows.length > 0) {
							segments.push(
								windows
									.map(entry => {
										const heat = entry.percent >= 80 ? C.red : entry.percent >= 60 ? C.yellow : C.green;
										// The window label is structure, not signal: white, so the
										// percentage is the only coloured part of the group.
										const head = `${fg(C.fg0, entry.label)} ${fg(heat, `${entry.percent}%`)}`;
										return entry.remaining ? `${head} ${fg(C.gray, `↺${entry.remaining}`)}` : head;
									})
									.join(fg(C.rule, "  ")),
							);
						}

						segments.push(fg(C.yellow, `$${cost.toFixed(3)}`), fg(C.gray, elapsed(Date.now() - startedAt)));

						const line = segments.join(sep());
						const right = cacheRead > 0 ? fg(C.gray, `R${compact(cacheRead)}`) : "";
						const gap = " ".repeat(Math.max(1, width - visibleWidth(line) - visibleWidth(right)));
						const body = truncateToWidth(line + gap + right, width);

						// Hairline rule above the coloured line — omp's separator, not a box.
						const rule = fg(C.rule, "─".repeat(width));
						return [rule, body];
					},
				};
			},
			{ placement: "aboveEditor" },
		);

		// The facts now live above the prompt; an empty footer keeps the built-in
		// one from repeating them at the bottom of the screen.
		ctx.ui.setFooter(() => ({
			render: () => [],
			invalidate() {},
		}));
	};

	pi.on("session_start", (_event, ctx) => {
		install(ctx);
	});
	pi.on("thinking_level_select", () => requestRender?.());
	pi.on("model_select", () => requestRender?.());
}
