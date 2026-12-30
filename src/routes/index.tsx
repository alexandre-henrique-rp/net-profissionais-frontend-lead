import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	extractVoiceModeFromUrl,
	stashPendingVoiceMode,
} from "#/features/voice/shortcut";

export const Route = createFileRoute("/")({
	beforeLoad: ({ location }) => {
		const mode = extractVoiceModeFromUrl(location.href);
		if (mode) {
			stashPendingVoiceMode(mode);
		}
		throw redirect({ to: "/dashboard" });
	},
});
