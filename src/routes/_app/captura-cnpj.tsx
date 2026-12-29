import { createFileRoute, redirect } from "@tanstack/react-router";
import { CnpjCapturePage } from "#/features/cnpj-capture/CnpjCapturePage";
import { getSession } from "#/lib/session";

export const Route = createFileRoute("/_app/captura-cnpj")({
	beforeLoad: async () => {
		const session = await getSession();
		if (!session) {
			throw redirect({ to: "/login" });
		}
		if (session.operationalRole === "FINANCEIRO") {
			throw redirect({ to: "/faturamento" });
		}
	},
	component: CnpjCapturePage,
});
