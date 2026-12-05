import { useLingui } from "@lingui/react/macro";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
} from "@superset/ui/lib/header-controls";
import { cn } from "@superset/ui/utils";
import { useEffect } from "react";
import { LuCopy, LuMinus, LuSquare, LuX } from "react-icons/lu";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { electronTrpcClient } from "renderer/lib/trpc-client";

/**
 * The window buttons on Windows and Linux, drawn here rather than by the OS
 * overlay so they carry the same icon set, stroke and hover fill as every
 * other control in the row. The trade is Windows 11's snap layouts, which
 * only appear over a native maximise button.
 */
export function WindowControls() {
	const { t } = useLingui();
	const { data: platform } = electronTrpc.window.getPlatform.useQuery();
	const { data: isMaximized, refetch } =
		electronTrpc.window.isMaximized.useQuery();

	// Win+Up, a double click on the drag strip and the snap menus all maximise
	// without passing through these buttons, and every one of them resizes.
	useEffect(() => {
		const onResize = () => void refetch();
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [refetch]);

	if (platform === undefined || platform === "darwin") return null;

	return (
		<div className="no-drag flex h-full shrink-0 items-center gap-0.5 px-1">
			<button
				type="button"
				aria-label={t({ message: "Minimize" })}
				className={HEADER_ICON_BUTTON_CLASS}
				onClick={() => void electronTrpcClient.window.minimize.mutate()}
			>
				<LuMinus className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
			</button>
			<button
				type="button"
				aria-label={
					isMaximized ? t({ message: "Restore" }) : t({ message: "Maximize" })
				}
				className={HEADER_ICON_BUTTON_CLASS}
				onClick={() =>
					void electronTrpcClient.window.toggleMaximize
						.mutate()
						.then(() => refetch())
				}
			>
				{isMaximized ? (
					<LuCopy className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
				) : (
					<LuSquare className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
				)}
			</button>
			<button
				type="button"
				aria-label={t({ message: "Close" })}
				className={cn(
					HEADER_ICON_BUTTON_CLASS,
					"hover:bg-destructive hover:text-destructive-foreground",
				)}
				onClick={() => void electronTrpcClient.window.close.mutate()}
			>
				<LuX className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
			</button>
		</div>
	);
}
