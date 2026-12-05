#!/usr/bin/env bun
import { $ } from "bun";

// electron-builder install-app-deps triggers nested bun installs, which re-run
// this script and spawn hundreds of processes.
if (process.env.SUPERSET_POSTINSTALL_RUNNING) process.exit(0);
process.env.SUPERSET_POSTINSTALL_RUNNING = "1";

await $`sherif`.nothrow();

const catalogs = await $`bun run --filter=@superset/i18n build`.nothrow();
if (catalogs.exitCode !== 0) {
	console.error(
		"postinstall: lingui compile failed; run 'bun run check:i18n' for details",
	);
}

if (process.env.CI) process.exit(0);

await $`bun run --filter=@superset/desktop install:electron`.nothrow();

// Electron 44's V8 headers need a newer compiler than Debian bookworm's
// default gcc 12 and clang 14, so cloud sandboxes build with clang-16.
if (!process.env.CC && Bun.which("clang++-16")) {
	process.env.CC = "clang-16";
	process.env.CXX = "clang++-16";
}

const nativeDeps =
	await $`bun run --filter=@superset/desktop install:deps`.nothrow();
process.exit(nativeDeps.exitCode);
