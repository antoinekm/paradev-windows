/**
 * Electron Builder Configuration - unofficial Windows build
 *
 * Extends the base config so an installed Windows build updates from this
 * fork's releases instead of the upstream repository.
 *
 * @see https://www.electron.build/configuration/configuration
 */

import type { Configuration } from "electron-builder";
import baseConfig from "./electron-builder";

const config: Configuration = {
	...baseConfig,

	publish: {
		provider: "github",
		owner: "antoinekm",
		repo: "paradev-windows",
	},

	nsis: {
		...baseConfig.nsis,
		// A per-user install needs no elevation, which keeps an unsigned
		// installer usable without an administrator prompt.
		perMachine: false,
	},
};

export default config;
