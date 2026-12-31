import {
	createFileRoute,
	Outlet,
	redirect,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "#/components/layout/AppShell";
import { pushDevicesQueryKey } from "#/features/notifications/api";
import type { VoiceMode } from "#/features/voice/api";
import {
	consumePendingVoiceMode,
	extractVoiceModeFromUrl,
	parseVoiceQueryParam,
	stashPendingVoiceMode,
} from "#/features/voice/shortcut";
import { VoiceCommandDialog } from "#/features/voice/VoiceCommandDialog";
import { initPush, showManifest, syncPushSubscription } from "#/lib/push";
import { queryClient } from "#/lib/query-client";
import { getSession } from "#/lib/session";

type LaunchParamsLike = { targetURL?: string };
type LaunchQueueLike = {
	setConsumer: (consumer: (params: LaunchParamsLike) => void) => void;
};
type WindowWithLaunchQueue = Window & { launchQueue?: LaunchQueueLike };

export const Route = createFileRoute("/_app")({
	beforeLoad: async ({ location }) => {
		// Guarda de sessão: pergunta ao backend quem é o dono do cookie
		// (`GET /auth/me`). Sem sessão, preserva o atalho de voz (se houver)
		// e manda para o login.
		if (!(await getSession())) {
			const mode = extractVoiceModeFromUrl(location.href);
			if (mode) {
				stashPendingVoiceMode(mode);
			}
			throw redirect({ to: "/login" });
		}
	},
	component: AppLayout,
});

function AppLayout() {
	const router = useRouter();
	const locationSearchStr = useRouterState({
		select: (state) => state.location.searchStr,
	});
	const [shortcutVoiceMode, setShortcutVoiceMode] = useState<VoiceMode | null>(
		null,
	);
	const [launchNonce, setLaunchNonce] = useState(0);

	const openVoiceShortcut = useCallback((mode: VoiceMode) => {
		setShortcutVoiceMode(mode);
		setLaunchNonce((current) => current + 1);
	}, []);

	useEffect(() => {
		// Só depois do login: o service worker, o manifesto (que torna o site
		// instalável) e o registro do aparelho fazem sentido com a pessoa
		// dentro da conta.
		initPush();
		showManifest();
		void syncPushSubscription().then(() => {
			// O aparelho pode ter sido registrado agora: a faixa do topo precisa
			// saber que o servidor já o conhece.
			void queryClient.invalidateQueries({ queryKey: pushDevicesQueryKey() });
		});
	}, []);

	useEffect(() => {
		// Suporte aos atalhos do PWA (`/?voz=tarefa` e `/?voz=agenda`) sem alterar
		// os contratos de `validateSearch` das rotas filhas e preservando o
		// histórico interno do TanStack Router.
		const url = new URL(window.location.href);
		const searchParams = new URLSearchParams(locationSearchStr);
		const urlMode =
			parseVoiceQueryParam(searchParams.get("voz")) ??
			parseVoiceQueryParam(url.searchParams.get("voz"));

		if (urlMode) {
			openVoiceShortcut(urlMode);
			url.searchParams.delete("voz");
			const nextUrl = `${url.pathname}${url.search}${url.hash}`;
			router.history.replace(nextUrl);
			return;
		}

		const pending = consumePendingVoiceMode();
		if (pending) {
			openVoiceShortcut(pending);
		}
	}, [locationSearchStr, openVoiceShortcut, router]);

	useEffect(() => {
		// Reaproveita a janela aberta do PWA quando um atalho/rotina do Android
		// ou Windows (Cortana/Copilot) dispara novamente `/?voz=...`.
		const win = window as WindowWithLaunchQueue;
		win.launchQueue?.setConsumer((params) => {
			const mode = params.targetURL
				? extractVoiceModeFromUrl(params.targetURL)
				: null;
			if (mode) {
				openVoiceShortcut(mode);
			}
		});

		const checkPending = () => {
			if (document.visibilityState === "hidden") return;
			const pending = consumePendingVoiceMode();
			if (pending) {
				openVoiceShortcut(pending);
			}
		};

		window.addEventListener("focus", checkPending);
		document.addEventListener("visibilitychange", checkPending);
		return () => {
			window.removeEventListener("focus", checkPending);
			document.removeEventListener("visibilitychange", checkPending);
		};
	}, [openVoiceShortcut]);

	return (
		<AppShell onOpenVoice={() => openVoiceShortcut("auto")}>
			<Outlet />
			<VoiceCommandDialog
				open={shortcutVoiceMode !== null}
				initialMode={shortcutVoiceMode ?? "auto"}
				launchNonce={launchNonce}
				onClose={() => setShortcutVoiceMode(null)}
			/>
		</AppShell>
	);
}
