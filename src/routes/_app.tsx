import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "#/components/layout/AppShell";
import { pushDevicesQueryKey } from "#/features/notifications/api";
import type { VoiceMode } from "#/features/voice/api";
import { VoiceCommandDialog } from "#/features/voice/VoiceCommandDialog";
import { initPush, showManifest, syncPushSubscription } from "#/lib/push";
import { queryClient } from "#/lib/query-client";
import { getSession } from "#/lib/session";

export const Route = createFileRoute("/_app")({
	beforeLoad: async () => {
		// Guarda de sessão: pergunta ao backend quem é o dono do cookie
		// (`GET /auth/me`). Sem sessão, a rota protegida manda para o login.
		if (!(await getSession())) {
			throw redirect({ to: "/login" });
		}
	},
	component: AppLayout,
});

function parseVoiceQueryParam(value: string | null): VoiceMode | null {
	if (!value) return null;
	const normalized = value.toLowerCase();
	if (normalized === "tarefa" || normalized === "task") return "task";
	if (normalized === "agenda") return "agenda";
	if (normalized === "1" || normalized === "true" || normalized === "auto") {
		return "auto";
	}
	return null;
}

function AppLayout() {
	const [shortcutVoiceMode, setShortcutVoiceMode] = useState<VoiceMode | null>(
		null,
	);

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
		// os contratos de `validateSearch` das rotas filhas.
		const url = new URL(window.location.href);
		const mode = parseVoiceQueryParam(url.searchParams.get("voz"));
		if (!mode) return;

		setShortcutVoiceMode(mode);
		url.searchParams.delete("voz");
		const nextUrl = `${url.pathname}${url.search}${url.hash}`;
		window.history.replaceState(window.history.state, "", nextUrl);
	}, []);

	return (
		<AppShell>
			<Outlet />
			<VoiceCommandDialog
				open={shortcutVoiceMode !== null}
				initialMode={shortcutVoiceMode ?? "auto"}
				onClose={() => setShortcutVoiceMode(null)}
			/>
		</AppShell>
	);
}
