#!/usr/bin/env bun
import { $ } from "bun";

// Biome exits 0 for info and warning diagnostics; any diagnostic must fail.
const result = await $`bunx @biomejs/biome@2.4.2 check ${Bun.argv.slice(2)}`
	.nothrow()
	.quiet();

const output = `${result.stdout.toString()}${result.stderr.toString()}`;
console.log(output);

if (/Found \d+ (error|info|warning)/.test(output)) process.exit(1);
process.exit(result.exitCode);
