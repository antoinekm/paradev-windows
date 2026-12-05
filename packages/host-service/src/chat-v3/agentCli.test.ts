import { describe, expect, it } from "bun:test";
import { cliFloor } from "./acpCatalogue";
import { agentCliUnsupported, windowsExecSpec } from "./agentCli";

describe.if(process.platform === "win32")("windowsExecSpec", () => {
	it("runs an npm .cmd shim through cmd.exe", () => {
		const spec = windowsExecSpec("C:\\bin\\claude.CMD", ["--version"]);
		expect(spec.file.toLowerCase()).toContain("cmd.exe");
		expect(spec.args).toEqual([
			"/d",
			"/s",
			"/c",
			"C:\\bin\\claude.CMD",
			"--version",
		]);
	});

	it("leaves a native executable alone", () => {
		expect(windowsExecSpec("C:\\bin\\claude.exe", ["--version"])).toEqual({
			file: "C:\\bin\\claude.exe",
			args: ["--version"],
		});
	});
});

describe("agentCliUnsupported", () => {
	it("names the version to install when nothing is found", () => {
		const message = agentCliUnsupported({
			binary: "codex",
			minVersion: "0.160.0",
			found: null,
			upgrade: "npm i -g @openai/codex@latest",
		});
		expect(message).toContain("codex was not found");
		expect(message).toContain("0.160.0");
		expect(message).toContain("npm i -g @openai/codex@latest");
	});

	it("names both versions when one is too old", () => {
		const message = agentCliUnsupported({
			binary: "gemini",
			minVersion: "0.62.0",
			found: "0.2.1",
			upgrade: "npm i -g @google/gemini-cli@latest",
		});
		expect(message).toContain("0.62.0 or newer");
		expect(message).toContain("0.2.1 is installed");
	});

	it("omits an upgrade command it was not given", () => {
		expect(
			agentCliUnsupported({
				binary: "opencode",
				minVersion: "1.15.5",
				found: "1.0.0",
			}),
		).not.toContain("Upgrade with");
	});
});

describe("claude hints", () => {
	const claude = { binary: "claude", ...cliFloor("claude-acp") };

	it("installs a missing claude without npm", () => {
		const message = agentCliUnsupported({ ...claude, found: null });
		expect(message).toContain("Install with: ");
		expect(message).toContain("claude.ai/install");
		expect(message).not.toContain("npm");
	});

	it("still upgrades an old claude the way it was installed", () => {
		const message = agentCliUnsupported({ ...claude, found: "2.0.0" });
		expect(message).toContain(
			"Upgrade with: npm i -g @anthropic-ai/claude-code@latest",
		);
	});
});
