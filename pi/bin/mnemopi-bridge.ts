#!/usr/bin/env bun
/**
 * mnemopi-bridge — JSON-in/JSON-out access to the mnemopi store for the pi
 * extension, with omp's capture and recall semantics.
 *
 * Why a bridge at all: `@oh-my-pi/pi-mnemopi` is Bun-only (`bun:sqlite`, and
 * omp ships a native embedding server alongside it). pi runs on Node, so the
 * extension cannot import the library — it spawns this script with `bun`.
 * The CLI's own `store` command also cannot express what omp's backend does on
 * capture, so `capture` calls the library directly with omp's arguments and
 * omp's extraction prompt.
 *
 * Commands:
 *   capture <text> [--bank B] [--cwd P]        extract facts (LLM) then store them
 *   remember <text> [--bank B] [--source S]    store one memory verbatim
 *   recall <query> [k] [--bank B]              hybrid recall, JSON out
 *   stats [--bank B]
 *
 * Env: MNEMOPI_DATA_DIR (required). For `capture`:
 *   MNEMOPI_LLM_BASE_URL, MNEMOPI_LLM_API_KEY, MNEMOPI_LLM_MODEL
 */

import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * The library is Bun-only and normally lives in bun's global install, which is
 * not on any resolution path for a script run by absolute path — so import it
 * dynamically from a HOME-derived location, overridable for other layouts.
 */
const LIB = process.env.MNEMOPI_LIB
	?? join(process.env.HOME ?? "", ".bun/install/global/node_modules/@oh-my-pi/pi-mnemopi/src/index.ts");
const { getStats, recall, remember } = await import(LIB);

/**
 * Verbatim from omp: `pi-coding-agent/src/prompts/system/memory-extraction-system.md`.
 * Keeping the text identical is the point — capture quality is a property of
 * this prompt, and divergence would make pi's memories a different shape from
 * the ones omp already wrote into the same database.
 */
const EXTRACTION_PROMPT = `You are a precise long-term memory extractor.

Extract only persistent information explicitly stated in the user message: stable facts, explicit instructions to the assistant, stable preferences, dates, deadlines, paths, ports, and versions.

Never infer, explain, invent, or copy information from another message. Ignore greetings, acknowledgements, weather, and one-off plans. When a value is corrected, output only the latest value.

Preserve names, numbers, paths, versions, dates, and the original language exactly. Output one short plain-text fact per line with no bullets, numbering, labels, JSON, or commentary.

If nothing qualifies, output exactly NO_FACTS.`;

const MAX_EXTRACT_CHARS = 6000;
const EXTRACT_TIMEOUT_MS = 25_000;

const argv = process.argv.slice(2);
const command = argv[0];
const positional: string[] = [];
const flags = new Map<string, string>();

for (let i = 1; i < argv.length; i++) {
	const arg = argv[i];
	if (arg.startsWith("--")) {
		const name = arg.slice(2);
		const value = argv[i + 1]?.startsWith("--") ? "true" : (argv[++i] ?? "true");
		flags.set(name, value);
	} else {
		positional.push(arg);
	}
}

const explicitBank = flags.get("bank") ?? undefined;

/* ---------------------------------------------------------------- scoping */

/**
 * omp derives the project bank from `cwd` alone:
 * `<sanitized basename>-<Bun.hash(cwd).toString(36)>`
 * (`mnemopi/config.ts` → `projectBankSegment`). Reproducing it verbatim means
 * pi and omp write into the *same* per-project database — verified against the
 * existing banks under `~/.omp/agent/memories/mnemopi/banks/`.
 */
const BANK_NAME_LIMIT = 60;

function sanitizeBankName(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const cleaned = value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
	return cleaned ? cleaned.slice(0, BANK_NAME_LIMIT) : undefined;
}

/**
 * Optional namespace so pi can keep its own per-project banks instead of
 * sharing omp's. Empty by default: same cwd → same bank name as omp, which is
 * continuity when both tools work on one project, and harmless (WAL) when they
 * do it at the same time. Set `PI_MNEMOPI_BANK_PREFIX=pi` for separate stores.
 */
const BANK_PREFIX = sanitizeBankName(process.env.PI_MNEMOPI_BANK_PREFIX);

function projectBankFor(cwd: string): string {
	const root = cwd.replace(/\/+$/, "") || "/";
	const base = sanitizeBankName(root.split("/").filter(Boolean).pop() ?? "") ?? "default";
	const name = BANK_PREFIX ? `${BANK_PREFIX}-${base}` : base;
	return sanitizeBankName(`${name}-${Bun.hash(root).toString(36)}`) ?? "default";
}

const SHARED_BANK = "default";
const SCOPING = process.env.PI_MNEMOPI_SCOPING ?? "per-project-tagged";
const cwd = flags.get("cwd") ?? process.cwd();
const projectBankName = projectBankFor(cwd);

/** Write bank and recall set, mirroring `computeMnemopiBankScope`. */
const retainBank = explicitBank ?? (SCOPING === "global" ? SHARED_BANK : projectBankName);
const recallBanks = explicitBank
	? [explicitBank]
	: SCOPING === "global"
		? [SHARED_BANK]
		: SCOPING === "per-project"
			? [projectBankName]
			: [...new Set([projectBankName, SHARED_BANK])];
