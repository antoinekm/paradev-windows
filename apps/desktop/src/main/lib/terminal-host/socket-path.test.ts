import { expect, test } from "bun:test";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { terminalHostSocketPath } from "./socket-path";

const IS_WINDOWS = process.platform === "win32";
// Path length, ownership and file modes all describe a Unix socket file. On
// Windows the function returns a named pipe, which has none of them.
const posixTest = test.skipIf(IS_WINDOWS);

test.if(IS_WINDOWS)("uses a named pipe on Windows", () => {
	const socket = terminalHostSocketPath("C:\\Users\\developer\\.paradev");
	expect(socket).toStartWith("\\\\.\\pipe\\paradev-terminal-");
	expect(terminalHostSocketPath("C:\\Users\\developer\\other")).not.toBe(
		socket,
	);
});

posixTest("preserves existing short socket paths", () => {
	expect(terminalHostSocketPath("/tmp/paradev")).toBe(
		"/tmp/paradev/terminal-host.sock",
	);
});

posixTest(
	"long worktree homes get isolated sockets within Darwin's limit",
	() => {
		const home = `/Users/developer/worktrees/${"long-branch".repeat(12)}`;
		const socket = terminalHostSocketPath(home);
		expect(Buffer.byteLength(socket)).toBeLessThan(104);
		expect(terminalHostSocketPath(join(home, "other"))).not.toBe(socket);
		expect(terminalHostSocketPath(`${home}/`)).toBe(socket);
	},
);

posixTest("bounds socket paths even when TMPDIR is too long", () => {
	expect(
		Buffer.byteLength(
			terminalHostSocketPath(`/${"h".repeat(120)}`, `/tmp/${"t".repeat(100)}`),
		),
	).toBeLessThan(104);
});
posixTest("rejects a preexisting symlink or shared socket directory", () => {
	const root = mkdtempSync("/tmp/socket-security-");
	const directory = join(root, `paradev-terminal-${userInfo().uid}`);
	try {
		symlinkSync(root, directory);
		expect(() => terminalHostSocketPath(`/${"h".repeat(120)}`, root)).toThrow(
			"not private",
		);
		rmSync(directory);
		mkdirSync(directory, { mode: 0o700 });
		chmodSync(directory, 0o777);
		expect(() => terminalHostSocketPath(`/${"h".repeat(120)}`, root)).toThrow(
			"not private",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
