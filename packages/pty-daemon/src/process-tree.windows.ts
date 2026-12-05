import { execFile } from "node:child_process";
import type { ProcessInfo, ProcessSignalError } from "./process-tree.ts";

// Win32_Process is the only built-in source that reports a parent pid:
// tasklist omits it, and wmic was removed in Windows 11 24H2. CreationDate
// comes along to validate the parent links; see linkParents. Single-quoted
// concatenation keeps the expression free of nested quoting.
const PROCESS_TABLE_ARGS = [
	"-NoProfile",
	"-NonInteractive",
	"-Command",
	"Get-CimInstance Win32_Process | ForEach-Object { [string]$_.ProcessId + ' ' + [string]$_.ParentProcessId + ' ' + [string]($_.CreationDate.Ticks) }",
];

// Bound every probe, for the same reason the POSIX path bounds ps: a stalled
// enumeration must fail the read, not wedge the kill chain.
const PROBE_TIMEOUT_MS = 5_000;

interface WindowsProcessRow extends ProcessInfo {
	/** Process creation time in .NET ticks, or null when CIM reported none. */
	createdAt: number | null;
}

/**
 * Windows keeps a dead parent's pid on its orphans and recycles pids, so an
 * unrelated process can claim a pid that our tree now holds — and a tree kill
 * would take it down. A process created before its claimed parent cannot be
 * its child, so drop that link and let the row stand alone. Links stay intact
 * whenever either creation time is unknown: only provably impossible ones go.
 */
function linkParents(rows: WindowsProcessRow[]): ProcessInfo[] {
	const createdByPid = new Map<number, number | null>(
		rows.map((row) => [row.pid, row.createdAt]),
	);
	return rows.map(({ createdAt, ...row }) => {
		const parentCreatedAt = createdByPid.get(row.ppid);
		const impossible =
			createdAt !== null &&
			parentCreatedAt !== null &&
			parentCreatedAt !== undefined &&
			parentCreatedAt > createdAt;
		return impossible ? { ...row, ppid: 0 } : row;
	});
}

/**
 * Windows reports no process group and no controlling terminal, so a process
 * is its own group and `tty` is always null. Callers that target stragglers by
 * group membership therefore collapse onto the pid they already hold, and the
 * tty pass finds nothing — `taskkill /T` covers both by walking the real child
 * list instead.
 */
export function parseWindowsProcessTable(stdout: string): ProcessInfo[] {
	const rows = stdout
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.flatMap<WindowsProcessRow>((line) => {
			const [pidText, ppidText, createdText] = line.split(/\s+/);
			const pid = Number(pidText);
			const ppid = Number(ppidText);
			if (!Number.isInteger(pid) || pid <= 0) return [];
			if (!Number.isInteger(ppid) || ppid < 0) return [];
			const created = Number(createdText);
			return [
				{
					pid,
					ppid,
					pgid: pid,
					tty: null,
					createdAt: Number.isFinite(created) && created > 0 ? created : null,
				},
			];
		});
	return linkParents(rows);
}

/** Null means the enumeration failed; an empty array means no processes. */
export function readWindowsProcessTableAsync(): Promise<ProcessInfo[] | null> {
	return new Promise((resolve) => {
		execFile(
			"powershell.exe",
			PROCESS_TABLE_ARGS,
			{ encoding: "utf8", timeout: PROBE_TIMEOUT_MS, windowsHide: true },
			(error, stdout) => {
				resolve(error ? null : parseWindowsProcessTable(stdout));
			},
		);
	});
}

/**
 * Windows exposes no `tpgid`, so foreground detection falls back to "the shell
 * has a child". On POSIX that check false-positives on suspended and
 * background jobs; cmd.exe and PowerShell have no job control, so a child of
 * the shell is a command actually running in it.
 */
export function hasRunningWindowsForegroundProcess(
	shellPid: number,
): Promise<boolean> {
	return readWindowsProcessTableAsync().then(
		(table) => table?.some((row) => row.ppid === shellPid) ?? false,
	);
}

/**
 * Windows has neither signals nor process groups. taskkill walks the child
 * list itself, so one call replaces the whole tree-and-group fan-out.
 *
 * Every signal maps to /F, the graceful ones included. Without it taskkill
 * only posts WM_CLOSE to a window, and a console process has none to receive
 * it: the polite branch ended nothing, it merely deferred the real kill to
 * the escalation a second later, and leaked the shell outright whenever
 * anything cut that escalation short. A shell outliving its session keeps the
 * session folder as its working directory, which Windows then refuses to
 * delete. Nothing short of /F ends a console process from the outside.
 *
 * Walking the tree inside taskkill also beats killing the root first and
 * reaping descendants afterwards: a Windows orphan keeps its dead parent's
 * pid, so the follow-up tree walk would no longer reach it.
 *
 * Fired and not awaited, so the daemon's event loop keeps serving every other
 * session — POSIX `process.kill` delivers asynchronously too, and the kill
 * chain's verify rounds are what confirm the outcome. `onSignalError`
 * therefore reports after the fact rather than at the call site.
 */
export function signalWindowsProcessTree(
	pid: number,
	signal: NodeJS.Signals,
	onSignalError?: (error: ProcessSignalError) => void,
): void {
	execFile(
		"taskkill.exe",
		["/F", "/T", "/PID", String(pid)],
		{ timeout: PROBE_TIMEOUT_MS, windowsHide: true },
		(error) => {
			if (error) onSignalError?.({ target: "pid", id: pid, signal, error });
		},
	);
}