const out = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`);
const fail = (message: string, code = 2) => {
	process.stderr.write(`${message}\n`);
	process.exit(code);
};

if (!process.env.MNEMOPI_DATA_DIR) fail("MNEMOPI_DATA_DIR is not set");

/** omp's capture call, field for field (`mnemopi/backend.ts` → `save()`). */
function storeFact(fact: string): string {
	return remember(fact, {
		bank: retainBank,
		source: "coding-agent-learn",
		importance: 0.6,
		extractEntities: true,
		veracity: "stated",
		memoryType: "fact",
		scope: "bank",
		metadata: { cwd: flags.get("cwd") ?? process.cwd(), operation: "memory.capture" },
	} as Parameters<typeof remember>[1]);
}

async function extractFacts(text: string): Promise<string[] | null> {
	const baseUrl = (process.env.MNEMOPI_LLM_BASE_URL ?? "").replace(/\/+$/, "");
	const apiKey = process.env.MNEMOPI_LLM_API_KEY ?? "";
	const model = process.env.MNEMOPI_LLM_MODEL ?? "";
	if (!baseUrl || !apiKey || !model) return null;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);
	try {
		const response = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			signal: controller.signal,
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
				// opencode-go refuses to route without a session id.
				"x-opencode-session": crypto.randomUUID(),
			},
			body: JSON.stringify({
				model,
				messages: [
					{ role: "system", content: EXTRACTION_PROMPT },
					{ role: "user", content: text.slice(0, MAX_EXTRACT_CHARS) },
				],
				max_tokens: 400,
				temperature: 0,
			}),
		});
		if (!response.ok) {
			const body = await response.text().catch(() => "");
			fail(`extraction failed: HTTP ${response.status} ${body.slice(0, 200)}`, 3);
		}
		const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
		const content = payload.choices?.[0]?.message?.content ?? "";
		if (!content.trim() || content.trim() === "NO_FACTS") return [];
		return content
			.split("\n")
			.map(line => line.replace(/^[-*\d.\s]+/, "").trim())
			.filter(line => line.length >= 3 && line !== "NO_FACTS");
	} finally {
		clearTimeout(timer);
	}
}

try {
	if (command === "capture") {
		const text = positional.join(" ").trim();
		if (!text) fail("capture needs text");
		const facts = await extractFacts(text);
		if (facts === null) {
			out({ ok: true, skipped: "no-llm-config", facts: [], ids: [] });
		} else {
			const ids = facts.map(storeFact);
			out({ ok: true, facts, ids });
		}
	} else if (command === "remember") {
		const content = positional.join(" ").trim();
		if (!content) fail("remember needs text");
		out({ ok: true, id: storeFact(content) });
	} else if (command === "recall") {
		const query = positional[0];
		if (!query) fail("recall needs a query");
		const topK = Number(positional[1] ?? 5);
		// mnemopi has no tag-filtered recall, so scoped recall is a merge: query
		// each bank, keep the best score per memory id, then take the top k.
		const merged = new Map<string, { id: string; content: string; score: number; bank: string }>();
		for (const bankName of recallBanks) {
			let results: Awaited<ReturnType<typeof recall>> = [];
			try {
				results = await recall(query, topK, { bank: bankName } as Parameters<typeof recall>[2]);
			} catch {
				continue; // a bank that has never been written to cannot be opened
			}
			for (const result of results) {
				const id = result.id ?? "";
				if (!id || typeof result.content !== "string") continue;
				const score = typeof result.score === "number" ? result.score : 0;
				const seen = merged.get(id);
				if (!seen || score > seen.score) merged.set(id, { id, content: result.content, score, bank: bankName });
			}
		}
		out({
			ok: true,
			banks: recallBanks,
			items: [...merged.values()].sort((a, b) => b.score - a.score).slice(0, topK),
		});
	} else if (command === "stats") {
		// Report the whole recall set, and never open a bank that has no file:
		// opening one migrates and creates an empty database, which made a bare
		// `stats` from a fresh directory look like an empty store.
		const banks = explicitBank ? [explicitBank] : recallBanks;
		const rows = banks.map(bankName => {
			const dbPath = bankName === SHARED_BANK
				? join(process.env.MNEMOPI_DATA_DIR as string, "mnemopi.db")
				: join(process.env.MNEMOPI_DATA_DIR as string, "banks", bankName, "mnemopi.db");
			if (!existsSync(dbPath)) return { bank: bankName, exists: false, working: 0, episodic: 0, triples: 0 };
			const stats = getStats(bankName).beam;
			return {
				bank: bankName,
				exists: true,
				working: stats.working_memory.count,
				episodic: stats.episodic_memory.count,
				triples: stats.triples.total,
			};
		});
		out({
			ok: true,
			banks: rows,
			total: rows.reduce(
				(acc, row) => ({ working: acc.working + row.working, episodic: acc.episodic + row.episodic, triples: acc.triples + row.triples }),
				{ working: 0, episodic: 0, triples: 0 },
			),
		});
	} else {
		fail(`unknown command: ${command ?? "(none)"}`);
	}
} catch (error) {
	out({ ok: false, error: error instanceof Error ? error.message : String(error) });
	process.exit(1);
}
