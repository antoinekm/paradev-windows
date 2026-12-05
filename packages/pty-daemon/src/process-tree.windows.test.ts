import { expect, test } from "bun:test";
import { parseWindowsProcessTable } from "./process-tree.windows.ts";

// Pure parsing, so these run on every platform.

test("drops a parent link the creation times make impossible", () => {
	// pid 100 predates pid 200, so it cannot be its child: Windows left a
	// recycled pid on an orphan. pid 300 postdates it and stays linked.
	const table = parseWindowsProcessTable(
		["100 200 5000", "200 1 9000", "300 200 9500"].join("\n"),
	);

	expect(table.find((row) => row.pid === 100)?.ppid).toBe(0);
	expect(table.find((row) => row.pid === 300)?.ppid).toBe(200);
});

test("keeps a parent link when either creation time is unknown", () => {
	const table = parseWindowsProcessTable(["100 200 ", "200 1 9000"].join("\n"));

	expect(table.find((row) => row.pid === 100)?.ppid).toBe(200);
});

test("reports every process as its own group with no terminal", () => {
	const [row] = parseWindowsProcessTable("4242 1 9000");

	expect(row).toEqual({ pid: 4242, ppid: 1, pgid: 4242, tty: null });
});
