import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { AppShell } from "#/components/layout/AppShell";
import { initPush, showManifest, syncPushSubscription } from "#/lib/push";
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

function AppLayout() {
	useEffect(() => {
		// Só depois do login: o service worker, o manifesto (que torna o site
		// instalável) e o registro do aparelho fazem sentido com a pessoa
		// dentro da conta.
		initPush();
		showManifest();
		void syncPushSubscription();
	}, []);

	return (
		<AppShell>
			<Outlet />
		</AppShell>
	);
}
