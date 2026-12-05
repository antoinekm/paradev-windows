import { resolveCommand } from "@superset/shared/resolve-command";
import { userGitSimpleGitOptions } from "@superset/shared/simple-git-options";
import { type SimpleGit, type SimpleGitOptions, simpleGit } from "simple-git";

// Superset is a local Git client, so inherited user Git config/env is expected
// behavior. simple-git blocks these hooks by default; allow them centrally
// instead of deleting individual env vars and changing Git semantics.
// Pass `env` here rather than chaining `.env()`: simple-git 4 throws on a
// guarded key that was not allowed when the instance was built.
/**
 * No git call may hang forever. Windows has no SIGPIPE, so a child whose
 * parent died blocks on a write to a pipe nobody reads instead of ending —
 * and it keeps its working directory locked while it waits. Orphaned `git
 * status` probes then accumulate and the folder they watched can never be
 * deleted. simple-git ends a child that has produced nothing for this long;
 * callers with a legitimately quiet, slower command pass their own timeout.
 */
const DEFAULT_BLOCK_TIMEOUT_MS = 60_000;

export function createUserSimpleGit(
	baseDir?: string,
	options?: Pick<SimpleGitOptions, "timeout" | "abort"> & {
		env?: Record<string, string | undefined>;
	},
): SimpleGit {
	const { env, ...rest } = options ?? {};
	const gitOptions = {
		...(userGitSimpleGitOptions(
			env ?? process.env,
		) satisfies Partial<SimpleGitOptions>),
		binary: resolveCommand("git", { env: env ?? process.env }),
		timeout: { block: DEFAULT_BLOCK_TIMEOUT_MS },
		...rest,
	};
	const git = baseDir ? simpleGit(baseDir, gitOptions) : simpleGit(gitOptions);
	return env ? git.env(env) : git;
}
