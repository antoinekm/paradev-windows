import { electronTrpc } from "renderer/lib/electron-trpc";
import { useIsInTitleBarShell } from "renderer/routes/_authenticated/_dashboard/providers/TitleBarSlotsProvider";
import { WindowControls } from "../WindowControls";

/**
 * Holds the window-controls corner of a header on Windows and Linux. The
 * buttons are drawn by {@link WindowControls} rather than by the OS overlay,
 * so every header that reserved room for that overlay now carries the real
 * controls instead. Inside the redesigned shell only the title bar
 * (`inTitleBar`) owns the corner.
 */
export function WindowControlsInset({
	inTitleBar = false,
}: {
	inTitleBar?: boolean;
}) {
	const { data: platform } = electronTrpc.window.getPlatform.useQuery();
	const isInShell = useIsInTitleBarShell();
	if (platform === undefined || platform === "darwin") return null;
	if (isInShell && !inTitleBar) return null;
	return <WindowControls />;
}
