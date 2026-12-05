import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, extname, join } from "node:path";
import { promisify } from "node:util";
import { getBinDir } from "@superset/agent-setup";
import { coerce, gte } from "semver";
import { UNGATED_VERSION } from "./acpCatalogue";

const execFileAsync = promisify(execFile);

const VERSION_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 60_000;

export type AgentCli = {
	command: string;
	version: string;
	env: NodeJS.ProcessEnv;
};

export function isExecutableFile(path: string): boolean {
	try {
		if (!statSync(path).isFile()) return false;
		accessSync(path, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

const WIN32_DIRECT_EXEC_EXTENSIONS = [".exe", ".com"];
/**
 * npm installs its bin entries as `.cmd` shims, which is how a Windows machine
 * usually ends up with an agent CLI. execFile refuses to run one since
 * CVE-2024-27980, so they go through cmd.exe — see windowsExecSpec. Native
 * executables stay ahead of them, so an installer-provided binary always wins.
 */
const WIN32_SHIM_EXTENSIONS = [".cmd", ".bat"];

function candidateNames(binary: string): string[] {
	if (process.platform !== "win32") return [binary];
	return [...WIN32_DIRECT_EXEC_EXTENSIONS, ...WIN32_SHIM_EXTENSIONS].map(
		(ext) => binary + ext,
	);
}

/**
 * How to run a resolved command: a Windows shim needs cmd.exe in front of it.
 * The arguments stay a vector rather than a joined string, so nothing in them
 * reaches a command-line parser.
 */
export function windowsExecSpec(
	command: string,
	args: string[],
): { file: string; args: string[] } {
	if (process.platform !== "win32") return { file: command, args };
	if (!WIN32_SHIM_EXTENSIONS.includes(extname(command).toLowerCase())) {
		return { file: command, args };
	}
	return {
		file: process.env.COMSPEC || "cmd.exe",
		args: ["/d", "/s", "/c", command, ...args],
	};
}

export function findOnPath(
	binary: string,
	env: NodeJS.ProcessEnv,
): string | null {
	for (const dir of (env.PATH ?? "").split(delimiter)) {
		if (!dir) continue;
		for (const name of candidateNames(binary)) {
			if (isExecutableFile(join(dir, name))) return join(dir, name);
		}
	}
	return null;
}

function supersetWrapper(binary: string): string | null {
	if (process.platform === "win32") return null;
	const wrapper = join(getBinDir(), binary);
	return isExecutableFile(wrapper) ? wrapper : null;
}

export function agentCliCommand(
	binary: string,
	env: NodeJS.ProcessEnv,
): string {
	return supersetWrapper(binary) ?? findOnPath(binary, env) ?? binary;
}

const cache = new Map<string, { at: number; version: string | null }>();

function parseVersion(output: string): string | null {
	return output.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0] ?? null;
}

async function probeVersion(
	command: string,
	env: NodeJS.ProcessEnv,
	signal?: AbortSignal,
): Promise<string | null> {
	const hit = cache.get(command);
	if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.version;
	let version: string | null = null;
	try {
		const spec = windowsExecSpec(command, ["--version"]);
		const { stdout, stderr } = await execFileAsync(spec.file, spec.args, {
			env,
			timeout: VERSION_TIMEOUT_MS,
			signal,
		});
		version = parseVersion(stdout) ?? parseVersion(stderr);
	} catch {
		version = null;
	}
	if (!signal?.aborted) cache.set(command, { at: Date.now(), version });
	return version;
}

export function clearAgentCliCache(): void {
	cache.clear();
}

export function agentCliUnsupported(options: {
	binary: string;
	minVersion: string;
	found: string | null;
	install?: string;
	upgrade?: string;
}): string {
	const wanted =
		UNGATED_VERSION === options.minVersion
			? ""
			: ` ${options.minVersion} or newer`;
	if (!options.found) {
		const command = options.install ?? options.upgrade;
		const install = command ? ` Install with: ${command}` : "";
		return (
			`${options.binary} was not found, so this chat cannot start. Install` +
			` ${options.binary}${wanted} and make sure it is on your PATH.${install}`
		);
	}
	const upgrade = options.upgrade ? ` Upgrade with: ${options.upgrade}` : "";
	return `${options.binary} ${options.minVersion} or newer is needed for chat, and ${options.found} is installed.${upgrade}`;
}

function meetsFloor(found: string, minVersion: string): boolean {
	if (minVersion === UNGATED_VERSION) return true;
	const coerced = coerce(found);
	return !coerced || gte(coerced, minVersion);
}

export async function resolveAgentCli(options: {
	binary: string;
	minVersion: string;
	install?: string;
	upgrade?: string;
	env: () => Promise<NodeJS.ProcessEnv>;
	signal?: AbortSignal;
}): Promise<AgentCli> {
	const env = await options.env();
	options.signal?.throwIfAborted();
	const command = agentCliCommand(options.binary, env);
	const found = await probeVersion(command, env, options.signal);
	if (!found || !meetsFloor(found, options.minVersion)) {
		throw new Error(agentCliUnsupported({ ...options, found }));
	}
	return { command, env, version: found };
}
