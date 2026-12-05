// Where a test daemon listens.

import * as os from "node:os";
import * as path from "node:path";

/**
 * Windows has no Unix sockets, so the control channel is a named pipe there —
 * the same shape DaemonSupervisor builds for the real daemon. A pipe lives in
 * its own flat namespace, so the name carries whatever a test needs to stay
 * isolated from its neighbours.
 */
export function testSocketPath(name: string): string {
	return process.platform === "win32"
		? `\\\\.\\pipe\\${name}`
		: path.join(os.tmpdir(), `${name}.sock`);
}
